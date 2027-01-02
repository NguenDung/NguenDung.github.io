---
title: "picoCTF 2024 — SansAlpha: Why Character-Filtered Shells Cannot Sandbox"
description: "Using dedicated namespaces and seccomp instead of regex shell restrictions — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-10-27"
slug: "picoctf-2024-sansalpha-restricted-shell-lessons"
category: "Linux"
series: "picoctf"
seriesOrder: 57
difficulty: "Intermediate"
tags: ["picoctf", "linux", "bash-cli", "seccomp"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 4
---

Konbanwa — **SuiiKawaii** here! 💙✨ **picoCTF 2024 — SansAlpha** drops you into a restricted Bash prompt that blocks every alphabetic character (`A–Z` and `a–z`). On the surface that sounds paralyzing—how do you run `ls` or `cat` without letters? In practice, it is a textbook demonstration of why syntactic input filtering on a full shell can never substitute for kernel-level sandboxing.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Challenge Context

Upon SSHing into the challenge container, any input line containing an ASCII letter is rejected immediately by the wrapper script. Digits (`0-9`), punctuation, whitespace, and shell metacharacters (`*`, `?`, `/`, `$`, `_`, `;`, `(`, `)`) remain allowed. Our goal is to explore the filesystem and read the hidden flag file without typing a single alphabetic character.

---

## Reconnaissance & Glob Expansion Without Letters

POSIX shells evaluate **pathname expansion (globbing)** late in the command-parsing pipeline—after tokenization, parameter expansion, and arithmetic evaluation—and before invoking `execve()`. That means `*` and `?` expand into matching filenames on disk, and the *first* expanded token is treated as the executable name (or triggers an informative shell diagnostic revealing directory entries!).

```bash
# 1. Probe current working directory entries via bare glob expansion
SansAlpha$ *
bash: blargh: command not found

# 2. Descend into the discovered directory using wildcard path matching
SansAlpha$ */*
bash: blargh/flag.txt: Permission denied
```

Even without `ls` or `find`, Bash's error messages leak directory names (`blargh`, then `blargh/flag.txt`). Next, we need a binary capable of printing file contents—and we can address binaries under `/bin` or `/usr/bin` purely by **character count and digits** using `?` (which matches any single character):

```bash
# Match /bin/base64 or /usr/bin/base64 via exact length + '64' suffix
SansAlpha$ /???/????64 */*
cGljb0NURnt...==
```

Notice why `????64` (relying on the digits `64`) is much cleaner than `/???/???`: `/???/???` matches every 3-letter binary in `/bin` alphabetically (for example `/bin/awk` or `/bin/cat`), so the first alphabetical match might not read files as expected. By anchoring on `64`, `/???/????64` (or `/???/???/????64`) resolves deterministically to `base64`. You can verify which paths match a glob pattern locally before touching a challenge instance:

```bash
$ printf '%s\n' /???/????64 /???/???/????64 2>/dev/null
/bin/base64
/usr/bin/base64
```

*(As an aside, Bash also evaluates ANSI-C octal escapes like `$'\143\141\164'` when `$`, `'`, and `\` are permitted—another reminder that blocking `[A-Za-z]` leaves the entire command grammar wide open.)*

---

## Root Cause: Syntax Filters Cannot Contain Turing-Complete Grammars

Character-blocklist shells (`rbash`, custom Python `input()` regex wrappers, `SansAlpha`) fail because the security boundary is drawn at the **lexer**, not the **execution kernel**:

- **Filesystem globs (`*`, `?`, `[...]`)** synthesize arbitrary paths and binary names from existing entries under `/bin`, `/usr/bin`, and the working directory.
- **Shell expansions (`$((...))`, `$'\NNN'`, `${var}`)**: allow arithmetic, octal byte construction, and variable slicing without alphabetic literals.
- **Living-off-the-land binaries:** Once any binary in `/bin` executes, it inherits whatever filesystem view, capabilities, and syscalls the kernel grants the process.

---

## Architecture-Level Sandboxing: Namespaces & Seccomp

If an application genuinely needs to run untrusted commands or restricted user sessions, enforce containment in the **Linux kernel**—not inside a shell regex:

```ini
# /etc/systemd/system/sandboxed-runner.service
[Service]
ExecStart=/usr/local/bin/runner
DynamicUser=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
ReadOnlyPaths=/srv/runner/data
NoNewPrivileges=yes
CapabilityBoundingSet=
RestrictNamespaces=yes
RestrictAddressFamilies=AF_UNIX
SystemCallFilter=@system-service
SystemCallFilter=~@mount @privileged @raw-io
SystemCallErrorNumber=EPERM
```

With this systemd unit configuration:
1. `ProtectSystem=strict` and `ProtectHome=yes` isolate host directories and mount the filesystem read-only via dedicated mount namespaces, removing sensitive files from reach regardless of globbing.
2. `CapabilityBoundingSet=` and `NoNewPrivileges=yes` ensure zero Linux capabilities and block `setuid` privilege escalation.
3. `SystemCallFilter` compiles a **seccomp-bpf** kernel filter rejecting forbidden syscalls with `EPERM` before execution.
4. For multi-tenant untrusted code execution, pair these controls with dedicated user namespaces, cgroup CPU/memory quotas (`MemoryMax=`, `CPUQuota=`), and zero network interfaces (`PrivateNetwork=yes`) rather than relying on user-space input regexes.

---

## Key Takeaways

- **Never rely on character allowlists or blocklists** to restrict Bash, `sh`, Python, or SQL interpreters.
- **Bind-mount only the minimal files required** into an isolated mount namespace (`chroot` / container rootfs / `ProtectSystem=strict`).
- **Enforce seccomp-bpf and dropped capabilities** (`NoNewPrivileges=yes`, `CAP_DROP=ALL`) so even full shell access cannot pivot to the host.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/binary/sui.gif)
