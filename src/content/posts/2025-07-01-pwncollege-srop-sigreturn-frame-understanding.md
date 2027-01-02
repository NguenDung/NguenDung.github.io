---
title: "pwn.college — SROP Concepts: Signal Frames & Kernel Return Verification"
description: "Understanding rt_sigreturn frames and strict seccomp syscall filtering — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-07-29"
slug: "pwncollege-srop-sigreturn-frame-understanding"
category: "Pwn"
series: "pwncollege"
seriesOrder: 15
difficulty: "Advanced"
tags: ["pwncollege", "pwn", "rop", "kernel"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In **pwn.college**'s advanced ROP track, **SROP (Sigreturn-Oriented Programming)** always turns heads because it lets a single syscall reset *every* general-purpose register at once. Let's look under the hood at how Linux constructs an `rt_sigframe` during POSIX signal delivery, why `SYS_rt_sigreturn` trusts user-space stack memory, and how `seccomp-bpf` and hardware shadow stacks defend against it.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## How Linux Delivers and Returns from POSIX Signals

When the Linux kernel delivers an asynchronous signal (such as `SIGUSR1` or `SIGALRM`) to an x86-64 thread, it must pause user execution, run the registered signal handler, and later resume the interrupted context seamlessly. Because the kernel shouldn't waste kernel-side memory storing arbitrary nested signal states per thread, it pushes the entire CPU context onto the **user-space stack**:

1. The kernel pushes an `rt_sigframe` (containing `ucontext_t` / `sigcontext`, floating-point state, and signal mask) onto `RSP`.
2. At `[RSP]`, it places the address of a `libc` trampoline (`__restore_rt`), then jumps to the user's signal handler.
3. When the handler executes `ret`, control enters `__restore_rt`, which sets `RAX = 15` (`SYS_rt_sigreturn`) and executes `syscall`.
4. The kernel pops `rt_sigframe` back off the user stack and restores `RDI`, `RSI`, `RDX`, `RSP`, `RIP`, and `RFLAGS` in one atomic sweep.

---

## Inside the x86-64 rt_sigframe Structure

We can observe a real kernel-built signal frame cleanly in a benign lab program that catches `SIGUSR1`:

```c
// sigframe_inspect.c — compile with: gcc -g sigframe_inspect.c -o sigframe_inspect
#define _GNU_SOURCE
#include <signal.h>
#include <stdio.h>
#include <ucontext.h>
#include <unistd.h>

static void handler(int sig, siginfo_t *info, void *uctx) {
    (void)sig; (void)info;
    ucontext_t *uc = (ucontext_t *)uctx;
    printf("Interrupted RIP = 0x%llx, RSP = 0x%llx\n",
           (unsigned long long)uc->uc_mcontext.gregs[REG_RIP],
           (unsigned long long)uc->uc_mcontext.gregs[REG_RSP]);
}

int main(void) {
    struct sigaction sa = {0};
    sa.sa_sigaction = handler;
    sa.sa_flags = SA_SIGINFO;
    sigaction(SIGUSR1, &sa, NULL);
    raise(SIGUSR1);
    return 0;
}
```

Inspecting the `glibc` restorer trampoline and `sigcontext` layout in `gdb` shows just how minimal the return path is:

```text
(gdb) x/4i __restore_rt
   0x7ffff7dcb520 <__restore_rt>:       mov    rax,0xf
   0x7ffff7dcb527 <__restore_rt+7>:     syscall
   0x7ffff7dcb529 <__restore_rt+9>:     nop

(gdb) ptype /o struct sigcontext
/* offset   | size */  field
/*   40     |   8  */  r8
/*   48     |   8  */  r9
/*  104     |   8  */  rdi
/*  112     |   8  */  rsi
/*  120     |   8  */  rbp
/*  136     |   8  */  rdx
/*  144     |   8  */  rax
/*  152     |   8  */  rcx
/*  160     |   8  */  rsp
/*  168     |   8  */  rip
/*  176     |   8  */  eflags
/*  184     |   2  */  cs   (must equal 0x33 for 64-bit user mode)
```

---

## Why rt_sigreturn Creates a Trust Boundary Risk

Standard x86-64 Linux kernels are stateless across signal returns: `sys_rt_sigreturn` does **not** verify whether a signal was actually delivered before `rt_sigreturn` was called, nor does it cryptographically sign the `sigcontext` structure on the stack.

Consequently, if a binary has a stack overflow and just two minimal gadgets (`pop rax; ret` or a `syscall; ret` gadget with `RAX == 15`), an attacker who controls the stack can place a forged `sigcontext` right after `syscall; ret`. When `rt_sigreturn` executes, the kernel validates segment selectors (`cs = 0x33`, `ss = 0x2b`) and sanitizes privileged `RFLAGS` bits, then faithfully loads all general registers (`RAX`, `RDI`, `RSI`, `RDX`, `RSP`, `RIP`) straight from the forged stack frame — turning zero-gadget binaries into full register control.

---

## Mitigating SROP with Seccomp-BPF and Modern Hardware

Because SROP relies on calling `SYS_rt_sigreturn` (syscall `15`) and then pivoting to another syscall (like `execve`, `mprotect`, or `openat`), **strict syscall allowlisting via `seccomp-bpf`** is the most effective software defense for sandboxed workers and network daemons:

```c
// seccomp_strict_allow.c — gcc seccomp_strict_allow.c -lseccomp -o sandboxed
#include <seccomp.h>
#include <stdio.h>
#include <unistd.h>

int install_worker_seccomp(void) {
    // Default action: kill process immediately on any unlisted syscall
    scmp_filter_ctx ctx = seccomp_init(SCMP_ACT_KILL_PROCESS);
    if (!ctx) return -1;

    // Allow ONLY the minimal I/O and exit syscalls needed by a stateless worker
    // Notice: SYS_rt_sigreturn (15), execve (59), and mprotect (10) are NOT allowed
    int rc = 0;
    rc |= seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(read), 0);
    rc |= seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(write), 0);
    rc |= seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(exit_group), 0);

    if (rc == 0) rc = seccomp_load(ctx);
    seccomp_release(ctx);
    return rc;
}
```

You can verify at runtime that both kernel ASLR, seccomp filtering, and hardware shadow-stack protections (Intel CET `SHSTK`, which prevents stack-based `ret` pivots when enabled by the kernel and glibc) are active:

```bash
# Confirm ASLR is set to full randomization (2)
sysctl kernel.randomize_va_space

# Verify target worker process is running under seccomp filter mode (2)
grep -E "^(Seccomp|NoNewPrivs)" /proc/$(pidof sandboxed)/status
# Expected: NoNewPrivs: 1  and  Seccomp: 2
```

### Defensive Engineering Checklist
- **Deny unnecessary syscalls:** Use `seccomp-bpf` with `SCMP_ACT_KILL_PROCESS` as the default policy; omit `rt_sigreturn` in worker processes that don't handle signals, and block `execve`/`execveat`/`mprotect(PROT_EXEC)`.
- **Preserve stack canaries & ASLR:** Compile with `-fstack-protector-strong -fPIE -pie` so stack overflows cannot reach saved `RIP` without leaking a canary and a code base address first.
- **Adopt hardware CFI:** Target toolchains and kernels supporting Intel CET Shadow Stack (`-fcf-protection=full`) or ARM PAC/BTI to block arbitrary `ret` hijacking before `syscall; ret` can be reached.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/binary/sui.gif)
