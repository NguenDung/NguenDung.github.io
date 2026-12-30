---
title: "pwn.college — Memory Errors, Stack Layouts & Compiler Canaries"
description: "Understanding C stack frame geometry, off-by-one and unbounded copy bugs, and how stack canaries, FORTIFY_SOURCE, and AddressSanitizer catch memory corruption."
pubDate: "2024-05-12"
slug: "pwncollege-memory-safety-and-stack-canaries"
category: "Pwn"
series: "pwncollege"
seriesOrder: 5
difficulty: "Intermediate"
tags: ["pwncollege", "pwn", "buffer-overflow", "memory-corruption", "mitigations", "sql-injection", "heap"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **pwn.college — Memory Errors, Stack Layouts & Compiler Canaries**, focusing on **Stack frame layout, bounds checking, and -fstack-protector-strong** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. Core Concept & Architecture

Understanding C stack frame geometry, off-by-one and unbounded copy bugs, and how stack canaries, FORTIFY_SOURCE, and AddressSanitizer catch memory corruption.

### Why This Matters in Practice
Unbounded C string/buffer APIs (gets, strcpy, unbounded scanf) overwrite adjacent local variables and saved frame metadata.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Stack frame layout, bounds checking, and -fstack-protector-strong |
| **Difficulty** | Intermediate |
| **Key Tags** | `#pwncollege` · `#pwn` · `#buffer-overflow` · `#memory-corruption` · `#mitigations` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```c
// Compile with hardened flags and test with AddressSanitizer in CI
// gcc -O2 -fstack-protector-strong -D_FORTIFY_SOURCE=2 -fPIE -pie -Wl,-z,relro,-z,now app.c
#include <stdio.h>
void read_name(char *buf, size_t cap) {
    if (fgets(buf, (int)cap, stdin) == NULL) buf[0] = '\0';
}
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Replace unbounded C copy calls with length-checked APIs and explicit NUL termination.
- **Check:** Enable -fstack-protector-strong, PIE, Full RELRO, and AddressSanitizer in test builds.
- **Check:** Check signed-to-unsigned integer conversions before calling malloc or memcpy.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
