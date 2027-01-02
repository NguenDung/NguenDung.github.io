---
title: "pwnable.kr — memcpy: SSE movdqa 16-Byte Alignment & ABI Contracts"
description: "Debugging SIGSEGV alignment faults in vectorized assembly routines — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-02-23"
slug: "pwnable-memcpy-sse-16byte-stack-alignment"
category: "Pwn"
series: "pwnable"
seriesOrder: 6
difficulty: "Intermediate"
tags: ["pwnable", "pwn", "x86-64", "elf-internals"]
officialUrl: "https://pwnable.kr/"
featured: false
comments: true
readingTime: 5
---

Konbanwa, **SuiiKawaii** here! 💙✨ Today we are looking at **pwnable.kr — memcpy: SSE movdqa 16-Byte Alignment & ABI Contracts**. Unlike classic stack-overflow challenges, `memcpy` has no buffer overflow to smash—instead, it crashes with `SIGSEGV` inside an optimized SSE copy routine whenever heap allocation sizes violate a 16-byte hardware alignment assumption.

![Suisei Intro](/assets/images/bandit/suipad.gif)

---

## 1. Challenge Behavior & The Unexpected Crash

The `memcpy` binary asks you to pick buffer sizes across ten progressively larger buckets (`8–16`, `16–32`, `32–64`, ..., `4096–8192` bytes) to benchmark `slow_memcpy` (a byte-by-byte loop) against `fast_memcpy` (an SSE-accelerated copy). Small buckets run fine, yet once you enter the `64–128` byte range—or subsequent powers of two—the process abruptly terminates with `Segmentation fault`.

Inspecting the binary reveals why only larger copies fault. `fast_memcpy` falls back to bytewise copying when `len < 64`, and switches to 64-byte vectorized chunks using `movdqa` and `movntps` once `len >= 64`:

```c
// Conceptual structure of fast_memcpy in the 32-bit challenge binary
char *fast_memcpy(char *dest, const char *src, size_t len) {
    size_t i = 0;
    if (len >= 64) {
        i = len / 64;
        len &= 63;
        while (i--) {
            __asm__ __volatile__ (
                "movdqa (%0), %%xmm0\n"
                "movdqa 16(%0), %%xmm1\n"
                "movdqa 32(%0), %%xmm2\n"
                "movdqa 48(%0), %%xmm3\n"
                "movntps %%xmm0, (%1)\n"
                "movntps %%xmm1, 16(%1)\n"
                "movntps %%xmm2, 32(%1)\n"
                "movntps %%xmm3, 48(%1)\n"
                :: "r"(src), "r"(dest) : "memory"
            );
            src += 64;
            dest += 64;
        }
    }
    while (len--) *dest++ = *src++;
    return dest;
}
```

Both `movdqa` (*Move Aligned Double Quadword*) and `movntps` (*Move Non-Temporal Aligned Packed Single-Precision*) enforce a strict hardware contract on x86/x86-64: **the memory operand address must be 16-byte aligned (`addr & 0xF == 0`)**. If either `src` or `dest` ends in `0x8` (only 8-byte aligned), the CPU raises a General Protection Fault (`#GP`), which Linux delivers as `SIGSEGV`.

---

## 2. Reproducing the Alignment Fault in GDB

Running the binary under `gdb` with arbitrary sizes inside each bucket confirms the exact faulting instruction and destination address:

```text
Program received signal SIGSEGV, Segmentation fault.
0x08048829 in fast_memcpy ()
(gdb) x/4i $eip
=> 0x8048829 <fast_memcpy+97>:  movntps XMMWORD PTR [edi], xmm0
   0x804882c <fast_memcpy+100>: movntps XMMWORD PTR [edi+0x10], xmm1
   0x8048830 <fast_memcpy+104>: movntps XMMWORD PTR [edi+0x20], xmm2
   0x8048834 <fast_memcpy+108>: movntps XMMWORD PTR [edi+0x30], xmm3
(gdb) info registers edi esi
edi            0x804c118    134529304
esi            0x804c090    134529168
```

Look closely at the low nibble of `edi`: `0x804c118` (`0x804c118 % 16 == 8`). The address is valid, mapped, and writable heap memory—`edi` did not hit an unmapped page. It faulted solely because `movntps` rejected an 8-byte-aligned pointer!

---

## 3. Why 32-Bit `malloc` Breaks 16-Byte Alignment

Here is the subtle systems lesson at the heart of the challenge: **32-bit glibc `ptmalloc2` only guarantees 8-byte alignment (`2 * sizeof(size_t)`), not 16-byte alignment.**

Each allocated chunk on 32-bit x86 carries a 4-byte `size` metadata header immediately preceding the user pointer (the previous chunk's `prev_size` field is coalesced into the prior chunk's user data when in use). When you request `req` bytes from `malloc(req)`, `ptmalloc2` computes:

`chunk_size = max(16, (req + 4 + 7) & ~7)`

Because `chunk_size` is a multiple of `8` (and not necessarily `16`), adding an odd multiple of `8` bytes (`+8`, `+24`, ...) flips bit 3 (`0x8`) on the *next* allocation's user pointer. Every earlier `dest = malloc(size_k)` shifts the heap alignment parity for subsequent buckets.

You can model the exact heap layout in Python to choose valid sizes inside each bucket that keep `dest % 16 == 0`:

```python
def ptmalloc32_chunk_size(req: int) -> int:
    return max(16, (req + 4 + 7) & ~7)

def find_aligned_schedule() -> list[tuple[int, int, int]]:
    ranges = [(2**i, 2**(i + 1)) for i in range(3, 13)]
    offset, schedule = 0, []
    for lo, hi in ranges:
        for sz in range(lo, hi + 1):
            csize = ptmalloc32_chunk_size(sz)
            if sz < 64 or (offset % 16 == 0 and (offset + csize) % 16 == 0):
                schedule.append((lo, hi, sz))
                offset = (offset + csize) % 16
                break
    return schedule

for lo, hi, sz in find_aligned_schedule():
    print(f"[{lo:4d}, {hi:4d}] -> {sz:4d} (chunk={ptmalloc32_chunk_size(sz)})")
```

Choosing `req` values whose `chunk_size` is a multiple of `16` once aligned (e.g., `req + 4` landing on `16k` rather than `16k + 8`) keeps `dest` 16-byte aligned before `fast_memcpy` executes `movntps`.

---

## 4. ABI Contracts & Safe Vectorized C

Even on 64-bit systems, alignment contracts regularly trip up C/C++ and assembly authors:

1. **System V AMD64 ABI (`x86-64`):** Requires `%rsp` to be 16-byte aligned *before* `call` (so `%rsp % 16 == 8` on function entry). Compilers emit `movaps` to spill XMM registers onto the stack; misaligned stack frames in hand-written assembly or JIT stubs crash inside `glibc` calls like `printf`.
2. **Allocator vs. SIMD width:** 64-bit `malloc` guarantees `16`-byte alignment (`max_align_t`), covering SSE (`movdqa`)—**but not AVX-256 (`vmovdqa`, 32-byte) or AVX-512 (64-byte)**.
3. **Safe SIMD allocation & prefix peeling:** Never assume arbitrary caller pointers are vector-aligned:

```c
#include <stdint.h>
#include <stdlib.h>

void *alloc_simd_buffer(size_t alignment, size_t size) {
    size_t padded = (size + alignment - 1) & ~(alignment - 1);
    return aligned_alloc(alignment, padded);
}

size_t unaligned_prefix_bytes(const void *ptr, size_t alignment) {
    uintptr_t misalign = (uintptr_t)ptr & (alignment - 1);
    return misalign ? (alignment - misalign) : 0;
}
```

---

## 5. Key Takeaways

- **Alignment faults are `#GP` traps, not bad pointers:** Whenever `gdb` stops on `movdqa`, `movaps`, or `movntps` with a valid-looking heap or stack address, check `addr & 0xF` first.
- **Account for allocator metadata:** `malloc(N)` consumes `N + header` rounded up to the allocator's minimum alignment; never assume `malloc(64)` advances the heap pointer by 64 bytes.
- **Use `aligned_alloc` / `posix_memalign` or `movdqu`:** Peel unaligned head/tail bytes before vectorized loops, and enable UBSan (`-fsanitize=alignment`) in CI to catch misaligned pointer casts before production.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/re/sui.gif)
