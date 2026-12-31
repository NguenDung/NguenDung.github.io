---
title: "Dreamhack — Malloc Hooks: Why glibc 2.34 Removed __free_hook"
description: "Tracing the architectural removal of legacy allocator hooks in glibc 2.34+ — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-05-03"
slug: "dreamhack-hook-overwrite-glibc-234-removal"
category: "Pwn"
series: "dreamhack"
seriesOrder: 9
difficulty: "Advanced"
tags: ["dreamhack", "pwn", "heap", "mitigations"]
officialUrl: "https://dreamhack.io/"
featured: false
comments: true
readingTime: 5
---

Konbanwa, everyone — **SuiiKawaii** here! 👋✨ In this note we dive into **Dreamhack — Malloc Hooks: Why glibc 2.34 Removed `__free_hook`**, examining why a decades-old debugging feature became one of the most notorious heap exploitation targets in Linux history, and how glibc 2.34 finally retired it from `libc.so.6`.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Historical Context: Debugging Hooks in Writable Memory

For many years, `ptmalloc2` in glibc exported global function pointer hooks in `malloc/hooks.c` — most famously `__malloc_hook`, `__free_hook`, `__realloc_hook`, and `__memalign_hook`. Originally, they existed so developers could attach memory profilers or custom allocators without rebuilding `libc`.

From a security architecture standpoint, however, those hooks violated a fundamental invariant: **function pointers executed on every allocation or deallocation lived in writable `.bss` memory**, completely outside the protection of **Full RELRO** (which only locks `.got` and `.fini_array` read-only after dynamic linking).

```c
/* Conceptual legacy dispatch in glibc <= 2.33 (malloc/malloc.c) */
void __libc_free(void *mem) {
    mstate ar_ptr;
    mchunkptr p;

    void (*hook)(void *, const void *) = atomic_forced_read(__free_hook);
    if (__builtin_expect(hook != NULL, 0)) {
        (*hook)(mem, RETURN_ADDRESS(0));
        return;
    }
    if (mem == 0)
        return;
    /* ... proceed to tcache / _int_free ... */
}
```

Look closely at what that single branch meant for heap challenges on Ubuntu 18.04 (glibc 2.27) and Ubuntu 20.04 (glibc 2.31):
- The attacker only needed **one `libc` base leak** and **one arbitrary write primitive** (for example, via tcache poisoning or an unsorted-bin write).
- Writing the address of `system` (or a `one_gadget`) into `__free_hook` and calling `free(chunk)` where `chunk` starts with `"/bin/sh\0"` turned any routine cleanup into `system("/bin/sh")` — no stack pivot, no ROP chain, and no `FSOP` vtable tampering required.
- Even worse, these hooks were not thread-safe in multi-threaded programs and added a branch check to every `malloc` and `free` hot path across the entire system.

---

## What Changed in glibc 2.34

Released in August 2021, **glibc 2.34** removed `__malloc_hook`, `__free_hook`, `__realloc_hook`, `__memalign_hook`, and `__after_morecore_hook` from the standard runtime ABI of `libc.so.6`. Applications needing allocator debugging now load the separate `libc_malloc_debug.so.0` shared library via `LD_PRELOAD` (which exports `MALLOC_CHECK_` and legacy hook compatibility only when explicitly requested).

We can verify this architectural shift directly on modern Linux distributions with `nm` and `objdump`:

```bash
# Ubuntu 20.04 (glibc 2.31): __free_hook is a writable BSS symbol in libc.so.6
$ nm -D /lib/x86_64-linux-gnu/libc.so.6 | grep -E '__(free|malloc)_hook'
00000000001eeb28 B __free_hook
00000000001ecb70 B __malloc_hook

# Ubuntu 22.04+ (glibc 2.35+): hooks are completely absent from libc.so.6
$ nm -D /lib/x86_64-linux-gnu/libc.so.6 | grep -E '__(free|malloc)_hook'
# (no output)

$ ls -l /lib/x86_64-linux-gnu/libc_malloc_debug.so.0
-rw-r--r-- 1 root root 51488 ... /lib/x86_64-linux-gnu/libc_malloc_debug.so.0
```

Inspecting `__GI___libc_free` under `gdb` on glibc 2.35+ confirms there is no longer a global pointer dereference before chunk validation:

```text
pwndbg> disassemble __libc_free
Dump of assembler code for function __GI___libc_free:
   0x00007ffff7e45510 <+0>:     endbr64
   0x00007ffff7e45514 <+4>:     sub    rsp,0x18
   0x00007ffff7e45518 <+8>:     test   rdi,rdi
   0x00007ffff7e4551b <+11>:    je     0x7ffff7e45590 <__GI___libc_free+128>
   0x00007ffff7e4551d <+13>:    mov    rax,QWORD PTR [rdi-0x8]   ; read chunk size header
```

---

## Defense-in-Depth Evolution in Modern `ptmalloc2`

Removing `__free_hook` did not happen in isolation; glibc 2.32–2.39 layered several complementary heap mitigations that force attackers into much noisier or harder-to-satisfy paths:

| Mitigation | Introduced | What It Blocks |
|---|---|---|
| **Safe-Linking** | glibc 2.32 | Mangels singly-linked `tcache`/`fastbin` `next` pointers via `(pos >> 12) ^ ptr`, blocking blind partial overwrites without a heap leak |
| **Alignment checks** | glibc 2.32 | Enforces 16-byte alignment (`MALLOC_ALIGNMENT`) on `tcache` entries before returning chunks |
| **Hook removal** | glibc 2.34 | Eliminates `__free_hook` / `__malloc_hook` from writable `libc` `.bss` |
| **Pointer guard (`PTR_MANGLE`)** | glibc 2.4+ (`__exit_funcs` / TLS) | XORs `atexit` handlers with a per-process random guard inside TCB (`fs:0x30`), preventing trivial `exit_funcs` hijacks |

You can observe Safe-Linking directly in `gdb` when two chunks sit in the same `tcache` bin on glibc 2.35+:

```text
pwndbg> x/4gx 0x5555555592a0
0x5555555592a0: 0x000055500000c2f0  0x8a91e4b2c7103912
#               ^^^^^^^^^^^^^^^^^^  ^^^^^^^^^^^^^^^^^^
#               (0x5555555592a0 >> 12) ^ 0x0 = 0x555555559, or mangled next ptr + tcache key
```

Because `next` is XORed with `(&entry >> 12)`, poisoning a `tcache` `fd` pointer now requires leaking *both* a heap address (to compute the page mask) and a target address — and even with an arbitrary write, there is no `__free_hook` waiting in `libc` `.bss`.

---

## Practical Auditing & Hardening Guidance

When maintaining C/C++ services or triaging legacy CTF infrastructure, keep these engineering practices in place:

```bash
# Audit deployed glibc version and confirm legacy hooks are absent
ldd --version | head -n 1
nm -D "$(ldd /bin/ls | awk '/libc\.so/{print $3}')" | grep -E '__(free|malloc)_hook' || echo "Clean: no hooks in libc"

# Use AddressSanitizer + UBSan in CI rather than production LD_PRELOAD debug hooks
gcc -O1 -g -fsanitize=address,undefined -fno-omit-frame-pointer -o app_asan app.c
```

- **Migrate custom allocators to standard symbol interposition (`LD_PRELOAD` or `-ljemalloc`/`-ltcmalloc`)** rather than relying on deprecated glibc debug hooks.
- **Upgrade base container images** off EOL glibc 2.27/2.31 hosts; moving to glibc 2.35+ eliminates `__free_hook`/`__malloc_hook` and enables Safe-Linking across every dynamically linked binary automatically.
- **Nullify freed pointers (`ptr = NULL`) and enforce strict ownership** so Use-After-Free bugs cannot even reach `tcache` metadata or `_IO_FILE` structures.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
