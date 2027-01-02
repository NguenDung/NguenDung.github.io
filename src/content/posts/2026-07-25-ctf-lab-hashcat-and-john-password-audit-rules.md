---
title: "CTF Field Lab — Password Auditing: Hash Identification, Masks & Argon2 Defense"
description: "Identifying weak hash formats during authorized audits and enforcing Argon2id — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-08-01"
slug: "ctf-lab-hashcat-and-john-password-audit-rules"
category: "Crypto"
series: "ctf-labs"
seriesOrder: 12
difficulty: "Beginner"
tags: ["ctf-labs", "crypto", "prng-hashing", "lab-setup"]
officialUrl: "https://ctftime.org/"
featured: false
comments: true
readingTime: 5
---

Pull a 32-character hex string out of a lab dump and string length alone still leaves you guessing: raw MD5 (`-m 0`) and Windows NTLM (`-m 1000`) both serialize to 128 bits, even though NTLM actually computes **MD4 over UTF-16LE-encoded characters**. Picking the wrong digest mode wastes GPU cycles against a hash format that can never match, while on the defensive side, picking a fast digest over a memory-hard KDF hands an attacker tens of billions of guesses per second.

![Suisei Intro](/assets/images/manpage/suipad.gif)

---

## Fast Digests vs. Memory-Hard KDFs Under the Hood

General-purpose hashes (`MD5`, `SHA-1`, `SHA-256`) and even iterated PBKDF2-HMAC-SHA256 execute entirely inside GPU ALUs and L1/shared registers. A modern desktop GPU packs thousands of parallel cores that evaluate tens of billions of raw MD5/NTLM candidates every second because nothing forces threads to wait on off-chip VRAM.

Key Derivation Functions (KDFs) break that hardware advantage by introducing sequential dependencies and large memory footprints:

- **`sha512crypt` (`$6$`):** Iterates 5,000 SHA-512 rounds by default, slowing attackers by ~5,000x over raw SHA-512—yet still fits in fast register memory, reaching hundreds of thousands of candidates/sec on GPUs.
- **`bcrypt` (`$2b$`):** Runs Eksblowfish key setup over a 4 KB internal S-box state per candidate, limiting GPU thread occupancy because shared local memory is scarce.
- **`Argon2id` (RFC 9106):** Allocates a multi-megabyte matrix in RAM (`m` KiB) across `p` lanes for `t` passes, mixing data-dependent addressing (`Argon2d` in the first half-pass, punishing GPUs/ASICs) with data-independent addressing (`Argon2i`, resisting cache-timing side channels).

```text
Modular Crypt Format (Argon2id) Anatomy:
  $argon2id $ v=19   $ m=65536,t=3,p=4        $ c29tZXNhbHR2YWx1ZQ $ R1h2U3k4...
  └─ algo ─┘ └─ver─┘   └─ 64MiB, 3 passes, 4L ┘  └─ Base64 Salt ──┘  └─ Digest ─┘
```

Every Argon2id candidate stalls on DRAM/VRAM memory bandwidth, dropping brute-force throughput by six or more orders of magnitude compared to MD5.

---

## Fingerprinting & Encoding Checks Before Cracking

Structured Modular Crypt Format (MCF) hashes self-identify via `$id$` prefixes (`$1$` MD5-crypt, `$2b$` bcrypt, `$5$` sha256crypt, `$6$` sha512crypt, `$argon2id$`). Bare hex strings lack metadata, so inspect character set, length, and artifact origin before running a wordlist:

```bash
cat << 'EOF' > lab_hashes.txt
$6$rK9vP2mQ$9X8yN7wL3kQ5zT1vB4cM6pR2sD8fG0hJ1lK3nM5pQ7rS9tU1vW3xY5zA7bC9dE1fG3hI5jK7lM9nO1pQ3
8846f7eaee8fb117ad06bdd830b7586c
$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHR2YWx1ZQ$R1h2U3k4...
EOF

haiti -e "$(sed -n '2p' lab_hashes.txt)"
awk '{print NR, length($0), substr($0, 1, 12)}' lab_hashes.txt

# Verify how NTLM hashes UTF-16LE bytes using Python's hashlib/Crypto or PyCryptodome
python3 -c 'import hashlib; print(hashlib.new("md4", "password".encode("utf-16le")).hexdigest())'
# Note: OpenSSL 3 disables MD4 by default unless the legacy provider is enabled.
```

That UTF-16LE encoding detail matters in custom CTF challenges too: if a target hashes Windows-style wide strings or prepends a non-ASCII delimiter, standard ASCII wordlists must undergo the exact same byte encoding step.

---

## Rules, Hybrid Masks & Potfile Isolation

Static dictionaries miss normal user habits—capitalizing the first word, swapping `a` for `@`, or tacking on a four-digit year. Instead of materializing terabytes of mutated wordlists on disk, `hashcat` executes transformation rules on the GPU (`-a 0 -r ...`) or pairs wordlists with positional masks (`-a 6` hybrid, `-a 3` pure mask):

```bash
# 1. Dictionary + rule mutation against NTLM hashes (mode 1000) with isolated potfile
hashcat -m 1000 -a 0 ntlm_samples.txt /usr/share/wordlists/rockyou.txt \
        -r /usr/share/hashcat/rules/best64.rule --potfile-path ./lab.pot

# 2. Hybrid wordlist + 4-digit suffix mask (mode -a 6)
hashcat -m 1000 -a 6 ntlm_samples.txt /usr/share/wordlists/rockyou.txt '?d?d?d?d' \
        --potfile-path ./lab.pot

# 3. Pure mask: Uppercase + 3 lowercase + 4 digits (26 * 26^3 * 10^4 = 4.57e9 candidates)
hashcat -m 1000 -a 3 ntlm_samples.txt '?u?l?l?l?d?d?d?d' --status --status-timer=10

# 4. Equivalent John the Ripper run on sha512crypt ($6$) with Jumbo rules
john --format=sha512crypt --wordlist=/usr/share/wordlists/rockyou.txt \
     --rules=Jumbo shadow_sample.txt
john --show --format=sha512crypt shadow_sample.txt
```

Always pass `--potfile-path ./lab.pot` during authorized assessments or lab sessions. Without it, `hashcat` writes recovered plaintext passwords into `~/.local/share/hashcat/hashcat.potfile`, mixing client credentials across engagements and breaking cleanup guarantees.

---

## Measuring Hardware Reality with `hashcat -b`

Running `hashcat -b` on local hardware shows concrete throughput differences across modes and explains why legacy parameter defaults fail. You can also estimate mask feasibility before running a single candidate with `--keyspace`:

```bash
hashcat -b -m 0 -m 1800 -m 3200 --quiet
hashcat -m 1000 -a 3 '?u?l?l?l?d?d?d?d' --keyspace

# Representative relative scale across modes on a single GPU:
# -m 0    (MD5)          : tens of GH/s (billions/sec)
# -m 1800 (sha512crypt)  : hundreds of kH/s
# -m 3200 (bcrypt c=12)  : low tens of kH/s
```

Calculating `--keyspace` upfront avoids open-ended jobs: `?u?l?l?l?d?d?d?d` multiplies out to `26 * 26^3 * 10^4` (~4.57 billion) candidates, which finishes in well under a second against raw NTLM/MD5 on a modern GPU, yet takes days or weeks against properly tuned `bcrypt` or `Argon2id`. If an application uses raw SHA-256 or PBKDF2-HMAC-SHA256 with 1,000 iterations, an attacker with an offline SQL dump can exhaust common 8-character corporate passwords before an incident response team even finishes rotating keys. Compare PBKDF2 against `scrypt` and `Argon2id`: PBKDF2 lets you crank iteration count (`t`), yet uses virtually zero RAM, so custom ASICs still scale linearly. `Argon2id` forces both compute passes (`t`) and megabytes of random-access memory (`m`), neutralizing cheap hardware parallelism.

---

## Migrating Services to Argon2id Without Breaking Logins

In Python applications, `argon2-cffi` defaults to `Argon2id`, generates a cryptographically random 128-bit salt per hash, and tracks parameter versions automatically via `check_needs_rehash()`:

```python
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

# Tuned beyond OWASP minimum (19 MiB / t=2 / p=1): 64 MiB, 3 passes, 4 lanes
ph = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=4)

def hash_password(plaintext: str) -> str:
    return ph.hash(plaintext)

def authenticate_and_upgrade(stored_hash: str, candidate: str) -> tuple[bool, str | None]:
    try:
        ph.verify(stored_hash, candidate)
    except VerifyMismatchError:
        return False, None

    if ph.check_needs_rehash(stored_hash):
        return True, ph.hash(candidate)
    return True, None
```

One edge case when migrating from `bcrypt`: bcrypt silently truncates inputs at **72 bytes** (and stops at NUL bytes in older implementations), whereas Argon2 hashes arbitrarily long passphrases. If you wrap legacy bcrypt digests inside Argon2id (`argon2(bcrypt_hash)`) for an immediate offline database upgrade, never drop the legacy verifier until users log in and rehash the full plaintext cleanly—and apply a server-side rate limit + memory cap so attackers cannot DoS your auth worker with 10 MB password POST bodies.

---

## Production Hardening & Detection Controls

- **Benchmark KDF costs on target nodes:** Tune `Argon2id` (`memory_cost >= 19456`, `time_cost >= 2`, `parallelism = 1` or matched to worker cores) so verification takes ~150–300 ms on production auth pods without starving request queues under burst traffic.
- **Audit schema & config drift:** Add CI checks (Semgrep or grep rules) flagging `hashlib.md5`, `hashlib.sha1`, `hashlib.sha256` in auth modules, or low-iteration `pbkdf2_hmac` calls.
- **Protect hash stores & detect spraying:** Restrict `/etc/shadow`, SAM backups, and DB snapshots; pair Argon2id with per-account exponential backoff, breached-password rejection (NIST SP 800-63B), and SIEM alerts on high-rate `401` bursts across distinct usernames from single ASNs.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/ai/ai.gif)
