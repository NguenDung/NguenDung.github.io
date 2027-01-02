---
title: "picoCTF 2025 — Quantum Scrambler: Unwinding Nested List Mutations"
description: "Tracing in-place Python nested list splicing operations and reconstructing the original hex-encoded bytes cleanly."
pubDate: "2026-06-06"
slug: "picoctf-2025-quantum-scrambler-list-reversing"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 44
difficulty: "Intermediate"
tags: ["picoctf","reverse-engineering","encoding","automation","ctf"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 7
---

A 30-byte ASCII flag shouldn't expand into 200 KB of text, yet printing the scrambled output from **picoCTF 2025 — Quantum Scrambler** produces a screen-filling wall of nested square brackets and `'0x..'` hex strings. At first glance, it looks like a recursive tree transform that requires a matching recursive inverter. Check the object identities in Python, though, and the illusion breaks immediately: the scrambler never deep-copies anything. Every nested sub-branch is just a shallow `PyObject*` slice pointing back to earlier lists, while the real flag bytes stay parked sequentially at the top level of the outer container.

![Suisei Intro](/assets/images/manpage/suipad.gif)

---

## Why a Tiny List Explodes When Printed

In CPython, a `list` (`PyListObject`) does not store nested lists inline; it holds a contiguous C array of `PyObject*` pointers (`ob_item`). Evaluating a slice like `A[:i - 2]` calls `list_slice()`, which allocates one new header array and copies the *element pointers* while incrementing each target's reference count (`ob_refcnt`). It never clones the underlying sub-lists.

In memory, that structure is a compact Directed Acyclic Graph (DAG) with shared references. When the challenge prints `A` via `repr(A)`, however, Python's `list_repr()` walks every reachable pointer recursively as if it were a tree. Each step shares the previous prefix, so printed text size roughly doubles per iteration—turning dozens of bytes in RAM into hundreds of kilobytes of bracketed output.

```text
In-Memory DAG (Shared PyObject* Pointers)        Printed repr(A) Tree Expansion
----------------------------------------        ------------------------------
A[0] ──► ['0x41', '0x42']                       [['0x41', '0x42'],
A[1] ──► ['0x43',  [],   '0x44']                 ['0x43', [], '0x44'],
A[2] ──► ['0x45',  [ptr──►A[0]]]                 ['0x45', [['0x41', '0x42']]],
A[3] ──► ['0x46',  [ptr──►A[0], ptr──►A[1]]]     ['0x46', [['0x41', ...], ['0x43', ...]]]]
```

You can verify that pointer sharing directly in a local REPL using `id()`—the nested sub-lists share the exact same memory addresses as the top-level buckets `A[0]`, `A[1]`, and so on.

---

## Tracing the In-Place Mutation Invariant

After converting each byte of the input into a single-element hex list (`[['0x70'], ['0x69'], ...]`), the scrambler mutates `A` in place across a shrinking `while` loop:

```python
def scramble(flag_bytes: bytes) -> list:
    A = [[hex(b)] for b in flag_bytes]
    i = 2
    while i < len(A):
        A[i - 2] += A.pop(i - 1)
        A[i - 1].append(A[:i - 2])
        i += 1
    return A
```

Stepping through a 5-byte input (`A = [['0x41'], ['0x42'], ['0x43'], ['0x44'], ['0x45']]`) makes the invariant obvious:

- **Iteration 1 (`i = 2`, `len(A) = 5`):** `A[0] += A.pop(1)` removes `['0x42']` and appends `'0x42'` onto `A[0]`. That shrinks `A` to length 4: `[['0x41', '0x42'], ['0x43'], ['0x44'], ['0x45']]`. Next, `A[1].append(A[:0])` appends an empty slice `[]` to `A[1]`, leaving `['0x43', []]`, and increments `i` to `3`.
- **Iteration 2 (`i = 3`, `len(A) = 4`):** `A[1] += A.pop(2)` removes `['0x44']` and extends `A[1]` with `'0x44'`. Notice where `'0x44'` lands: *after* the nested `[]` appended in iteration 1 (`['0x43', [], '0x44']`), yet still as a direct `str` element at depth 1 inside `A[1]`. Then `A[2].append(A[:1])` appends a shallow list holding a pointer to `A[0]`, and `i` becomes `4`.
- **Loop termination (`i = 4 == len(A)`):** `A` finishes with 3 top-level buckets: `A[0]` contains `'0x41', '0x42'`, `A[1]` contains `'0x43', [], '0x44'`, and `A[2]` contains `'0x45', [A[0]]`.

From those transitions, two structural rules hold by induction for any input length $N \ge 2$:

1. **Every byte stays at depth 1 in its original left-to-right order:** `A.pop(i - 1)` only ever moves the single hex string from the next bucket into `A[i - 2]`, and `A[i - 1]` has not been popped yet.
2. **Every `list` element inside `A[k]` is strictly a back-reference snapshot:** `A[:i - 2]` only wraps references to already-completed buckets `A[0..i-3]`, never unvisited bytes.

If $N$ is even, every top-level bucket holds two scalar strings; if $N$ is odd, the final bucket simply holds one scalar string alongside its prefix list.

---

## Verifying the Structure Locally Before Solving

Rather than guessing against remote challenge output, test the invariant against both an even-length synthetic flag and an odd-length input locally:

```python
sample = scramble(b"picoCTF{test_flag}")
for idx, entry in enumerate(sample):
    scalars = [x for x in entry if isinstance(x, str)]
    nested_count = sum(1 for x in entry if isinstance(x, list))
    ptr_matches = [id(sub) == id(sample[0]) for item in entry if isinstance(item, list) for sub in item]
    print(f"idx={idx:2d} | scalars={scalars} | nested={nested_count} | alias_to_A0={any(ptr_matches)}")
```

```text
idx= 0 | scalars=['0x70', '0x69'] | nested=0 | alias_to_A0=False
idx= 1 | scalars=['0x63', '0x6f'] | nested=1 | alias_to_A0=False
idx= 2 | scalars=['0x43', '0x54'] | nested=1 | alias_to_A0=True
idx= 3 | scalars=['0x46', '0x7b'] | nested=1 | alias_to_A0=True
...
```

Notice why `idx=0` has `nested=0`, `idx=1` has `nested=1` with `[]`, and `idx >= 2` has `alias_to_A0=True`: `A[0]` never receives an `A[:i - 2]` append, `A[1]` receives the empty slice `A[:0]`, and every subsequent bucket embeds a live pointer to `A[0]`. Filtering strictly on `isinstance(item, str)` inside each top-level element of `A` ignores every nested alias cleanly without fragile index math like `entry[0], entry[-1]`.

---

## Parsing Python Literals Without `eval()` or Recursion Traps

Challenge output arrives as a Python list literal with single quotes (`'0x70'`), which means `json.loads()` rejects it outright—Python's `repr()` uses single-quoted strings, `True`/`False`/`None`, and syntax that isn't valid RFC 8259 JSON. Reaching for `eval(raw_text)` is the classic mistake in quick solver scripts: `eval()` compiles untrusted input into CPython bytecode and executes arbitrary expressions (`__import__('os').system(...)`) immediately on parse. Even worse, because the output arrives as one massive single-line string, inspecting it visually in a terminal or piping it carelessly into dynamic evaluation hides injected payloads inside hundreds of kilobytes of brackets.

The standard safe alternative is `ast.literal_eval()`, which parses the expression into an AST and permits only constant literal nodes (`Constant`, `List`, `Tuple`, `Dict`, `Set`). Before calling `ast.literal_eval()` on untrusted input in a service or automated pipeline, enforce a hard byte-length cap first and keep two subtle parser failure modes in mind:

- **Nesting depth / `RecursionError`:** CPython enforces `sys.getrecursionlimit()` (1000 frames by default) during AST parsing and node traversal. A server or hostile input emitting more than ~1,000 nested `[` levels triggers `RecursionError` or excessive memory allocation before returning a value.
- **Circular `repr()` markers:** If a mutated Python list ever contains a direct cycle (`x = []; x.append(x)`), `repr(x)` emits `[[...]]`. `ast.literal_eval()` rejects `...` (`Ellipsis`) inside containers with `ValueError`, whereas a depth-tracking scanner skips nested references and handles arbitrary bracket depth in constant stack space.

For normal challenge outputs, `ast.literal_eval()` handles the job cleanly, and adding a depth-1 token scanner gives you an $O(N)$ fallback that never recurses on huge dumps:

```python
import ast
import re
import sys

HEX_TOKEN_RE = re.compile(r"'0x([0-9a-fA-F]{1,2})'")

def unscramble_ast(raw_text: str) -> bytes:
    nested = ast.literal_eval(raw_text.strip())
    if not isinstance(nested, list):
        raise ValueError("Expected a top-level Python list literal")

    hex_tokens = []
    for entry in nested:
        if not isinstance(entry, list):
            raise ValueError(f"Unexpected non-list entry: {entry!r}")
        for item in entry:
            if isinstance(item, str) and item.startswith("0x"):
                hex_tokens.append(int(item, 16))
    return bytes(hex_tokens)

def unscramble_depth1_stream(raw_text: str) -> bytes:
    """Iterative fallback: reads '0x..' literals only at bracket depth == 2."""
    depth = 0
    out = bytearray()
    i = 0
    n = len(raw_text)
    while i < n:
        ch = raw_text[i]
        if ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
        elif ch == "'" and depth == 2:
            m = HEX_TOKEN_RE.match(raw_text, i)
            if m:
                out.append(int(m.group(1), 16))
                i = m.end()
                continue
        i += 1
    return bytes(out)

if __name__ == "__main__":
    raw = sys.stdin.read()
    recovered = unscramble_ast(raw)
    print(recovered.decode("utf-8", errors="replace"))
```

Verify both extractors against even-length, odd-length, and remote-style payloads in one shell pass:

```bash
python3 -c "from scrambler import scramble; print(scramble(b'ABCDE'))" | python3 solve.py
python3 -c "from scrambler import scramble; print(scramble(b'picoCTF{test_flag}'))" | python3 solve.py
```

---

## Defensive Takeaways: Aliasing, Amplification & Code Audits

Outside CTF reversing, the exact mechanics behind Quantum Scrambler cause real bugs in production Python services:

- **Shallow-copy aliasing corrupts audit trails:** Appending `state[:]` or `row.copy()` into a history buffer or rollback log only clones top-level pointers. Any later in-place mutation to a nested `list` or `dict` silently rewrites past snapshots. Freeze historical records into immutable `tuple` / `MappingProxyType` structures or explicitly call `copy.deepcopy()`.
- **DAG-to-tree serialization amplification:** Just as `repr(A)` turns a compact pointer graph into 200 KB of text, `json.dumps()` expands shared non-cyclic object references into exponentially larger JSON payloads (and crashes with `ValueError: Circular reference detected` on cycles). Deduplicate shared entities by ID before serializing API responses.
- **Keep unsafe deserializers out of data pipelines:** Flag any `eval()`, `exec()`, `pickle.loads()`, or `yaml.load()` calls in CI before untrusted payloads reach them:

```bash
rg -n "\b(eval|exec|pickle\.loads|yaml\.load)\s*\(" src/
bandit -r src/ -ll
```

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
