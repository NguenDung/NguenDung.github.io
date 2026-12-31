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
readingTime: 4
---

Konmachi! **SuiiKawaii** here! ☄️✨ Whether you are cracking a leaked `/etc/shadow` fragment in a CTF lab or auditing legacy password hashes during an authorized internal assessment, password auditing comes down to two things: **identifying the exact digest construction** and understanding **why modern memory-hard KDFs break attacker economics**. Let's walk through both sides—clean lab auditing with `hashcat`/`john`, and migrating vulnerable services to `Argon2id`.

![Suisei Intro](/assets/images/advice/book.gif)

---

## Why Hash Format Determines Everything

Passwords are never supposed to be stored with fast, general-purpose hashes like MD5, SHA-1, or SHA-256. A single modern desktop GPU evaluates tens of billions of raw MD5 or NTLM candidates per second, turning an eight-character corporate password policy into a lunch-break job. By contrast, a properly tuned memory-hard Key Derivation Function (KDF) forces every guess to allocate tens of megabytes of RAM and iterate thousands of sequential rounds, collapsing GPU throughput by six or more orders of magnitude.

During an authorized audit or CTF challenge, your first step is always structural fingerprinting—never blindly throwing a wordlist at an unknown hex string.

---

## Fingerprinting Unknown Hashes & Preparing Input

Modular Crypt Format (MCF) strings carry explicit prefixes (`$1$`, `$2b$`, `$5$`, `$6$`, `$argon2id$`), whereas raw digests (MD5, NTLM, SHA-256) appear as fixed-length hexadecimal strings. Tools like `hashid` or `haiti` classify candidate modes quickly:

```bash
cat << 'EOF' > lab_hashes.txt
$6$rK9vP2mQ$9X8yN7wL3kQ5zT1vB4cM6pR2sD8fG0hJ1lK3nM5pQ7rS9tU1vW3xY5zA7bC9dE1fG3hI5jK7lM9nO1pQ3
8846f7eaee8fb117ad06bdd830b7586c
$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHR2YWx1ZQ$R1h2U3k4...
EOF

haiti -e "$(sed -n '2p' lab_hashes.txt)"

# Output:
# NTLM [HC: 1000] [JtR: nt]
# MD4 [HC: 900] [JtR: raw-md4]
# MD5 [HC: 0] [JtR: raw-md5]
```

Notice the ambiguity on 32-hex-character strings: NTLM (`-m 1000`, UTF-16LE MD4) and raw MD5 (`-m 0`) look identical by length alone. Context from the artifact (Windows SAM dump vs legacy PHP web table) resolves which mode to pick before burning compute.

---

## Dictionary Mutations, Rules & Targeted Mask Attacks

Pure wordlists only catch untouched dictionary words. Real-world password patterns—and CTF challenge passwords—follow predictable human habits like capitalizing the first letter and appending a year or symbol. Instead of generating bloated multi-terabyte pre-mutated wordlists on disk, apply **rule files** dynamically in memory or constrain the keyspace with **masks**.

```bash
# 1. Dictionary + rule mutation against NTLM hashes (mode 1000)
hashcat -m 1000 -a 0 ntlm_samples.txt /usr/share/wordlists/rockyou.txt \
        -r /usr/share/hashcat/rules/best64.rule --potfile-path ./lab.pot

# 2. Targeted mask attack: Uppercase + 3 lowercase + 4 digits (e.g., Star2026)
hashcat -m 1000 -a 3 ntlm_samples.txt '?u?l?l?l?d?d?d?d' --status --status-timer=10

# 3. Equivalent John the Ripper run on sha512crypt ($6$) with Jumbo rules
john --format=sha512crypt --wordlist=/usr/share/wordlists/rockyou.txt \
     --rules=Jumbo shadow_sample.txt
john --show --format=sha512crypt shadow_sample.txt

# Hashcat status output:
# Session..........: hashcat
# Status...........: Cracked
# Hash.Mode........: 1000 (NTLM)
# Speed.#1.........: 41820.5 MH/s (11.20ms)
# Candidates.#1....: Star2024 -> Star2029
# Recovered........: 1/1 (100.00%) Digests
```

Keeping a project-scoped `--potfile-path ./lab.pot` prevents cracked secrets from leaking into global `~/.local/share/hashcat/hashcat.potfile` across engagements.

---

## Benchmarking the Work-Factor Gap

Running `hashcat -b` locally demonstrates why migrating off fast hashes or low-cost PBKDF2 is non-negotiable:

```bash
hashcat -b -m 0 -m 1800 -m 3200 --quiet

# * Hash-Mode 0 (MD5)...............................: 45120.4 MH/s
# * Hash-Mode 1800 (sha512crypt $6$, 5000 rounds)...: 245.1 kH/s
# * Hash-Mode 3200 (bcrypt $2*$, Cost 12)...........: 18.4 kH/s
```

Going from raw MD5 (`45.1 billion/s`) to `bcrypt` cost 12 (`18.4 thousand/s`) drops brute-force throughput by more than two million times—and `Argon2id` widens that gap further by saturating GPU VRAM bandwidth, blocking massive SIMD parallelism.

---

## Engineering the Fix: Argon2id with Transparent Rehashing

When remediating weak password storage in a Python service, adopt **Argon2id** (OWASP's primary recommendation, resisting both GPU parallelism and cache-timing side channels). Use `argon2-cffi`, which generates a fresh 128-bit CSPRNG salt per password automatically and embeds parameters directly in the output string so upgrades remain backward-compatible.

```python
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

# OWASP baseline: >= 19 MiB-46 MiB+; here 64 MiB, 3 iterations, 4 lanes
ph = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=4)

def hash_password(plaintext: str) -> str:
    return ph.hash(plaintext)

def authenticate_and_upgrade(stored_hash: str, candidate: str) -> tuple[bool, str | None]:
    try:
        ph.verify(stored_hash, candidate)
    except VerifyMismatchError:
        return False, None

    # Transparently upgrade older/weaker Argon2 parameters on successful login
    if ph.check_needs_rehash(stored_hash):
        return True, ph.hash(candidate)
    return True, None
```

If an existing database still holds legacy SHA-256 or bcrypt hashes, wrap legacy verification cleanly during login (or pre-hash legacy digests inside Argon2id during an offline migration) so users are upgraded silently without invalidating every session at once.

---

## Audit Remediation Checklist

- **Enforce Argon2id:** Target at least `memory_cost=19456` (19 MiB) with `time_cost=2`–`3` and `parallelism=1`–`4`, benchmarked so each verification takes ~150–300 ms on your production auth nodes.
- **Ban fast hashes & static salts:** Never store user credentials using raw SHA-256/SHA-512, unsalted digests, or application-wide static salts; every record needs a unique CSPRNG salt.
- **Pair KDFs with rate limiting:** Strong hashing protects offline dumps, while per-account lockout/backoff and breached-password checks (NIST SP 800-63B) stop online credential stuffing.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
