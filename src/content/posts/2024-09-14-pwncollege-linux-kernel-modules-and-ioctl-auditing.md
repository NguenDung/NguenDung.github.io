---
title: "pwn.college — Linux Kernel Modules, copy_from_user & ioctl Security"
description: "How user-space interacts with Linux kernel drivers via /dev and ioctl, and the essential rules around copy_from_user, reference counting, and SMEP/SMAP."
pubDate: "2024-09-14"
slug: "pwncollege-linux-kernel-modules-and-ioctl-auditing"
category: "Pwn"
series: "pwncollege"
seriesOrder: 10
difficulty: "Advanced"
tags: ["pwncollege", "kernel", "linux", "pwn", "mitigations", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **pwn.college — Linux Kernel Modules, copy_from_user & ioctl Security**, focusing on **User/kernel memory separation, ioctl validation, and SMEP/SMAP** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## 1. Core Concept & Architecture

How user-space interacts with Linux kernel drivers via /dev and ioctl, and the essential rules around copy_from_user, reference counting, and SMEP/SMAP.

### Why This Matters in Practice
Dereferencing user pointers directly or skipping bounds checks inside custom kernel drivers compromises the highest privilege boundary on the host.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | User/kernel memory separation, ioctl validation, and SMEP/SMAP |
| **Difficulty** | Advanced |
| **Key Tags** | `#pwncollege` · `#kernel` · `#linux` · `#pwn` · `#mitigations` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```c
// Always copy user structs cleanly and validate length bounds inside kernel handlers
struct req_hdr hdr;
if (copy_from_user(&hdr, (void __user *)arg, sizeof(hdr)))
    return -EFAULT;
if (hdr.len == 0 || hdr.len > MAX_SAFE_LEN)
    return -EINVAL;
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Validate all user-supplied lengths and indices strictly after copy_from_user.
- **Check:** Keep kernel SMEP, SMAP, KASLR, and kernel lockdown enabled.
- **Check:** Restrict /dev device permissions with udev rules and minimal capabilities.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/homelab/Suiw.gif)
