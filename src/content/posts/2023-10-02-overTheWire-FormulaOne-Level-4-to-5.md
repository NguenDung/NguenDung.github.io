---
title: "OverTheWire FormulaOne — Level 4 → 5"
description: "A step by step tutorial for OverTheWire FormulaOne Level 4 → 5."
pubDate: "2025-09-30"
slug: "overTheWire-FormulaOne-Level-4-to-5"
category: "Pwn"
series: "formulaone"
seriesOrder: 5
difficulty: "Advanced"
tags: ["overthewire", "pwn", "networking", "sockets", "memory-corruption", "gdb", "ssh"]
officialUrl: "https://overthewire.org/wargames/formulaone/formulaone5.html"
comments: true
readingTime: 5
---

## Login

Connect to the FormulaOne game as **formulaone4**:

```bash
ssh formulaone4@formulaone.labs.overthewire.org -p 2232
# password: (from previous level)
```

---

## Task

Find an exploit in the **formulaone5** binary that gives us the password for user **formulaone5**.

---

## Analyzing the Code

Here’s the vulnerable program (`nemo1.c`), left behind on the server:

```c
#include <stdio.h>
#include <stdlib.h>
#include <signal.h>
#include <string.h>

#define NBUFSIZ 1024

char *buf,*brrr;
void (*mfptrr)();
char buf2[NBUFSIZ];

void func1(char *arg)
{
    char envar[NBUFSIZ+1];
    strncpy(envar,arg,NBUFSIZ);
    envar[NBUFSIZ] = 0;
    printf("[*] Environment variable: %s\n",envar);
    return;
}

void int_handler()
{
    if(strlen(buf) >= NBUFSIZ -1) {
        exit(1);
    }
    memcpy(buf2,buf,strlen(buf)-1);
    printf("[+] Local buffer: %s.\n",buf2);
    mfptrr(0);
}

void cont_handler()
{
    printf("[+] :D\n");
    mfptrr(0);
}

void check_main(char **av)
{
    int a,b,c;
    char *home;
    long key;

    if(home = getenv("HOME")) {
        if(home[1]) {
            a = rand();
            b = (int)home[0];
            c = (int)home[1];
            key = a + b + c;
        }
    }

    if(key == 0xdeadbeef) {
        signal(SIGINT, int_handler);
        signal(SIGCONT, cont_handler);

        if(getenv("TIMER")) sleep(1);
        
        buf = malloc(NBUFSIZ + 1);
        strncpy(buf,av[1],NBUFSIZ);
        buf[NBUFSIZ] = 0;
    }

    return;
}

int main(int ac, char **av, char **env)
{
    char **tmp = env,*loc_brrr;
    mfptrr = exit;

    srand(0xcafebabe);

    if((long)&buf2 > (long)&mfptrr) {
        printf("[!] Sorry, it's unlikely you can exploit this with your version of gcc.\n");
        exit(1);
    }

    if(getenv("BUFFER")) buf = strdup(getenv("BUFFER"));
    if(getenv("TERM")) brrr = strdup(getenv("TERM"));

    while(*(++tmp)) func1(*tmp);
    check_main(av);

    return 1;
}
```

---

## Under the hood: what `nemo1.c` is actually trying to do

At first glance, `nemo1.c` looks like a stack challenge because `func1()` allocates `char envar[NBUFSIZ+1]` on the stack, but the real target—`buf`, `brrr`, `mfptrr`, and `buf2[NBUFSIZ]`—consists of **global variables in the `.bss` segment** (uninitialized static storage).

The exploit path chains three distinct C bugs together:

1. **Uninitialized `key` & deterministic PRNG (`check_main`):**
   `main()` calls `srand(0xcafebabe)` and loops `while(*(++tmp)) func1(*tmp)` over the `envp` array (skipping `env[0]` because of the pre-increment `++tmp`). Each call to `func1()` copies up to `1024` bytes of an environment string into a stack buffer `envar[NBUFSIZ+1]` and returns without clearing it, leaving controlled bytes behind on the stack just below `main()`'s frame. Next, `check_main(av)` declares `long key;` **uninitialized**. If `HOME` is present and at least two bytes long (`home[1] != '\0'`), it computes `key = rand() + (int)home[0] + (int)home[1]`. Because glibc `rand()` returns a value in `[0, 0x7fffffff]` and two signed `char` values add at most `254`, `a + b + c` can never exceed `0x800000fd`—nowhere near `0xdeadbeef`. To reach `0xdeadbeef`, you have to unset `HOME` (or make it shorter than two bytes) so the assignment is skipped, allowing `key` to inherit `0xdeadbeef` from the residual stack bytes left by `func1()`'s `envar` buffer.
2. **Signal-handler race (`TIMER`, `SIGINT`, `SIGCONT`):**
   Once `key == 0xdeadbeef` passes, `check_main()` registers `int_handler` on `SIGINT` and `cont_handler` on `SIGCONT`. If `TIMER` is set in the environment, `sleep(1)` pauses *after* installing the signal handlers but *before* `buf = malloc(...)` overwrites `buf` from `av[1]`. Sending `SIGINT` during that window fires `int_handler()` while `buf` still points to `strdup(getenv("BUFFER"))` (or after `sleep(1)`, to `av[1]`). Notice also that calling `printf()`, `memcpy()`, and `exit()` inside a signal handler violates async-signal-safety (`signal-safety(7)`).
3. **Unsigned `size_t` integer underflow (`int_handler`):**
   Look closely at the length check before the copy:
   ```c
   if(strlen(buf) >= NBUFSIZ -1) {
       exit(1);
   }
   memcpy(buf2,buf,strlen(buf)-1);
   ```
   If `buf` is an empty string (`""`, so `strlen(buf) == 0`), `0 >= 1023` is false—and then `strlen(buf) - 1` underflows unsigned `size_t` arithmetic to `SIZE_MAX` (`0xffffffff` on 32-bit, `0xffffffffffffffff` on 64-bit). That turns a guarded copy into an unbounded `.bss` overflow out of `buf2`, aiming to overwrite the function pointer `mfptrr` before `mfptrr(0)` is invoked.

### Why the `.bss` layout guard blocks modern builds

Before any of that logic runs, `main()` checks the relative addresses of the two `.bss` globals:

```c
if((long)&buf2 > (long)&mfptrr) {
    printf("[!] Sorry, it's unlikely you can exploit this with your version of gcc.\n");
    exit(1);
}
```

Because `memcpy` writes upward toward higher virtual addresses, `buf2` can only overflow into `mfptrr` if `&buf2 < &mfptrr`:

```text
Legacy layout (&buf2 < &mfptrr):       Modern GCC layout (&buf2 > &mfptrr):
Low addresses                          Low addresses
+-------------------------+            +-------------------------+
| char buf2[1024]         |            | void (*mfptrr)()        |
+-------------------------+            +-------------------------+
| ...                     |  overflow  | ...                     |
+-------------------------+    --->    +-------------------------+
| void (*mfptrr)()        |            | char buf2[1024]         |
+-------------------------+            +-------------------------+
High addresses                         High addresses
```

In older GCC/binutils toolchains (where tentative globals went into `COMMON` symbols and linkers often ordered or grouped symbols differently from declaration order), `buf2` could end up below `mfptrr`. On modern GCC (especially with `.bss` placement by alignment/declaration order and `-fno-common` enabled by default since GCC 10), `mfptrr` sits at a lower address than `buf2`, so `&buf2 > &mfptrr` is true and the binary exits immediately.

---

## Why it stalls on modern builds (and how to verify)

1. The intended exploit chain was to pass the `key == 0xdeadbeef` check, trigger `int_handler()` via `SIGINT` with an empty `buf`, and let the `size_t` underflow overwrite `mfptrr` with controlled data before `mfptrr(0)` executes.
2. On the live server, executing the binary hits the layout check right away:

   ```
   [!] Sorry, it's unlikely you can exploit this with your version of gcc.
   ```
3. You can confirm the exact symbol ordering yourself with `nm -n /formulaone/formulaone5 | grep -E 'buf2|mfptrr'` or `readelf -s /formulaone/formulaone5`—both list the `.bss` virtual addresses of `buf2` and `mfptrr` directly, and `objdump -d /formulaone/formulaone5` shows the `(long)&buf2 > (long)&mfptrr` comparison compiled into `main`. If you want to study the chain hands-on locally, compile a non-SUID copy of `nemo1.c` in a lab VM and inspect it under `gdb` (`p &buf2`, `p &mfptrr`, `disas check_main`) to see both the `.bss` ordering and where `key` lands relative to `func1`'s `envar` frame. Unless you recompile `nemo1.c` with a legacy toolchain or a custom linker script that places `buf2` before `mfptrr`, the SUID binary on the server cannot reach the vulnerable `check_main` path.

---

## Why this bug class disappears on modern Linux

Even without the binary's own self-check, modern compiler toolchains and Linux hardening eliminate several links in this chain at once:

* **Compiler diagnostics & `-fno-common`:** `-Wall -Wuninitialized` flags `long key` being read without guaranteed assignment, `-Wsign-conversion` / static analyzers flag `strlen(buf) - 1` when `strlen` can be `0`, and `-fno-common` stops tentative globals from relying on legacy `COMMON` symbol ordering.
* **Memory-layout & relocation hardening:** Full RELRO (`-Wl,-z,relro,-z,now`), PIE, and ASLR randomize segment bases and protect GOT/function pointers, while modern code replaces raw `memcpy`/`strncpy` + manual `strlen - 1` math with explicit bounds checks (`if (len > 0 && len < sizeof(buf2))`) and avoids non-async-signal-safe calls (`printf`, `memcpy`) inside signal handlers.

Because the OverTheWire maintainers left `formulaone5` and `nemo1.c` intact on disk as a historical artifact, it still serves as a clean case study in how toolchain evolution can silently invalidate legacy `.bss` adjacency exploits.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
