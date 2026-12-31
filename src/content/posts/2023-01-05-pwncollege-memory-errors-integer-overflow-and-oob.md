---
title: "pwn.college — Memory Errors: Signedness Bugs, Integer Wrap & OOB Reads"
description: "How signed-to-unsigned conversions (`int` → `size_t`) bypass length checks and how compiler sanitizers catch them before release."
pubDate: "2023-01-05"
slug: "pwncollege-memory-errors-integer-overflow-and-oob"
category: "Pwn"
series: "pwncollege"
seriesOrder: 16
difficulty: "Intermediate"
tags: ["pwncollege","pwn","memory-corruption","buffer-overflow","mitigations"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **pwn.college — Memory Errors: Signedness Bugs, Integer Wrap & OOB Reads**, focusing on **Signed integer comparison bugs, size calculation overflows, and UBSan/ASan verification** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Overview & Security Context

How signed-to-unsigned conversions (`int` → `size_t`) bypass length checks and how compiler sanitizers catch them before release.

### Root Cause & Core Principle
Checking `if (len < MAX_BUF)` on a signed `int` passes negative values, which then wrap into huge positive `size_t` counts inside `memcpy` or `read`.

| Field | Detail |
|---|---|
| **Core Focus** | Signed integer comparison bugs, size calculation overflows, and UBSan/ASan verification |
| **Difficulty** | Intermediate |
| **Category** | Pwn |
| **Tags** | `#pwncollege` · `#pwn` · `#memory-corruption` · `#buffer-overflow` · `#mitigations` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```c
// Use unsigned size_t with overflow-checked arithmetic (__builtin_mul_overflow)
size_t total = 0;
if (count == 0 || __builtin_mul_overflow(count, sizeof(item_t), &total) || total > MAX_ALLOC) {
    return -EINVAL;
}
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Use unsigned `size_t` for lengths/indices and checked arithmetic (`__builtin_*_overflow`) before allocations.
- **Action:** Compile tests with `-fsanitize=address,undefined` (ASan + UBSan) in CI.
- **Action:** Treat compiler `-Wsign-compare` and `-Wconversion` warnings as build errors.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
