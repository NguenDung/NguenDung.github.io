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
readingTime: 4
---

Konmachi! **SuiiKawaii** here! ☄️✨ Have you ever opened a reverse-engineering binary in Ghidra only to be greeted by 40 nested `if` statements mixing bit-rotations, affine transforms, and opaque predicates? Hand-inverting spaghetti math wastes hours, whereas **symbolic execution** with `angr` lets Z3 solve the input constraints for you—provided you keep state explosion under control.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## When Symbolic Execution Shines (and When It Melts RAM)

`angr` lifts machine code into VEX IR, executes paths symbolically using `claripy` bitvectors instead of concrete bytes, and queries an SMT solver (Z3) whenever a state reaches a target branch. That works brilliantly for license key validators, VM bytecode dispatchers, and obfuscated arithmetic checks.

However, symbolic execution hits a wall on cryptographic hashes (SHA-256, AES), unbounded `for` loops whose trip count depends on symbolic input, or unconstrained `malloc` sizes. In those cases, the simulation manager forks thousands of active states until Python exhausts memory. Success with `angr` comes from three habits: **constraining input tightly**, **pruning dead branches early**, and **hooking noisy functions**.

---

## Setting Up Symbolic Stdin with Claripy Bitvectors

First, always inspect the binary statically inside an isolated sandbox (`file`, `checksec`, `objdump` or Ghidra) to confirm architecture, PIE status, and expected input length. When loading a PIE ELF, pin `base_addr` (`0x400000`) so addresses match your disassembler offsets cleanly, and disable `auto_load_libs` unless a libc function genuinely matters.

```python
import angr
import claripy

BASE = 0x400000
proj = angr.Project(
    "./license_check",
    auto_load_libs=False,
    main_opts={"base_addr": BASE},
)

# Model a 32-byte flag on stdin: flag{...} + newline
flag_len = 32
flag_bytes = [claripy.BVS(f"c_{i}", 8) for i in range(flag_len)]
sym_stdin = claripy.Concat(*flag_bytes + [claripy.BVV(b"\n")])

state = proj.factory.entry_state(
    stdin=angr.SimFile("/dev/stdin", content=sym_stdin),
    add_options={
        angr.options.LAZY_SOLVES,
        angr.options.ZERO_FILL_UNCONSTRAINED_MEMORY,
    },
)

# Constrain characters to printable ASCII so Z3 avoids control-byte solutions
for ch in flag_bytes:
    state.solver.add(ch >= 0x20, ch <= 0x7E)
```

Notice `angr.options.LAZY_SOLVES`: instead of invoking Z3 at every conditional branch to check feasibility, `angr` defers expensive constraint checks until necessary, dramatically speeding up linear validation chains.

---

## Find/Avoid Addresses, Output Lambdas & State Explosion Control

Next, guide `simgr.explore()` with explicit `find` and `avoid` conditions. Hardcoded addresses work well when you have identified the `puts("Access Granted")` block and `puts("Wrong")` blocks in Ghidra; alternatively, inspecting `state.posix.dumps(1)` avoids address drift across minor rebuilds.

```python
def is_success(s):
    return b"Access Granted" in s.posix.dumps(1)

def is_failure(s):
    return b"Nope!" in s.posix.dumps(1) or s.addr in (BASE + 0x13A8, BASE + 0x1420)

simgr = proj.factory.simulation_manager(state)
simgr.use_technique(angr.exploration_techniques.DFS())
simgr.explore(find=is_success, avoid=is_failure)

if simgr.found:
    solved_state = simgr.found[0]
    recovered = solved_state.solver.eval(claripy.Concat(*flag_bytes), cast_to=bytes)
    print(f"[+] Recovered input: {recovered.decode('ascii', errors='replace')}")
else:
    print(f"[-] No path found. Deadended={len(simgr.deadended)}, Errored={len(simgr.errored)}")

# Output:
# WARNING | angr.storage.memory_mixins.default_filler_mixin | Filling register rbp ...
# [+] Recovered input: flag{symb0l1c_prun1ng_s4v3s_r4m}
```

Switching the default breadth-first search to `DFS()` keeps memory flat when diving down deep nested checks, though if one branch contains an infinite loop you should cap path depth with `angr.exploration_techniques.LengthLimiter(max_length=500)`.

---

## Bypassing Expensive Checks with `@proj.hook` and SimProcedures

Real binaries rarely hand you pure math—they call `sleep(10)`, check `ptrace(PTRACE_TRACEME, ...)` for anti-debugging, or seed a PRNG with `time(0)`. Leaving those unhooked either stalls symbolic execution or injects unconstrained external symbols. You can patch instructions inline with `@proj.hook` or replace entire imported symbols with custom `SimProcedure` classes.

```python
# Skip a 5-byte `call anti_debug` instruction at BASE + 0x11F4 and force RAX = 0
@proj.hook(BASE + 0x11F4, length=5)
def skip_ptrace(state):
    state.regs.rax = 0

# Replace rand() with deterministic return value matching our test harness
class DeterministicRand(angr.SimProcedure):
    def run(self):
        return 0x1337

proj.hook_symbol("rand", DeterministicRand())
```

Keep hooks surgical: if you skip a `call` instruction (`length=5` on x86-64 `E8 xx xx xx xx`), ensure you also mimic any register or stack side effects the caller expects (`rax = 0` for a clean return code).

---

## Diagnosing Stalled or Unsatisfiable Runs

When `simgr.found` comes back empty, never guess—inspect `simgr.errored` and trace where states died:

```bash
python3 - <<'EOF'
import angr
p = angr.Project("./license_check", auto_load_libs=False)
print("Entry:", hex(p.entry), "PIE:", p.loader.main_object.pic)
print("Unresolved imports:", list(p.loader.main_object.imports.keys())[:8])
EOF
```

Always validate any candidate input recovered by `angr` directly against the real binary inside a non-networked container (`printf '%s\n' "$FLAG" | ./license_check`), because `ZERO_FILL_UNCONSTRAINED_MEMORY` can occasionally produce an optimistic solution that relies on unmodeled side effects.

---

## Engineering & Defensive Takeaways

- **Obfuscation is not authorization:** Client-side binary checks—even heavily flattened or VM-protected ones—can be systematically inverted once an analyst hooks anti-debug stubs and models input constraints. Move secret verification server-side.
- **Pair symbolic execution with fuzzing:** In security testing, use `angr` to solve magic-byte comparisons that block coverage-guided fuzzers (hybrid fuzzing), then feed recovered inputs back into `AFL++` or `libFuzzer` seeds.
- **Sandbox every unknown sample:** Never load untrusted ELF samples on a host with live credentials; `angr` only emulates VEX IR, yet static inspection scripts and dynamic verification runs should still live inside an ephemeral container.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
