---
title: "pwn.college — Linux Kernel Modules, copy_from_user & ioctl Security"
description: "How user-space interacts with Linux kernel drivers via /dev and ioctl, and the essential rules around copy_from_user, reference counting, and SMEP/SMAP."
pubDate: "2024-11-07"
slug: "pwncollege-linux-kernel-modules-and-ioctl-auditing"
category: "Pwn"
series: "pwncollege"
seriesOrder: 5
difficulty: "Advanced"
tags: ["pwncollege", "kernel", "linux", "pwn", "mitigations", "sql-injection"]
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ Moving from user-space binaries into kernel modules on **pwn.college** shifts the entire threat model: a single unchecked pointer or integer bug inside a `.ko` driver crosses directly into Ring 0. In this field note, we dissect how `/dev` character devices handle `ioctl` requests, why `copy_from_user` and TOCTOU bugs happen, and how hardware mitigations like SMEP and SMAP interact with driver code.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

## Kernel Driver Attack Surface & Trust Boundary

A Linux character device registers a `struct file_operations` table that exposes entry points (`open`, `read`, `write`, `unlocked_ioctl`, `release`) to any process permitted to open `/dev/<device>`. When user space invokes `ioctl(fd, cmd, arg)`, the kernel transitions into `unlocked_ioctl(struct file *filp, unsigned int cmd, unsigned long arg)`.

Here `arg` is typically a raw user-space virtual address cast to `unsigned long`. The kernel shares virtual address space with the active process (with user pages in the lower canonical half and kernel pages in the upper canonical half), which makes direct dereferencing tempting — and catastrophically unsafe:
- A malicious caller can pass a **kernel-space address** as `arg` to turn a driver read/write into an arbitrary kernel memory primitive.
- Even if the pointer resides in user space, another thread in the same process can `munmap` or mutate the underlying pages concurrently.

## Dissecting ioctl Handlers & TOCTOU Pitfalls

Consider a classic flawed `unlocked_ioctl` pattern commonly audited in kernel challenges:

```c
// VULNERABLE: double-fetch TOCTOU and unchecked arithmetic overflow
struct vuln_req {
    size_t len;
    char   data[];
};

static long vuln_ioctl(struct file *filp, unsigned int cmd, unsigned long arg)
{
    struct vuln_req __user *ureq = (struct vuln_req __user *)arg;
    size_t len;
    char *kbuf;

    // Bug 1: direct copy without checking return value, followed by second fetch later
    if (get_user(len, &ureq->len))
        return -EFAULT;

    // Bug 2: integer wraparound if len is near SIZE_MAX
    kbuf = kmalloc(sizeof(struct vuln_req) + len, GFP_KERNEL);
    if (!kbuf)
        return -ENOMEM;

    // Bug 3: user thread can swap ureq->len between get_user() and this copy!
    if (copy_from_user(kbuf, ureq, sizeof(struct vuln_req) + len)) {
        kfree(kbuf);
        return -EFAULT;
    }
    return 0;
}
```

Beyond the integer overflow on `sizeof(struct vuln_req) + len`, this handler suffers from a **double-fetch (TOCTOU)** race: a second thread can overwrite `ureq->len` after the initial `get_user` validation, causing the copied header to disagree with the allocated buffer size.

## Memory Isolation: copy_from_user, SMEP, and SMAP

Modern x86-64 Linux kernels enforce two hardware defenses via `CR4` control register bits:
- **SMEP (Supervisor Mode Execution Prevention):** Causes a kernel fault if Ring 0 attempts to execute instructions located on user-space pages (blocking direct `ret2usr` shellcode).
- **SMAP (Supervisor Mode Access Prevention):** Causes a fault if Ring 0 reads or writes user-space pages directly without temporarily clearing `RFLAGS.AC` via `stac`/`clac`.

`copy_from_user()` and `copy_to_user()` are the sanctioned primitives that validate the address range (`access_ok()`), toggle `stac`/`clac` safely for SMAP, and register exception-table fixup entries so bad user pointers return `-EFAULT` cleanly instead of triggering a kernel panic.

## Safe Driver Implementation & Reference Counting

A hardened `ioctl` handler reads the user header **once** into a kernel stack/heap struct, validates bounds with overflow-safe helpers, scrubs any response structs before `copy_to_user()` (preventing kernel stack/heap infoleaks), and tracks shared driver objects with `kref`:

```c
#include <linux/uaccess.h>
#include <linux/slab.h>
#include <linux/overflow.h>
#include <linux/kref.h>

#define MAX_PAYLOAD_LEN 4096

struct safe_req_hdr {
    __u32 len;
    __u32 flags;
};

static long safe_ioctl(struct file *filp, unsigned int cmd, unsigned long arg)
{
    struct safe_req_hdr hdr;
    size_t total_sz;
    u8 *kbuf;

    if (!capable(CAP_SYS_ADMIN))
        return -EPERM;

    if (copy_from_user(&hdr, (void __user *)arg, sizeof(hdr)))
        return -EFAULT;

    if (hdr.len == 0 || hdr.len > MAX_PAYLOAD_LEN)
        return -EINVAL;

    if (check_add_overflow(sizeof(hdr), (size_t)hdr.len, &total_sz))
        return -EOVERFLOW;

    // Zero-initialize kernel heap buffer to prevent uninitialized infoleaks
    kbuf = kzalloc(total_sz, GFP_KERNEL);
    if (!kbuf)
        return -ENOMEM;

    if (copy_from_user(kbuf + sizeof(hdr),
                       (u8 __user *)arg + sizeof(hdr), hdr.len)) {
        kfree(kbuf);
        return -EFAULT;
    }

    memcpy(kbuf, &hdr, sizeof(hdr)); // Use validated single-fetch header
    /* ... process kbuf safely ... */
    kfree(kbuf);
    return 0;
}
```

When a driver stores per-device or per-session state shared across threads, pair `mutex_lock()` with `kref_get()` / `kref_put()` so concurrent `ioctl` and `release` calls never produce a Use-After-Free in `kmalloc-*` slab caches.

## Kernel Auditing & Runtime Verification

Before trusting any custom kernel module in a lab or production host, verify CPU mitigations, device permissions, and kernel hardening flags:

```bash
# Verify SMEP, SMAP, and PTI/KASLR state on the target VM
grep -Eo 'smep|smap|pti' /proc/cpuinfo | sort -u
cat /proc/cmdline
# Expected flags include: pti=on kaslr (and absent: nosmep nosmap nokaslr)

# Confirm /dev node is not world-accessible (0666)
ls -l /dev/custom_drv
# Expected: crw-rw---- 1 root drvusers 240, 0 ... /dev/custom_drv

# Check kernel log for KASAN/UBSAN warnings during fuzzing or boundary tests
dmesg -T | grep -iE 'KASAN|UBSAN|BUG:|usercopy'
```

During development, compile test kernels with `CONFIG_KASAN=y`, `CONFIG_UBSAN=y`, `CONFIG_HARDENED_USERCOPY=y`, and `CONFIG_FORTIFY_SOURCE=y` so out-of-bounds `copy_from_user` calls fail loudly during QA instead of becoming silent privilege escalations.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
