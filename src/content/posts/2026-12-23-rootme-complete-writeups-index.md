---
title: "Root-Me — Complete Write-ups Index"
description: "Complete master index of all 45 Root-Me walkthroughs — organized cleanly with difficulty badges, categories, and direct links."
pubDate: "2026-12-23"
slug: "rootme-complete-writeups-index"
category: "Web"
series: "rootme"
seriesOrder: -1
isSeriesIndex: true
difficulty: "Intermediate"
tags: ["rootme", "web", "auth-bypass", "http", "api-security", "php", "recon"]
officialUrl: "https://www.root-me.org/"
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Welcome to the complete, up-to-date directory for all **45** Root-Me write-ups. Every entry below is linked directly and grouped cleanly for fast study and review.

![Suisei Hub](/assets/images/picoctf/suisei-3.gif)

---

- **Total entries indexed:** **45** write-ups
- **Track archive page:** [Browse in Series View](/series/rootme/)
- **Updated:** Synced across the full **1,000-post** 2023–2026 blog archive

## Web (27)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [Root-Me — HTTP Headers, User-Agent & Content Negotiation Audit](/posts/rootme-http-headers-and-content-negotiation/) | Beginner | `#rootme` `#web` `#http` `#recon` |
| 2 | [Root-Me — HTTP IP Restriction & Reverse-Proxy Header Hygiene](/posts/rootme-http-ip-restriction-and-proxy-trust/) | Beginner | `#rootme` `#web` `#http` `#auth-bypass` |
| 3 | [Root-Me — HTTP Method Tampering & Explicit Route Allowlists](/posts/rootme-http-verb-tampering-and-acl-bypass/) | Beginner | `#rootme` `#web` `#http` `#auth-bypass` |
| 4 | [Root-Me — HTTP Cookies Integrity, HttpOnly & HMAC Signing](/posts/rootme-http-cookies-integrity-and-signing/) | Beginner | `#rootme` `#web` `#cookies-sessions` `#auth-bypass` |
| 5 | [Root-Me — Directory Listing, Backup Files & Artifact Hygiene](/posts/rootme-directory-indexing-and-backup-files/) | Beginner | `#rootme` `#web` `#recon` `#http` |
| 6 | [Root-Me — Exposed .git Metadata & Deployment Artifact Hardening](/posts/rootme-git-repository-exposure-and-cleanup/) | Beginner | `#rootme` `#web` `#git` `#recon` |
| 7 | [Root-Me — PHP Loose Comparison & Strict Identity Enforcement](/posts/rootme-php-loose-comparison-and-strict-types/) | Beginner | `#rootme` `#web` `#php` `#type-juggling` |
| 8 | [Root-Me — PHP extract() Variable Overwrite & Scope Isolation](/posts/rootme-php-register-globals-and-extract-safety/) | Intermediate | `#rootme` `#web` `#php` `#auth-bypass` |
| 9 | [Root-Me — PHP Command Injection & Safe Argument Vector Execution](/posts/rootme-php-command-injection-and-exec-hardening/) | Intermediate | `#rootme` `#web` `#php` `#command-injection` |
| 10 | [Root-Me — PHP Wrappers, Local File Inclusion & Path Canonicalization](/posts/rootme-php-filters-and-path-canonicalization/) | Intermediate | `#rootme` `#web` `#php` `#lfi-rfi` |
| 11 | [Root-Me — PHP Object Injection & Safe JSON Data Exchange](/posts/rootme-php-serialization-and-json-migration/) | Advanced | `#rootme` `#web` `#php` `#serialization` |
| 12 | [Root-Me — File Upload Validation: MIME, Extension & Storage Isolation](/posts/rootme-file-upload-double-extension-and-mime/) | Intermediate | `#rootme` `#web` `#file-upload` `#polyglot` |
| 13 | [Root-Me — SQL Injection String Context & Parameterized Queries](/posts/rootme-sqli-string-and-prepared-statements/) | Beginner | `#rootme` `#web` `#sql-injection` `#auth-bypass` |
| 14 | [Root-Me — Error-Based SQLi & Structured Database Error Handling](/posts/rootme-sqli-error-based-and-exception-masking/) | Intermediate | `#rootme` `#web` `#sql-injection` `#api-security` |
| 15 | [Root-Me — Blind SQLi Analysis & ORM Query Hardening](/posts/rootme-sqli-blind-boolean-and-time-defense/) | Intermediate | `#rootme` `#web` `#sql-injection` `#recon` |
| 16 | [Root-Me — NoSQL Injection & Strict Schema Input Coercion](/posts/rootme-nosql-mongodb-query-operator-defense/) | Intermediate | `#rootme` `#web` `#nosql-injection` `#api-security` |
| 17 | [Root-Me — LDAP Filter Injection & RFC 4515 Escaping Controls](/posts/rootme-ldap-filter-injection-and-escaping/) | Intermediate | `#rootme` `#web` `#auth-bypass` `#api-security` |
| 18 | [Root-Me — XPath Injection Analysis & Safe XML Query Patterns](/posts/rootme-xpath-query-safety-and-parameterization/) | Intermediate | `#rootme` `#web` `#xxe` `#auth-bypass` |
| 19 | [Root-Me — XML External Entity (XXE) & Parser Disabling Checklist](/posts/rootme-xxe-external-entity-parser-hardening/) | Intermediate | `#rootme` `#web` `#xxe` `#api-security` |
| 20 | [Root-Me — JWT Algorithm Pinning & Asymmetric Key Verification](/posts/rootme-jwt-none-algorithm-and-key-confusion/) | Intermediate | `#rootme` `#web` `#jwt` `#auth-bypass` |
| 21 | [Root-Me — Server-Side Template Injection in Jinja2 & Twig](/posts/rootme-ssti-jinja2-and-twig-sandboxing/) | Advanced | `#rootme` `#web` `#ssti` `#python-flask` |
| 22 | [Root-Me — CRLF Header Injection & Strict Newline Rejection](/posts/rootme-crlf-response-splitting-and-header-hygiene/) | Intermediate | `#rootme` `#web` `#http` `#xss` |
| 23 | [Root-Me — GraphQL Introspection, Query Depth & Field Authorization](/posts/rootme-graphql-introspection-and-authz-auditing/) | Intermediate | `#rootme` `#web` `#graphql` `#api-security` |
| 24 | [Root-Me — SSRF Prevention, DNS Rebinding & Egress Allowlists](/posts/rootme-ssrf-internal-metadata-and-egress-controls/) | Advanced | `#rootme` `#web` `#ssrf` `#networking` |
| 25 | [Root-Me — CSRF Mitigations: SameSite Cookies & Anti-CSRF Tokens](/posts/rootme-csrf-samesite-and-origin-verification/) | Beginner | `#rootme` `#web` `#csrf` `#cookies-sessions` |
| 26 | [Root-Me — DOM XSS Sources/Sinks & Trusted Types Enforcement](/posts/rootme-dom-xss-and-trusted-types-defense/) | Intermediate | `#rootme` `#web` `#xss` `#http` |
| 27 | [Root-Me — CORS Origin Validation & Credential Exposure Prevention](/posts/rootme-cors-origin-reflection-and-credentials/) | Intermediate | `#rootme` `#web` `#http` `#api-security` |

## Pwn (4)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [Root-Me — ELF x86 Stack Frame Layout & Compiler Protections](/posts/rootme-elf-x86-stack-buffer-overflow-basics/) | Beginner | `#rootme` `#pwn` `#buffer-overflow` `#mitigations` |
| 2 | [Root-Me — ELF x86 Format String Bugs & Fortify Source Checks](/posts/rootme-elf-x86-format-string-defensive-review/) | Intermediate | `#rootme` `#pwn` `#format-string` `#mitigations` |
| 3 | [Root-Me — ELF BSS & Heap Boundary Validation Patterns](/posts/rootme-elf-x86-bss-and-heap-metadata-safety/) | Intermediate | `#rootme` `#pwn` `#heap` `#memory-corruption` |
| 4 | [Root-Me — ELF x64 Control-Flow Integrity & ROP Mitigations](/posts/rootme-elf-x64-rop-and-cet-cfi-mitigations/) | Advanced | `#rootme` `#pwn` `#rop` `#x86-64` |

## Linux (3)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [Root-Me — App-Script: PATH Hijacking & Safe Wrapper Binaries](/posts/rootme-app-script-bash-path-and-suid-safety/) | Beginner | `#rootme` `#linux` `#suid` `#priv-esc` |
| 2 | [Root-Me — App-Script: Python input/eval & Safe Literal Parsing](/posts/rootme-app-script-python-pickle-and-eval-risks/) | Beginner | `#rootme` `#linux` `#serialization` `#automation` |
| 3 | [Root-Me — App-Script: Cron Wildcard & Sudoers Principle of Least Privilege](/posts/rootme-app-script-sudo-wildcards-and-cron-audit/) | Intermediate | `#rootme` `#linux` `#cron` `#priv-esc` |

## Reverse Engineering (4)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [Root-Me — Cracking: ELF Symbol Triage with readelf, nm & objdump](/posts/rootme-cracking-elf-basic-strings-and-symbols/) | Beginner | `#rootme` `#reverse-engineering` `#elf-internals` `#gdb` |
| 2 | [Root-Me — Cracking: .NET Assembly Inspection & Metadata Review](/posts/rootme-cracking-pe-dotnet-and-ilspy-analysis/) | Beginner | `#rootme` `#reverse-engineering` `#ghidra` `#ctf` |
| 3 | [Root-Me — Cracking: Understanding ptrace Anti-Debug Checks in ELF](/posts/rootme-cracking-elf-anti-debug-ptrace-review/) | Intermediate | `#rootme` `#reverse-engineering` `#anti-debugging` `#gdb` |
| 4 | [Root-Me — Cracking: Android APK Decompilation & Manifest Auditing](/posts/rootme-cracking-apk-manifest-and-jadx-triage/) | Intermediate | `#rootme` `#reverse-engineering` `#mobile-security` `#ghidra` |

## Crypto (4)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [Root-Me — Cryptanalysis: Identifying Multi-Layer Encoding Pipelines](/posts/rootme-crypto-uuencode-base-and-encoding-chains/) | Beginner | `#rootme` `#crypto` `#encoding` `#classical-cipher` |
| 2 | [Root-Me — Cryptanalysis: Index of Coincidence & Polyalphabetic Ciphers](/posts/rootme-crypto-vigenere-kasiski-and-ic-math/) | Beginner | `#rootme` `#crypto` `#classical-cipher` `#frequency-analysis` |
| 3 | [Root-Me — Cryptanalysis: Hamming Distance & Repeating-Key XOR](/posts/rootme-crypto-repeating-key-xor-hamming-analysis/) | Intermediate | `#rootme` `#crypto` `#xor` `#frequency-analysis` |
| 4 | [Root-Me — Cryptanalysis: Small Public/Private Exponent RSA Pitfalls](/posts/rootme-crypto-rsa-small-exponent-and-wiener/) | Intermediate | `#rootme` `#crypto` `#rsa` `#modular-arithmetic` |

## Forensics (3)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [Root-Me — Network Forensics: Cleartext Protocol Triage in PCAPs](/posts/rootme-forensic-pcap-ftp-http-credential-triage/) | Beginner | `#rootme` `#forensics` `#wireshark` `#networking` |
| 2 | [Root-Me — Forensic Triage: Disk Carving, Inodes & Sleuth Kit Basics](/posts/rootme-forensic-deleted-file-recovery-and-carving/) | Intermediate | `#rootme` `#forensics` `#disk-memory` `#linux` |
| 3 | [Root-Me — Forensic Triage: RAM Process Trees & Command-Line Artifacts](/posts/rootme-forensic-memory-dump-process-and-cmd-audit/) | Intermediate | `#rootme` `#forensics` `#volatility` `#threat-hunting` |

---

## Thanks for reading!

Bookmark this index and check off challenges with **✓ Solved** as you work through the track — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
