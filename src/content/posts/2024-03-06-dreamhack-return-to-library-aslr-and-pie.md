---
title: "Dreamhack — Return to Library: ASLR, PIE & Information Leak Prevention"
description: "Why eliminating memory disclosure bugs is essential for ASLR effectiveness — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-04-17"
slug: "dreamhack-return-to-library-aslr-and-pie"
category: "Pwn"
series: "dreamhack"
seriesOrder: 8
difficulty: "Intermediate"
tags: ["dreamhack", "pwn", "rop", "mitigations"]
officialUrl: "https://dreamhack.io/"
featured: false
comments: true
readingTime: 5
---

Konbanwa, stargazers — **SuiiKawaii** here! 👋✨ Today we are looking at **Dreamhack — Return to Library: ASLR, PIE & Information Leak Prevention**, unpacking why memory randomization collapses the moment a single pointer leaks to stdout. When NX stops us from running shellcode on the stack, knowing where `libc` and the binary live in virtual memory becomes the entire game.

![Suisei Intro](/assets/images/bandit/suipad.gif)

---

## Challenge Context: When NX Meets Randomization

In early stack-overflow exercises, redirecting `RIP` into an executable stack buffer was enough. Once **NX (`W^X`)** marks the stack non-executable, control-flow hijacking shifts to **Return-to-Library (ret2libc)** or **ROP** — reusing legitimate executable pages such as `system()` inside `libc.so.6` or `pop rdi; ret` gadgets already mapped in the process.

To stop attackers from hardcoding those gadget addresses, Linux pairs two separate mechanisms:

| Layer | Controlled By | What It Randomizes |
|---|---|---|
| **ASLR** (`randomize_va_space=2`) | Linux kernel (`mm/mmap.c`) | Stack, heap (`brk`), `mmap` regions, shared libraries (`libc.so.6`), `vDSO` |
| **PIE** (`-fPIE -pie`) | Compiler & Linker (`ET_DYN`) | The main executable's own `.text`, `.rodata`, `.plt`, and `.got` base |

A common misconception in beginner Pwn challenges is assuming ASLR protects the whole binary. If an executable is compiled with `-no-pie` (`ET_EXEC`), its `.text` and `.got.plt` sit at fixed virtual addresses (typically `0x400000`) on every run, even when `randomize_va_space=2` is enabled on the host.

---

## Root Cause: Uninitialized Buffers & Missing Terminators

ASLR relies on keeping the randomized base addresses secret. On x86-64 Linux, user-space `mmap` randomization defaults to 28 bits (`vm.mmap_rnd_bits=28`), meaning `libc` can load at roughly 268 million possible page-aligned bases. Guessing blindly over a socket is impractical — unless the program accidentally prints a pointer back to us.

Two C bugs cause the majority of Dreamhack information leaks:

1. **Reading raw bytes without null-termination (`read` + `puts`/`printf("%s")`)**: Because `read()` does not append `'\0'`, filling a stack buffer right up to a saved frame pointer, stack canary, or return address causes `printf("%s", buf)` to keep printing adjacent stack memory until it hits a zero byte.
2. **Format string injection (`printf(user_buf)`)**: Passing user-controlled bytes as the format parameter lets `%p` specifiers dump registers and stack words directly.

```c
// Vulnerable: stack buffer is uninitialized and not null-terminated after read()
void handle_greeting(void) {
    char name[48];
    write(1, "Name: ", 6);
    ssize_t n = read(0, name, sizeof(name)); // No '\0' appended!
    if (n > 0) {
        printf("Hello, %s!\n", name);        // Reads past name[] into saved RBP / return addr
    }
}

// Defensive: zero-initialize, reserve 1 byte for '\0', and bound output explicitly
void handle_greeting_safe(void) {
    char name[48] = {0};
    write(1, "Name: ", 6);
    ssize_t n = read(0, name, sizeof(name) - 1);
    if (n > 0) {
        name[n] = '\0';
        printf("Hello, %.*s!\n", (int)n, name);
    }
}
```

---

## Lab Inspection: Verifying Page Alignment & Entropy

In an isolated lab, `checksec` and `gdb` (`pwndbg`/`gef`) quickly show which regions change between runs and which bits stay constant. Because ASLR randomizes at **4 KiB (`0x1000`) page granularity**, the lowest 12 bits (three hex nibbles) of any symbol inside `libc.so.6` or a PIE binary never change across executions.

```bash
$ checksec --file=./rtl_demo
    Arch:     amd64-64-little
    RELRO:    Full RELRO
    Stack:    Canary found
    NX:       NX enabled
    PIE:      PIE enabled

$ gdb -q ./rtl_demo
pwndbg> starti
pwndbg> vmmap libc.so.6
LEGEND: STACK | HEAP | CODE | DATA | RWX | RODATA
    0x7ffff7d80000     0x7ffff7da8000 r--p    28000      0 /usr/lib/x86_64-linux-gnu/libc.so.6
    0x7ffff7da8000     0x7ffff7f3d000 r-xp   195000  28000 /usr/lib/x86_64-linux-gnu/libc.so.6
pwndbg> p system
$1 = {<text variable, no debug info>} 0x7ffff7dd0d70 <__libc_system>
```

Notice the offset invariant: `0x7ffff7dd0d70 - 0x7ffff7d80000 = 0x50d70`. Even on a production server with full ASLR, leaking *any* single `libc` pointer (for instance, the return address inside `__libc_start_call_main` sitting on the stack) immediately reveals the exact `libc` base once you subtract its known fixed offset in that `libc` build.

To verify in CI or a lab harness that a patched binary does not expose residual stack pointers across repeated inputs, you can run a quick boundary probe:

```python
import subprocess

def check_no_stack_leak(binary_path: str) -> None:
    payload = b"A" * 48  # Exact buffer boundary, no trailing NUL
    proc = subprocess.run(
        [binary_path],
        input=payload,
        capture_output=True,
        timeout=2,
        check=False,
    )
    marker = b"Hello, " + payload
    idx = proc.stdout.find(marker)
    assert idx != -1, "Expected greeting output not found"
    trailing = proc.stdout[idx + len(marker):]
    # Patched binary must stop cleanly before leaking high stack/libc bytes
    assert trailing.startswith(b"!\n"), f"Unexpected leaked bytes: {trailing!r}"

if __name__ == "__main__":
    check_no_stack_leak("./rtl_demo_patched")
    print("Boundary check passed: zero trailing pointer bytes leaked.")
```

---

## Hardening & Key Takeaways

ASLR and PIE are **probabilistic mitigations**, not security boundaries on their own. Keeping them effective requires eliminating every silent disclosure primitive alongside compiler and kernel hardening:

```bash
# 1. Verify kernel ASLR & maximum mmap entropy on Linux hosts
sysctl kernel.randomize_va_space   # Must be 2 (full stack, heap, mmap, brk randomization)
sysctl vm.mmap_rnd_bits            # Prefer 32 on x86-64 kernels that support it

# 2. Compile C services with full position independence and format checks
gcc -O2 -Wall -Wextra -Werror=format-security \
    -fstack-protector-strong -D_FORTIFY_SOURCE=3 \
    -fPIE -pie -Wl,-z,relro,-z,now -o rtl_demo_patched main.c
```

- **Zero-initialize stack buffers and heap structs** (`= {0}` or `calloc`) before populating them, especially when structs contain compiler padding bytes that `memcpy` or `write` might later serialize over a socket.
- **Always reserve space for NUL terminators** when mixing byte-oriented I/O (`read`, `recv`) with C string consumers (`printf("%s")`, `strlen`, `strcpy`).
- **Enable PIE everywhere** (`-fPIE -pie`), so non-randomized `.plt` or `.got` entries cannot be abused as an anchor to leak `libc` pointers.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
