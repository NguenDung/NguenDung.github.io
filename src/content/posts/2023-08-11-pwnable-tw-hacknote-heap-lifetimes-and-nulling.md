---
title: "pwnable.tw — hacknote: Nullifying Freed Pointers & Heap Sanitizers"
description: "Zeroing struct pointers on free() and isolating function pointers from user data — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-09-02"
slug: "pwnable-tw-hacknote-heap-lifetimes-and-nulling"
category: "Pwn"
series: "pwnable"
seriesOrder: 12
difficulty: "Advanced"
tags: ["pwnable", "pwn", "heap", "memory-corruption"]
officialUrl: "https://pwnable.kr/"
featured: false
comments: true
readingTime: 4
---

Konmachi — **SuiiKawaii** here! 👋✨ Today we are diving into **pwnable.tw — hacknote**, a classic glibc heap Use-After-Free (UAF) challenge that shows exactly why forgetting a single `= NULL` after `free()`—combined with mixing function pointers and raw user buffers in the same allocator—creates a textbook type-confusion primitive. Let's inspect the object lifetimes and see how AddressSanitizer catches it immediately!

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## Object Layout & Lifetime Mismatch in `hacknote`

In `hacknote`, the application stores up to five notes in a global array `notelist[5]`. On 32-bit x86, each note consists of **two** separate heap allocations:

1. An 8-byte metadata `struct note` holding a `printnote` function pointer and a `content` pointer.
2. A variable-sized `content` buffer allocated via `malloc(size)`.

The root defect lives inside `del_note()`: it frees both heap chunks, yet leaves the dangling pointer in `notelist[idx]` untouched:

```c
struct note {
    void (*printnote)(struct note *self);
    char *content;
};

struct note *notelist[5];

void del_note(int idx) {
    if (idx < 0 || idx >= 5 || !notelist[idx]) return;
    free(notelist[idx]->content);
    free(notelist[idx]);
    // BUG: notelist[idx] is never set to NULL!
    // Later calls to print_note(idx) or del_note(idx) still dereference notelist[idx].
}
```

Because `notelist[idx]` remains non-null, both `print_note(idx)` (which invokes `notelist[idx]->printnote(notelist[idx])`) and a second `del_note(idx)` (double-free) remain reachable on dead memory.

---

## Fastbin LIFO Reuse & Cross-Type Confusion

In glibc's `ptmalloc2`, small chunks (8–64 bytes on 32-bit) released via `free()` enter singly-linked **fastbins** (or per-thread **tcache** bins in modern glibc) sorted by chunk size. Crucially, `free()` **does not zero user data** beyond the first pointer-sized `fd` link, and fastbins operate in **Last-In, First-Out (LIFO)** order.

Trace what happens over just three note operations:

```text
1. add_note(size=32):
   notelist[0] -> Chunk A (0x10-byte fastbin: struct note)
   content[0]  -> Chunk B (0x28-byte fastbin: 32B content)

2. add_note(size=32):
   notelist[1] -> Chunk C (0x10-byte fastbin: struct note)
   content[1]  -> Chunk D (0x28-byte fastbin: 32B content)

3. del_note(0); del_note(1):
   0x10 fastbin head -> Chunk C -> Chunk A -> NULL
   (notelist[0] STILL points to Chunk A!)

4. add_note(size=8, content=user_bytes):
   - malloc(8) for struct note pops Chunk C (top of 0x10 fastbin)
   - malloc(8) for content   pops Chunk A (next in 0x10 fastbin)!
   => User-controlled `content` bytes now occupy Chunk A, overlapping notelist[0]->printnote!
```

This is why UAF bugs escalate so cleanly: the allocator has no concept of C types. A raw `char *` byte buffer is handed the exact address still referenced as a `struct note *` with an executable function pointer at offset `0`.

---

## Catching Dangling Pointers Immediately with AddressSanitizer

During development and fuzzing, dangling pointers can silently pass normal unit tests if the freed chunk hasn't been overwritten yet. Compiling the same lifecycle under **AddressSanitizer (ASan)** replaces `malloc`/`free` with poisoned quarantine buffers, turning silent UAFs into immediate, readable crash diagnostics:

```bash
$ gcc -m32 -g -O1 -fsanitize=address,undefined -fno-omit-frame-pointer hacknote.c -o hacknote_asan
$ ./hacknote_asan
=================================================================
==14219==ERROR: AddressSanitizer: heap-use-after-free on address 0xf5400590 at pc 0x080493b2 bp 0xff9b1c48 sp 0xff9b1c3c
READ of size 4 at 0xf5400590 thread T0
    #0 0x80493b1 in print_note hacknote.c:41
    #1 0x804958c in main hacknote.c:79

0xf5400590 is located 0 bytes inside of 8-byte region [0xf5400590,0xf5400598)
freed by thread T0 here:
    #0 0xf7a42815 in __interceptor_free
    #1 0x8049312 in del_note hacknote.c:34
```

ASan reports both the exact invalid read (`print_note` line 41) and the allocation/free call stack (`del_note` line 34), eliminating guesswork when triaging lifetime bugs.

---

## Structural Fixes: Ownership Nulling & Dispatch Separation

Never rely solely on remembering `ptr = NULL` at one call site—centralize ownership teardown and **never store mutable function pointers inside heap structs alongside user data**:

```c
#include <stdlib.h>

typedef enum {
    NOTE_KIND_PLAIN = 1,
    NOTE_KIND_MARKDOWN = 2,
} note_kind_t;

typedef struct {
    note_kind_t kind;   // Enum tag in static dispatch table, NOT a raw function pointer
    char *content;
} safe_note_t;

void safe_free_note(safe_note_t **slot) {
    if (!slot || !*slot) return;
    free((*slot)->content);
    (*slot)->content = NULL;
    free(*slot);
    *slot = NULL;       // Caller's pointer is unconditionally cleared
}

void safe_print_note(const safe_note_t *n) {
    if (!n || !n->content) return;
    switch (n->kind) {
        case NOTE_KIND_PLAIN:    render_plain(n->content); break;
        case NOTE_KIND_MARKDOWN: render_md(n->content);    break;
    }
}
```

### Key Engineering Takeaways
- **Pass `T **` to destructors** so ownership teardown unconditionally sets the caller's slot pointer to `NULL`.
- **Replace heap function pointers with enum-tagged static `switch` dispatch** (or read-only `.rodata` vtables) so heap reuse cannot forge code pointers.
- **Gate C/C++ CI pipelines with `-fsanitize=address,undefined`**, and enable hardened allocator flags (or dedicated type-segregated arenas) in production.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
