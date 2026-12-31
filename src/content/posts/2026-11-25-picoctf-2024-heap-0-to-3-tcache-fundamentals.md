---
title: "picoCTF 2024 — Heap 0 → 3: Chunk Layout, Overflow & Use-After-Free"
description: "Walking through glibc malloc chunk adjacency, heap buffer overflows, and dangling-pointer UAF bugs across the picoCTF 2024 Heap series."
pubDate: "2026-11-25"
slug: "picoctf-2024-heap-0-to-3-tcache-fundamentals"
category: "Pwn"
series: "picoctf"
seriesOrder: 92
difficulty: "Intermediate"
tags: ["picoctf","pwn","heap","memory-corruption","gdb"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2024 — Heap 0 → 3: Chunk Layout, Overflow & Use-After-Free**, focusing on **Glibc heap chunk headers, adjacent object overwrites, and dangling pointer UAF mechanics** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Overview & Security Context

Walking through glibc malloc chunk adjacency, heap buffer overflows, and dangling-pointer UAF bugs across the picoCTF 2024 Heap series.

### Root Cause & Core Principle
Unbounded `scanf("%s")` writes into heap buffers and failing to NULL pointers after `free()` let attackers corrupt neighboring heap structs or reallocate freed slots.

| Field | Detail |
|---|---|
| **Core Focus** | Glibc heap chunk headers, adjacent object overwrites, and dangling pointer UAF mechanics |
| **Difficulty** | Intermediate |
| **Category** | Pwn |
| **Tags** | `#picoctf` · `#pwn` · `#heap` · `#memory-corruption` · `#gdb` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```c
// Safe bounded read + immediate pointer nullification after free()
fgets(buf, buf_size, stdin);
free(obj);
obj = NULL; // Eliminates classic Use-After-Free dangling pointer
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Always bound heap reads to the allocated chunk size (`fgets`, `fread`, `snprintf`).
- **Action:** Set freed pointers to `NULL` immediately and run AddressSanitizer (`-fsanitize=address`) in CI.
- **Action:** Enable modern glibc hardened malloc / safe-linking and compiler bounds checks.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
