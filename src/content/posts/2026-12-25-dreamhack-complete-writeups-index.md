---
title: "Dreamhack Wargames — Complete Write-ups Index"
description: "Complete master index of all 38 Dreamhack Wargames walkthroughs — organized cleanly with difficulty badges, categories, and direct links."
pubDate: "2026-12-25"
slug: "dreamhack-complete-writeups-index"
category: "Web"
series: "dreamhack"
seriesOrder: -1
isSeriesIndex: true
difficulty: "Intermediate"
tags: ["dreamhack", "web", "pwn", "mitigations", "python-flask", "reverse-engineering", "http"]
officialUrl: "https://dreamhack.io/"
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Welcome to the complete, up-to-date directory for all **38** Dreamhack Wargames write-ups. Every entry below is linked directly and grouped cleanly for fast study and review.

![Suisei Hub](/assets/images/picoctf/suisei-4.gif)

---

- **Total entries indexed:** **38** write-ups
- **Track archive page:** [Browse in Series View](/series/dreamhack/)
- **Updated:** Synced across the full **1,000-post** 2023–2026 blog archive

## Web (18)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [Dreamhack — Cookie: Server-Side Session Authority vs Client Cookies](/posts/dreamhack-cookie-client-state-verification/) | Beginner | `#dreamhack` `#web` `#cookies-sessions` `#auth-bypass` |
| 2 | [Dreamhack — Session: High-Entropy Session Identifiers & Expiration](/posts/dreamhack-session-predictable-id-and-csprng/) | Beginner | `#dreamhack` `#web` `#cookies-sessions` `#prng-hashing` |
| 3 | [Dreamhack — XSS-1 & XSS-2: Context-Aware Escaping & CSP Nonces](/posts/dreamhack-xss-1-and-2-contextual-encoding/) | Beginner | `#dreamhack` `#web` `#xss` `#python-flask` |
| 4 | [Dreamhack — CSRF-1 & CSRF-2: Origin Verification & State-Changing POSTs](/posts/dreamhack-csrf-1-and-2-origin-and-token-checks/) | Beginner | `#dreamhack` `#web` `#csrf` `#http` |
| 5 | [Dreamhack — SQLi WAF Bypass: Why Parameterization Beats Regex WAFs](/posts/dreamhack-sql-injection-bypass-waf-architecture/) | Intermediate | `#dreamhack` `#web` `#sql-injection` `#regex-bypass` |
| 6 | [Dreamhack — Command Injection 1: subprocess.run(shell=False) Defense](/posts/dreamhack-command-injection-1-subprocess-safety/) | Beginner | `#dreamhack` `#web` `#command-injection` `#python-flask` |
| 7 | [Dreamhack — Web SSRF: IPv4/IPv6 Loopback Normalization & Allowlists](/posts/dreamhack-ssrf-loopback-and-ip-normalization/) | Intermediate | `#dreamhack` `#web` `#ssrf` `#networking` |
| 8 | [Dreamhack — Path Traversal: Canonical Resolution & Root Containment](/posts/dreamhack-path-traversal-and-chroot-isolation/) | Beginner | `#dreamhack` `#web` `#lfi-rfi` `#python-flask` |
| 9 | [Dreamhack — File Download 1: Safe Attachment Serving with send_from_directory](/posts/dreamhack-file-download-1-safe-static-serving/) | Beginner | `#dreamhack` `#web` `#lfi-rfi` `#python-flask` |
| 10 | [Dreamhack — SSTI: Auditing Flask render_template_string() Usage](/posts/dreamhack-ssti-flask-jinja2-template-hygiene/) | Intermediate | `#dreamhack` `#web` `#ssti` `#python-flask` |
| 11 | [Dreamhack — NoSQL: MongoDB & CouchDB Query Validation Patterns](/posts/dreamhack-nosql-couchdb-and-mongo-hardening/) | Intermediate | `#dreamhack` `#web` `#nosql-injection` `#api-security` |
| 12 | [Dreamhack — Node Prototype Pollution: Safe Merge & Map Data Structures](/posts/dreamhack-prototype-pollution-node-object-safety/) | Intermediate | `#dreamhack` `#web` `#prototype-pollution` `#api-security` |
| 13 | [Dreamhack — PHP cURL Hardening: Restricting Protocols & Redirects](/posts/dreamhack-php-curl-and-ssrf-protocol-limits/) | Intermediate | `#dreamhack` `#web` `#php` `#ssrf` |
| 14 | [Dreamhack — Proxy-1: Reverse Proxy Header Normalization & Host Rules](/posts/dreamhack-proxy-1-reverse-proxy-desync-audit/) | Intermediate | `#dreamhack` `#web` `#request-smuggling` `#http` |
| 15 | [Dreamhack — Apache .htaccess & File Upload Execution Prevention](/posts/dreamhack-apache-htaccess-and-upload-hardening/) | Intermediate | `#dreamhack` `#web` `#file-upload` `#php` |
| 16 | [Dreamhack — GraphQL API: Preventing Batching Abuse & Object IDOR](/posts/dreamhack-graphql-batching-and-idor-checks/) | Intermediate | `#dreamhack` `#web` `#graphql` `#idor` |
| 17 | [Dreamhack — OAuth2 Redirect URI Exact-Match & State Nonce Validation](/posts/dreamhack-oauth-redirect-uri-exact-matching/) | Advanced | `#dreamhack` `#web` `#oauth2` `#auth-bypass` |
| 18 | [Dreamhack — Web Cache Deception: Explicit Cache-Control for Private Data](/posts/dreamhack-web-cache-deception-and-headers/) | Advanced | `#dreamhack` `#web` `#cache-poisoning` `#http` |

## Pwn (11)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [Dreamhack — Return Address Overwrite: Stack Canaries & Bounded Reads](/posts/dreamhack-return-address-overwrite-mitigations/) | Beginner | `#dreamhack` `#pwn` `#buffer-overflow` `#mitigations` |
| 2 | [Dreamhack — Basic Exploitation 000 → 003: Stack, Format & Bounds Audit](/posts/dreamhack-basic-exploitation-000-to-003-review/) | Beginner | `#dreamhack` `#pwn` `#format-string` `#buffer-overflow` |
| 3 | [Dreamhack — SSP 000 & 001: Stack Smashing Protector & __stack_chk_fail](/posts/dreamhack-ssp-000-and-001-stack-canary-internals/) | Intermediate | `#dreamhack` `#pwn` `#mitigations` `#x86-64` |
| 4 | [Dreamhack — Return to Shellcode: Verifying NX/DEP Bit in ELF Headers](/posts/dreamhack-return-to-shellcode-nx-verification/) | Intermediate | `#dreamhack` `#pwn` `#shellcode` `#mitigations` |
| 5 | [Dreamhack — Return to Library: ASLR, PIE & Information Leak Prevention](/posts/dreamhack-return-to-library-aslr-and-pie/) | Intermediate | `#dreamhack` `#pwn` `#rop` `#mitigations` |
| 6 | [Dreamhack — x64 ROP Mechanics & Hardware Control-Flow Enforcement](/posts/dreamhack-rop-x64-and-cfi-protection-design/) | Advanced | `#dreamhack` `#pwn` `#rop` `#x86-64` |
| 7 | [Dreamhack — One-Gadget Constraints & Full RELRO Hardening](/posts/dreamhack-oneshot-glibc-constraints-and-relro/) | Advanced | `#dreamhack` `#pwn` `#got-overwrite` `#mitigations` |
| 8 | [Dreamhack — Malloc Hooks: Why glibc 2.34 Removed __free_hook](/posts/dreamhack-hook-overwrite-glibc-234-removal/) | Advanced | `#dreamhack` `#pwn` `#heap` `#mitigations` |
| 9 | [Dreamhack — Tcache Poisoning & glibc 2.32 Safe-Linking Math](/posts/dreamhack-tcache-poisoning-and-safe-linking/) | Advanced | `#dreamhack` `#pwn` `#heap` `#mitigations` |
| 10 | [Dreamhack — FSOP: Understanding _IO_FILE Structures & vtable Checks](/posts/dreamhack-fsop-io-file-stream-hardening/) | Advanced | `#dreamhack` `#pwn` `#heap` `#elf-internals` |
| 11 | [Dreamhack — Seccomp Auditing: Always Validating AUDIT_ARCH_X86_64](/posts/dreamhack-seccomp-bypass-audit-and-architecture/) | Advanced | `#dreamhack` `#pwn` `#seccomp` `#kernel` |

## Reverse Engineering (4)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [Dreamhack — rev-basic 0 → 9: Systematic Static Analysis in Ghidra](/posts/dreamhack-rev-basic-0-to-9-static-reversing/) | Beginner | `#dreamhack` `#reverse-engineering` `#ghidra` `#x86-64` |
| 2 | [Dreamhack — Simple Crackme: Modeling Binary Checks with Z3 Solver](/posts/dreamhack-simple-crackme-z3-constraint-solving/) | Intermediate | `#dreamhack` `#reverse-engineering` `#symbolic-execution` `#automation` |
| 3 | [Dreamhack — Cross-Architecture RE: Reading ARM64 & MIPS in Ghidra](/posts/dreamhack-arm-and-mips-cross-arch-reversing/) | Intermediate | `#dreamhack` `#reverse-engineering` `#ghidra` `#elf-internals` |
| 4 | [Dreamhack — Go & Rust Binary Analysis: Symbols, Strings & Slices](/posts/dreamhack-go-and-rust-binary-triage-patterns/) | Advanced | `#dreamhack` `#reverse-engineering` `#ghidra` `#elf-internals` |

## Crypto (3)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [Dreamhack — Padding Oracle Labs: Migrating from AES-CBC to AES-GCM](/posts/dreamhack-crypto-padding-oracle-and-aead/) | Intermediate | `#dreamhack` `#crypto` `#padding-oracle` `#aes` |
| 2 | [Dreamhack — RSA Common Modulus & CRT Fault Safety](/posts/dreamhack-crypto-rsa-common-modulus-and-crt/) | Intermediate | `#dreamhack` `#crypto` `#rsa` `#modular-arithmetic` |
| 3 | [Dreamhack — ECDSA Nonce Reuse & RFC 6979 Deterministic Signatures](/posts/dreamhack-crypto-ecdsa-nonce-reuse-lessons/) | Advanced | `#dreamhack` `#crypto` `#ecc` `#modular-arithmetic` |

## Forensics (2)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [Dreamhack — Forensics: PNG IHDR/IDAT Chunk Integrity & CRC Checks](/posts/dreamhack-forensics-png-chunks-and-crc-repair/) | Beginner | `#dreamhack` `#forensics` `#steganography` `#polyglot` |
| 2 | [Dreamhack — Forensics: Decoding USB HID Packet Captures Safely](/posts/dreamhack-forensics-usb-hid-pcap-reconstruction/) | Intermediate | `#dreamhack` `#forensics` `#wireshark` `#automation` |

---

## Thanks for reading!

Bookmark this index and check off challenges with **✓ Solved** as you work through the track — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
