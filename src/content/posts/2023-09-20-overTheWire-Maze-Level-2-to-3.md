---
title: "OverTheWire Maze — Level 2 → 3"
description: "A step by step tutorial for OverTheWire Maze Level 2 → 3."
pubDate: "2025-03-13"
slug: "overTheWire-Maze-Level-2-to-3"
category: "Reverse Engineering"
series: "maze"
seriesOrder: 3
difficulty: "Advanced"
tags: ["overthewire", "reverse-engineering", "anti-debugging", "gdb", "elf-internals", "xor", "ssh"]
officialUrl: "https://overthewire.org/wargames/maze/maze3.html"
comments: true
readingTime: 5
---

## Login

Use the **maze2** account from the previous level.

```bash
ssh maze2@maze.labs.overthewire.org -p <PORT>
# password: beinguthok
```

> Binary for this challenge: `/maze/maze3`

---

## Task

Reverse and exploit `maze3` to escalate from **maze2** to **maze3** (read `/etc/maze_pass/maze3`).

---

## A little bit of Theory

This binary is a compact, hand-assembled example of **self-modifying code** running on 32-bit x86 Linux. Normally, the kernel maps an ELF executable's `.text` (`PT_LOAD` with `PF_R | PF_X`) segment as **read-only and executable**, never writable—so any instruction trying to overwrite `.text` would immediately fault with `SIGSEGV`. To bypass that at runtime, `maze3` unlocks its own code page before decoding its payload:

* There are three routines: `fine`, `l1`, and `d1`.
* `fine` sets up registers, invokes the Linux `sys_mprotect` system call (`eax = 0x7d` = `125`) via `int 0x80` to re-mark the page at `0x08048000` (`0x8048060 & 0xfffff000`, since `mprotect` requires a 4 KiB page-aligned address) as **`PROT_READ | PROT_WRITE | PROT_EXEC` (`0x7`)**, points **ESI/EDI** at `d1` (`0x080480cb`), sets **ECX = 0x2C (44)**, and loads **EDX = 0x12345678** (our 32-bit XOR key).
* `l1` is a tiny string-instruction loop: `lods` (`lodsd`, load 4 bytes from `[esi]` into `eax` and advance `esi` by 4), `xor eax, edx`, `stos` (`stosd`, store `eax` back to `[edi]` and advance `edi` by 4), `loop` (decrement `ecx` until zero).
  → This **XOR-decodes `d1` in place** (44 `dword` iterations sweep 176 bytes from `0x080480cb`, covering all 44 bytes of `d1` plus trailing bytes in the same writable 4 KiB page), and then execution falls straight into `d1`:

```text
  [fine]  sys_mprotect(0x8048000, 0x97, RWX)  ──► makes .text page writable
     │
     ▼
  [ l1 ]  lodsd -> xor eax, 0x12345678 -> stosd  (loops ECX = 0x2c times)
     │
     ▼
  [ d1 ]  pop eax (argv[1]) -> cmp [eax], 0x1337c0de -> execve("/bin//sh")
```
* After decoding, `d1` becomes a *different* function that:

  1. pops `eax` (pointer to `argv[1]` left on the initial process startup stack after earlier `pop`s consumed `argc` and `argv[0]`),
  2. checks `*(uint32_t*)argv[1] == 0x1337c0de`,
  3. if true, builds `"/bin//sh"` on the stack and invokes `sys_execve` (`al = 0xb`, `int 0x80`) while preserving `maze3`'s SUID effective UID; otherwise calls `sys_exit(1)`.

So the whole puzzle is supplying **little-endian** bytes that read back as `0x1337c0de` when dereferenced as a 32-bit `DWORD`.

---

## Walkthrough (with GDB peeks)

Below are the actual disassemblies observed:

**fine**

```
0x08048096 <+0>:  pop    eax
0x08048097 <+1>:  mov    eax,0x7d
0x0804809c <+6>:  mov    ebx,0x8048060
0x080480a1 <+11>: and    ebx,0xfffff000
0x080480a7 <+17>: mov    ecx,0x97
0x080480ac <+22>: mov    edx,0x7
0x080480b1 <+27>: int    0x80
0x080480b3 <+29>: lea    esi,[0x80480cb]
0x080480b9 <+35>: mov    edi,esi
0x080480bb <+37>: mov    ecx,0x2c
0x080480c0 <+42>: mov    edx,0x12345678
```

**l1**

```
0x080480c5 <+0>:  lods   eax,DWORD PTR ds:[esi]
0x080480c6 <+1>:  xor    eax,edx
0x080480c8 <+3>:  stos   DWORD PTR es:[edi],eax
0x080480c9 <+4>:  loop   0x80480c5 <l1>
```

**d1 (after decode)**

```
0x080480cb <+0>:  pop    eax
0x080480cc <+1>:  cmp    DWORD PTR [eax],0x1337c0de
0x080480d2 <+7>:  jne    0x80480ed <d1+34>
0x080480d4 <+9>:  xor    eax,eax
0x080480d6 <+11>: push   eax
0x080480d7 <+12>: push   0x68732f2f
0x080480dc <+17>: push   0x6e69622f
0x080480e1 <+22>: mov    ebx,esp
0x080480e3 <+24>: push   eax
0x080480e4 <+25>: push   ebx
0x080480e5 <+26>: mov    ecx,esp
0x080480e7 <+28>: xor    edx,edx
0x080480e9 <+30>: mov    al,0xb
0x080480eb <+32>: int    0x80
0x080480ed <+34>: mov    eax,0x1
0x080480f2 <+39>: xor    ebx,ebx
0x080480f4 <+41>: inc    ebx
0x080480f5 <+42>: int    0x80
```

Key observation: Notice how `d1` avoids null bytes in its `execve` payload by pushing `0x68732f2f` (`"//sh"`) and `0x6e69622f` (`"/bin"`) after a zeroed `eax` terminator—POSIX path resolution collapses `//` to `/`. Meanwhile, the comparison checks `DWORD PTR [eax]` against `0x1337c0de`. On **little-endian** x86, the least-significant byte `0xde` sits at `[eax+0]`, followed by `0xc0`, `0x37`, and `0x13`, so you must pass bytes **`\xde\xc0\x37\x13`**.

---

## Solution

1. **Run the binary with the magic 4-byte token** (little-endian):

   ```bash
   /maze/maze3 $(python -c 'print("\xde\xc0\x37\x13")')
   ```

   This satisfies the `cmp [argv[1]], 0x1337c0de` check in decoded `d1`.

2. **Enjoy the shell**, then dump the next password:

   ```bash
   id
   cat /etc/maze_pass/maze3
   ```

   In the playthrough used for this write-up, the password printed was:

   ```
   deekaihiek
   ```

---

## Why this works (tl;dr)

* `fine` calls `sys_mprotect` (`0x7d`) on page `0x8048000` with `RWX` permissions (`0x7`), then `l1` **XOR-decodes** `d1` in place using key `0x12345678`.
* Decoded `d1` checks `argv[1]` for **0x1337c0de** and, on success, invokes **`execve("/bin//sh", ["/bin//sh", NULL], NULL)`** while keeping the SUID effective UID.
* Feeding **`\xde\xc0\x37\x13`** (little-endian 0x1337c0de) flips the branch and spawns a shell.

---

## Alternative inspection with binutils and strace

Before launching `gdb`, a few quick non-interactive checks explain why static disassembly looks broken on disk:

* **`objdump -d -M intel /maze/maze3`**: On disk, the bytes at `0x080480cb` (`d1`) are still XOR-encoded, so `objdump` decodes them into nonsense opcodes or invalid bytes. Seeing `l1` write into `0x080480cb` is the giveaway that runtime unpacking is happening.
* **`readelf -l /maze/maze3`**: Inspecting the ELF program headers shows the code `PT_LOAD` segment starts with `R E` flags (`PF_R | PF_X`), confirming that `fine`'s `mprotect` call is mandatory before `stosd` can write into `.text`.
* **`strace -i /maze/maze3 test`**: Traces the kernel boundary directly and immediately exposes `mprotect(0x8048000, 151, PROT_READ|PROT_WRITE|PROT_EXEC)` before exit. (Remember that `strace` disables the SUID bit under `ptrace`, so use it only for observation, not privilege escalation.)

---

## Troubleshooting quick tips

* If it exits immediately, confirm your argument is **exactly 4 bytes** and **little-endian**:

  ```bash
  python - <<'PY'
  import sys
  sys.stdout.write("\xde\xc0\x37\x13")
  PY
  ```
* If ASLR trips you up while debugging, run under `gdb` with `set disable-aslr on` and set a breakpoint right after the `loop` instruction (`b *0x80480cb`) so you can disassemble `d1` (`x/20i 0x80480cb`) *after* `l1` finishes decoding. (Not required to solve.)
* Make sure your terminal doesn’t mangle bytes; we’re passing raw binary bytes, not a printable ASCII string. Also remember that shell command substitution (`$(...)`) strips trailing NULs and splits on `$IFS` whitespace—none of `\xde`, `\xc0`, `\x37`, `\x13` are NUL or whitespace, so `$(...)` passes all 4 bytes intact.

---

## Hardening note: W^X and modern ELF mitigations

Self-modifying stubs like `maze3` depend on two conditions that modern Linux systems actively restrict:

1. **W^X (Write XOR Execute) enforcement:** Asking `mprotect` to mark a page both writable and executable (`PROT_WRITE | PROT_EXEC`) violates W^X. Hardened kernels, SELinux `execmem` policies, and Linux 6.3+'s `PR_SET_MDWE` (Memory-Deny-Write-Execute) block transitions to `RWX` memory so neither packers nor JIT-spray exploits can rewrite executable pages at runtime.
2. **PIE, ASLR, NX, and safe argument bounds:** `maze3` hardcodes absolute non-PIE virtual addresses (`0x8048060`, `0x80480cb`) and dereferences `argv[1]` (`cmp DWORD PTR [eax], ...`) without verifying `argc >= 2` or `strlen(argv[1]) >= 4`. Invoked with no arguments, `[eax]` dereferences `NULL` (`0x00000000`) and segfaults. Production binaries compile with **PIE + ASLR** (eliminating fixed addresses), **NX** (non-executable stack/heap via `PT_GNU_STACK`), **RELRO**, and explicit bounds checks (`argc` and `memcmp`) before reading argument memory.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨
