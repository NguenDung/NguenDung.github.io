---
title: "pwn.college — Memory Errors, Stack Layouts & Compiler Canaries"
description: "Understanding C stack frame geometry, off-by-one and unbounded copy bugs, and how stack canaries, FORTIFY_SOURCE, and AddressSanitizer catch memory corruption."
pubDate: "2024-07-15"
slug: "pwncollege-memory-safety-and-stack-canaries"
category: "Pwn"
series: "pwncollege"
seriesOrder: 3
difficulty: "Intermediate"
tags: ["pwncollege", "pwn", "buffer-overflow", "memory-corruption", "mitigations", "sql-injection", "heap"]
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! ✨ Once you start working through **pwn.college** memory corruption modules, C stops looking like abstract high-level syntax and starts looking like raw bytes laid out on a stack. Today we'll map x86-64 stack frame geometry, pinpoint why unbounded copies and off-by-one bugs corrupt control metadata, and examine how compiler stack canaries and sanitizers catch those mistakes.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

## Stack Frame Geometry on x86-64

Under the System V AMD64 ABI, the call stack grows **downward** (from higher virtual addresses toward lower virtual addresses), while array and buffer writes (`memcpy`, `strcpy`, `read`) advance **upward** toward higher addresses. That directional mismatch is why overflowing a local stack buffer overwrites adjacent data belonging to the current frame and its caller.

A typical stack frame compiled with `-fstack-protector-strong` places data from low to high addresses like this:

```text
Low Addresses (RSP)
  [ char name[64]     ]  <-- writes grow upward (+) toward RBP
  [ int is_admin / pad]  <-- compiler may reorder scalars above/below buffers
  [ 8-byte Canary     ]  <-- random secret loaded from fs:[0x28] (LSB = 0x00)
  [ Saved RBP         ]  <-- caller frame pointer
  [ Saved RIP         ]  <-- return address popped by `ret`
High Addresses (Caller Frame)
```

Notice the ordering detail: modern GCC/Clang attempt to place arrays at higher offsets near the canary and non-array local variables below them when possible, reducing the chance of silently flipping a local boolean flag before touching the canary. Even so, structs containing both a buffer and a pointer remain vulnerable to intra-struct corruption.

## Common Root Causes in C

Classic stack corruption stems from trusting caller-supplied lengths or overlooking NUL-terminator space:

```c
#include <stdio.h>
#include <stdint.h>
#include <string.h>

// BUG 1: Off-by-one writes 65 bytes into a 64-byte buffer (`<=` instead of `<`)
void copy_unsafe_off_by_one(char dst[64], const char *src) {
    for (size_t i = 0; i <= 64 && src[i] != '\0'; i++) {
        dst[i] = src[i];
    }
}

// BUG 2: Signed length bypasses positive upper-bound check before size_t conversion
int read_packet(int fd, char *buf, int max_len, int user_len) {
    if (user_len > max_len) return -1; // Negative user_len passes!
    // When passed to read(..., (size_t)user_len), negative becomes huge unsigned value
    return 0;
}

// SAFE: Explicit unsigned bounds + guaranteed NUL termination
int copy_bounded(char *dst, size_t dst_cap, const char *src) {
    if (!dst || !src || dst_cap == 0) return -1;
    int written = snprintf(dst, dst_cap, "%s", src);
    return (written < 0 || (size_t)written >= dst_cap) ? -1 : 0;
}
```

In a non-canary binary compiled with `-fno-stack-protector`, overflowing `name[64]` by just 16 bytes overwrites `Saved RBP` and `Saved RIP`. An off-by-one single NUL byte (`0x00`) overwriting the least significant byte of `Saved RBP` can even shift the caller's frame pointer into controlled stack memory on function return.

## How Stack Canaries Work at the Instruction Level

When compiled with `-fstack-protector-strong`, the compiler emits an integrity check around functions that allocate stack buffers or take the address of local variables. On Linux/glibc x86-64, the canary value is initialized per thread at process startup inside Thread-Local Storage (`fs:[0x28]`), with its lowest byte intentionally set to `0x00` so `strcpy`-style string reads stop at the canary boundary if leaked.

Inspecting the generated assembly in `gdb` or `objdump -d` shows the prologue insertion and epilogue verification:

```x86asm
; Function prologue: stash canary from TLS above local buffers
sub    rsp, 0x58
mov    rax, QWORD PTR fs:0x28
mov    QWORD PTR [rbp-0x8], rax
xor    eax, eax

; ... function body copies user input into [rbp-0x50] ...

; Function epilogue: verify canary before executing `ret`
mov    rdx, QWORD PTR [rbp-0x8]
sub    rdx, QWORD PTR fs:0x28
je     0x124a <handle_input+0x6a>
call   0x1060 <__stack_chk_fail@plt>
leave
ret
```

If any sequential overflow clobbers `[rbp-0x8]` on its way to `[rbp+0x8]` (`Saved RIP`), `sub rdx, fs:0x28` is non-zero and execution aborts before `ret` ever pops the corrupted return address:

```bash
./canary_demo < <(python3 -c 'print("A" * 80)')
# *** stack smashing detected ***: terminated
# Aborted (core dumped)
```

### Limits of Canaries

Stack canaries are not silver bullets:
- **Information leaks:** If a separate format-string bug or uninitialized stack read prints `[rbp-0x8]` first, an attacker can write the exact canary value back into place during an overflow.
- **Non-sequential writes:** An out-of-bounds array index (`arr[idx] = val`) jumps straight over `[rbp-0x8]` to overwrite `Saved RIP` without modifying the canary.
- **Before-return corruption:** Corrupting a local function pointer or C++ object pointer used *before* the epilogue check bypasses `__stack_chk_fail` entirely.

## Catching Memory Bugs Early with ASan & Hardened Flags

Production binaries should enable full compiler hardening, while CI test suites should run fuzz/unit tests under **AddressSanitizer (ASan)** and **UBSan** so even 1-byte out-of-bounds writes fail loudly during testing rather than waiting for a crash in prod:

```bash
# 1. Inspect mitigations on a compiled ELF
checksec --file=./app_prod
# RELRO: Full RELRO | Canary: Canary found | NX: NX enabled | PIE: PIE enabled

# 2. Build a sanitizer-instrumented test binary and trigger a 1-byte stack overflow
gcc -g -O1 -fsanitize=address,undefined -fno-omit-frame-pointer -o app_asan app.c
./app_asan
# ==4129==ERROR: AddressSanitizer: stack-buffer-overflow on address 0x7ffc91a24340
# WRITE of size 1 at 0x7ffc91a24340 thread T0
#     #0 0x55a1bc0012a4 in copy_unsafe_off_by_one app.c:7
```

## Defensive Hardening Checklist

- **Eliminate unbounded APIs:** Ban `gets`, `strcpy`, `sprintf`, and unbounded `scanf("%s")`; validate signed-to-unsigned conversions before calling `read`, `recv`, or `memcpy`.
- **Compile with `-fstack-protector-strong` & `-D_FORTIFY_SOURCE=3`:** Catch both runtime stack smashing and compile-time/runtime buffer size mismatches in glibc wrappers.
- **Verify ELF properties in CI:** Require `Canary`, `NX`, `PIE`, and `Full RELRO` on every shipped binary, and run fuzz targets under `-fsanitize=address,undefined`.

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
