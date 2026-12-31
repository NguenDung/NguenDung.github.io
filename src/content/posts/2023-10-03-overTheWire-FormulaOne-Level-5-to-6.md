---
title: "OverTheWire FormulaOne — Level 5 → 6"
description: "The final chapter in the FormulaOne series — Level 5 → 6. Spoiler: this challenge is unplayable on modern systems, marking the end of the FormulaOne wargame."
pubDate: "2025-10-14"
slug: "overTheWire-FormulaOne-Level-5-to-6"
category: "Pwn"
series: "formulaone"
seriesOrder: 6
difficulty: "Advanced"
tags: ["overthewire", "pwn", "networking", "sockets", "rop", "mitigations", "ssh"]
officialUrl: "https://overthewire.org/wargames/formulaone/formulaone6.html"
comments: true
readingTime: 5
---

## Login

```bash
ssh formulaone5@formulaone.labs.overthewire.org -p 2232
# password: (would normally be from Level 4 → 5)
```

---

## Task

In the original OverTheWire FormulaOne progression, this stage would take us from **formulaone5** to **formulaone6** by exploiting the challenge binary compiled from `nemo1.c`.
Unlike earlier levels that focus on live sockets, race conditions, or shared memory, Level 5 → 6 serves as a post-mortem on toolchain evolution: the binary's own safety check refuses to run the vulnerable path when compiled with modern GCC.

---

## Reality Check

This is where the **FormulaOne wargame effectively ends**.

The provided `nemo1.c` contains a runtime guard near the start of execution:

```c
if((long)&buf2 > (long)&mfptrr) {
    printf("[!] Sorry, it's unlikely you can exploit this with your version of gcc.\n");
    exit(1);
}
```

That single pointer comparison explains why the level stops cold. On x86 Linux, stack frames grow downward (toward lower memory addresses), whereas sequential writes into a local buffer like `buf2` advance upward (toward higher memory addresses). For an overflow in `buf2` to corrupt the local function pointer `mfptrr` inside the same stack frame, `mfptrr` must sit at a **higher** address than `buf2` (`&buf2 < &mfptrr`).

That vulnerable layout only appeared naturally under **very old GCC versions** (circa 2005, GCC 3.x era) that placed locals roughly in declaration order. Modern GCC packs character buffers at higher addresses—closer to the stack canary, saved frame pointer, and return address—and places pointers like `mfptrr` beneath them.

As a result:

* On current OverTheWire servers, `(long)&buf2 > (long)&mfptrr` evaluates to true, so the binary exits immediately and the exploit path is **not reachable**.
* The `formulaone6` login user does not exist on the live server, meaning FormulaOne officially stops at Level 5.

---

## Under the Hood: Stack Frame Layout & Function Pointers

To see why that single inequality breaks the entire attack, compare how the same C locals sit inside a function's stack frame across compiler eras:

```text
Legacy GCC (circa 2005)               Modern GCC (reordered locals)
Low addresses                         Low addresses
  |  ...                                |  ...
  |  buf2[0..N]   <-- write starts      |  mfptrr       <-- below buf2; unreachable
  |  mfptrr       <-- overwritten!      |  buf2[0..N]   <-- write starts
  |  saved EBP                          |  stack canary (if enabled)
  |  saved EIP (return addr)            |  saved EBP / RBP
High addresses                        |  saved EIP / RIP
                                      High addresses
```

Although each `CALL` pushes a new frame downward toward lower addresses, functions like `strcpy`, `sprintf`, or `memcpy` still copy bytes forward from `&buf2[0]` toward higher addresses.

Under the intended 2005-era binary, the exploit relied on three pieces lining up:

1. **Passing payload data via `func1` and environment variables:** On 32-bit Linux, the kernel copies `argv` and `envp` strings onto the top of the process stack during `execve`. Early wargames routinely read attacker-controlled environment variables into local stack buffers inside helper functions like `func1`, or used environment strings as predictable high-address storage for shellcode.
2. **Corrupting `mfptrr` instead of saved `EIP`:** Rather than smashing the saved return address and waiting for the function epilogue's `ret`, overflowing `buf2` overwrote the adjacent function pointer `mfptrr`.
3. **Hijacking the indirect call:** When the program subsequently invoked `(*mfptrr)(...)`, the CPU executed an indirect call (`call *%eax` or `call *offset(%ebp)`), transferring control directly to the overwritten address.

Because the target was an intra-frame pointer rather than the saved return address, the bug depended on `mfptrr` sitting above `buf2`. Once GCC changed its stack-slot ordering rules, the precondition vanished.

---

## Companion Inspection & Troubleshooting Notes

Even when a binary prints an early bailout message, verifying the compiled layout directly is good practice:

* **Disassembly with `objdump`:** Running `objdump -d -M intel <binary>` lets you inspect the function prologue and read the `[ebp - X]` or `[rbp - X]` offsets used to compute `&buf2` and `&mfptrr` before the comparison. Checking those offsets confirms which variable sits closer to the saved frame pointer.
* **Mitigation checks with `readelf` / `checksec`:** Examining the ELF headers via `readelf -l <binary>` (`GNU_STACK` flags) and symbol references via `readelf -s <binary>` (looking for `__stack_chk_fail`) shows which compiler and OS protections are active alongside variable reordering.
* **Dynamic inspection in `gdb`:** Breaking right before the comparison in `gdb` and printing `p &buf2` and `p &mfptrr` gives exact stack addresses and byte offsets.
* **Local rebuild gotcha:** Recompiling `nemo1.c` today with `-fno-stack-protector` and `-m32` disables canaries and restores 32-bit addressing, yet modern GCC still applies its stack-slot packing rules. Reproducing the legacy layout reliably requires either an old GCC toolchain or wrapping both locals in a `struct` (since C guarantees ascending field addresses within a struct, whereas standalone local variables have no guaranteed order).

---

## Why There Is No Playable Solution

There is no solvable path on today's FormulaOne servers—the official stance is that **FormulaOne ends at Level 5**.

Understanding why the runtime guard fires is the real takeaway of this stage: exploitability is never a property of C source code alone. It depends on the source code **plus** the compiler's frame layout, ABI rules, and kernel protections.

---

## Hardening Note: How Modern Compilers Prevent This

The fact that `nemo1.c` refuses to run its vulnerable path highlights several layered defenses on modern Linux systems:

* **Stack-frame variable reordering:** Modern GCC and Clang place arrays and character buffers at higher stack addresses than pointers and scalar locals. Even without a stack canary, an upward buffer overflow cannot reach intra-frame function pointers or privilege flags placed below the buffer.
* **Stack Smashing Protector (`-fstack-protector-strong`):** Inserts a randomized canary value between local buffers and saved control data (`EBP`/`RBP` and `EIP`/`RIP`), calling `__stack_chk_fail` to abort before `ret` if corrupted.
* **Non-Executable Stack (`NX` / `W^X`):** Marks the stack segment non-executable via the hardware `NX` bit and ELF `PT_GNU_STACK` flags, blocking shellcode placed in stack buffers or `envp` strings.
* **ASLR and PIE (`-fPIE -pie`):** Randomizes stack, heap, shared library, and binary addresses on every `execve`, breaking fixed-address jumps.
* **Bounds-checked APIs:** At the source level, replacing unbounded string/memory copies with explicit length checks eliminates the overflow before compiler mitigations ever need to catch it.

---

## Wrapping Up FormulaOne

That closes out the FormulaOne series:

* **Levels 0 → 4** walked through practical exploitation primitives across sockets, race conditions, shared memory, and stack smashing.
* **Level 5 → 6** stands as a historical artifact showing how sensitive classic exploits are to compiler evolution.

Even without a playable target binary, seeing the compiler-driven break firsthand reinforces why toolchain hardening matters.

---

## Next Adventures

If you enjoyed FormulaOne, consider moving on to:

* [Maze](https://overthewire.org/wargames/maze/) (advanced binary exploitation)
* [Utumno](https://overthewire.org/wargames/utumno/) (heap tricks & shellcode)
* [Narnia](https://overthewire.org/wargames/narnia/) (classic overflows)

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

