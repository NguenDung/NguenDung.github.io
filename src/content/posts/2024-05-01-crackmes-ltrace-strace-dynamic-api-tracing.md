---
title: "Crackmes RE — Rapid Triage with ltrace, strace & Library Call Graphs"
description: "Observing strcmp, openat, and crypto library calls dynamically — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-06-24"
slug: "crackmes-ltrace-strace-dynamic-api-tracing"
category: "Reverse Engineering"
series: "crackmes"
seriesOrder: 2
difficulty: "Beginner"
tags: ["crackmes", "reverse-engineering", "ltrace-strace", "linux"]
officialUrl: "https://crackmes.one/"
featured: false
comments: true
readingTime: 5
---

Konbanwa, stargazers! **SuiiKawaii** here! 💙☄️ Before firing up a heavy disassembler on a fresh Linux crackme, you can often uncover 80% of its behavior in under thirty seconds just by watching the boundaries where the binary talks to libc and the kernel. Today we are walking through rapid dynamic triage with `ltrace`, `strace`, and simple call-graph extraction so you know *where* to look before reading a single instruction.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## 1. Two Boundaries: PLT Stubs vs. Kernel Syscalls

Every dynamically linked ELF binary interacts with the outside world across two distinct layers:

1. **User-space shared library calls (`ltrace`)**: Functions resolved through the Procedure Linkage Table (PLT) and Global Offset Table (GOT), such as `strcmp`, `memcmp`, `getenv`, `malloc`, or OpenSSL's `EVP_DigestUpdate`. `ltrace` inserts temporary breakpoints at PLT stubs (and optionally internal symbols via `-x`) to print arguments and return values.
2. **Kernel system calls (`strace`)**: Transitions from user mode to kernel mode via the `syscall` instruction (`openat`, `read`, `write`, `mmap`, `ptrace`, `clone`). `strace` attaches via `ptrace` and catches every syscall regardless of whether the binary was statically linked or stripped.

If `ldd ./target` reports `not a dynamic executable`, `ltrace` will print nothing because there are no PLT entries to hook. That single check tells you immediately whether `ltrace` applies or whether you should jump straight to `strace` and `gdb`.

---

## 2. Catching License & Hash Checks with `ltrace`

In beginner and intermediate crackmes, validation routines frequently pass both user input and expected tokens (or derived hashes) directly into libc comparison functions. Running `ltrace` with string truncation raised (`-s 128`), call-stack indentation (`-n 2`), and demangling (`-C`) turns opaque execution into a readable execution trace:

```bash
$ ltrace -f -C -n 2 -s 128 -e 'strcmp+strncmp+memcmp+getenv+EVP_*' ./vault_gate <<< "test_input_123"
[pid 4182] getenv("VAULT_DEBUG")                                              = nil
[pid 4182] EVP_MD_CTX_new()                                                   = 0x55a9c12042a0
[pid 4182] EVP_sha256()                                                       = 0x7f8b1c43a8e0
[pid 4182] EVP_DigestInit_ex(0x55a9c12042a0, 0x7f8b1c43a8e0, nil)             = 1
[pid 4182] EVP_DigestUpdate(0x55a9c12042a0, "test_input_123", 14)             = 1
[pid 4182] EVP_DigestFinal_ex(0x55a9c12042a0, "\xa9\x4a\x8f...", 0x7ffd8b12)  = 1
[pid 4182] memcmp(0x7ffd8b12e400, "\x5e\x88\x48\x98\xda\x28\x04\x71...", 32)  = 1
[pid 4182] +++ exited (status 1) +++
```

Even without opening Ghidra, three facts fall straight into our lap:
- The binary checks an environment variable (`VAULT_DEBUG`) first.
- It computes a raw SHA-256 digest of our input rather than an obfuscated custom cipher.
- It compares the 32-byte digest with a constant buffer via `memcmp`, revealing the exact target hash bytes right in the trace output.

Watch out for **early-exit timing** or custom inline byte loops: if a binary compares characters manually inside a `for` loop (`input[i] ^ 0x37 == target[i]`), `ltrace` will not show `strcmp`. In that case, look at `strlen`, `fgets`, or `malloc` sizes to bracket which function consumes your input.

---

## 3. Tracing Files, Subprocesses & Traps with `strace`

When a binary stays silent in `ltrace`—or exits mysteriously before prompting—`strace` exposes hidden environment dependencies, anti-debug probes, and child processes:

```bash
$ strace -f -y -e trace=file,process,ptrace -o trace.log ./vault_gate
$ grep -E "openat|access|ptrace|execve" trace.log
4209  openat(AT_FDCWD, "/home/analyst/.config/vault/license.key", O_RDONLY) = -1 ENOENT (No such file or directory)
4209  access("/etc/vault.override", F_OK) = -1 ENOENT (No such file or directory)
4209  ptrace(PTRACE_TRACEME)              = -1 EPERM (Operation not permitted)
4209  write(2, "Integrity error\n", 16)   = 16
```

Notice two high-signal flags here:
- `-f` follows `fork`/`clone` children so a crackme cannot hide work inside a spawned helper process.
- `-y` resolves open file descriptors into actual paths on subsequent `read`/`write` calls, letting you see which file handle carries configuration data versus terminal I/O.

Also notice the `ptrace(PTRACE_TRACEME)` line: because `strace` itself already holds the tracee slot, `PTRACE_TRACEME` fails with `EPERM`, triggering `"Integrity error"`. Spotting that in `strace` immediately explains why the binary behaved differently under a tracer than when run standalone.

---

## 4. Turning Raw Logs into a Library Call Graph

Large binaries generate thousands of `malloc`, `free`, and `strlen` calls that drown out meaningful logic. Summarizing `ltrace` logs into a compact caller-to-callee transition count helps pinpoint phase boundaries (init → config load → crypto → verdict):

```python
#!/usr/bin/env python3
"""Summarize ltrace -n 2 output into a deduplicated call sequence and frequency table."""
import re
from collections import Counter
from pathlib import Path

LINE_RE = re.compile(r"^(?:\[pid \d+\]\s+)?(\s*)([A-Za-z0-9_:@.+]+)\((.*)")
counts = Counter()
transitions = Counter()
prev_fn = "START"

for raw in Path("ltrace.log").read_text(errors="replace").splitlines():
    m = LINE_RE.match(raw)
    if not m:
        continue
    depth, fn, _ = len(m.group(1)), m.group(2), m.group(3)
    counts[fn] += 1
    transitions[(prev_fn, fn)] += 1
    prev_fn = fn

print("Top API calls:")
for fn, n in counts.most_common(8):
    print(f"  {n:4d}  {fn}")

print("\nKey transitions (DOT edges):")
for (src, dst), n in transitions.most_common(8):
    print(f'  "{src}" -> "{dst}" [label="{n}"];')
```

Feeding those edges into `dot -Tsvg`—or just reading the deduplicated sequence—lets you isolate the exact library phase where user input enters cryptographic or parsing routines, saving hours of blind static scrolling.

---

## 5. Safe Lab Isolation & Defensive Takeaways

Dynamic tracing actually *executes* untrusted instructions. Never run `ltrace` or `strace` on an unknown sample directly on your host workstation; wrap execution in a throwaway namespace or read-only container with networking disabled:

```bash
# Run triage inside an isolated user/network namespace with strict resource caps
unshare --user --map-root-user --net --pid --fork \
  bash -c 'ulimit -t 5 -v 262144; ltrace -f -s 128 ./sample.bin </dev/null'
```

From a defensive engineering perspective, dynamic tracing also reveals how fragile naive client-side checks are:
- **Never ship expected plaintext secrets or static comparison hashes** in client binaries—PLT hooks expose `strcmp`/`memcmp` buffers on the very first run.
- **Expect tracing tools to fail gracefully in diagnostics**, and avoid relying on `ltrace` visibility assumptions when building telemetry or anti-tamper checks.
- **Validate sensitive entitlements server-side**, treating local checks purely as UX convenience rather than a security boundary.

---

## Thanks for reading!

Keep your traces clean and your sandboxes tighter — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
