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
readingTime: 4
---

# picoCTF 2021 — Nice Netcat & Wave a Flag

Halloo **SuiiKawaii** here! 👋✨ If you are just getting comfortable inside a Linux terminal, two classic **picoCTF 2021** warm-ups—**Nice Netcat** and **Wave a Flag**—teach the exact muscle memory you will reuse on every future box: inspecting raw TCP socket output cleanly and triaging unfamiliar ELF binaries before running them. Let's walk through both challenges properly, including the small edge cases beginners usually trip over!

![Suisei Linux](/assets/images/advice/linux.gif)

---

## Part 1 — Nice Netcat: Decoding Raw TCP Byte Streams

### Challenge Context

Connecting to the remote endpoint with `nc` (`netcat`) returns no banner, no interactive prompt, and no instructions—just a vertical column of decimal numbers before the socket closes. Rather than copying numbers into an online converter by hand, the clean approach is to capture the stream once and transform it locally in the shell.

### Step-by-Step Stream Inspection

Anytime a remote service emits raw data, redirect it to a temporary file or pipe it through `timeout` so a hung socket does not stall your terminal. Inspect the line count and leading lines before decoding:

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

Notice two subtle details right away:
1. Each line ends with a trailing space before the newline (`112 `), and some netcat services also send `\r\n` CRLF line endings.
2. The leading four integers—`112 105 99 111`—correspond directly to ASCII `p i c o`, followed by `67 84 70 123` (`C T F {`). Every byte sits inside the standard printable ASCII range (`32`–`126`) or `10` (`\n`).

### Decoding Cleanly in `awk` and Python

Because `stream.txt` contains trailing whitespace, `awk` handles field splitting cleanly and emits the entire string in one pass, while Python's `bytes(...).decode("ascii")` gives you strict bounds checking if an unexpected integer exceeds `255`:

```bash
$ awk '{ for (i = 1; i <= NF; i++) printf "%c", $i }' stream.txt
picoCTF{g00d_k1tty!_n1c3_k1tty!_5fb5e51d}
```

For reusable scripts—especially when a stream mixes spaces, tabs, or `\r\n` endings—save a minimal Python decoder and run it against your captured file:

```python
import sys

tokens = sys.stdin.read().split()
raw = bytes(int(tok) for tok in tokens)
print(raw.decode("ascii", errors="replace"), end="")
```

Running `python3 decode_ascii.py < stream.txt` prints `picoCTF{g00d_k1tty!_n1c3_k1tty!_5fb5e51d}` without dropping punctuation or adding spurious newlines.

---

## Part 2 — Wave a Flag: Binary Triage, Permissions & `-h`

### Challenge Context

Downloading the `warm` binary with `wget` or `curl` lands it on disk without execute permissions. Trying to run `./warm` immediately produces `Permission denied`, which is Linux doing its job—newly created files inherit the user's `umask` (typically `0644`, i.e., read/write for the owner, read-only for everyone else, and no execute bits).

### Safe Pre-Execution Triage

Even in a beginner CTF, make it a habit to inspect an unknown file *before* setting the execute bit. Check its permissions, ELF header, architecture, and embedded strings first:

```bash
$ ls -la warm
-rw-r--r-- 1 suii suii 10936 Oct 22 10:12 warm
$ file warm
warm: ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, interpreter /lib64/ld-linux-x86-64.so.2, stripped
$ strings warm | grep -E "Hello|help|flag|picoCTF"
Hello user! Pass me a -h to learn what I can do!
Oh, help? I actually don't do much, but I do have this flag here: %s
```

From `file` we see it is a standard dynamically linked 64-bit x86-64 ELF executable, and `strings` already reveals its argument expectation (`-h`)! Now grant execute permission strictly to the file owner (`chmod u+x`, never `chmod 777`) and test both the default invocation and the help flag:

```bash
$ chmod u+x warm
$ ./warm
Hello user! Pass me a -h to learn what I can do!
$ ./warm -h
Oh, help? I actually don't do much, but I do have this flag here: picoCTF{b1scu1ts_4nd_gr4vy_18788aaa}
```

### How CLI Flag Parsing Works Under the Hood

Inside C programs like `warm`, command-line flags arrive via `main(int argc, char *argv[])`. When you invoke `./warm -h`:
- `argc` is `2`
- `argv[0]` is `"./warm"`
- `argv[1]` is `"-h"`

Standard binaries either compare `strcmp(argv[1], "-h") == 0` directly or pass `argv` to POSIX `getopt(argc, argv, "h")`, branching to a help/usage routine when `-h` is matched. Notice also why `./` is required: the current working directory `.` is intentionally omitted from `$PATH` on Linux to prevent privilege-escalation and binary-hijacking bugs if an attacker drops a malicious `ls` inside a shared directory like `/tmp`.

---

## Key Habits to Carry Forward

- **Capture remote output once (`nc ... > file`):** It keeps noisy loops from spamming target services and lets you test decoders offline.
- **Avoid `chmod +x` on everything blindly, and never run `chmod 777`:** Prefer `chmod u+x` after checking `file` and `strings`, and keep untrusted binaries inside an isolated lab VM or container.
- **Know your core ASCII anchors:** `48` = `'0'`, `65` = `'A'`, `97` = `'a'`, and `112 105 99 111` = `pico`. Spotting those in raw decimals, hex, or packet captures saves minutes during live triage.

Thanks for reading! — **Otsumachi!!** 💙☄️✨

![Wah](/assets/wah.gif)
