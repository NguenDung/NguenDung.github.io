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
readingTime: 8
---

Frontend teams spend hours making interactive canvases prevent illegal drag-and-drop wires, then hand-roll a backend `POST /check` handler that quietly assumes every incoming JSON array was built by that UI. TypeScript interfaces, disabled drop targets, and client-side cycle checks only exist inside the browser tab; the moment an HTTP request leaves the client, those constraints vanish. Open a terminal with `curl` or a 15-line Python script and a caller can submit cyclic connections, negative node IDs, uninitialized wires, or direct overwrites on protected input pins. **picoCTF 2025 — Pachinko** is a sharp case study in why client-submitted graph topologies—from puzzle boards to low-code DAG runners—need strict mathematical, type, and semantic invariants enforced on the server.

![Suisei Intro](/assets/images/maze/suipad.gif)

---

## Anatomy of a Vulnerable Graph Evaluator

In **Pachinko**, the browser presents a digital logic board built from 2-input NAND gates wired between numbered pins. Clicking **Submit** serializes the user's gate list into JSON and posts it to a Node.js backend:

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

At first glance, simulating an array of `{ input1, input2, output }` objects looks trivial—each NAND gate computes `!(wires[input1] && wires[input2])`. Underneath, naive JavaScript evaluators routinely fracture along five distinct seams:

```text
Expected DAG Topology                 Crafted / Malformed Payloads
---------------------                 ----------------------------
[In 1]--+                             [In 1]--+
        +--[NAND]--[Node 5]                   +--[NAND]--[Target Out] (Direct shortcut / overwrite)
[In 2]--+            |                [In 1]--+
                     +--[NAND]--[Out]
[In 3]---------------+                [Node 5]--[NAND]--[Node 5]      (Combinational cycle)
                                      [Node 99] (undefined -> 0 in JS bitwise ops!)
                                      ["toString"] (Object.prototype function -> truthy!)
```

Look closely at those last two seams—they are pure JavaScript coercion traps:

1. **Silent `undefined` bitwise coercion:** If the server stores wire values in a plain `{}` object or sparse array and evaluates `(wires[g.input1] & wires[g.input2]) ^ 1`, reading an uninitialized floating pin returns `undefined`. In JS, `undefined & 1` coerces silently to `0`, and `0 ^ 1` evaluates to `1`—giving an attacker a free constant-high source with zero exceptions thrown.
2. **Prototype-chain key collisions:** If node IDs are never checked with `Number.isInteger()` and `wires` is a plain `{}` object, submitting `"input1": "toString"` looks up `Object.prototype.toString`, a truthy function reference! In loose boolean logic (`!(wires[a] && wires[b])`), inherited prototype methods behave like logic `1`.
3. **Order-dependent array evaluation:** Evaluating `for (const g of circuit)` in raw client array order means an illegal cyclic gate or out-of-order reference behaves differently depending on array placement rather than failing validation.
4. **Overwriting inputs or driving one node twice:** Allowing `output` to target a read-only input pin or letting two gates drive the same output node creates physical bus contention that a naive loop silently resolves by "last write wins."
5. **Single-vector grading:** Checking only **one** static input assignment instead of the full truth table lets trivial constant-output wiring (`NAND(IN_0, IN_0)`) pass as if it implemented complex logic.

---

## Fuzzing `POST /check` with Edge-Case Topologies

Before hardening any graph-evaluating API—whether a CTF logic verifier, a rule-engine builder, or an internal workflow compiler—probe how it handles degenerate topologies, type confusion, and JS property hazards. A deterministic Python harness checks all five failure modes in one run:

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
    "multi_driver_output": {
        "circuit": [
            {"input1": 0, "input2": 1, "output": 4},
            {"input1": 2, "input2": 3, "output": 4},
        ]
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

Notice the `negative_or_float_index` case too: in JavaScript, `const wires = []; wires[-1] = 1` does **not** raise an `IndexError` as in Python—it attaches a string property `"-1"` onto the `Array` object while leaving `wires.length` untouched! You can also run a quick `curl` check against `Content-Type` and strict JSON parsing to make sure malformed payloads fail with `400` rather than unhandled `500` stack traces:

```bash
curl -sS -X POST http://localhost:3000/check \
  -H "Content-Type: application/json" \
  -d '{"circuit":[{"input1":"toString","input2":0,"output":4}]}'
```

---

## Two-Stage Verification: Topology First, Truth Table Second

Hardening a client-submitted circuit evaluator requires cleanly separating **structural validation** (is this a bounded, single-driver, cycle-free DAG with no floating wires?) from **semantic evaluation** (does this DAG compute the target function across every input vector?).

In Stage 1, enforce exact object keys, bounded integer node IDs, read-only input registers, single-driver outputs, and acyclicity using Kahn's topological sort:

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

One subtle edge case in Kahn's algorithm here: what if a legal inverter wires the **same** input pin twice (`{ input1: 0, input2: 0, output: 4 }`)? When `0` is popped from `queue`, `adj.get(0)` contains `4` twice, so `inDegree` decrements from `2` to `1`, then `1` to `0`—meaning duplicate driven inputs resolve cleanly, whereas an uninitialized node `99` is never seeded in `queue` and leaves `inDegree > 0`, failing `ordered.length !== gates.length`. More broadly, notice why Kahn's topological sort kills two classes of invalid graphs in a single $O(V + E)$ pass: every gate's output node starts with `inDegree = 2`, and *only* fixed `INPUT_PINS` are seeded into the initial queue. Any node trapped inside a feedback cycle never drops to zero remaining dependencies, and any gate reading an undriven pin stalls at `inDegree >= 1`, guaranteeing `ordered.length !== gates.length` triggers before simulation ever runs.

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

Evaluating into a pre-allocated `Uint8Array` eliminates three JS footguns at once: unassigned indices default deterministically to `0` (never `undefined`), string keys cannot touch `Object.prototype`, and out-of-bounds writes are ignored rather than mutating object shapes. When circuits grow beyond $k \approx 16$ primary inputs—where exhaustive $2^k$ evaluation exceeds a synchronous HTTP latency budget—pair deterministic boundary vectors (all-zeros, all-ones, walking-ones) with cryptographically random per-request test vectors generated server-side so no client can hardcode answers for fixed test rows.

---

## Defensive Architecture & Abuse Telemetry

- **Ban plain `{}` maps in evaluators:** Keep runtime state in `Uint8Array`, `Map`, or `Object.create(null)`, and reject malformed shapes early using a strict JSON Schema (`additionalProperties: false`) or Zod `z.strictObject` validator before any graph code touches user keys. Never trust client-side TypeScript types at an HTTP boundary.
- **Bound graph complexity before traversal:** Cap `MAX_GATES` and `MAX_NODE_ID` upfront so crafted fan-out graphs cannot stall the Node.js event loop in $O(V+E)$ work or exhaust memory building adjacency lists.
- **Avoid order-dependent rule loops:** Whenever a backend evaluates user-defined workflows, pricing rules, or boolean circuits, enforce a topological pass first; iterating raw JSON arrays in client order silently turns cyclic dependencies into subtle state-corruption bugs.
- **Instrument invariant-violation codes:** Log structured failure reasons (`PIN_OVERWRITE`, `CYCLE_DETECTED`, `FLOATING_WIRE`, `NON_INT_INDEX`) server-side while returning generic `400` errors; spikes from one IP or session reliably separate automated API fuzzing from normal canvas submissions.

---

## Thanks for reading!

Keep your graphs acyclic and your API invariants airtight — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/binary/sui.gif)
