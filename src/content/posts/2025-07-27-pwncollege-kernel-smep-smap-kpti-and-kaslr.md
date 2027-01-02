---
title: "pwn.college — Kernel Mitigations: SMEP, SMAP, KPTI, KASLR & CFI Overview"
description: "Verifying kernel boot flags and hardening sysctls (kptr_restrict, dmesg_restrict) — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-08-28"
slug: "pwncollege-kernel-smep-smap-kpti-and-kaslr"
category: "Pwn"
series: "pwncollege"
seriesOrder: 19
difficulty: "Advanced"
tags: ["pwncollege", "pwn", "kernel", "mitigations"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ User-space mitigations like ASLR and stack canaries are only half the story when you step into ring-0 exploitation. In **pwn.college** kernel modules, you quickly see how hardware CPU flags (`SMEP`, `SMAP`), page-table isolation (`KPTI`), address randomization (`KASLR`), and Control Flow Integrity (`CFI`) reshape what a kernel vulnerability can and cannot reach.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## Hardware & Kernel Boundaries in Modern Linux

On x86-64 Linux, user space (Ring 3) and kernel space (Ring 0) historically shared the same virtual address space layout inside `CR3`, separated primarily by the User/Supervisor (`U/S`) bit on page-table entries. Without hardware enforcement, a Ring-0 control-flow hijack could simply jump directly to an executable shellcode page mapped in user space (`ret2usr`), or dereference fake kernel structs staged in user memory.

Modern Linux kernels close those shortcuts by combining CPU-level execution/access barriers with pointer-leak restrictions and compiler-inserted control-flow checks.

---

## SMEP, SMAP, and KPTI: Enforcing Ring-0 Separation

- **SMEP (Supervisor Mode Execution Prevention, `CR4` bit 20):** Causes an immediate page fault if the CPU tries to fetch an instruction from a user-mapped page (`U/S=1`) while running at CPL 0. This kills classic `ret2usr` shellcode jumps, forcing exploits toward kernel ROP or data-only attacks.
- **SMAP (Supervisor Mode Access Prevention, `CR4` bit 21):** Extends the barrier to **data reads and writes** from Ring 0 into user-space pages (`AC` flag in `RFLAGS` must be temporarily raised by `stac`/`clac` inside `copy_from_user`/`copy_to_user`). That blocks staging fake `cred` or `tty_operations` tables directly in userland.
- **KPTI (Kernel Page-Table Isolation):** Splits `CR3` into two page-table sets—one for kernel execution and a minimal trampoline-only table for user mode—mitigating Meltdown-class speculative reads of kernel memory and preventing userland from mapping kernel pages at all.

When SMEP or SMAP catches an unauthorized ring-0 access to a user pointer, the kernel halts the offending thread with an unmistakable fault signature:

```text
BUG: unable to handle page fault for address: 00007ffd4a120000
#PF: supervisor instruction fetch in kernel mode
#PF: error_code(0x0011) - permissions violation
Oops: 0011 [#1] PREEMPT SMP PTI
RIP: 0010:0x00007ffd4a120000
CR4: 0000000000350ef0
```

Notice `CR4: 0x00350ef0` (both bit 20 `SMEP` and bit 21 `SMAP` set) and `error_code(0x0011)` indicating a present page fault triggered by a Ring-0 instruction fetch on a user address.

---

## KASLR, Fine-Grained Randomization, and Kernel CFI

- **KASLR (`CONFIG_RANDOMIZE_BASE`):** Randomizes the base offset of the kernel text, `physmap`, and `vmalloc` regions at boot so hardcoded ROP gadget addresses fail without an infoleak. Note that standard KASLR shifts the entire `.text` section by a single uniform slide—meaning one leaked kernel function pointer resolves every gadget offset unless Function Granular KASLR (`FG-KASLR`) or compiler-level randomization is also in play.
- **Kernel CFI (`CONFIG_CFI_CLANG` / FineIBT):** Validates indirect call targets at runtime against compiler-generated type hashes or landing-pad `endbr64` + hash checks (`IBT` + `kCFI`), sharply shrinking usable gadgets for function-pointer overwrites (`ops->ioctl`, `timer->function`). Without CFI, any kernel pointer overwrite can pivot into arbitrary stack-pivot gadgets; with kCFI enabled, only functions matching the exact expected call signature pass the prologue check.

Remember that **KASLR is only as strong as your infoleak hygiene**. If `/proc/kallsyms` or `dmesg` exposes kernel pointers to unprivileged users, KASLR is neutralized before an exploit even begins. Even subtle side channels—like unmasked `%p` format specifiers in sysfs/procfs files instead of `%pK` or hashed pointers—can hand over the kernel base slide in a single `cat` command.

---

## Auditing Boot Flags, CPU Features, and Hardening Sysctls

On any Linux server or QEMU lab environment, start by verifying both hardware capability exposure and boot command-line overrides (`nokaslr`, `nosmep`, `nosmap`, `pti=off`):

```bash
# 1. Confirm CPU mitigation flags and boot command line
grep -oE '\b(smep|smap|pti)\b' /proc/cpuinfo | sort -u
cat /proc/cmdline
cat /sys/devices/system/cpu/vulnerabilities/meltdown
```

Next, confirm the running kernel config includes structural memory protections and check hardened sysctls so unprivileged users cannot harvest kernel addresses or abuse eBPF/userfaultfd primitives:

```bash
# 2. Verify compile-time kernel hardening options
zgrep -E "CONFIG_(RANDOMIZE_BASE|PAGE_TABLE_ISOLATION|CFI_CLANG|HARDENED_USERCOPY|SLAB_FREELIST_HARDENED)=" \
  /proc/config.gz /boot/config-$(uname -r) 2>/dev/null
```

```ini
# 3. /etc/sysctl.d/99-kernel-hardening.conf
kernel.kptr_restrict = 2
kernel.dmesg_restrict = 1
kernel.unprivileged_bpf_disabled = 1
vm.mmap_min_addr = 65536
vm.unprivileged_userfaultfd = 0
```

Setting `kptr_restrict=2` hides kernel pointers even from privileged readers in `/proc` interfaces, `dmesg_restrict=1` blocks unprivileged kernel log leaks, and `unprivileged_userfaultfd=0` removes one of the most common deterministic race-timing helpers used in kernel heap exploits.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
