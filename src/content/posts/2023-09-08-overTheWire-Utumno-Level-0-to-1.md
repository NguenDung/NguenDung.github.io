---
title: "OverTheWire Utumno — Level 0 → 1"
description: "A step by step tutorial for OverTheWire Utumno Level 0 → 1."
pubDate: "2024-12-09"
slug: "overTheWire-Utumno-Level-0-to-1"
category: "Reverse Engineering"
series: "utumno"
seriesOrder: 1
difficulty: "Advanced"
tags: ["overthewire", "reverse-engineering", "pwn", "ld-preload", "elf-internals", "gdb", "ssh"]
officialUrl: "https://overthewire.org/wargames/utumno/utumno1.html"
comments: true
readingTime: 5
---

## Login

Use the starting credentials for **Utumno** to play `utumno0`. SSH runs on **port 2227** and the initial user/password is **utumno0 / utumno0** (official info).

```bash
ssh utumno0@utumno.labs.overthewire.org -p 2227
# password: utumno0
```

The game data lives in `/utumno/`, so jump there first.

```bash
cd /utumno
```

---

## Task

Binary: **`/utumno/utumno0`**

* Executing it prints only a short message like `Read me! :P`.
* The file is **executable but not readable** (`--x`), so you can’t inspect it with `gdb`, `objdump`, or `strings`.
* Goal: extract the password for **`utumno1`**.

We will **hook libc output** using `LD_PRELOAD` to intercept `puts()` and peek at interesting `.rodata` pointers inside the process memory at runtime.

---

## Under the Hood: Execute-Only Binaries vs. Dynamic Linking

Why can `LD_PRELOAD` inspect a binary that `strings` and `gdb` refuse to read? It comes down to two Linux kernel rules working together:

```text
  execve("/utumno/utumno0")  ──▶ NOT SUID (euid == ruid == utumno0)
        │                        └─ kernel sets AT_SECURE = 0, so ld-linux honors LD_PRELOAD!
        ▼
  Dynamic Linker (ld-linux.so.2)
        ├── 1. Maps /utumno/utumno0 (.text / .rodata mapped PROT_READ|PROT_EXEC in process)
        ├── 2. Loads ./preload.so BEFORE libc.so.6
        └── 3. Resolves PLT symbol puts@plt ──▶ binds to OUR puts() instead of libc's!
                                                   │
                                                   └── runs INSIDE utumno0's address space:
                                                       stack & .rodata are directly readable!
```

* **Why `r--` vs `--x` breaks `gdb` but not `LD_PRELOAD`:** The Linux kernel prevents `open(O_RDONLY)` and `ptrace(PTRACE_ATTACH)` on non-readable executables so unprivileged users can't dump a binary directly from disk or attach a debugger. However, once the kernel maps the binary's ELF segments into the process virtual address space for execution, code running *inside* that same address space (such as a preloaded shared library) can read mapped `.rodata` pages directly unless kernel execute-only memory (`XOM` / PKU) is enforced.
* **Why `LD_PRELOAD` is honored here:** Unlike levels `utumno1+`, `/utumno/utumno0` is **not** SUID-root or SUID-`utumno1`—it only withholds the read permission bit while storing the password inside its own `.rodata` segment. Because `ruid == euid` and `rgid == egid`, the dynamic linker (`ld.so`) sees `AT_SECURE = 0` and happily loads any shared library listed in `LD_PRELOAD`.
* **Why `-m32` matters:** Utumno binaries are 32-bit x86 ELFs (`ELF 32-bit LSB executable`). If you compile `preload.so` as default 64-bit on an x86-64 host, `ld-linux.so.2` rejects it with `wrong ELF class: ELFCLASS64`. Passing `-m32 -fPIC -shared` builds a matching 32-bit position-independent shared object.
* **Even cleaner alternative inside `preload.so`:** Instead of blindly guessing `.rodata` addresses via stack format-string spraying, your `puts()` hook can read `/proc/self/maps` or scan memory forward from `__builtin_return_address(0)` (which points directly into `utumno0`'s `.text` section) and print printable strings in `.rodata`!

---

## Source Code

There is **no source** provided for `utumno0` (and it is not readable). We’ll write a tiny **preload shim** to override `puts()` so we can inspect memory at runtime:

```c
// preload.c — override puts() to inspect the program at runtime
#include <stdio.h>

// build: gcc -m32 -fPIC -shared -o preload.so preload.c
int puts(const char *s){
    // Step 1: prove the hook runs
    // printf("hooked puts: %s\n", s);

    // Step 2: print words from the stack to harvest candidate addresses
    // printf("%08x.%08x.%08x.%08x.%08x.%08x.%08x.%08x.%08x.%08x\n");

    // Step 3: once you find promising addresses (e.g., 0x08048xxx),
    // print them as C-strings (adjust to what you discover):
    // printf("%s\n", (char*)0x08048402);
    // printf("%s\n", (char*)0x080484a5);
    // printf("%s\n", (char*)0x08048490);

    return 0; // keep original output suppressed; we only need the dump
}
```

> Why this works: `LD_PRELOAD` forces the dynamic linker to load our shared object first and resolve `puts@plt` to our function instead of libc’s, letting us inspect the mapped process memory without read permissions on the file.

---

## Walkthrough Steps

### 1) Confirm behavior & permissions

```bash
./utumno0
# Read me! :P

file ./utumno0
# executable, regular file, no read permission
```

Verify permissions with `ls -la /utumno/utumno0` too—you'll see execute (`x`) without read (`r`) and no SUID bit, confirming `LD_PRELOAD` will be honored.

---

### 2) Build the hook

```bash
mkdir -p /tmp/u0 && cd /tmp/u0
nano preload.c         # paste the code above
gcc -m32 -fPIC -shared -o preload.so preload.c
```

---

### 3) Spray the stack to harvest addresses

```bash
# temporarily enable the "%08x..." line in puts(), then:
LD_PRELOAD=./preload.so /utumno/utumno0
# you'll see several 32-bit values; look for ones like 0x08048xxx
```

Those are likely `.text/.rodata` addresses. We’ll try to interpret a few of them as **strings**.

---

### 4) Print candidate strings

Replace the `%08x` spray with `printf("%s\n", (char*)ADDR)` calls for the addresses you found (three examples often seen in public runs are `0x08048402`, `0x080484a5`, `0x08048490`). Then run:

```bash
LD_PRELOAD=./preload.so /utumno/utumno0
```

Typical output contains the original message and a **line with the password**, e.g.:

```
Read me! :P
password: aathaeyiew
```

---

### 5) Profit

Use the discovered password to log in as the next user:

```bash
ssh utumno1@utumno.labs.overthewire.org -p 2227
# password: aathaeyiew
```

Note: passwords for each level are stored at `/etc/utumno_pass/utumnoX` on the box.

---

## Password

From my run:

```
aathaeyiew
```

(If your dump shows a different value, use yours—addresses can vary.)

---

## Quick One-liner

```bash
cd /tmp && mkdir u0 && cd u0 && cat > preload.c <<'EOF'
#include <stdio.h>
int puts(const char *s){
  printf("%s\n",(char*)0x08048402);
  printf("%s\n",(char*)0x080484a5);
  printf("%s\n",(char*)0x08048490);
  return 0;
}
EOF
gcc -m32 -fPIC -shared -o preload.so preload.c && LD_PRELOAD=./preload.so /utumno/utumno0
```

> Adjust the three addresses to whatever you harvested from your `%08x` stack spray.

---

## Troubleshooting

* **`LD_PRELOAD` seems ignored** → Ensure you pass an explicit path like `LD_PRELOAD=./preload.so /utumno/utumno0` (or `LD_PRELOAD=/tmp/u0/preload.so`). Also confirm you compiled with `-m32`; a 64-bit `.so` prints `ERROR: ld.so: object ... cannot be preloaded (wrong ELF class: ELFCLASS64)`.
* **Infinite recursion / segfault inside `puts()`** → Note that GCC sometimes optimizes `printf("literal\n")` with no format specifiers into a call to `puts()`, which calls your own hook recursively! Use `write(1, ...)` or include a format specifier (`printf("%s\n", ptr)`) to prevent tail-call recursion.
* **No readable tool output** → That’s the point: the binary isn’t readable. Use the hook to inspect mapped memory at runtime.
* **Different addresses** → Normal. First spray `%08x` (or inspect `__builtin_return_address(0)`) to collect candidates, then print them as `%s`.
* **Where’s the game data?** → It’s under `/utumno/`. SSH is at `utumno.labs.overthewire.org:2227`, initial creds `utumno0/utumno0`.

---

## Defensive Takeaway: Never Hide Secrets in Execute-Only Binaries

Marking a non-SUID binary `--x` (`0711` / `0111`) does **not** protect hardcoded secrets, API keys, or proprietary algorithms from local users. As long as the binary is dynamically linked, anyone with execute rights can interpose libc symbols via `LD_PRELOAD` (or invoke the dynamic linker directly with `/lib/ld-linux.so.2 ./binary`) and inspect the mapped address space from the inside.

**How real systems protect secrets:**
* Never embed credentials or static keys inside client/local executables—store them in root-owned configuration files (`0600`) or a dedicated secrets manager/daemon separated by a true OS privilege boundary (`SUID`/service user where `AT_SECURE=1` strips `LD_PRELOAD`, `LD_LIBRARY_PATH`, and `GCONV_PATH`).
* For sensitive binaries that must verify library integrity, static linking or verified-execution controls (IMA/EVM, dm-verity) prevent untrusted shared-object injection.

---

**Congrats 🎉** You just used **`LD_PRELOAD` function hooking** to extract a secret from a non-readable binary. On to **Level 1 → 2**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
