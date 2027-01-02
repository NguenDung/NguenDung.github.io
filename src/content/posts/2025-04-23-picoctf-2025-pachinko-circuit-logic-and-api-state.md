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
readingTime: 6
---

Visual puzzle interfaces create a stubborn blind spot during code review: teams spend days making the frontend canvas prevent illegal wires, then hand-roll a backend `POST /check` handler that assumes every JSON payload came from that canvas. With `curl` or a 15-line Python script, any client can submit cyclic connections, negative node IDs, or direct shortcuts across protected pins. **picoCTF 2025 — Pachinko** is a sharp case study in why client-submitted graph topologies need strict mathematical, type, and semantic invariants enforced on the server.

![Suisei Intro](/assets/images/maze/suipad.gif)

---

## Inside a Vulnerable Graph Evaluator

In **Pachinko**, the browser presents a digital logic puzzle built from 2-input NAND gates wired between numbered nodes. Clicking **Submit** serializes your gate list into JSON and posts it to a Node.js backend:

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

At first glance, evaluating an array of `{ input1, input2, output }` objects looks harmless—each gate just computes `!(wires[input1] && wires[input2])`. Underneath, however, naive evaluators routinely break along four distinct seams:

```text
Expected DAG Topology                 Crafted / Malformed Payloads
---------------------                 ----------------------------
[In 1]--+                             [In 1]--+
        +--[NAND]--[Node 5]                   +--[NAND]--[Target Out] (Pin overwrite)
[In 2]--+            |                [In 1]--+
                     +--[NAND]--[Out]
[In 3]---------------+                [Node 5]--[NAND]--[Node 5]      (Combinational cycle)
                                      [Node 99] (undefined -> 0 in JS bitwise ops!)
```

Look closely at that last line—it is a classic JavaScript pitfall. If a backend stores wire values in a plain object `{}` or sparse array and computes `(wires[g.input1] & wires[g.input2]) ^ 1`, reading an uninitialized floating node returns `undefined`. In JS, `undefined & 1` coerces silently to `0`, and `0 ^ 1` evaluates to `1`. A floating wire acts like a free constant-low source without triggering a single runtime exception.

Compound that with three more structural bugs—allowing `output` to overwrite fixed read-only input nodes, failing to check for cycles, and evaluating only **one** static input assignment instead of the full truth table—and almost any trivial payload can satisfy the win condition.

---

## Stress-Testing `POST /check` with Edge-Case Graphs

Before patching a graph or workflow API (whether a logic puzzle, a low-code DAG runner, or a rule-engine builder), test how it reacts to degenerate topologies and JavaScript object-key hazards. A compact Python probe makes it easy to replay deterministic edge cases directly against the endpoint:

```python
import requests

TARGET = "http://localhost:3000/check"

probe_payloads = {
    "empty_circuit": {"circuit": []},
    "floating_uninitialized_inputs": {
        "circuit": [{"input1": 99, "input2": 99, "output": 4}]
    },
    "overwrite_input_pin": {
        "circuit": [{"input1": 1, "input2": 1, "output": 1}]
    },
    "self_loop_cycle": {
        "circuit": [{"input1": 5, "input2": 5, "output": 5}]
    },
    "negative_or_float_index": {
        "circuit": [{"input1": -1, "input2": 1.5, "output": 4}]
    },
    "prototype_key_lookup": {
        "circuit": [{"input1": "toString", "input2": "constructor", "output": 4}]
    },
}

for name, body in probe_payloads.items():
    resp = requests.post(TARGET, json=body, timeout=5)
    print(f"[{name}] HTTP {resp.status_code} -> {resp.text[:120]}")
```

Notice the `"toString"` and `"constructor"` test case. If the server never checks `Number.isInteger()` on node IDs and stores wire states in a plain `{}` map (`wires["toString"]`), looking up `"toString"` resolves to `Object.prototype.toString`—a truthy function reference! In loose boolean logic (`!(wires[a] && wires[b])`), inherited prototype methods evaluate as logic `1` instead of throwing a type error.

---

## Two-Stage Verification: Topology First, Truth Table Second

Hardening a client-submitted circuit evaluator requires cleanly separating **structural validation** (is this a legal, cycle-free DAG?) from **semantic evaluation** (does this DAG implement the required function across every input vector?).

In Stage 1, enforce strict object shapes, bounded integer node IDs, read-only input registers, single-driver outputs, and acyclicity using Kahn's topological sort:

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
    const keys = Object.keys(raw);
    if (keys.length !== 3 || !("input1" in raw && "input2" in raw && "output" in raw)) {
      throw new Error("Unexpected gate fields");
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

    // Every gate requires both inputs to be driven before it can fire
    inDegree.set(g.output, 2);
    for (const src of [g.input1, g.input2]) {
      adj.set(src, [...(adj.get(src) ?? []), g.output]);
    }
  }

  if (!writtenOutputs.has(OUTPUT_PIN)) {
    throw new Error("Circuit must drive the target output pin");
  }

  // Kahn's topological sort rejects cycles AND floating uninitialized inputs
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

One subtle edge case in Kahn's algorithm here: what if a single gate wires the **same** input pin twice (`{ input1: 0, input2: 0, output: 4 }`)? When `0` is popped from `queue`, `adj.get(0)` contains `4` twice, so `inDegree` decrements from `2` to `1`, then `1` to `0`—meaning duplicate valid inputs still resolve cleanly, whereas an uninitialized node `99` is never seeded in `queue` and leaves `inDegree > 0`, failing `ordered.length !== gates.length`.

In Stage 2, evaluate the topologically sorted gates inside a fixed `Uint8Array` (immune to `Object.prototype` lookups and sparse array holes) across **all** $2^k$ input combinations:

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

If your puzzle scales beyond 16–20 inputs where $2^k$ exhaustive evaluation becomes too slow for an HTTP request handler, combine a deterministic edge-case vector set (all-zeros, all-ones, walking-ones) with cryptographically random per-request test vectors generated server-side so no client can precompute responses for a static test vector.

---

## Defensive Architecture & Abuse Monitoring

- **Keep evaluator state in typed structures (`Uint8Array`, `Map`, `Set`):** Never index plain `{}` objects with user-controlled strings or numbers during simulation or rule execution.
- **Cap graph size and fan-out before traversal:** Enforce `MAX_GATES` and `MAX_NODE_ID` at the JSON schema boundary (for example with Zod or JSON Schema `additionalProperties: false`) so deeply nested or huge graphs cannot stall the Node.js event loop.
- **Alert on invariant-violation spikes:** Log specific failure codes (`PIN_OVERWRITE`, `CYCLE_DETECTED`, `FLOATING_WIRE`) without reflecting internal stack traces back to the client; repeated structural failures from one IP or session reliably signal automated API fuzzing rather than normal UI clicks.

---

## Thanks for reading!

Keep your graphs acyclic and your API invariants airtight — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/binary/sui.gif)
