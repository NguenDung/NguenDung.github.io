---
title: "pwnable.kr — lotto: Set-Membership Logic Bugs in Nested C Loops"
description: "Auditing comparison invariants when checking unique byte sequences — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-07-05"
slug: "pwnable-lotto-nested-loop-comparison-logic"
category: "Pwn"
series: "pwnable"
seriesOrder: 5
difficulty: "Beginner"
tags: ["pwnable", "pwn", "prng-hashing", "elf-internals"]
officialUrl: "https://pwnable.kr/"
featured: false
comments: true
readingTime: 5
---

Konmachi! **SuiiKawaii** here — today we are auditing **pwnable.kr — lotto**, one of the cleanest examples of a pure business-logic bug in C. There is no buffer overflow, no format string, and no heap corruption here: the binary compiles cleanly, reads `/dev/urandom` properly, and still fails its security invariant because of a broken nested loop!

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Challenge Context: How `lotto` Draws & Checks Numbers

In `lotto.c`, the program reads 6 random bytes from `/dev/urandom` and maps each byte into the range `1..45` via `(lotto[i] % 45) + 1`. It asks the user to submit 6 bytes (`submit[0..5]`), and if all 6 numbers match (`match == 6`), it unlocks the flag.

Normally, guessing 6 random numbers from `1..45` (even with replacement, $45^6 \approx 8.3 \times 10^9$ combinations) should be computationally infeasible over an interactive menu. Yet players consistently solve the challenge in just a handful of tries. Why?

---

## Root Cause: Missing Uniqueness in a Nested Loop

Look closely at the verification logic used to count matching numbers:

```c
/* Vulnerable comparison invariant in lotto.c */
int match = 0;
for (int i = 0; i < 6; i++) {
    for (int j = 0; j < 6; j++) {
        if (lotto[i] == submit[j]) {
            match++;
        }
    }
}
if (match == 6) {
    /* Grants privileged flag access */
}
```

At a glance, the programmer wanted to check whether the user's 6 numbers matched the lottery's 6 numbers regardless of order (set equality). However, two critical invariants were never enforced:

1. **Duplicate elements in `submit[]` are never rejected.**
2. **Matched elements in `submit[]` (and `lotto[]`) are never marked as consumed.**

Suppose the secret `lotto` array happens to contain `[7, 12, 19, 24, 33, 41]`—just *one* instance of the byte `7` (`0x07`). If the user submits six identical bytes `[7, 7, 7, 7, 7, 7]`:
- For `i = 0` (`lotto[0] == 7`), the inner loop compares `7` against `submit[0]`, `submit[1]`, ..., `submit[5]` and increments `match` **six times**!
- As long as `lotto` contains the chosen byte *at least once* (and no other byte in `lotto` collides to push `match > 6`), `match` equals `6`.

Instead of $1 / 45^6$ odds, the probability that a single fixed value in `1..45` appears *at least once* in 6 independent draws is:

$$P(\text{at least one match}) = 1 - \left(\frac{44}{45}\right)^6 \approx 12.6\%$$

That turns an impossible 1-in-8-billion lottery into roughly a **1-in-8** event!

---

## Lab Verification: Testing the Invariant in Python

Note also how `lotto` maps bytes: `(unsigned char)raw % 45 + 1` produces values `1..45`, while the user input `submit` is read as raw bytes from `stdin` without modulo reduction. Submitting six identical printable ASCII bytes whose byte value falls in `1..45`—for example, `b"!!!!!!"` (`0x21 == 33`, which lies squarely inside `1..45`)—lets you test this logic bug deterministically in a local lab replica:

```python
#!/usr/bin/env python3
"""Verify the nested-loop set-membership bug against a local lab compile."""
import subprocess

# Byte 0x21 ('!') == 33, which lies inside 1..45 and is valid printable ASCII
guess = b"!!!!!!"

for attempt in range(1, 30):
    proc = subprocess.run(
        ["./lotto_lab"],
        input=b"1\n" + guess + b"\n3\n",
        capture_output=True,
        timeout=2,
    )
    if b"MATCH_WIN" in proc.stdout:
        print(f"Invariant bypassed on attempt {attempt} with uniform input {guess!r}")
        break
```

Notice why `b"!!!!!!"` works so cleanly: `0x21` (`33`) is a valid byte in `1..45`, avoids whitespace/newlines (`\n`, `\r`) that break line-buffered input, and if `33` appears **once** in `lotto`, `match` hits `6` (`1 * 6 = 6`). If `33` appears twice, `match` becomes `12` (`2 * 6 != 6`), which simply fails and retries on the next round.

---

## Fixing the Logic Bug: Proper Multiset / Bijection Matching

To verify that two unordered arrays of length `N` represent the same multiset, you must enforce a **1-to-1 pairing** (or compare sorted arrays / frequency histograms). Here is the clean C implementation using a `used[]` tracking array plus uniqueness validation if distinct lottery numbers are required:

```c
#include <stdbool.h>
#include <stddef.h>

bool verify_lotto_multiset(const unsigned char lotto[6], const unsigned char submit[6]) {
    bool used[6] = {false};
    size_t match = 0;

    for (size_t i = 0; i < 6; i++) {
        /* Reject out-of-range user submissions up front */
        if (submit[i] < 1 || submit[i] > 45) {
            return false;
        }
        for (size_t j = 0; j < 6; j++) {
            if (!used[j] && lotto[i] == submit[j]) {
                used[j] = true; /* Consume matched element once */
                match++;
                break;          /* Move to next lotto[i] immediately */
            }
        }
    }
    return match == 6;
}
```

If the game rules also require 6 *distinct* numbers (like a real lottery), enforce uniqueness in both `draw_lotto()` and `verify_lotto_multiset()` with a `bool seen[46] = {false}` bitmap—which makes `verify` an $O(N)$ set intersection check with zero nested loops.

---

## Key Takeaways for Code Audits

- **Audit loop invariants, not just memory bounds:** Memory-safe code can still collapse completely if equality checks count one-to-many instead of one-to-one.
- **Validate input domain & uniqueness:** Never assume callers send distinct elements or values within the same range as internally generated tokens.
- **Write property-based unit tests:** Assert that uniform inputs like `[x, x, x, x, x, x]` *always* fail when distinctness is required, and always test `match >= N` edge cases rather than exact `match == N`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
