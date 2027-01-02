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

Two POSIX defaults catch nearly everyone during their first week on a Linux terminal: a raw TCP socket that streams unlabeled numbers and closes without an interactive prompt, and a freshly downloaded ELF binary that refuses to run with `Permission denied`. Neither behavior is a CTF quirk—they come straight from how `SOCK_STREAM` sockets work and how `execve(2)` validates inode permissions. **picoCTF 2021 — Nice Netcat** and **Wave a Flag** pair those two mechanics into fast drills on byte-stream decoding, file mode bits, and passive ELF triage.

![Suisei Linux](/assets/images/picoctf/suisei-6.gif)

---

## Part 1 — Nice Netcat: Raw TCP Streams Without Framing

Connecting to the remote service with `nc` (`netcat`) prints a vertical column of decimal integers and exits. Because `nc` opens an unframed `SOCK_STREAM` TCP socket via `connect(2)` and loops `read()` -> `write(stdout)` until the peer closes with `FIN`, there is no HTTP status line, no delimiter contract, and no built-in encoding hint.

Wrapping the capture in GNU `timeout` guarantees a stalled socket never hangs your terminal, and saving the raw output once lets you inspect line counts and byte endings offline without hammering the challenge host:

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

Running `head -n 4 stream.txt | od -tx1 -tc` exposes a detail invisible in a plain terminal dump: every line ends with a trailing space (`0x20`) before `\n` (and some remote services emit `\r\n` CRLF pairs). Before writing a decoder, check the numeric range to rule out octal or hexadecimal encoding: values sitting between `32` and `126` (plus `10` for newline), anchored by `112 105 99 111` (`p i c o`), confirm decimal ASCII immediately.

One subtle tooling trap worth knowing: `netcat` behaves differently across distros. On Debian/Ubuntu (`netcat-openbsd`), `-w 5` sets an idle/connect timeout; on BusyBox or older GNU builds, missing `-q` or half-closed sockets (`shutdown(SHUT_WR)`) can leave `nc` waiting indefinitely after stdin hits EOF. Using `timeout 5 nc ...` gives deterministic wall-clock bounding regardless of which `nc` binary is installed.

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

In **Wave a Flag**, downloading `warm` via `curl` or `wget` creates a regular file masked by your shell's `umask` (typically `0022`, yielding `0644` `-rw-r--r--`). Files written by HTTP clients never arrive with execute bits set—so `./warm` immediately fails in the kernel's `execve(2)` permission check with `EACCES` (`Permission denied`).

Before granting execute bits or running an unfamiliar artifact, inspect its ELF metadata, dynamic linker, and embedded strings passively:

```bash
$ ls -la warm
-rw-r--r-- 1 suii suii 10936 Oct 22 10:12 warm
$ file warm
warm: ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, interpreter /lib64/ld-linux-x86-64.so.2, stripped
$ readelf -l warm | grep interpreter
      [Requesting program interpreter: /lib64/ld-linux-x86-64.so.2]
$ strings -n 6 warm | grep -E "Hello|help|flag|picoCTF"
Hello user! Pass me a -h to learn what I can do!
Oh, help? I actually don't do much, but I do have this flag here: %s
```

From `file` and `readelf -l`, we see a 64-bit x86-64 PIE (`ET_DYN`) ELF executable dynamically linked against `ld-linux-x86-64.so.2`. Notice `strings -n 6` filters out noisy 4-byte accidental ASCII runs (and if a binary comes from Windows or Go/Rust UTF-16 literals, adding `-e l` scans little-endian 16-bit strings too). Because `warm` is stripped (`strip` removed `.symtab`), `nm` won't list internal function names, yet `strings` already exposes its expected CLI flag (`-h`). Grant execute permission strictly to the owner (`chmod u+x`, never `chmod 777` which leaves files world-writable), then run it explicitly with `./`:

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

- **Isolate unknown binaries:** Run `file`, `strings`, and `readelf -d` (dynamic library `DT_NEEDED` entries) before setting `+x`, verify checksums with `sha256sum` when provided, and execute untrusted binaries inside a disposable container or VM rather than your primary host. If `strings` doesn't reveal flags or arguments, `objdump -d -M intel` or `ltrace ./warm` exposes library calls like `strcmp` and `getopt` without running blind.
- **Harden writable mounts in production:** Mount `/tmp`, `/var/tmp`, and `/dev/shm` with `noexec,nosuid,nodev` in `/etc/fstab` so the kernel blocks direct `execve()` of dropped payloads even after `chmod +x`.
- **Detect `noexec` bypasses and temp executions:** Mounting `noexec` alone does not stop an attacker who invokes the dynamic linker explicitly (`/lib64/ld-linux-x86-64.so.2 /tmp/payload`), because the kernel executes `ld-linux` on an executable filesystem and `ld-linux` maps the payload via `mmap(PROT_EXEC)`. Add `auditd` rules watching `execve`/`execveat` syscalls and `openat` calls under `/tmp` and `/dev/shm` (`auditctl -a always,exit -F dir=/tmp -F perm=x -k tmp_exec`) to catch staged binaries reliably.

Thanks for reading! — **Otsumachi!!** 💙☄️✨

![Wah](/assets/images/krypton/sui.gif)
