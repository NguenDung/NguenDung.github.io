---
title: "pwn.college — Automating Dynamic Analysis with GDB Python & Pwntools"
description: "Writing clean GDB Python breakpoints and Pwntools debug attachments to trace register states, heap chunks, and binary branches reproducibly."
pubDate: "2023-04-15"
slug: "pwncollege-gdb-scripting-and-pwntools-debugging"
category: "Reverse Engineering"
series: "pwncollege"
seriesOrder: 11
difficulty: "Intermediate"
tags: ["pwncollege","gdb","pwntools","reverse-engineering","automation"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Manual single-stepping works fine for a 40-line crackme, yet as soon as a **pwn.college** binary allocates dozens of heap chunks or dispatches through obfuscated state machines, pressing `ni` a hundred times becomes an easy way to lose track of register state. Combining **Pwntools** with **GDB's Python API** turns dynamic analysis into a repeatable, self-documenting workflow.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## Moving Beyond Manual Single-Stepping

Interactive debugging is great for exploring an unknown function once, but it falls apart when you need to compare behavior across five different inputs, track dynamic allocations, or verify a patch after recompiling. Scripted instrumentation solves three practical problems during reverse engineering:

- **Determinism:** Every run sets the exact same breakpoints, conditional triggers, and output formatting so nothing depends on memory or manual typing.
- **Non-intrusive tracing:** Conditional breakpoints in Python can read registers, dereference heap pointers, and resume execution automatically without pausing at every iteration.
- **Shared context between static and dynamic views:** When you anchor offsets against the loaded binary base, every logged pointer maps directly back to a function or basic block in Ghidra or Binary Ninja.

---

## Attaching Cleanly with Pwntools and PIE Base Resolution

When a binary is compiled as a **Position Independent Executable (PIE)**, instruction offsets seen in `objdump` or Ghidra (for example `0x13c0`) do not match runtime virtual addresses until you add the loaded PIE base. Pwntools (`gdb.debug`) handles terminal splitting and startup scripts cleanly, while GDB's `info proc mappings` or `vmmap` (with `pwndbg`/`gef`) reveals the base address at runtime.

```python
from pwn import context, gdb

context.binary = "./state_machine"
context.terminal = ["tmux", "splitw", "-h"]

gdb_cmds = """
set pagination off
source ./trace_alloc.py
b *main+0x64
continue
"""

io = gdb.debug("./state_machine", gdbscript=gdb_cmds)
io.sendlineafter(b"Choice: ", b"1")
print(io.recvline(timeout=2).decode(errors="replace"))
io.interactive()
```

Keeping `gdbscript` modular and sourcing a standalone Python file (`trace_alloc.py`) prevents your Pwntools harness from turning into a messy multi-line string, and makes the tracer reusable across different target binaries.

---

## Building Custom GDB Python Breakpoints & Watchers

GDB embeds a full Python interpreter (`import gdb`). Subclassing `gdb.Breakpoint` lets you intercept specific functions—such as `malloc`, `free`, or an internal parser branch—and return `False` from `stop()` so execution continues immediately after logging:

```python
# trace_alloc.py — load inside GDB via: source ./trace_alloc.py
import gdb

class AllocTracer(gdb.Breakpoint):
    def __init__(self, spec):
        super().__init__(spec, gdb.BP_BREAKPOINT, internal=False)

    def stop(self):
        frame = gdb.selected_frame()
        rdi = int(frame.read_register("rdi"))
        rip = int(frame.read_register("rip"))
        caller = frame.older().name() if frame.older() else "unknown"
        print(f"[trace] {self.location} @ {hex(rip)} | rdi={hex(rdi)} | caller={caller}")
        return False  # Do not pause; keep running

class ReturnTracer(gdb.FinishBreakpoint):
    def __init__(self):
        super().__init__(gdb.selected_frame(), internal=True)

    def stop(self):
        rax = int(gdb.parse_and_eval("$rax"))
        print(f"[ret] malloc -> {hex(rax)}")
        return False

AllocTracer("malloc")
AllocTracer("free")
```

Notice how `gdb.FinishBreakpoint` also lets you capture return values (`$rax`) on exit from a function without hardcoding call-site return addresses.

---

## Capturing Deterministic State Traces Across Runs

Correlating static disassembly with dynamic memory layout is straightforward once you inspect `objdump` offsets alongside GDB's memory map:

```bash
objdump -d -M intel ./state_machine | grep -A 8 "<process_cmd>:"
```

```text
00000000000013c0 <process_cmd>:
    13c0: f3 0f 1e fa           endbr64
    13c4: 55                    push   rbp
    13c5: 48 89 e5              mov    rbp,rsp
    13c8: 48 83 ec 20           sub    rsp,0x20
    13cc: 89 7d ec              mov    DWORD PTR [rbp-0x14],edi
```

Running the traced binary via the Pwntools script produces clean, timestamp-free logs that can be diffed between test inputs:

```text
[trace] malloc @ 0x7ffff7e12480 | rdi=0x40 | caller=process_cmd
[trace] malloc @ 0x7ffff7e12480 | rdi=0x80 | caller=process_cmd
[trace] free @ 0x7ffff7e12a10 | rdi=0x5555555592a0 | caller=cleanup_node
```

---

## Reproducible Debugging Hygiene

- **Keep ASLR enabled by default outside isolated debugging:** GDB sets `set disable-randomization on` locally for repeatability, so always verify final patches with ASLR active (`set disable-randomization off` or standalone execution).
- **Avoid hardcoded absolute addresses:** Express breakpoints relative to symbols (`*process_cmd+0x14`) or the resolved PIE base so scripts survive minor recompiles.
- **Turn off pagination (`set pagination off`):** Non-interactive traces will hang indefinitely waiting for `--Type <RET> for more--` if pagination stays enabled.
- **Log structured state, not raw noise:** Recording just `caller`, key arguments (`rdi`, `rsi`, `rdx`), and return pointers (`rax`) makes heap lifecycle anomalies jump off the screen.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/protections/sui.gif)
