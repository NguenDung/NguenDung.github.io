---
title: "pwn.college — Sandboxing Linux Processes with seccomp-bpf Allow-Lists"
description: "Designing tight seccomp-bpf syscall filters, avoiding 32-bit compat architecture confusion, and combining namespaces with no_new_privs."
pubDate: "2024-10-08"
slug: "pwncollege-seccomp-bpf-sandboxing-design"
category: "Linux"
series: "pwncollege"
seriesOrder: 11
difficulty: "Advanced"
tags: ["pwncollege", "seccomp", "linux", "docker", "mitigations", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **pwn.college — Sandboxing Linux Processes with seccomp-bpf Allow-Lists**, focusing on **Kernel syscall filtering, AUDIT_ARCH verification, and privilege reduction** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Core Concept & Architecture

Designing tight seccomp-bpf syscall filters, avoiding 32-bit compat architecture confusion, and combining namespaces with no_new_privs.

### Why This Matters in Practice
Overly broad syscall denylists miss alternative syscalls (openat2, execveat) or fail to verify the CPU architecture field in BPF filters.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Kernel syscall filtering, AUDIT_ARCH verification, and privilege reduction |
| **Difficulty** | Advanced |
| **Key Tags** | `#pwncollege` · `#seccomp` · `#linux` · `#docker` · `#mitigations` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```c
// Always verify AUDIT_ARCH_X86_64 first and use a strict allow-list with libseccomp
scmp_filter_ctx ctx = seccomp_init(SCMP_ACT_KILL_PROCESS);
seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(read), 0);
seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(write), 0);
seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(exit_group), 0);
seccomp_load(ctx);
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Default to KILL_PROCESS or ERRNO and explicitly allow only required syscalls.
- **Check:** Verify AUDIT_ARCH in raw BPF filters so compat syscall numbers cannot bypass rules.
- **Check:** Combine seccomp with PR_SET_NO_NEW_PRIVS, unprivileged users, and read-only mounts.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
