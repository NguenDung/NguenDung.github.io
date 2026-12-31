---
title: "pwn.college — Memory Errors: Off-by-One Loop Bounds & Null-Byte Hygiene"
description: "Catching <= vs < indexing errors with AddressSanitizer and UBSan in CI — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-07-21"
slug: "pwncollege-memory-errors-off-by-one-frame-bugs"
category: "Pwn"
series: "pwncollege"
seriesOrder: 13
difficulty: "Intermediate"
tags: ["pwncollege", "pwn", "buffer-overflow", "mitigations"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In **pwn.college**, the Memory Errors module shows how devastating a single miscounted byte can be. Today we're dissecting off-by-one loop bounds (`<=` vs `<`), missing null terminators in C strings, how one stray `\x00` can corrupt a saved frame pointer (`RBP`), and how to catch these bugs automatically with AddressSanitizer and UBSan in CI.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Anatomy of an Off-by-One Boundary Bug

Off-by-one errors happen whenever a developer confuses **element count** with **last valid index**, or forgets that a C string needs space for its trailing `'\0'` byte. Look at this classic vulnerable pattern:

```c
#include <stdio.h>
#include <stdint.h>
#include <unistd.h>

#define BUF_SIZE 64

void process_line_buggy(void) {
    char buf[BUF_SIZE];
    ssize_t n = read(STDIN_FILENO, buf, BUF_SIZE);
    if (n <= 0) return;

    // BUG 1: When n == 64, buf[64] writes 1 byte PAST the end of buf!
    buf[n] = '\0';

    // BUG 2: <= instead of < loops 65 iterations (indices 0..64)
    for (size_t i = 0; i <= BUF_SIZE; i++) {
        if (buf[i] == '\n') {
            buf[i] = '\0';
            break;
        }
    }
    puts(buf);
}
```

Both mistakes look tiny during code review, yet when `n == 64`, `buf[n] = '\0'` writes a null byte directly into adjacent stack memory (`buf[64]`). Even if the `read()` stops at `63` bytes, the `<= BUF_SIZE` loop reads out-of-bounds at index `64`, triggering undefined behavior or overwriting the byte right past the buffer if it modifies `buf[i]`.

---

## How One Overwritten Byte Corrupts Saved RBP

When a binary is compiled without a stack canary (or when a buffer sits directly adjacent to the saved base pointer without padding), that single extra `\x00` byte lands on the **least significant byte (LSB) of saved `RBP`** (remember x86-64 is little-endian):

```text
High addresses
+----------------------------------+
| Saved RIP (caller return addr)   |  [rbp + 8]
+----------------------------------+
| Saved RBP: 0x00007fffffffe140    |  [rbp]     <-- LSB overwritten with 0x00!
| becomes -> 0x00007fffffffe100    |                (shifts frame down 0x40 bytes)
+----------------------------------+
| char buf[64]  (0x40 bytes)       |  [rbp - 0x40] .. [rbp - 1]
+----------------------------------+
Low addresses
```

Why does shifting `RBP` matter if `RIP` wasn't touched? Because when the current function returns (`leave; ret`), `RBP` becomes `0x00007fffffffe100` — pointing **inside `buf`**! When the *caller* then executes its own `leave; ret`, `mov rsp, rbp` pivots the stack pointer directly into attacker-controlled bytes inside `buf`, hijacking the caller's `ret`. That technique is classic **one-byte frame-pointer poisoning** (off-by-one RBP overwrite).

---

## Null-Byte Termination Traps in C Strings

Two standard C idioms quietly introduce off-by-one and un-terminated string bugs:

1. **`read()` / `recv()` do not append `'\0'`:** Calling `strlen(buf)` or `printf("%s", buf)` after reading `64` raw bytes into a `64`-byte array walks straight past `buf` until it happens to hit a zero byte on the stack, leaking adjacent pointers or canaries.
2. **`strncpy(dst, src, sizeof(dst))` omits `'\0'` when `strlen(src) >= sizeof(dst)`:** Leaving `dst` un-terminated turns subsequent `strcat` or `strlen` calls into out-of-bounds reads/writes.

---

## Catching Off-by-One Bugs Early with ASan & UBSan

Instead of waiting for a crash in production, compile test suites and fuzz harnesses with **AddressSanitizer (ASan)** and **UndefinedBehaviorSanitizer (UBSan)**. ASan surrounds stack variables with poisoned redzones so even a 1-byte write past `buf[63]` aborts immediately with an exact source line:

```bash
# Build with ASan + UBSan and frame pointers for readable stack traces
gcc -g -O1 -Wall -Wextra -Werror \
    -fsanitize=address,undefined -fno-omit-frame-pointer \
    off_by_one_demo.c -o off_by_one_demo

# Feed exactly 64 bytes to trigger buf[64] = '\0'
python3 -c 'import sys; sys.stdout.buffer.write(b"A" * 64)' | ./off_by_one_demo
```

ASan catches the 1-byte overflow instantly:

```text
==14829==ERROR: AddressSanitizer: stack-buffer-overflow on address 0x7ffc9b201070 at pc 0x55a1c4b212c8
WRITE of size 1 at 0x7ffc9b201070 thread T0
    #0 0x55a1c4b212c7 in process_line_buggy off_by_one_demo.c:13
Address 0x7ffc9b201070 is located in stack of thread T0 at offset 96 in frame
    #0 0x55a1c4b211f5 in process_line_buggy off_by_one_demo.c:8
  This frame has 1 object(s):
    [32, 96) 'buf' (line 9) <== Memory access at offset 96 overflows this variable
```

---

## Defensive Loop & String Hygiene

Fix both indexing and termination at the API boundary by reserving 1 byte for `'\0'` before reading, using strict `<` bounds, and checking `snprintf` return values:

```c
#include <stddef.h>
#include <stdio.h>
#include <unistd.h>

#define BUF_SIZE 64

int read_clean_line(int fd, char *buf, size_t cap) {
    if (!buf || cap < 2) return -1;

    // Reserve 1 byte strictly for the null terminator
    ssize_t n = read(fd, buf, cap - 1);
    if (n <= 0) {
        buf[0] = '\0';
        return -1;
    }

    size_t len = (size_t)n;
    buf[len] = '\0';

    // Strict < bound against actual byte count len (< cap)
    for (size_t i = 0; i < len; i++) {
        if (buf[i] == '\n') {
            buf[i] = '\0';
            break;
        }
    }
    return 0;
}
```

### CI & Code-Review Checklist
- **Reserve space upfront:** Always pass `cap - 1` to `read()`/`fgets()`-style wrappers when reading NUL-terminated text.
- **Standardize on strict `<`:** Treat `<=` against any array size or buffer length in a `for` loop as an immediate red flag during review.
- **Gate merges on sanitizers:** Run unit tests and LibFuzzer targets under `-fsanitize=address,undefined` alongside `-fstack-protector-strong` and `-D_FORTIFY_SOURCE=3` in release builds.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
