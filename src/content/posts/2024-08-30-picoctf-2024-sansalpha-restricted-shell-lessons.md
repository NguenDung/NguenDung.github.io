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
readingTime: 6
---

If you strip every ASCII letter (`A–Z`, `a–z`) from a Bash prompt, you have not built a sandbox—you have only forced the user to stop typing `ls` and start letting the shell's own globbing engine write filenames into `argv` for them. That is the core lesson behind **picoCTF 2024 — SansAlpha**, an Intermediate Linux challenge that looks impossible at first glance and unravels the moment you trace how POSIX shells parse a command line before calling `execve()`.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Where the Input Filter Stops and Bash Takes Over

Connecting over SSH drops you into a wrapper around Bash that rejects any input containing an alphabetic character. Digits (`0–9`), whitespace, slashes (`/`), wildcards (`*`, `?`, `[...]`), quotes, parameter sigils (`$`), and punctuation remain fair game.

Why does that fail as a containment boundary? Because the filter validates the **raw input string** *before* Bash runs its multi-stage expansion pipeline:

```text
  User Input ("/???/????64 */*")
        │
        ▼
  [ Input Wrapper ] ── rejects [A-Za-z] ──▶ passes raw tokens to Bash
        │
        ▼
  [ Bash Parser ]
    ├─ 1. Tokenization & quotes
    ├─ 2. Brace / parameter / arithmetic / ANSI-C ($'...') expansions
    ├─ 3. Pathname expansion (globbing via readdir() against filesystem)
    └─ 4. execve(argv[0], argv, envp)  ──▶ Linux Kernel (no regex awareness)
```

By the time stage 4 invokes `execve()`, every `?` and `*` has already been resolved by `readdir()` into real paths on disk—letters and all.

---

## Enumerating & Reading Files Without Typing a Single Letter

First, notice how Bash handles a bare `*` in the current working directory. After expanding `*` alphabetically, Bash treats the **first matched entry** as the command name (`argv[0]`). When that entry is a directory or non-executable file, Bash prints an error containing the exact resolved path:

```bash
# 1. Bare glob expands the current working directory into argv[0]
SansAlpha$ *
bash: blargh: command not found

# 2. One level deeper reveals the nested file path
SansAlpha$ */*
bash: blargh/flag.txt: Permission denied
```

Without running `ls`, `find`, or `echo`, the shell's own error diagnostics leak both the subdirectory (`blargh`) and the target file (`blargh/flag.txt`). Note one subtle edge case: if a directory holds multiple entries and the *first* alphabetical match happens to be executable, Bash will execute it with the remaining matches as positional arguments (`$1`, `$2`, ...).

To read `blargh/flag.txt`, we need a file-reading binary whose path can be matched unambiguously with `?` (single-character wildcard) and digits. Matching `/???/???` is unreliable because `/bin` contains dozens of 3-letter utilities (`awk`, `cat`, `cut`, `env`, `pwd`) and glob expansion sorts alphabetically—so `/bin/awk` or `/bin/[` might win before `/bin/cat`. Anchoring on the digits `64` solves that deterministically:

```bash
# Match /bin/base64 or /usr/bin/base64 via exact character length + '64'
SansAlpha$ /???/????64 */*
cGljb0NURnt...==
```

Notice also how Bash treats paths containing `/`: if a token contains no slash, Bash searches `$PATH` (and ignores globbing unless expanded); once `/` is present, Bash invokes `execve()` directly on the glob-expanded path. Before running a pattern against a remote target, you can test what resolves locally on any Linux host:

```bash
$ printf '%s\n' /???/????64 /???/???/????64 2>/dev/null
/bin/base64
/usr/bin/base64
```

Even without `base64`, other non-alphabetic primitives remain open in Bash whenever `$`, `\`, and quotes are permitted:

- **ANSI-C quoting:** `$'\143\141\164'` evaluates octal byte escapes into the literal string `cat` inside stage 2, bypassing `[A-Za-z]` checks completely.
- **Positional & special variables:** `$_` (last argument of the previous command), `$0`, and arithmetic expansion `$((...))` allow reconstructing characters or offsets without letters.
- **Character classes in globs:** Patterns like `/???/[!0-9][!0-9][!0-9]` narrow down non-numeric binaries without naming a letter.

Two subtler Bash globbing rules are worth remembering when debugging restricted shells. First, **locale collation (`LC_COLLATE`)** governs alphabetical sort order during wildcard expansion: depending on the container's locale, punctuation or uppercase filenames can sort ahead of lowercase directories. Second, **unmatched globs stay literal** by default unless `shopt -s nullglob` or `failglob` is enabled—meaning a misspelled pattern like `/???/????99` passes the literal question marks into `execve()` and triggers `No such file or directory` rather than expanding silently to nothing.

---

## Why Syntax-Level Shell Restrictions Fail in Production

`SansAlpha` is an exaggerated version of a real operational anti-pattern: wrapping `bash`, `sh`, `rbash`, or `ssh` `ForceCommand` scripts with regex allowlists/blocklists to "limit" what operators or automation accounts can execute. That fails for three architectural reasons:

1. **The lexer is not the execution boundary:** Any Turing-complete parser with filesystem globbing, variable expansion, or subshells can synthesize forbidden tokens after validation passes.
2. **Ambient filesystem visibility:** Once an interactive shell can `readdir()` `/bin`, `/usr/bin`, or application directories, every binary inside `$PATH` or standard system paths becomes an available primitive (living-off-the-land).
3. **TOCTOU and quoting mismatches:** Regex checks rarely share the exact tokenization rules of POSIX `sh`/`bash` (for instance, backslash line-continuations, `$'...'`, or locale-dependent character ranges).

This same mistake appears in restricted SSH `ForceCommand` wrappers and `rbash` deployments. Even when `rbash` disables `/` in command names and blocks `cd`, any helper binary already sitting in `$PATH`—or shell builtins like `printf`, `read`, and `mapfile`—can still read files or chain into unrestricted interpreters if the user controls arguments or redirections. Passing `"$SSH_ORIGINAL_COMMAND"` into `bash -c` or `eval` after a character-set check hands the attacker the full shell parser.

---

## Kernel-Level Containment: Mount Namespaces, Seccomp & Auditing

If a service truly needs to execute untrusted or tightly scoped commands, drop the regex wrapper and enforce isolation at the **Linux kernel boundary** using mount namespaces, dropped capabilities, and `seccomp-bpf`:

```ini
# /etc/systemd/system/sandboxed-runner.service
[Service]
ExecStart=/usr/local/bin/runner
DynamicUser=yes
PrivateTmp=yes
PrivateNetwork=yes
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

Why each control matters in practice:

- **`ProtectSystem=strict` + `ProtectHome=yes`:** Mounts the host filesystem read-only in a private mount namespace and hides `/home` and `/root`, removing sensitive files from reach even if a user achieves full shell execution.
- **`NoNewPrivileges=yes` + empty `CapabilityBoundingSet=`:** Blocks `setuid` binaries (`sudo`, `su`, custom helpers) and strips all Linux capabilities (`CAP_*`).
- **`SystemCallFilter` (`seccomp-bpf`):** Installs a kernel-enforced syscall filter that returns `EPERM` before forbidden syscalls ever reach kernel handlers.

You can verify whether a running process actually has `seccomp` and capability hardening applied—and trace unexpected `execve` calls during an audit—from the host shell:

```bash
# Confirm Seccomp mode (2 = filter active) and zero ambient/effective caps
$ grep -E '^(Seccomp|CapEff|NoNewPrivs):' /proc/self/status
NoNewPrivs:	0
Seccomp:	0
CapEff:	0000000000000000

# Score a systemd unit's sandbox posture out of the box
$ systemd-analyze security sandboxed-runner.service

# Audit unexpected binary executions triggered via shell globs or escapes
$ sudo auditctl -a always,exit -F arch=b64 -S execve -k shell_exec_audit
```

### Hardening & Detection Checklist
- **Never sanitize shell syntax with regexes** (`rbash` or custom input filters); replace arbitrary command interpreters with a strict, parameterized CLI or RPC endpoint (`execFile` / `subprocess.run(..., shell=False)`).
- **Minimize the rootfs:** In containers or chroots, omit shells (`/bin/sh`, `/bin/bash`) and unused utilities entirely if the workload is a static binary.
- **Monitor `execve` anomalies:** In `auditd` or eBPF telemetry, notice the split between `PROCTITLE` (which records the raw glob or octal-escaped command line) and `EXECVE` (which records the post-expansion binary and resolved paths such as `/bin/base64` and `blargh/flag.txt`). Alerting on restricted service accounts spawning unexpected readers or shells catches both literal commands and obfuscated glob bypasses.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/binary/sui.gif)
