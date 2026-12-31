---
title: "picoCTF 2025 — Pachinko: Auditing Client-Submitted Graph Payloads"
description: "Enforcing strict structural schemas and server-side state invariants — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-05-31"
slug: "picoctf-2025-pachinko-circuit-logic-and-api-state"
category: "Web"
series: "picoctf"
seriesOrder: 47
difficulty: "Intermediate"
tags: ["picoctf", "web", "api-security", "auth-bypass"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 5
---

Yahallo, builders — **SuiiKawaii** here! ✨ Visual puzzle apps are sneaky: developers spend days making the frontend canvas prevent invalid clicks, then forget that the backend API accepts raw JSON payloads directly from anyone with `curl`. **picoCTF 2025 — Pachinko** is a textbook study in why client-submitted graph topologies must be checked against strict mathematical and schema invariants on the server.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## How Graph-Based Puzzle APIs Break

In **Pachinko**, the browser displays a digital logic board built out of NAND gates and pins. When you submit your solution, the frontend serializes your wiring as an array of gate connections and sends a `POST /check` request to a Node.js backend:

```http
POST /check HTTP/1.1
Host: localhost:3000
Content-Type: application/json

{
  "circuit": [
    { "input1": 1, "input2": 2, "output": 5 },
    { "input1": 5, "input2": 3, "output": 6 }
  ]
}
```

When the server evaluates `circuit`, three subtle trust-boundary flaws tend to creep into homegrown graph evaluators:

1. **Unrestricted pin addressing:** The client can reference protected internal nodes—or write directly to the final output node index (`output: TARGET_NODE`)—bypassing the intermediate logic puzzle entirely.
2. **Missing topology invariants:** The backend does not check whether the submitted circuit matches the allowed gate count, avoids cycles, or preserves fixed read-only input nodes.
3. **Single-state / incomplete test coverage:** Instead of testing the submitted circuit across **every** input combination in a truth table, the evaluator runs a single static initial state—meaning any trivial constant-high or short-circuited wire passes the check.

---

## Auditing `POST /check` Edge Cases

When reviewing a graph or workflow API in a lab, probe structural invariants systematically with Python rather than clicking around in the UI. You want to see how the backend behaves on out-of-bounds node IDs, duplicate outputs, self-loops, and direct input-to-output wiring:

```python
import requests

TARGET = "http://localhost:3000/check"

probe_payloads = {
    "empty_circuit": {"circuit": []},
    "direct_short_circuit": {"circuit": [{"input1": 1, "input2": 1, "output": 4}]},
    "self_loop_cycle": {"circuit": [{"input1": 5, "input2": 5, "output": 5}]},
    "negative_node_index": {"circuit": [{"input1": -1, "input2": 0, "output": 4}]},
    "extra_prototype_field": {
        "circuit": [{"input1": 1, "input2": 2, "output": 5}],
        "__proto__": {"isAdmin": True},
    },
}

for name, body in probe_payloads.items():
    resp = requests.post(TARGET, json=body, timeout=5)
    print(f"[{name}] HTTP {resp.status_code} -> {resp.text[:120]}")
```

Notice the `__proto__` check as well: in JavaScript/TypeScript APIs that merge client JSON into plain objects or use numeric node IDs as keys on a standard `{}` object instead of a `Map` or fixed-length `Uint8Array`, unvalidated keys can trigger prototype confusion or unexpected `undefined` coercions during gate simulation.

---

## Enforcing Structural & Semantic Invariants

To harden a circuit or DAG evaluation API against crafted payloads, separate validation into two clean stages before running simulation:

1. **Structural Validation:** Enforce exact object keys, integer node ID bounds, fixed read-only input pins, non-overlapping gate outputs, and cycle freedom via Kahn's topological sort.
2. **Exhaustive Semantic Verification:** Simulate the validated DAG across **all** $2^k$ input vectors (or a secret randomized vector suite) so a hardcoded constant wire cannot mimic a real logic function.

```typescript
interface Gate {
  input1: number;
  input2: number;
  output: number;
}

const INPUT_PINS = new Set([0, 1, 2, 3]);
const OUTPUT_PIN = 4;
const MAX_NODE_ID = 64;
const MAX_GATES = 20;

export function validateAndSortCircuit(circuit: unknown): Gate[] {
  if (!Array.isArray(circuit) || circuit.length === 0 || circuit.length > MAX_GATES) {
    throw new Error("Invalid gate count");
  }

  const gates: Gate[] = [];
  const writtenOutputs = new Set<number>();
  const inDegree = new Map<number, number>();
  const adj = new Map<number, number[]>();

  for (const raw of circuit) {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      throw new Error("Gate must be a plain object");
    }
    const { input1, input2, output } = raw as Record<string, unknown>;
    if (![input1, input2, output].every((n) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= MAX_NODE_ID)) {
      throw new Error("Node index out of bounds");
    }

    const g: Gate = { input1: input1 as number, input2: input2 as number, output: output as number };
    if (INPUT_PINS.has(g.output)) {
      throw new Error("Cannot overwrite read-only input pin");
    }
    if (writtenOutputs.has(g.output)) {
      throw new Error("Multiple drivers on the same output node");
    }
    writtenOutputs.add(g.output);
    gates.push(g);

    inDegree.set(g.output, 2);
    for (const src of [g.input1, g.input2]) {
      adj.set(src, [...(adj.get(src) ?? []), g.output]);
    }
  }

  if (!writtenOutputs.has(OUTPUT_PIN)) {
    throw new Error("Circuit must drive the target output pin");
  }

  // Kahn's topological check ensures no combinational cycles
  const queue = [...INPUT_PINS];
  const gateByOut = new Map(gates.map((g) => [g.output, g]));
  const ordered: Gate[] = [];

  while (queue.length > 0) {
    const node = queue.shift()!;
    for (const next of adj.get(node) ?? []) {
      const rem = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, rem);
      if (rem === 0) {
        queue.push(next);
        ordered.push(gateByOut.get(next)!);
      }
    }
  }

  if (ordered.length !== gates.length) {
    throw new Error("Cycle or floating uninitialized node detected");
  }
  return ordered;
}
```

Once `validateAndSortCircuit()` returns a cycle-free, topologically sorted list of gates, evaluating all truth-table combinations in a `Uint8Array` (never a `{}` dictionary) eliminates `undefined` lookups and guarantees deterministic behavior:

```typescript
export function verifyTruthTable(
  orderedGates: Gate[],
  expectedFn: (a: number, b: number, c: number, d: number) => number,
): boolean {
  const wires = new Uint8Array(MAX_NODE_ID + 1);

  for (let vec = 0; vec < 16; vec++) {
    wires.fill(0);
    wires[0] = (vec >> 0) & 1;
    wires[1] = (vec >> 1) & 1;
    wires[2] = (vec >> 2) & 1;
    wires[3] = (vec >> 3) & 1;

    for (const g of orderedGates) {
      wires[g.output] = (wires[g.input1] & wires[g.input2]) ^ 1; // NAND
    }
    if (wires[OUTPUT_PIN] !== expectedFn(wires[0], wires[1], wires[2], wires[3])) {
      return false;
    }
  }
  return true;
}
```

---

## API State & Graph Audit Checklist

- **Enforce pin ownership:** Keep input registers and protected state registers strictly read-only to client-submitted edges.
- **Verify DAG acyclicity:** Run topological sorting server-side to reject feedback loops and uninitialized floating nodes before execution.
- **Test across full input space:** Validate functional equivalence over all relevant test vectors, not a single static state.

---

## Thanks for reading!

Keep your graphs acyclic and your API invariants airtight — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
