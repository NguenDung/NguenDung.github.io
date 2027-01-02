---
title: "pwn.college — Shellcode Labs: Why W^X Memory Policies & NX Are Mandatory"
description: "Auditing mmap/mprotect calls so memory pages are never both writable and executable — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-07-25"
slug: "pwncollege-shellcode-nx-and-w-xor-x-enforced"
category: "Pwn"
series: "pwncollege"
seriesOrder: 14
difficulty: "Intermediate"
tags: ["pwncollege", "pwn", "shellcode", "mitigations"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ In **pwn.college**'s Shellcode Labs, you learn just how fast raw machine-code injection happens when a process leaves memory both writable and executable. Today we're looking at the hardware and OS boundary that stops direct shellcode execution cold: **NX (No-Execute)** and the **W^X (Write XOR Execute)** memory invariant, plus how to audit `mmap`/`mprotect` calls and ELF headers in real software.

![Suisei Intro](/assets/images/homelab/Suiw.gif)

---

## Why Raw Machine Code Injection Worked Historically

Early x86 architectures made no distinction between **readable** and **executable** pages in the page tables. If user input landed in a stack buffer or heap allocation and control flow jumped to that address, the CPU happily fetched and decoded those bytes as instructions.

That created a single-step primitive: write data into memory, redirect `RIP` there, and execute arbitrary syscalls immediately — no ROP gadgets or library leaks required.

---

## Hardware NX and the W^X Memory Invariant

Modern 64-bit CPUs enforce the **NX bit** (bit 63 of x86-64 page table entries, called XD on Intel). When the kernel maps a page without `PROT_EXEC`, any attempt by the CPU to fetch an instruction from that page triggers an immediate `SIGSEGV` fault before a single injected opcode executes.

**W^X (Write XOR Execute)** builds on NX as a strict software policy: **no memory page should ever have `PROT_WRITE` and `PROT_EXEC` (`rwxp`) simultaneously**. Writable data (`stack`, `heap`, `.bss`, `.data`) stays `rw-p`, while compiled instructions (`.text`) stay `r-xp`.

---

## Auditing ELF Segments and Runtime Memory Maps

Before trusting a binary or third-party native library, check two things: the static `PT_GNU_STACK` ELF program header and the live `/proc/<pid>/maps` layout. A single linked assembly object missing `.section .note.GNU-stack,"",@progbits` can silently coerce the linker into marking the entire process stack executable (`RWE`)!

```bash
# 1. Inspect ELF program headers for executable stack or RWX segments
readelf -lW ./lab_binary | grep -E "Type|LOAD|GNU_STACK"

# Expected hardened output (GNU_STACK is RW, NOT RWE):
#   LOAD       0x000000 0x0000000000000000 ... R   0x1000
#   LOAD       0x001000 0x0000000000001000 ... R E 0x1000
#   LOAD       0x003000 0x0000000000003000 ... RW  0x1000
#   GNU_STACK  0x000000 0x0000000000000000 ... RW  0x10

# 2. Check a running process for dangerous rwxp mappings
awk '$2 ~ /w.*x|x.*w/ {print}' /proc/$(pidof lab_binary)/maps
```

If `awk` prints any `rwxp` region (such as `[stack]` or an anonymous `mmap`), that process violates W^X and gives any memory-corruption bug a direct shellcode staging area.

---

## Dangerous mmap and mprotect Patterns in C

Just-in-time (JIT) compilers, plugin loaders, and custom trampolines sometimes violate W^X out of convenience by calling `mmap` with all three flags enabled:

```c
#include <sys/mman.h>
#include <string.h>
#include <stdint.h>

// ANTI-PATTERN: Permanently RWX page violates W^X!
void *alloc_bad_rwx(size_t size) {
    return mmap(NULL, size, PROT_READ | PROT_WRITE | PROT_EXEC,
                MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
}

// HARDENED PATTERN: Map RW -> emit/verify code -> flip to RX (never RWX)
void *publish_jit_code(const uint8_t *validated_code, size_t len) {
    void *page = mmap(NULL, len, PROT_READ | PROT_WRITE,
                      MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (page == MAP_FAILED) return NULL;

    memcpy(page, validated_code, len);

    if (mprotect(page, len, PROT_READ | PROT_EXEC) != 0) {
        munmap(page, len);
        return NULL;
    }
    return page;
}
```

Separating the write phase (`RW`) from the execute phase (`RX`) ensures that once code is published, an attacker with an arbitrary write primitive cannot patch instructions in place.

---

## Enforcing W^X Across Toolchain and Kernel

You can automate W^X verification in CI pipelines so regressions never reach production:

```python
#!/usr/bin/env python3
import subprocess, sys

def audit_elf_wx(binary_path: str) -> bool:
    out = subprocess.check_output(["readelf", "-lW", binary_path], text=True)
    for line in out.splitlines():
        if ("GNU_STACK" in line or "LOAD" in line) and "RWE" in line:
            print(f"[FAIL] W^X violation in {binary_path}: {line.strip()}")
            return False
    print(f"[PASS] No RWE segments found in {binary_path}")
    return True

if __name__ == "__main__":
    sys.exit(0 if audit_elf_wx(sys.argv[1]) else 1)
```

Also enforce `-Wl,-z,noexecstack` in `LDFLAGS` and verify runtime syscalls with `strace -e trace=mmap,mprotect ./binary` during integration tests to catch dynamic `PROT_WRITE | PROT_EXEC` allocations early.

### Key Hardening Takeaways
- **Force non-executable stacks:** Always link with `-Wl,-z,noexecstack` and ensure hand-written `.S`/`.asm` files declare `.note.GNU-stack`.
- **Audit dynamic allocations:** Ban `PROT_WRITE | PROT_EXEC` in `mmap`/`mprotect`; use `RW -> RX` transitions or `memfd_create` dual-mapping if JIT is strictly necessary.
- **Layer kernel policies:** Where supported, enable SELinux `deny_execmem`/`deny_execstack` or seccomp filters blocking `PROT_EXEC` on anonymous mappings for non-JIT services.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/protections/sui.gif)
