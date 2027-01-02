---
title: "picoCTF 2021 — Nice Netcat & Wave a Flag"
description: "Linux CLI fundamentals walkthrough for Nice Netcat (ASCII decimal stream decoding) and Wave a Flag (executable permissions & -h CLI help flag)."
pubDate: "2026-10-22"
slug: "picoctf-2021-nice-netcat-and-wave-a-flag"
category: "Linux"
series: "picoctf"
seriesOrder: 28
difficulty: "Beginner"
tags: ["picoctf", "linux", "bash-cli", "networking", "encoding"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 5
---

# picoCTF 2021 — Nice Netcat & Wave a Flag

Two things trip people up during their first week on a Linux box: a remote socket that dumps raw numbers and hangs up without a prompt, and a freshly downloaded binary that refuses to run with `Permission denied`. Neither is a quirk of CTF tooling—they are POSIX defaults in action. **picoCTF 2021 — Nice Netcat** and **Wave a Flag** pair those two behaviors into fast, practical drills on TCP byte streams, filesystem mode bits, and ELF binary triage.

![Suisei Linux](/assets/images/picoctf/suisei-6.gif)

---

## Part 1 — Nice Netcat: Raw TCP Streams Without Framing

Connecting to the remote service with `nc` (`netcat`) prints a vertical column of decimal integers and exits. Because `nc` opens a plain TCP socket via `connect(2)` and copies bytes straight to `stdout`, there is no HTTP status line, no framing header, and no guarantee that the server sends a clean `FIN` promptly.

Capturing the socket output once—wrapped in `timeout` so a stalled remote endpoint never locks your shell—lets you inspect and decode offline without hammering the challenge host:

```text
  [nc mercury.picoctf.net 43239] ---> stream.txt ("112 \n105 \n...")
                                           |
                                    split whitespace
                                           |
                              int(tok) -> byte -> ASCII
```

Start by checking line count, leading values, and raw byte endings with `wc`, `head`, and `od`:

```bash
$ timeout 5 nc mercury.picoctf.net 43239 > stream.txt
$ wc -l stream.txt
43 stream.txt
$ head -n 8 stream.txt
112 
105 
99 
111 
67 
84 
70 
123 
```

Running `head -n 4 stream.txt | od -c` reveals a subtle detail: every line has a trailing space (`0x20`) before `\n` (and some remote services emit `\r\n` CRLF endings). Meanwhile, recognizing common decimal ASCII anchors—`48` for `'0'`, `65` for `'A'`, `97` for `'a'`, and `112 105 99 111` for `pico`—immediately confirms the encoding before you write a line of code.

### Decoding Cleanly in `awk` and Python

Because `awk` splits lines on arbitrary runs of spaces, tabs, and `\r`, a one-liner converts every decimal field to its byte representation in a single pass. When you want strict bounds checking (catching integers outside `0..255` or non-ASCII bytes cleanly), Python's `bytes(...).decode("ascii")` is safer:

```bash
$ awk '{ for (i = 1; i <= NF; i++) printf "%c", $i }' stream.txt
picoCTF{g00d_k1tty!_n1c3_k1tty!_5fb5e51d}
```

```python
import sys

tokens = sys.stdin.read().split()
raw = bytes(int(tok) for tok in tokens)
print(raw.decode("ascii", errors="replace"), end="")
```

Running `python3 decode_ascii.py < stream.txt` strips trailing spaces and CRLF artifacts automatically via `.split()`, then reconstructs the exact byte stream without inserting extra newlines. Watch out for one edge case on larger netcat tasks: if `timeout` kills `nc` early while the socket is still streaming, `stream.txt` can end mid-token, so verify the closing `}` or inspect `tail -n 5 stream.txt` before assuming the transfer completed.

---

## Part 2 — Wave a Flag: Permissions, ELF Triage & `-h`

In **Wave a Flag**, downloading `warm` via `curl` or `wget` creates a regular file with permissions governed by your shell's `umask` (typically `0022`, yielding `0644` `-rw-r--r--`). Files created over HTTP never arrive with execute bits set—so `./warm` immediately triggers `EACCES` (`Permission denied`).

Before changing permissions or executing an unfamiliar binary, inspect its metadata and readable strings passively:

```bash
$ ls -la warm
-rw-r--r-- 1 suii suii 10936 Oct 22 10:12 warm
$ file warm
warm: ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, interpreter /lib64/ld-linux-x86-64.so.2, stripped
$ strings warm | grep -E "Hello|help|flag|picoCTF"
Hello user! Pass me a -h to learn what I can do!
Oh, help? I actually don't do much, but I do have this flag here: %s
```

From `file` (or `readelf -l warm | grep interpreter`), we know it is a 64-bit x86-64 PIE ELF binary dynamically linked against `ld-linux-x86-64.so.2`, and `strings` already exposes its expected CLI flag (`-h`). Grant execute permission strictly to the owner (`chmod u+x`, never `chmod 777` which makes files world-writable and executable), then invoke it explicitly with `./`:

```bash
$ chmod u+x warm
$ ./warm
Hello user! Pass me a -h to learn what I can do!
$ ./warm -h
Oh, help? I actually don't do much, but I do have this flag here: picoCTF{b1scu1ts_4nd_gr4vy_18788aaa}
```

### Why `./` Is Required and How `argv` Arrives

Two POSIX mechanics sit right beneath those four commands:

- **`$PATH` omits `.` by design:** Typing `warm` without `./` searches only directories in `$PATH` (`/usr/local/bin`, `/usr/bin`, etc.). Excluding the current directory prevents a classic privilege-escalation trap where an attacker drops a malicious `ls` binary inside `/tmp` waiting for an administrator to run `ls` there.
- **Kernel `execve()` builds `argc` and `argv`:** When you run `./warm -h`, the Linux kernel loads the ELF segments, maps the dynamic linker (`PT_INTERP`), and places `argc = 2`, `argv[0] = "./warm"`, and `argv[1] = "-h"` on the initial user stack before transferring control to `_start` and `main(int argc, char *argv[])`. Inside `main`, either `strcmp(argv[1], "-h") == 0` or POSIX `getopt(argc, argv, "h")` branches to the help message.

---

## Practical Hygiene & Linux Server Hardening

- **Isolate unknown binaries:** Run `file`, `strings`, and `readelf -d` (shared library dependencies) before setting `+x`, verify checksums with `sha256sum` when provided, and execute untrusted binaries inside a disposable container or VM rather than your primary workstation.
- **Harden writable mounts in production:** Mount `/tmp`, `/var/tmp`, and `/dev/shm` with `noexec,nosuid,nodev` in `/etc/fstab` so dropped payloads cannot be invoked even if an attacker runs `chmod +x`.
- **Detect suspicious executions:** On Linux endpoints, `auditd` rules monitoring `execve` syscalls originating from `/tmp` or `/dev/shm` catch post-exploitation binary drops and interpreter abuse (`ld-linux` direct invocation bypasses `noexec` if not monitored).

Thanks for reading! — **Otsumachi!!** 💙☄️✨

![Wah](/assets/images/krypton/sui.gif)
