---
title: "Password Storage & Credential Stuffing Defense: Argon2id, Peppering & Rate Caps"
description: "Tuning Argon2id memory/iteration parameters and defending login endpoints — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-06-09"
slug: "playbook-password-storage-argon2id-and-pepper"
category: "Playbooks"
difficulty: "Beginner"
tags: ["playbook", "crypto", "prng-hashing", "auth-bypass"]
featured: false
comments: true
readingTime: 5
---

Password login systems almost always fail at one of two places: offline cracking after a database dump, or online credential stuffing when attackers replay leaked email/password pairs from unrelated breaches against `/login`. Fixing only one boundary leaves the other wide open—and cranking hashing costs up blindly turns your own login endpoint into a cheap memory-exhaustion target.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

---

## Separating Offline Cracking From Online Stuffing

Before picking a hash function or rate limit, map out the two attacker profiles your auth stack actually faces:

```text
  Botnet (residential IPs)                         Leaked DB Snapshot
           │                                                │
           ▼                                                ▼
  [ Edge IP Limit ] ──► [ Account Window (Redis) ]    Off-DB Pepper (KMS)
                                │                      missing ──► GPU cracks
                                ▼
                     [ Bounded KDF Worker Pool ]
                     (Argon2id: 46 MiB / 200 ms)
```

1. **Offline dump attacker:** Pulls your `users` table via SQL injection, a misconfigured backup, or an insider leak, then throws GPU clusters (`hashcat`) at the hashes at millions or billions of guesses per second.
2. **Online credential-stuffing attacker:** Sends slow, distributed traffic across thousands of residential proxy IPs—staying below naive per-IP rules while testing millions of breached pairs against active user accounts.

Three classic mistakes break this defense early:

- **Fast hashes or unguarded `bcrypt`:** Plain `SHA-256` runs at tens of billions of hashes per second on modern GPUs. `bcrypt` is far better, yet silently truncates inputs at **72 bytes** (so a 90-character passphrase collides with its first 72 bytes) and needs only **4 KiB** of state, which fits neatly inside cheap FPGA/ASIC hardware.
- **Relying on salts without a pepper:** Per-user random salts stop precomputed rainbow tables, nothing more. Salts sit in the exact same database column as the hash, so anyone holding the dump already has them.
- **Single-layer IP blocking or hard account lockouts:** Blocking only by source IP misses distributed botnets, while locking an account permanently after five bad passwords lets anyone DoS your executives' accounts on purpose.

---

## Argon2id Internals & Versioned HMAC Peppers

**Argon2id** combines two modes inside one pass: it begins with data-independent memory addressing (`Argon2i`) to resist cache-timing side-channel leaks, then switches to data-dependent addressing (`Argon2d`) to force real DRAM bandwidth costs on GPUs and ASICs. Following OWASP's baseline recommendations, start at **19 MiB (`19456` KiB) memory, `time_cost=2`, `parallelism=1`**, or step up to **46–64 MiB** when your auth workers comfortably hold a **200–400 ms** verification budget.

Pair Argon2id with a **server-side pepper** kept in your secret manager or KMS (never in the database). Running `HMAC-SHA256(pepper, password)` before calling Argon2id solves two problems at once: it normalizes arbitrary-length passphrases cleanly, and it ensures an attacker with *only* the SQL dump still cannot verify guesses offline:

```python
import hmac
import hashlib
import os
import unicodedata
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

# Generate each 256-bit pepper with: openssl rand -hex 32
PEPPERS: dict[str, bytes] = {
    "v2": bytes.fromhex(os.environ["AUTH_PEPPER_V2"]),
    "v1": bytes.fromhex(os.environ["AUTH_PEPPER_V1"]),
}
ACTIVE_PEPPER_ID = "v2"

ph = PasswordHasher(
    time_cost=2,
    memory_cost=47104,  # ~46 MiB in KiB
    parallelism=1,
    hash_len=32,
    salt_len=16,
)

def _apply_pepper(password: str, version: str) -> bytes:
    normalized = unicodedata.normalize("NFC", password).encode("utf-8")
    return hmac.new(PEPPERS[version], normalized, hashlib.sha256).digest()

def hash_password(password: str) -> str:
    peppered = _apply_pepper(password, ACTIVE_PEPPER_ID)
    return f"{ACTIVE_PEPPER_ID}${ph.hash(peppered)}"

def verify_and_upgrade(password: str, stored: str) -> tuple[bool, str | None]:
    version, argon_hash = stored.split("$", 1)
    if version not in PEPPERS:
        return False, None
    try:
        ph.verify(argon_hash, _apply_pepper(password, version))
    except VerifyMismatchError:
        return False, None

    if version != ACTIVE_PEPPER_ID or ph.check_needs_rehash(argon_hash):
        return True, hash_password(password)
    return True, None
```

Two subtle details matter in production. First, normalize Unicode (`NFC`) before hashing so accented characters typed on iOS vs. Windows keyboards produce identical bytes. Second, when a user tries to sign in with an **unknown email**, still run one dummy `ph.verify()` against a precomputed hash before returning `"Invalid credentials"`. Without that dummy work, a 2 ms miss vs. a 220 ms Argon2id check lets an attacker enumerate valid emails by timing responses. Finally, keep `AUTH_PEPPER_*` strictly in your KMS or secret injection layer—never co-located in the same database snapshot or backup volume as your `users` table, otherwise a single read-only database dump compromises both halves.

---

## Sizing Memory & Benchmarking Before Launch

Every concurrent Argon2id call allocates `memory_cost` KiB on the worker. If you pick 64 MiB and allow 100 concurrent login requests on a 4 GiB container, one traffic spike triggers an instant OOM kill (`6.4 GiB > 4 GiB`). Benchmark on your actual target CPU first, then cap concurrency with a semaphore or dedicated worker pool sized to `(Available RAM * 0.6) / memory_cost`:

```bash
# Generate a fresh 256-bit pepper and benchmark Argon2id latency locally
openssl rand -hex 32
python3 - <<'PY'
import time
from argon2 import PasswordHasher

for mem_kib in (19456, 47104, 65536):
    tester = PasswordHasher(time_cost=2, memory_cost=mem_kib, parallelism=1)
    start = time.perf_counter()
    digest = tester.hash("CorrectHorseBatteryStaple!")
    tester.verify(digest, "CorrectHorseBatteryStaple!")
    elapsed_ms = (time.perf_counter() - start) * 1000 / 2
    print(f"memory={mem_kib} KiB -> avg {elapsed_ms:.1f} ms per op")
PY
```

---

## Layered Rate Caps, Detection & Verification

Defend online endpoints in two tiers: a coarse edge limit in `nginx` to drop volumetric junk before it touches application RAM, plus an atomic Redis sliding-window limiter (`ZREMRANGEBYSCORE` + `ZCARD` + `ZADD` inside a Lua script or pipeline) keyed by an HMAC-hashed account identifier. Even if a botnet spreads attempts across 500 residential proxy IPs, the per-account sliding window trips `429 Too Many Requests` (or demands a step-up challenge) cleanly without permanently locking legitimate users out of their accounts:

```nginx
# /etc/nginx/conf.d/auth_limits.conf
limit_req_zone $binary_remote_addr zone=login_ip:20m rate=10r/m;

server {
    location = /api/v1/auth/login {
        limit_req zone=login_ip burst=5 nodelay;
        limit_req_status 429;
        proxy_pass http://auth_upstream;
    }
}
```

Test your live endpoint after deploying with a quick `curl` loop to confirm that the 6th burst request returns `429` immediately without invoking Argon2id, and that unknown accounts return the exact same HTTP status, JSON body, and ~200 ms latency floor as bad passwords.

Emit structured telemetry with zero secrets (never log plaintext passwords, pepper values, or session tokens) so your SIEM can flag stuffing bursts across ASNs:

```json
{
  "event": "auth_login_failed",
  "reason": "bad_credentials",
  "account_hash": "9f86d081884c7d65",
  "src_asn": "AS14061",
  "pepper_version": "v2",
  "rate_bucket_remaining": 0,
  "kdf_ms": 214,
  "action": "throttled_429"
}
```

### Hardening Summary

- **Screen registrations against known breaches:** Compute the SHA-1 hash of the candidate password locally, send only the 5-character hex prefix to a breached-password k-anonymity range API, and reject matches locally without ever transmitting the plaintext password or full digest—skipping arbitrary symbol composition rules.
- **Isolate Argon2id concurrency:** Bound worker threads explicitly so traffic bursts return `429`/`503` gracefully instead of OOM-crashing the service.
- **Keep timing uniform:** Execute a dummy Argon2id verification on unknown accounts so timing deltas never leak registered emails.
- **Rotate peppers without forced resets:** Prefix digests with `v2$...` and re-hash transparently on the next valid login.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/ai/ai.gif)
