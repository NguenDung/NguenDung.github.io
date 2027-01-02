---
title: "pwn.college — Memory Errors: Signedness Bugs, Integer Wrap & OOB Reads"
description: "How signed-to-unsigned conversions (`int` → `size_t`) bypass length checks and how compiler sanitizers catch them before release."
pubDate: "2023-01-09"
slug: "pwncollege-memory-errors-integer-overflow-and-oob"
category: "Pwn"
series: "pwncollege"
seriesOrder: 8
difficulty: "Intermediate"
tags: ["pwncollege","pwn","memory-corruption","buffer-overflow","mitigations"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ The `Memory Errors` module on **pwn.college** does a fantastic job of showing that memory corruption rarely starts with an obvious `gets()` call. More often, it begins with a subtle integer type mismatch where a boundary check looks completely reasonable on paper yet collapses as soon as the compiler promotes a signed variable to `size_t`.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## Why C Type Promotions Break Length Checks

In C, standard library functions such as `read()`, `memcpy()`, and `malloc()` take `size_t` (an unsigned 64-bit integer on `x86_64`) for byte counts. Application code, however, frequently stores user-controlled lengths or element counts in a signed `int`—either out of habit or because helper functions return `-1` on error.

When an `if (len < MAX_BUF)` check evaluates a signed `int`, any negative integer such as `-16` passes the comparison cleanly because `-16 < 256` is true. Moments later, passing that same `len` to `memcpy(dst, src, len)` triggers an implicit **signed-to-unsigned conversion**. Under two's complement arithmetic, `(size_t)-16` becomes `0xfffffffffffffff0`—nearly 16 exabytes—turning an innocent bounds check into a catastrophic overflow or out-of-bounds read.

---

## Anatomy of a Signedness & Integer Wrap Bug

Consider a pattern modeled directly after binary parsing challenges in the pwn.college Memory Errors dojo: a parser accepts a signed record count and a signed payload length, validates upper bounds only, and allocates a heap buffer using multiplication.

```c
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#define MAX_LEN 512

typedef struct {
    uint32_t id;
    char tag[12];
} record_t; // 16 bytes

int parse_packet(int fd, int count, int payload_len) {
    char stack_buf[MAX_LEN];

    // Bug 1: Negative payload_len bypasses upper-bound check
    if (payload_len > MAX_LEN) {
        return -1;
    }

    // Bug 2: Signed multiplication can wrap on 32-bit int (e.g., 0x10000001 * 16)
    int alloc_bytes = count * (int)sizeof(record_t);
    record_t *table = malloc((size_t)alloc_bytes);
    if (!table) return -1;

    // Signed-to-unsigned promotion happens inside read()!
    ssize_t n = read(fd, stack_buf, (size_t)payload_len);
    if (n <= 0) {
        free(table);
        return -1;
    }

    free(table);
    return 0;
}
```

Two distinct flaws appear in fewer than twenty lines:

1. **Missing lower bound on signed `payload_len`**: Passing `-1` satisfies `payload_len <= MAX_LEN`, then converts to `SIZE_MAX` inside `read()`.
2. **32-bit multiplication wrap in `alloc_bytes`**: If `count` is `0x10000001` (`268435457`), multiplying by `16` wraps `alloc_bytes` in 32-bit signed arithmetic to `16` bytes (`0x100000010` truncated to `0x10`), allocating a tiny buffer while later loops still iterate `count` times.

---

## Tracing the Arithmetic Mismatch Under Sanitizers

In a local audit environment, you do not need to guess whether an expression wraps or steps past a buffer. Compiling test harnesses with **AddressSanitizer (ASan)** and **UndefinedBehaviorSanitizer (UBSan)** surfaces signed overflows and out-of-bounds memory accesses immediately.

```bash
gcc -g -O1 -Wall -Wextra -Wsign-compare -Wconversion \
    -fsanitize=address,undefined -fno-omit-frame-pointer \
    packet_parser.c -o packet_parser_san
```

Feeding a boundary test case with `count = 0x10000001` and an out-of-bounds index triggers deterministic diagnostics before any downstream corruption propagates:

```text
packet_parser.c:21:29: runtime error: signed integer overflow: 268435457 * 16 cannot be represented in type 'int'
=================================================================
==18421==ERROR: AddressSanitizer: heap-buffer-overflow on address 0x602000000020 at pc 0x55d8f4a21419
READ of size 16 at 0x602000000020 thread T0
    #0 0x55d8f4a21418 in dump_record packet_parser.c:38
    #1 0x55d8f4a21590 in main packet_parser.c:54
0x602000000020 is located 0 bytes after 16-byte region [0x602000000010,0x602000000020)
```

Notice how `-Wsign-compare` and `-Wconversion` also flag implicit narrowing or signed/unsigned comparisons at compile time, catching bugs before the binary even runs.

---

## Out-of-Bounds Reads via Unchecked Array Indexing

Integer issues are equally dangerous when indexing into lookup tables or `send()`/`write()` buffers. If an array has `16` entries and an index comes from user input as a signed `int idx`, checking `if (idx >= 16)` alone permits `idx = -3`. That negative offset walks backward from the array base pointer—frequently leaking adjacent stack variables, heap metadata, or saved canary/PIE pointers without crashing the process.

Always validate indices using unsigned types (`size_t`) or explicit `idx < 0 || idx >= TABLE_LEN` guards so negative values cannot slip under the upper bound.

---

## Hardening C Buffers with Checked Arithmetic

Replacing ad-hoc `int` math with `size_t` and compiler-checked overflow intrinsics eliminates both signedness bypasses and size calculation wraps:

```c
#include <errno.h>
#include <limits.h>
#include <stddef.h>
#include <stdlib.h>

#define MAX_LEN 512U
#define MAX_RECORDS 4096U

int safe_parse_packet(int fd, size_t count, size_t payload_len) {
    char stack_buf[MAX_LEN];
    size_t alloc_bytes = 0;

    if (payload_len == 0 || payload_len > sizeof(stack_buf)) {
        return -EINVAL;
    }

    if (count == 0 || count > MAX_RECORDS ||
        __builtin_mul_overflow(count, sizeof(record_t), &alloc_bytes)) {
        return -EOVERFLOW;
    }

    record_t *table = calloc(count, sizeof(record_t));
    if (!table) {
        return -ENOMEM;
    }

    ssize_t n = read(fd, stack_buf, payload_len);
    if (n <= 0) {
        free(table);
        return -EIO;
    }

    free(table);
    return 0;
}
```

### Key Defensive Takeaways
- **Standardize sizes on `size_t`:** Reserve `ssize_t` strictly for I/O return values like `read()` where `-1` signals an error.
- **Guard both ends or go unsigned:** Every signed bounds check needs `val >= 0 && val <= MAX`; switching the parameter to `size_t` removes negative states altogether.
- **Use `__builtin_mul_overflow` / `calloc`:** Checked arithmetic and `calloc(count, size)` reject multiplication wrap-arounds before touching the allocator.
- **Enforce compiler & sanitizer gates in CI:** `-Werror=sign-compare -Werror=conversion` paired with `-fsanitize=address,undefined` catches regressions automatically.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/utumno/sui.gif)
