---
title: "CTF Field Labs — Complete Tooling & Forensics Index"
description: "Complete index of 15 practical CTF field labs and cheat sheets covering Wireshark, stego triage, Sleuth Kit, Volatility 3, ELF/x86-64, GDB/pwndbg, Ghidra, Pwntools, JWTs, Git forensics, and crypto audits."
pubDate: "2026-07-28"
slug: "ctf-labs-complete-index"
category: "Linux"
series: "ctf-labs"
seriesOrder: -1
isSeriesIndex: true
difficulty: "Intermediate"
tags: ["ctf-labs", "ctf", "forensics", "reverse-engineering", "crypto", "linux"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

# CTF Field Labs — Complete Tooling & Forensics Index

Halloo **SuiiKawaii** dessu!! This is my personal **CTF Field Labs** reference deck — 15 battle-tested command sheets and analytical workflows I pull up during live CTFs and security reviews!! 🗣️🔥🔥

![Suisei Field Labs](/assets/images/automation/sui.gif)

## What's Inside (15 Practical Field Labs)

- 🧪 **Wireshark & tshark Display Filters Cheat Sheet**
  [Read post →](/posts/ctf-lab-wireshark-display-filters/) — Practical network forensics field guide: high-signal Wireshark & tshark filters for HTTP, DNS, TLS SNI, TCP stream reconstruction, and object carving.
- 🧪 **Image & Audio Steganography Triage Checklist**
  [Read post →](/posts/ctf-lab-steganography-triage-workflow/) — Structured forensics checklist for CTF stego challenges: mapping file, exiftool, strings, binwalk, zsteg, steghide, and spectrogram checks by file type.
- 🧪 **Disk Image Analysis with The Sleuth Kit**
  [Read post →](/posts/ctf-lab-sleuthkit-disk-forensics/) — Read-only Linux disk forensics field guide: partitioning with mmls, filesystem listing with fls, inode extraction with icat, and timeline generation with mactime.
- 🧪 **Memory Dump Forensics with Volatility 3**
  [Read post →](/posts/ctf-lab-volatility3-memory-forensics/) — Hands-on Volatility 3 memory analysis reference: inspecting OS info, process trees, command lines, network sockets, and dumping process memory in CTFs.
- 🧪 **ELF Internals, Sections, PLT & GOT Explained**
  [Read post →](/posts/ctf-lab-elf-headers-and-dynamic-linking/) — Binary analysis reference explaining ELF headers, segments vs sections, lazy dynamic linking through PLT/GOT, and checksec mitigations.
- 🧪 **x86-64 Calling Convention & Stack Frame Anatomy**
  [Read post →](/posts/ctf-lab-x86-64-calling-convention-and-stack/) — Clear reference for System V AMD64 ABI registers (RDI, RSI, RDX, RCX, R8, R9), prologue/epilogue stack frames, and 16-byte RSP alignment.
- 🧪 **GDB & pwndbg Essential Commands Reference**
  [Read post →](/posts/ctf-lab-gdb-pwndbg-quickstart/) — High-speed dynamic debugging cheat sheet for GDB and pwndbg: breakpoints, memory inspection, cyclic patterns, vmmap, and heap visualization.
- 🧪 **Ghidra Static Analysis & Decompiler Workflow**
  [Read post →](/posts/ctf-lab-ghidra-static-analysis-workflow/) — Practical reverse engineering workflow in Ghidra: renaming variables, retyping structs, tracing cross-references (XREFs), and fixing decompiled arrays.
- 🧪 **Python Pwntools & Socket Automation Patterns**
  [Read post →](/posts/ctf-lab-pwntools-automation-patterns/) — Reusable Python pwntools templates for CTF remote challenges: packing 32/64-bit integers, clean recvuntil parsing, and local vs remote toggling.
- 🧪 **HTTP Reconnaissance & curl Power Flags**
  [Read post →](/posts/ctf-lab-http-headers-and-curl-recon/) — Web AppSec field guide to curl power options: inspecting headers, cookies, redirects, custom HTTP verbs, JSON requests, and response timing.
- 🧪 **JSON Web Token (JWT) Structure & Auditing Notes**
  [Read post →](/posts/ctf-lab-jwt-anatomy-and-auditing/) — AppSec guide explaining JWT header/payload/signature Base64URL anatomy, decoding tokens safely in Python, and common verification pitfalls to check.
- 🧪 **Blue Team Log Triage with grep, awk, sort & jq**
  [Read post →](/posts/ctf-lab-blue-team-log-analysis-awk-jq/) — Defensive log analysis field guide: slicing Apache/Nginx access logs and JSON cloud logs with grep, awk, uniq -c, and jq to spot anomalies rapidly.
- 🧪 **Complete Git Forensics & Secret Recovery Guide**
  [Read post →](/posts/ctf-lab-git-repository-forensics/) — Comprehensive Git forensics reference covering commits, branches, tags, stashes, reflogs, and dangling blob objects inside .git/objects.
- 🧪 **RSA Weakness & Parameter Audit Checklist**
  [Read post →](/posts/ctf-lab-rsa-audit-checklist/) — Quick decision tree for auditing textbook RSA parameters (N, e, c) in CTF crypto challenges: small e, shared prime gcd, Fermat close primes, and Wiener.
- 🧪 **Comparing AES Modes: ECB, CBC, CTR & GCM**
  [Read post →](/posts/ctf-lab-aes-aead-modes-compared/) — Practical cryptography field comparison of AES block & stream modes: nonce reuse risks, padding errors, and why AEAD (AES-GCM / ChaCha20-Poly1305) is the modern standard.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
