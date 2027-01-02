---
title: "picoCTF 2024 — Heap 0 → 3: Chunk Layout, Overflow & Use-After-Free"
description: "Walking through glibc malloc chunk adjacency, heap buffer overflows, and dangling-pointer UAF bugs across the picoCTF 2024 Heap series."
pubDate: "2026-10-25"
slug: "picoctf-2024-heap-0-to-3-tcache-fundamentals"
category: "Pwn"
series: "picoctf"
seriesOrder: 39
difficulty: "Intermediate"
tags: ["picoctf","pwn","heap","memory-corruption","gdb"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 7
---

Calling `malloc(5)` in C feels like reserving a neat 5-byte box, yet on 64-bit Linux `glibc` (`ptmalloc2`) quietly hands back a 32-byte (`0x20`) aligned chunk whose trailing eight bytes even overlap the next chunk's metadata. Inspecting two consecutive allocations in memory explains every single bug across **picoCTF 2024 — Heap 0 through Heap 3**, from adjacent state overwrites to `tcache` Use-After-Free (UAF).

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Progression Across the Heap 0 → 3 Track

Rather than jumping straight to complex unlink or house-of-force tricks, the four challenges isolate the two fundamental heap corruption primitives:

| Challenge | Bug Class | What Gets Corrupted |
|---|---|---|
| **Heap 0** | Spatial heap buffer overflow | Unbounded `scanf("%s")` past `malloc(5)` mutates adjacent `safe_var` |
| **Heap 1** | Controlled spatial overwrite | Overwrites `safe_var` at exact `+0x20` offset with `"pico"` |
| **Heap 2** | Heap overflow into code pointer | Replaces an adjacent heap-stored function pointer with `win` |
| **Heap 3** | Temporal Use-After-Free + tcache | Frees `object *x` without nulling `x`, then reallocates `0x30` bytes over it |

---

## How Glibc Sizes & Packs Adjacent Chunks

On 64-bit `glibc`, every heap chunk carries a 16-byte header (`mchunk_prev_size` + `mchunk_size`), total chunk sizes are rounded up to a **16-byte boundary**, and the minimum chunk size is **32 bytes (`0x20`)**. Crucially, the `mchunk_prev_size` field of Chunk B is only valid when Chunk A is *free*; while Chunk A is allocated, Chunk A's user payload is allowed to spill into those 8 bytes:

```text
Low Address
+----------------------------------------+ <- Chunk A base (user_ptr_A - 0x10)
| mchunk_prev_size (8 bytes)             |
+----------------------------------------+
| mchunk_size = 0x21 (8 bytes)           | (0x20 size; bit 0 = PREV_INUSE = 1)
+----------------------------------------+ <- user_ptr_A returned by malloc(5)
| User payload bytes [0x00 .. 0x0f]      |
| (16 bytes inside Chunk A)              |
+----------------------------------------+ <- Chunk B base (user_ptr_A + 0x10)
| User bytes [0x10 .. 0x17] /            | (Shared! Belongs to Chunk A while A is in-use)
| Chunk B's mchunk_prev_size (8 bytes)   |
+----------------------------------------+ <- user_ptr_A + 0x18
| Chunk B's mchunk_size = 0x21 (8 bytes) |
+----------------------------------------+ <- user_ptr_B = user_ptr_A + 0x20
| Chunk B user payload (safe_var / ptr)  |
+----------------------------------------+
```

That sharing explains the exact math: `malloc(5)` gives **24 usable bytes** (`+0x00` to `+0x17`) before hitting Chunk B's `mchunk_size` at `+0x18`, and **32 bytes (`0x20`)** separate `user_ptr_A` from `user_ptr_B`.

One subtle runtime detail is worth highlighting: overwriting bytes `+0x18..+0x1f` with ASCII padding (`"AAAAAAAA"`) corrupts Chunk B's `mchunk_size` header! In **Heap 0–2**, the program never calls `free(safe_var)` before checking the win condition, so `glibc` never validates that clobbered size field. Had `free()` been called on Chunk B afterward, `ptmalloc2` would immediately abort with `free(): invalid size` or `corrupted size vs. prev_size`.

---

## Heap 0, 1 & 2: Spatial Overflows Into State and Function Pointers

In **Heap 0** and **Heap 1**, `main()` initializes two consecutive 5-byte allocations—`input_data` and `safe_var` (`"bico"`)—and prints their live heap addresses in the menu so you can confirm the `0x20` delta directly without guessing. Because the write option uses `scanf("%s", input_data)` with no width limit, 32 bytes of non-whitespace padding lands right at `safe_var`:

- **Heap 0** checks `strcmp(safe_var, "bico") != 0`, so any extra byte at offset `+32` passes.
- **Heap 1** checks `strcmp(safe_var, "pico") == 0`, requiring `"A" * 32 + "pico"`.

**Heap 2** keeps the same 32-byte gap, except the second chunk stores a pointer `x` dereferenced inside `check_win()` as `(*(void(*)())(*x))()`. Checking `nm -n ./chall` or `objdump -d ./chall` on this `No PIE` binary reveals the fixed address of `win()`.

Two practical edge cases matter when sending raw addresses through `scanf("%s", ...)`:
1. **Little-endian byte order:** A 64-bit address like `0x4011a0` must be packed with `p64(win_addr)` (`\xa0\x11\x40\x00...`), not written as ASCII hex.
2. **Whitespace & NUL hazards:** `scanf("%s", ...)` stops reading at any whitespace byte (`0x09`–`0x0d`, `0x20`), and C strings stop at `0x00`—luckily `scanf` appends a trailing NUL byte for you, so as long as the lower non-zero bytes of `win()` contain no whitespace (`\x20`, `\x0a`, `\x0b`, `\x0c`, `\x0d`), the upper zero bytes are already zeroed in the chunk or supplied by the trailing NUL!

---

## Heap 3: Tcache LIFO Reuse & Use-After-Free

**Heap 3** swaps spatial overflow for a **temporal** bug—using memory after it has been returned to the allocator:

```c
typedef struct {
    char a[10];
    char b[10];
    char c[10];
    char flag[5]; // offset +30 inside the 35-byte struct
} object;

object *x = malloc(sizeof(object)); // 35 bytes -> 0x30 (48-byte) chunk
free(x);                            // Inserted at head of 0x30 tcache bin
// BUG: x is never set to NULL!

// User selects "Allocate Object" (size 35 -> also maps to 0x30 chunk):
char *alloc = malloc(35);           // LIFO tcache pops the exact same chunk as x!
scanf("%s", alloc);                 // Writes directly over x->a .. x->flag
```

Why does `malloc(35)` map to a `0x30` (48-byte) chunk? Add 8 bytes for the required size metadata (`35 + 8 = 43`, since the trailing 8 bytes can borrow the next chunk's `mchunk_prev_size`) and round up to a 16-byte multiple: `48 = 0x30`.

When `free(x)` runs on modern `glibc` (>= 2.26), chunks up to `0x410` bytes do not go straight to unsorted/fastbins or coalesce with neighbors; instead they enter a per-thread singly-linked **tcache bin** (capacity 7 per size class, **LIFO** order). While sitting free in `tcache`, `ptmalloc2` repurposes the first 16 bytes of the user area for `tcache_entry` (`next` pointer—mangled by Safe-Linking `ptr ^ (pos >> 12)` since `glibc` 2.32—plus a `key` field used to catch double-frees). As soon as you request another 35-byte chunk, `tcache` pops that exact address back out, creating an alias between `alloc` and the dangling pointer `x`. Writing 30 padding bytes followed by `"pico"` sets `x->flag` at offset `+30`, and `check_win()` reads the reused memory through `x`.

---

## Verifying Chunk Headers & Catching UAFs with GDB and ASan

In `gdb` (`pwndbg`), inspecting raw heap memory and `bins` makes both layouts unmistakable:

```text
(gdb) p input_data
$1 = 0x5555555592a0 "lab"
(gdb) p safe_var
$2 = 0x5555555592c0 "bico"
(gdb) x/8gx 0x555555559290
0x555555559290: 0x0000000000000000  0x0000000000000021  <-- Chunk A size (0x20 | PREV_INUSE)
0x5555555592a0: 0x000000000062616c  0x0000000000000000  <-- input_data
0x5555555592b0: 0x0000000000000000  0x0000000000000021  <-- Chunk B size (0x20 | PREV_INUSE)
0x5555555592c0: 0x000000006f636962  0x0000000000000000  <-- safe_var ("bico")
```

For Heap 3, `pwndbg`'s `bins` command displays the `tcachebins` entry `0x30 [ 1]: 0x555555559...` right after `free(x)` and confirms it empties immediately on the next `malloc(35)`.

During real C/C++ development, compiling test suites with **AddressSanitizer (ASan)** catches both adjacent heap writes and dangling reads on the first execution:

```bash
$ gcc -g -O1 -fsanitize=address,undefined heap_demo.c -o heap_demo_asan
$ ./heap_demo_asan
=================================================================
==4182==ERROR: AddressSanitizer: heap-use-after-free on address 0x60400000002e
READ of size 4 at 0x60400000002e thread T0
    #0 0x55a1c2a01342 in check_win heap_demo.c:48
freed by thread T0 here:
    #1 0x55a1c2a012c9 in free_object heap_demo.c:35
```

---

## Heap Hardening & Detection in Production

- **Eliminate unbounded heap reads:** Never pair `malloc(N)` with `scanf("%s", buf)` or `strcpy`; use `fgets(buf, N, stdin)` or `memcpy` with explicit bounds checks matching the allocated capacity.
- **Poison & null pointers on `free()`:** Enforce a project wrapper (`#define SAFE_FREE(p) do { free(p); (p) = NULL; } while (0)`) and run `clang-tidy` (`clang-analyzer-unix.Malloc`) or Semgrep rules in CI to flag post-`free` dereferences.
- **Harden production allocators:** While `glibc` Safe-Linking and `tcache` `key` checks deter metadata corruption and double-free, they do **not** stop same-size UAF or intra-slab overflows like Heap 0–3. High-risk native services (browsers, parsers, sandboxes) deploy hardened allocators (`Scudo`, `PartitionAlloc`, or `jemalloc` with quarantine/randomized slabs) and fuzz continuously under ASan/HWASan.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
