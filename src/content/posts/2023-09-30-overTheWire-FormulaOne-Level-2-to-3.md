---
title: "OverTheWire FormulaOne Level 2 → — Level 3"
description: "A step by step tutorial for OverTheWire FormulaOne Level 2 → Level 3."
pubDate: "2025-09-09"
slug: "overTheWire-FormulaOne-Level-2-to-3"
category: "Pwn"
series: "formulaone"
seriesOrder: 3
difficulty: "Advanced"
tags: ["overthewire", "pwn", "networking", "sockets", "format-string", "automation", "pwntools"]
officialUrl: "https://overthewire.org/wargames/formulaone/formulaone3.html"
comments: true
readingTime: 5
---

## Login

We now have the credentials for **formulaone2**.

```bash
ssh formulaone2@formulaone.labs.overthewire.org -p 2232
# password: OvQAKUM3BrvbH4pKjBJBCOUpTGSDjNum
```

---

## Task

The goal is to exploit the binary `formulaone3` in order to retrieve the password for **formulaone3**.

---

## A little bit of Theory

Inside `/formulaone/`, we find both the compiled `formulaone3` binary and its C source file `formulaone3.c`. On disk, `formulaone3` has the **setuid** bit enabled and is owned by `formulaone3`. When our shell (`formulaone2`) executes it via `execve()`, the Linux kernel's VFS and binfmt handlers check the file mode (`st_mode & S_ISUID`) and elevate the new process's effective UID (`euid`) and saved set-user-ID (`suid`) to `formulaone3`, while keeping the real UID (`ruid`) as `formulaone2`. Because `/etc/formulaone_pass/formulaone3` is readable only by `formulaone3`, hijacking control flow inside this process lets us read the password file under that elevated `euid`.

### System V Shared Memory & the TOCTOU Double-Fetch

Reading `formulaone3.c` shows that `doecho()` attaches a **System V Shared Memory (`shm`)** segment using `shmget()` and `shmat(..., SHM_EXEC)` with world-accessible permissions (`IPC_CREAT | 0777`). Two buffers sit in different memory regions:

* `echo->ptr[1024]` inside the shared memory segment (writable by any local user, and mapped executable because of `SHM_EXEC`)
* `char buf[256]` allocated on `doecho()`'s local stack frame

Before copying bytes from shared memory onto the stack, `doecho()` runs a bounds check:

```c
if (echo->sz < sizeof(buf))
```

and immediately follows it with `memcpy(buf, echo->ptr, echo->sz)`.

This is a textbook **Time-of-Check to Time-of-Use (TOCTOU)** double-fetch vulnerability. Notice that `sizeof(buf)` evaluates to `size_t` (unsigned `256`), so C's usual arithmetic conversions promote `echo->sz` to unsigned for the comparison—meaning a negative integer cannot bypass the check. However, `echo->sz` lives in shared physical pages mapped into both our attacker process and the SUID victim process, rather than being cached in a private register or local variable. The CPU reads `echo->sz` twice from memory:

1. **Check time:** `echo->sz` is `255` (`< 256`), so the branch enters the `if` block.
2. **Use time:** Between the comparison and the `memcpy()` argument push, our racing process overwrites `echo->sz` with a value `> 256`.

### 32-bit x86 Stack Frame & `SHM_EXEC`

When `memcpy` copies more than 256 bytes into `buf`, it writes sequentially toward higher stack addresses—clobbering local variables, the saved frame pointer (`EBP`), and the saved return address (`EIP`):

```text
Low addresses (ESP)
+---------------------------+
| char buf[256]             |  <-- memcpy writes upward
+---------------------------+
| padding / int shmid       |
+---------------------------+
| Saved EBP (4 bytes)       |
+---------------------------+
| Saved EIP (ret addr)      |  <-- overwritten to point into SHM
+---------------------------+
High addresses
```

Once `doecho()` executes its `ret` instruction, the CPU pops our overwritten address into `EIP`. Because `NX` is enabled on the stack, jumping straight into `buf` triggers a segmentation fault on instruction fetch. Instead, `shmat(shmid, NULL, SHM_EXEC)` grants `PROT_EXEC` on the shared memory segment itself, giving us a writable and executable staging area (`echo->ptr`) to hold shellcode for reading `/etc/formulaone_pass/formulaone3`.

---

## Solution

### Step 1 — Proof of Concept

We write a small C helper that loops and alternates `sz` between a passing value and an overflowing value in the shared segment:

```c
shared_memory->sz = 255;   // passes the check
usleep(500);
shared_memory->sz = 510;   // triggers overflow
```

While the helper toggles `echo->sz` in the background, invoking `/formulaone/formulaone3` occasionally hits the narrow instruction window after the `cmp` branch (and `printf("The msg is...\n")`) but before `memcpy` reads `echo->sz` onto the stack as its third argument. Observing `SIGSEGV` crashes confirms we are overwriting saved `EBP`/`EIP` on the stack.

Before writing the final payload, you can also inspect the binary with `objdump -d -M intel /formulaone/formulaone3` (to locate `buf`'s exact `[ebp-offset]` in `doecho`) and `readelf -l /formulaone/formulaone3` (to verify `GNU_STACK` is `RW` and the binary is a fixed-address `ET_EXEC`).

---

### Step 2 — Crafting the Exploit

Security check via `checksec`:

```
RELRO         Partial RELRO
STACK CANARY  No canary
NX            Enabled
PIE           No
```

NX means we can't execute instructions directly on the stack, so we stage our shellcode inside the `SHM_EXEC`-mapped shared memory buffer and redirect `doecho()`'s return address there. With `PIE` disabled (`No`), code addresses in the main binary are fixed, and with `No canary`, nothing guards the boundary between `buf` and saved `EIP`.

We generate 32-bit x86 Linux shellcode with pwntools (`open` + `sendfile` to stdout):

```bash
pwn shellcraft cat /etc/formulaone_pass/formulaone3 -f d
```

---

### Step 3 — Final Exploit

We assemble the shared-memory payload with three parts:

1. **NOP sled (`0x90` bytes)** — pads the front of `echo->ptr` so minor virtual-address differences in `shmat()` still slide cleanly into the payload.
2. **Shellcode** — reads `/etc/formulaone_pass/formulaone3` directly via syscalls (`int 0x80`) and writes it to `stdout`, avoiding the need to spawn an interactive `/bin/sh` that could drop privileges or hang in a race loop.
3. **Return address overwrite** — placed at the saved `EIP` offset past the 256-byte `buf` (and any padding/`shmid` + saved `EBP`), pointing into the NOP sled inside shared memory.

Running `/formulaone/formulaone3` repeatedly against the racing writer lands in the TOCTOU window within a few tries. Notice that even if `printf("%s\n", buf)` stops printing at the first null byte, `memcpy()` still copies all `echo->sz` bytes unconditionally, so null bytes inside addresses or shellcode do not truncate the overflow.

---

### Step 4 — Success 🎉

We get the password for **formulaone3**:

```
Liqb5fEvP7IjKWZpoFOdYfQT494msxyv
```


---

## Troubleshooting Quick Tips

* **Segfault only** → Adjust `usleep()` timings or check the exact saved-`EIP` offset in `objdump`/`gdb` (`buf` size plus local padding and saved `EBP`).
* **No output** → Verify `ipcs -m` shows the shared memory segment with the expected key (`argv[1][0] & 3`) and that the shellcode bytes sit before the overwritten `EIP`.
* **Wrong address / crash in `printf` or `ret`** → Ensure the overwritten return address points inside the NOP sled of the victim's `shmat()` mapping, and remember `strace` cannot trace SUID privilege elevation cleanly unless run as the target user.

---

## Defensive takeaway: eliminating double-fetch races and W^X violations

Two separate design mistakes combine to make `formulaone3` exploitable, and fixing either one breaks the chain:

1. **Single-fetch validation:** Never validate a field in shared or user-controlled memory and then re-read it for the actual copy. Copying `size_t len = echo->sz;` into a local variable once—checking `if (len < sizeof(buf))` and passing `len` to `memcpy`—eliminates the TOCTOU window completely.
2. **Least-privilege IPC & `W^X`:** Creating shared memory with `0777` lets unrelated local accounts tamper with control data, and passing `SHM_EXEC` violates Write-XOR-Execute (`W^X`) by creating a writable, executable region that bypasses `NX`.

On modern Linux builds, compiler and OS hardening—stack canaries (`-fstack-protector-strong`), Position Independent Executables (`-fPIE -pie`), and full ASLR randomizing `shmat()` mappings—further prevent deterministic return-address hijacks even when a memory corruption bug exists.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

