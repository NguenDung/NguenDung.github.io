---
title: "pwn.college — Dynamic Allocator Misuse: glibc Chunk Headers & Bin Lifecycle"
description: "Visualizing chunk size/PREV_INUSE bits, tcache counts, and allocator checks — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-08-06"
slug: "pwncollege-heap-tcache-and-fastbin-internals"
category: "Pwn"
series: "pwncollege"
seriesOrder: 16
difficulty: "Advanced"
tags: ["pwncollege", "pwn", "heap", "memory-corruption"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Heap challenges in **pwn.college** feel mysterious until you see how `glibc`'s `ptmalloc2` actually lays out chunks and recycles freed pointers. Today we'll map the exact bytes inside a `malloc_chunk` header, trace how chunks flow from `tcache` into `fastbin`, inspect modern mitigations like Safe-Linking, and review defensive C patterns that prevent heap corruption.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

---

## Anatomy of a glibc ptmalloc2 Chunk

Every allocation returned by `malloc()` on 64-bit Linux sits inside a `malloc_chunk` aligned to `16` bytes (`0x10`). Because chunk sizes are always multiples of `0x10`, the lowest three bits of `mchunk_size` are free to store metadata flags:

- **`P` (`0x1`, `PREV_INUSE`):** `1` if the *physically preceding* chunk is currently allocated; `0` if the preceding chunk is free (meaning `mchunk_prev_size` holds its valid size for backward coalescing).
- **`M` (`0x2`, `IS_MMAPPED`):** `1` if this chunk came directly from `mmap()`.
- **`A` (`0x4`, `NON_MAIN_ARENA`):** `1` if this chunk belongs to a non-main thread arena.

```text
Allocated 0x20-byte user request -> 0x30 total chunk (0x10 header + 0x20 payload):
  [chunk + 0x00] mchunk_prev_size  (owned by previous chunk if PREV_INUSE == 1)
  [chunk + 0x08] mchunk_size       = 0x0000000000000031  (size 0x30 | PREV_INUSE)
  [chunk + 0x10] user data ...     <-- pointer returned by malloc(0x20)

When freed into tcache (user data area is repurposed as metadata):
  [chunk + 0x10] next              = mangled_ptr ^ (&next >> 12)  (Safe-Linking)
  [chunk + 0x18] key               = tcache_perthread_struct*     (double-free cookie)
```

---

## Lifecycle of a Freed Chunk: tcache vs. fastbin

When `free(ptr)` runs in modern `glibc` (`2.26+`), the allocator doesn't immediately coalesce small chunks or return them to the OS. Instead, it routes them through tiered caches:

1. **Per-thread cache (`tcache`):** Handles sizes up to `0x410` bytes on x86-64. Each size class holds at most **7 entries** (`TCACHE_MAX_BINS` / `mp_.tcache_count = 7`) in a singly linked LIFO list with zero lock contention.
2. **Fastbins:** Once a `tcache` bin hits `7/7` entries, subsequent frees of sizes `0x20`–`0x80` (default `global_max_fast = 0x80`) spill into the arena's `fastbin` — another singly linked LIFO list, *without* clearing `PREV_INUSE` on the next chunk (to avoid expensive coalescing on fast allocations).
3. **Unsorted / Small / Large bins:** Larger chunks, or fastbin chunks consolidated via `malloc_consolidate()`, enter doubly linked circular lists (`fd`/`bk`) where forward and backward coalescing merge adjacent free blocks.

Let's observe the `tcache` -> `fastbin` spillover directly in a small lab binary:

```c
// heap_bins_demo.c — gcc -g heap_bins_demo.c -o heap_bins_demo
#include <stdlib.h>

int main(void) {
    void *ptrs[9];
    for (int i = 0; i < 9; i++) {
        ptrs[i] = malloc(0x20); // allocates 0x30-byte chunks
    }
    // Keep ptrs[8] allocated as a guard chunk so nothing merges into top chunk
    for (int i = 0; i < 7; i++) {
        free(ptrs[i]);          // fills tcache[0x30] to 7/7
    }
    free(ptrs[7]);              // 8th free overflows into fastbin[0x30]
    return 0;
}
```

Inspecting the heap right before `return 0` in `gdb` (`pwndbg`) clearly reveals both bins:

```text
pwndbg> bins
tcachebins
0x30 [  7]: 0x5555555593b0 —▸ 0x555555559380 —▸ ... (7 entries total)
fastbins
0x30: 0x5555555593e0 ◂— 0x0
```

---

## Modern Allocator Protections: Safe-Linking and tcache_key

Historically, Use-After-Free (UAF) or heap-overflow bugs could overwrite a freed chunk's `next`/`fd` pointer to hijack `malloc()`'s next return address, or double-free a chunk to create overlapping allocations. Modern `glibc` (`2.32+`) adds three critical integrity checks:

- **Double-free `key` cookie:** `tcache_put()` writes a random/per-thread `key` into `[chunk + 0x18]`; `tcache_get()` clears it. Calling `free()` twice on the same pointer sees the matching `key`, walks the `tcache` bin, and aborts with `free(): double free detected in tcache 2`.
- **Safe-Linking (`glibc >= 2.32`):** Forward `next`/`fd` pointers in single-linked `tcache` and `fastbin` lists are XOR-mangled with `(uintptr_t)&ptr >> 12` (`PROTECT_PTR`), requiring an ASLR heap leak before any pointer forgery and enforcing `16`-byte alignment checks on unlink.
- **Fastbin size & alignment validation:** On `malloc()` from a `fastbin`, `glibc` checks that the chunk's `mchunk_size` matches the target bin index (`fastbin_index(size) == idx`), preventing arbitrary misaligned fake chunks.

---

## Defensive Memory Management Patterns

Allocator hardening raises the bar, but durable security still starts with clean lifetime ownership in C/C++:

```c
#include <stdlib.h>
#include <stdint.h>

// Macro/helper pattern: eliminate dangling pointers immediately after free()
#define SAFE_FREE(p) do { free(p); (p) = NULL; } while (0)

void *alloc_record_array(size_t count, size_t elem_size) {
    // calloc() checks count * elem_size for integer overflow and zeroes memory
    if (count == 0 || elem_size == 0) return NULL;
    return calloc(count, elem_size);
}
```

### Heap Hardening Checklist
- **Null pointers immediately:** Always clear freed pointers (`SAFE_FREE(ptr)`) across every error and teardown path to turn UAF/double-free bugs into deterministic null dereferences.
- **Prefer overflow-safe zeroing allocators:** Use `calloc(n, size)` (or `reallocarray`) instead of `malloc(n * size)` to block integer-overflow undersized allocations.
- **Test with ASan + LeakSanitizer in CI:** Compile with `-fsanitize=address` and keep `glibc` updated (`>= 2.34`) — or adopt hardened allocators like `scudo` / `hardened_malloc` — for security-critical native services.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/behemoth/sui.gif)
