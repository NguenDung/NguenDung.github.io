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
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In this walkthrough we dissect **picoCTF 2024 — Heap 0 → 3**, tracing how glibc `ptmalloc2` lays out consecutive allocations in memory, why adjacent overflows corrupt neighboring state, and how dangling pointers trigger **Use-After-Free (UAF)** bugs.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## Challenge Series Overview: Heap 0 through Heap 3

The four challenges form a progressive curriculum on 64-bit glibc heap internals:

| Challenge | Core Bug Class | Target State / Observation |
|---|---|---|
| **Heap 0** | Adjacent heap buffer overflow | Overwriting a neighbor string (`safe_var`) past a 5-byte `malloc(5)` buffer |
| **Heap 1** | Controlled neighbor overwrite | Replacing `safe_var` with a specific expected string (`"pico"`) |
| **Heap 2** | Heap overflow into function pointer | Corrupting a function pointer stored in the adjacent chunk |
| **Heap 3** | Use-After-Free (UAF) + tcache reuse | Freeing a struct without nulling its pointer, then allocating a same-sized string over it |

Notice how each stage builds directly on the allocator's physical layout rather than jumping straight to complex allocator metadata corruption.

---

## Glibc Heap Chunk Layout & Alignment

When a 64-bit program calls `malloc(5)`, glibc does not reserve just 5 bytes. Every chunk has a **16-byte metadata header** (`mchunk_prev_size` + `mchunk_size`), and total chunk sizes are aligned to **16 bytes** with a minimum chunk size of **32 bytes (`0x20`)**:

```text
Low Address (Chunk A: malloc(5))
+------------------------------------+  <- Chunk A base
| mchunk_prev_size (8 bytes)         |  (owned by previous chunk if in-use)
+------------------------------------+
| mchunk_size = 0x21 (8 bytes)       |  (0x20 bytes total; bit 0 = PREV_INUSE=1)
+------------------------------------+  <- Pointer returned by malloc(5)
| User data (16 bytes usable)        |  input_data[0..15]
| ...                                |
+------------------------------------+  <- Chunk B base (offset +0x20 from Chunk A user ptr? No, +0x10!)
| mchunk_prev_size (8 bytes)         |  (Actually overlaps end of Chunk A user area)
+------------------------------------+
| mchunk_size = 0x21 (8 bytes)       |
+------------------------------------+  <- Pointer returned for Chunk B (input_data + 0x20)
| safe_var / func_ptr (24 bytes)     |
+------------------------------------+
```

Because `mchunk_prev_size` of Chunk B can overlap the trailing 8 bytes of Chunk A's user space when Chunk A is allocated, a `malloc(5)` allocation provides **24 usable bytes** before hitting Chunk B's `mchunk_size` field—and **32 bytes (`0x20`)** separates the two user pointers returned by `malloc()`!

---

## Heap 0 & 1: Adjacent Buffer Overflows

In **Heap 0** and **Heap 1**, `main()` allocates two consecutive chunks on startup:

1. `input_data = malloc(INPUT_DATA_SIZE)` (`5` bytes)
2. `safe_var = malloc(SAFE_VAR_SIZE)` (`5` bytes, initialized to `"bico"`)

The write routine reads user input with an unbounded `scanf("%s", input_data)`. Because `scanf("%s", ...)` ignores the 5-byte allocation size and reads until whitespace, writing **32 bytes** of padding crosses Chunk A's 24-byte user area plus Chunk B's 8-byte `mchunk_size` header, landing directly at `safe_var`:

- In **Heap 0**, any non-`"bico"` bytes at offset `+32` satisfy `strcmp(safe_var, "bico") != 0`.
- In **Heap 1**, placing `"pico"` at offset `+32` satisfies `strcmp(safe_var, "pico") == 0`.

---

## Heap 2 & 3: Function Pointers, Tcache & Use-After-Free

**Heap 2** keeps the exact same adjacent layout, except Chunk B stores a pointer `x` (or a function pointer) invoked by `check_win()` via `(*(void(*)())(*x))()`. Checking the binary symbols with `nm` or `objdump -t` reveals the target `win()` address, and observing the chunk delta (`x - input_data = 0x20`) in the menu's heap print view confirms the 32-byte offset.

**Heap 3** shifts to a **temporal safety** bug rather than a spatial overflow:

```c
typedef struct {
    char a[10];
    char b[10];
    char c[10];
    char flag[5]; // offset +30 inside the 35-byte struct
} object;

// Vulnerable lifecycle in Heap 3:
object *x = malloc(sizeof(object)); // 35 bytes -> 0x30 (48-byte) glibc chunk
free(x);                            // Placed into the 0x30 tcache bin
// BUG: x is NOT set to NULL here!

// Later, user chooses "Allocate Object" with size 35:
char *alloc = malloc(size);         // LIFO tcache returns the exact same 0x30 chunk!
scanf("%s", alloc);                 // Writes bytes over the memory x still points to
```

When `check_win()` runs `strncmp(x->flag, "pico", 4)`, it dereferences the **dangling pointer `x`**, which now aliases the newly allocated `alloc` buffer. Writing 30 padding bytes followed by `"pico"` populates offset `+30` inside the reused chunk!

---

## Lab Inspection with GDB & AddressSanitizer

Inspecting chunk headers and tcache reuse in GDB makes these mechanics unmistakable:

```text
(gdb) p input_data
$1 = 0x5555555592a0 "lab"
(gdb) p safe_var
$2 = 0x5555555592c0 "bico"
(gdb) x/10gx 0x555555559290
0x555555559290: 0x0000000000000000  0x0000000000000021  <-- Chunk A size (0x20 | PREV_INUSE)
0x5555555592a0: 0x000000000062616c  0x0000000000000000  <-- input_data
0x5555555592b0: 0x0000000000000000  0x0000000000000021  <-- Chunk B size (0x20 | PREV_INUSE)
0x5555555592c0: 0x000000006f636962  0x0000000000000000  <-- safe_var ("bico")
```

During development and security testing, compiling C programs with **AddressSanitizer (ASan)** catches both bug classes immediately on the first invalid byte or dangling read:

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

## Safe Memory Lifecycle Patterns

- **Bound every heap write:** Replace `scanf("%s", buf)` with `fgets(buf, size, stdin)` or `scanf("%4s", buf)` matching the exact allocation capacity minus the NUL byte.
- **Null pointers on `free()`:** Wrap deallocation in a helper macro or function (`free(ptr); ptr = NULL;`) and validate `ptr != NULL` before dereferencing.
- **Enable sanitizers in CI:** Run unit and fuzz tests under `-fsanitize=address,undefined` so out-of-bounds heap writes and UAF reads fail builds before release.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
