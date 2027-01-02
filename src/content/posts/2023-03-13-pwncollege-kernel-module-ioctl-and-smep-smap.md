---
title: "pwn.college — Linux Kernel Security: `ioctl`, `copy_from_user`, SMEP & SMAP"
description: "Auditing custom Linux kernel drivers for unchecked user-space pointers, missing `copy_from_user`, and hardware SMEP/SMAP/KASLR mitigations."
pubDate: "2023-03-20"
slug: "pwncollege-kernel-module-ioctl-and-smep-smap"
category: "Pwn"
series: "pwncollege"
seriesOrder: 10
difficulty: "Advanced"
tags: ["pwncollege","pwn","kernel","linux","mitigations"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Stepping from user-space binaries into the **Linux Kernel Security** module on **pwn.college** shifts the stakes dramatically. Inside a kernel module, there is no per-process crash isolation: a single unchecked pointer dereference or missing bounds check inside an `ioctl` handler executes in ring 0 and puts the entire operating system at risk.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

---

## Navigating the Ring 3 to Ring 0 Boundary

User-space processes communicate with custom character devices (`/dev/labdev`) using `open()`, `read()`, `write()`, and `ioctl(fd, cmd, arg)`. Unlike `read` or `write`, `ioctl` takes a free-form `unsigned long arg`—often cast to a pointer to a custom `struct` in user memory.

Because user space and kernel space share virtual address layout rules on Linux (user pages live in the lower half, kernel pages in the upper half), a buggy driver that dereferences `arg` directly instead of crossing the boundary safely creates three classic classes of vulnerabilities:

1. **Arbitrary pointer dereference / kernel oops** if user space passes an unmapped or kernel-range address.
2. **Kernel stack or heap buffer overflow** if a `length` field inside the user struct is trusted blindly.
3. **Uninitialized kernel stack infoleaks** when a struct containing padding bytes or unzeroed fields is copied back to user space.

---

## Inspecting Vulnerable `ioctl` Handlers in Custom LKMs

Consider a simplified character driver handler modeled on common kernel audit exercises. Notice how both pointer validation and size validation are mishandled:

```c
#include <linux/uaccess.h>
#include <linux/fs.h>

struct lab_msg {
    size_t len;
    char *user_data;
};

static long lab_ioctl(struct file *filp, unsigned int cmd, unsigned long arg) {
    char kbuf[128];
    struct lab_msg req;

    if (copy_from_user(&req, (void __user *)arg, sizeof(req)))
        return -EFAULT;

    // BUG 1: No upper bound against sizeof(kbuf) before copying!
    // BUG 2: Casting req.user_data without __user annotation or access_ok() clarity
    if (cmd == 0x1337) {
        if (copy_from_user(kbuf, (void __user *)req.user_data, req.len))
            return -EFAULT;
        return 0;
    }

    // BUG 3: Copying uninitialized kbuf bytes back to user space leaks stack pointers!
    if (cmd == 0x1338) {
        if (copy_to_user((void __user *)req.user_data, kbuf, sizeof(kbuf)))
            return -EFAULT;
        return 0;
    }
    return -EINVAL;
}
```

Command `0x1337` validates neither `req.len <= sizeof(kbuf)` nor a minimum size, enabling a trivial kernel stack overflow. Meanwhile, command `0x1338` copies an uninitialized `kbuf[128]` straight back to ring 3, leaking residual kernel addresses that undermine **KASLR**.

---

## Hardware Guardrails: SMEP, SMAP, and KASLR

Modern x86_64 kernels pair software hygiene with hardware-enforced CPU flags (configured in `CR4`) and boot randomization:

| Mitigation | Full Name | What It Blocks in Ring 0 |
|---|---|---|
| **SMEP** | Supervisor Mode Execution Prevention | Prevents the kernel from executing instructions mapped on user-space pages (`ret2user`). |
| **SMAP** | Supervisor Mode Access Prevention | Prevents the kernel from reading or writing user-space pages directly without `STAC`/`CLAC` inside `copy_from_user`/`copy_to_user`. |
| **KASLR** | Kernel Address Space Layout Randomization | Randomizes kernel `.text`, module, and `physmap` base addresses on each boot. |

**SMAP** is especially relevant to `ioctl` auditing: if a driver author forgets `copy_from_user()` and tries `memcpy(kbuf, (void *)arg, 16)` directly, a CPU with SMAP enabled immediately raises a page fault (`BUG: unable to handle page fault for address... SMAP violation`) instead of silently reading ring-3 memory.

---

## Lab Inspection with QEMU, `/proc/cpuinfo`, and `dmesg`

Inside the pwn.college QEMU environment, you can verify active kernel mitigations and inspect fault telemetry after testing malformed `ioctl` arguments:

```bash
grep -m1 -oE '\b(smep|smap)\b' /proc/cpuinfo
cat /proc/cmdline
sysctl kernel.kptr_restrict kernel.dmesg_restrict
```

```text
smep
smap
console=ttyS0 nokaslr pti=on quiet
kernel.kptr_restrict = 2
kernel.dmesg_restrict = 1
```

When a driver triggers a bad user-pointer access or stack canary/KASAN violation in a test VM, `dmesg` pinpoints the exact faulting instruction and `CR4` state:

```text
[   14.882104] BUG: unable to handle page fault for address: 00007ffc4219a000
[   14.882411] #PF: supervisor read access in kernel mode
[   14.882690] #PF: error_code(0x0001) - permissions violation
[   14.883012] RIP: 0010:lab_ioctl+0x4a/0x90 [labdrv]
```

---

## Writing Defensive Kernel Driver Interfaces

A hardened `ioctl` handler separates untrusted user structures cleanly, caps all lengths before copying, and zeroes kernel stack buffers prior to any `copy_to_user`:

```c
#define LAB_MAX_LEN 128U

static long safe_lab_ioctl(struct file *filp, unsigned int cmd, unsigned long arg) {
    char kbuf[LAB_MAX_LEN];
    struct lab_msg req;

    if (copy_from_user(&req, (void __user *)arg, sizeof(req)))
        return -EFAULT;

    if (req.len == 0 || req.len > sizeof(kbuf))
        return -EINVAL;

    memset(kbuf, 0, sizeof(kbuf));

    switch (cmd) {
    case 0x1337:
        if (copy_from_user(kbuf, (void __user *)req.user_data, req.len))
            return -EFAULT;
        return 0;
    case 0x1338:
        strscpy(kbuf, "status:ok", sizeof(kbuf));
        if (copy_to_user((void __user *)req.user_data, kbuf, req.len))
            return -EFAULT;
        return 0;
    default:
        return -ENOTTY;
    }
}
```

### Defensive Takeaways
- **Never dereference user pointers directly:** Always pass `__user` pointers through `copy_from_user()` and `copy_to_user()`.
- **Zero-initialize stack structs and buffers:** `memset()` prevents padding and residual stack frames from leaking KASLR pointers.
- **Lock down `/dev/*` permissions and harden sysctls:** Restrict device node access via `udev` rules and keep `kptr_restrict=2`, `dmesg_restrict=1`, SMEP, SMAP, and KASLR enabled in production.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
