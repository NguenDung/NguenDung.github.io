---
title: "CTF Field Lab — angr Quickstart: Symbolic Stdin, Find/Avoid & State Hooks"
description: "Solving complex branch checks cleanly while avoiding state explosion — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-07-29"
slug: "ctf-lab-angr-binary-path-exploration-basics"
category: "Reverse Engineering"
series: "ctf-labs"
seriesOrder: 11
difficulty: "Advanced"
tags: ["ctf-labs", "reverse-engineering", "symbolic-execution", "automation"]
officialUrl: "https://ctftime.org/"
featured: false
comments: true
readingTime: 7
---

Open a stripped crackme in Ghidra and find a `validate()` routine made of thirty nested `if` blocks—byte rotations, `imul` constants, XOR feedback loops—and inverting every operation by hand turns into an evening of off-by-one arithmetic errors. Point **angr** at the binary instead, and Z3 can solve the exact input bytes in seconds—unless you leave one symbolic loop or libc call unguarded, in which case Python quietly balloons to 16 GB of RAM and dies with zero solutions.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## Inside angr's Execution Pipeline

Understanding why `angr` either finishes in two seconds or stalls indefinitely requires looking at how a state moves through its engine:

```text
  ELF Binary
      │
      ▼
  CLE Loader (maps main_opts={"base_addr": 0x400000}, stubs imports via SimProcedures)
      │
      ▼
  PyVEX Lifter ──► VEX IRSB (machine code -> SSA temporaries, explicit side effects)
      │
      ▼
  SimEngineVEX ──► SimState (registers + CoW paged memory + claripy AST constraints)
      │
      ├──► Unambiguous branch ──► continue single active state
      └──► Symbolic branch (c and !c both SAT) ──► fork state (2x path growth)
                                                        │
                                                        ▼
                                                   Z3 SMT Solver (QF_BV bitvectors)
```

Instead of interpreting raw x86-64 or ARM64 instructions directly, `angr` lifts each basic block into **VEX Intermediate Representation Superblocks (IRSBs)** via `pyvex`. Every register read, flag calculation (`cc_op`, `cc_dep1`), and memory access becomes explicit operations on `claripy` bitvector ASTs (`BVS` for symbolic variables, `BVV` for concrete constants). Whenever execution hits a conditional jump whose condition depends on symbolic input, `SimEngineVEX` asks Z3 whether both branches are satisfiable. If they are, `SimulationManager` forks the `SimState`, sharing untouched memory pages via copy-on-write (`SimPagedMemory`).

That copy-on-write design keeps individual forks cheap, but **k** independent symbolic branches still yield up to **2^k** active states. Cryptographic hash functions (`SHA-256`, `AES`), unconstrained `malloc(sym_len)` allocations, and loops whose iteration count is symbolic (`for (i = 0; i < input[0]; i++)`) trigger exponential forking or massive Z3 AST formulas.

---

## Pre-Flight ELF Reconnaissance Before Writing Python

Never launch `angr` blind. Confirm architecture, PIE status, entry point, and imported functions inside an isolated triage shell first so your script mirrors the actual binary layout:

```bash
file ./license_check
readelf -h ./license_check | grep -E 'Type:|Entry point address:'
objdump -d -M intel ./license_check | grep -E '<(main|validate|ptrace|puts)@?.*>:' | head -n 12

# Verify whether PIE (ET_DYN) is enabled so base_addr matches Ghidra/objdump offsets
```

When `readelf -h` reports `Type: DYN (Position-Independent Executable file)`, `CLE` defaults to loading the main binary at `0x400000`. Pinning `main_opts={"base_addr": 0x400000}` explicitly guarantees your script addresses stay aligned with your disassembler even across `angr` updates. Setting `auto_load_libs=False` skips mapping the host's `libc.so.6` and `ld-linux` (which add thousands of CRT initialization instructions), falling back to `angr`'s lightweight `SimProcedure` stubs for standard calls like `strlen`, `strcmp`, and `fgets`.

---

## Constraining Symbolic Stdin vs. Jumping Straight to `call_state`

Model the tightest input domain the target program allows. If the binary reads a 32-byte line from `stdin`, build a `claripy.Concat` of 8-bit `BVS` bytes terminated by a concrete newline (`BVV(b"\n")`), and immediately restrict characters to printable ASCII (`0x20..0x7E`):

```python
import angr
import claripy

BASE = 0x400000
proj = angr.Project(
    "./license_check",
    auto_load_libs=False,
    main_opts={"base_addr": BASE},
)

flag_len = 32
flag_bytes = [claripy.BVS(f"c_{i}", 8) for i in range(flag_len)]
sym_stdin = claripy.Concat(*flag_bytes, claripy.BVV(b"\n"))

state = proj.factory.entry_state(
    stdin=angr.SimFile("/dev/stdin", content=sym_stdin),
    add_options={
        angr.options.LAZY_SOLVES,
        angr.options.ZERO_FILL_UNCONSTRAINED_MEMORY,
    },
)

for ch in flag_bytes:
    state.solver.add(ch >= 0x20, ch <= 0x7E)
```

Two practical nuances matter here:

- **`angr.options.LAZY_SOLVES`:** By default, `angr` invokes Z3 on every symbolic conditional jump to prune unsatisfiable paths immediately. On linear chains of 40 checks, deferring solver checks until a state finishes or hits a target (`LAZY_SOLVES`) cuts runtime dramatically—though if the binary has deep dead-end loops, eager pruning can be faster.
- **`ZERO_FILL_UNCONSTRAINED_MEMORY` hazard:** Filling uninitialized stack or heap reads with zeros prevents unconstrained-symbol warnings, **but** it can let Z3 produce false-positive solutions that only work because an unmodeled buffer happened to read `0x00`. Always re-test recovered inputs against the real ELF.

When `main()` spends hundreds of blocks parsing CLI flags, initializing buffers, or calling `setvbuf`, skip `entry_state` altogether and start directly at `validate(const char *buf)` using `call_state`:

```python
buf_addr = 0x500000
validate_addr = BASE + 0x1260

state = proj.factory.call_state(
    validate_addr,
    buf_addr,
    add_options={angr.options.LAZY_SOLVES},
)
state.memory.store(buf_addr, claripy.Concat(*flag_bytes, claripy.BVV(0, 8)))
```

Bypassing CRT startup and `fgets` buffer plumbing removes an entire class of spurious memory forks before exploration even starts.

---

## Guiding Exploration Without Blowing Up Memory

Default `SimulationManager` steps breadth-first (`BFS`), keeping every live fork in RAM simultaneously. Even with copy-on-write `SimPagedMemory`, holding a thousand active states quickly saturates Python heap memory because each state accumulates its own `claripy` constraint history. On deep validation trees, switching to depth-first search (`DFS()`) paired with `LengthLimiter` keeps active memory nearly constant while preventing infinite loops from starving sibling branches:

```python
def is_success(s):
    return b"Access Granted" in s.posix.dumps(1)

def is_failure(s):
    return b"Nope!" in s.posix.dumps(1) or s.addr in (BASE + 0x13A8, BASE + 0x1420)

simgr = proj.factory.simulation_manager(state)
simgr.use_technique(angr.exploration_techniques.DFS())
simgr.use_technique(angr.exploration_techniques.LengthLimiter(max_length=600))
simgr.explore(find=is_success, avoid=is_failure)

if simgr.found:
    solved = simgr.found[0]
    candidate = solved.solver.eval(claripy.Concat(*flag_bytes), cast_to=bytes)
    # Check if constraints allow multiple valid solutions (under-constrained model)
    alternatives = solved.solver.eval_upto(claripy.Concat(*flag_bytes), 2, cast_to=bytes)
    print(f"[+] Candidate ({len(alternatives)} solution(s) sampled): {candidate!r}")
else:
    print(f"[-] Empty. deadended={len(simgr.deadended)} errored={len(simgr.errored)}")
```

Calling `eval_upto(..., 2)` catches subtle modeling bugs early: if two different inputs satisfy `is_success`, either the binary genuinely accepts collisions or your `stdin` length / hook skipped a check. You can also inspect individual bit slices cleanly with `claripy.Extract` or constrain known prefix bytes (`flag_bytes[:5]`) up front so Z3 never wastes solver cycles proving prefix characters you already know from `strings` or `rodata`.

For binaries with short symbolic loops (for example, counting matching characters or transforming a fixed 16-byte block where paths re-converge after each `if`), `angr.exploration_techniques.Veritesting()` merges equivalent states statically via if-then-else (`ITE`) expressions so branches do not multiply downstream. Keep in mind that `Veritesting` trades fewer states for larger single Z3 expressions, so test it selectively rather than leaving it on for every crackme.

---

## Surgical Hooks, SimProcedures & State Inspection

Real targets routinely mix validation logic with anti-debugging calls (`ptrace(PTRACE_TRACEME, ...)`), `sleep()` delays, or PRNG seeding (`srand(time(0))`). Left unhooked, `time(0)` injects an unconstrained 64-bit symbol and `sleep` stalls or errors. Replace either specific instruction ranges or imported symbol names:

```python
# Skip a 5-byte x86-64 `call anti_debug` (E8 xx xx xx xx) at BASE + 0x11F4
@proj.hook(BASE + 0x11F4, length=5)
def skip_ptrace(state):
    state.regs.rax = 0

# Deterministic replacement for libc rand()
class FixedRand(angr.SimProcedure):
    def run(self):
        return 0x1337

proj.hook_symbol("rand", FixedRand())
```

Two rules keep hooks from corrupting execution:
1. Match the exact instruction byte length (`objdump -d` confirms whether a `call` is 5 bytes, a `call qword ptr [rip+...]` is 6 bytes, or a `syscall` is 2 bytes).
2. Restore ABI expectations—on System V AMD64, skipping a `call` means setting `rax` (and avoiding clobbering caller-saved registers the caller relies on if it broke ABI conventions).

When a script forks unexpectedly and you cannot tell which instruction caused it, attach a `SimInspect` breakpoint before calling `explore()`:

```python
def log_fork(state):
    print(f"[fork] rip={hex(state.addr)} active_constraints={len(state.solver.constraints)}")

state.inspect.b("fork", when=angr.BP_BEFORE, action=log_fork)
```

---

## Debugging Stalls & Validating Against the Real Binary

When `simgr.found` returns empty, inspect `simgr.errored` and `simgr.deadended` instead of tweaking timeouts blindly:

```python
for err in simgr.errored[:3]:
    print(f"Errored at {hex(err.state.addr)}: {err.error}")

for dead in simgr.deadended[:3]:
    print(f"Deadended at {hex(dead.addr)} | stdout={dead.posix.dumps(1)!r}")
```

Check whether `proj.loader.main_object.imports` contains custom shared-library symbols that `angr` had to stub with `ReturnUnconstrained`—those silently return fresh symbolic values unless hooked. Finally, validate every Z3-recovered payload directly against the real binary inside a networkless container (`printf '%s\n' "$CANDIDATE" | ./license_check`) to rule out `ZERO_FILL_UNCONSTRAINED_MEMORY` artifacts.

---

## What Symbolic Execution Means for Binary Defense & Fuzzing

- **Client-side checks cannot hold secrets:** Control-flow flattening, opaque predicates, and custom arithmetic VMs slow down human reading, yet once an analyst hooks anti-debug stubs and models the input buffer, Z3 solves the constraints mechanically. Enforce license, auth, and entitlement checks server-side.
- **Hybrid fuzzing for defensive testing:** Coverage-guided fuzzers (`AFL++`, `libFuzzer`) mutate inputs quickly but stall on exact 32-bit or 64-bit magic comparisons (`if (hdr == 0x4D5A9000)`). Pairing a fuzzer with symbolic execution (or concolic tracers like QSYM) solves those branch guards and feeds new seeds straight back into the fuzzing corpus.
- **Contain untrusted samples:** Even though `angr` executes VEX IR in Python rather than running native instructions on your CPU, parsing malformed ELF headers, custom loader scripts, and final dynamic verification should still stay inside an isolated, read-only container.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
