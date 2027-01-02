---
title: "picoCTF 2025 — Head-Dump: Inspecting Node.js Heap Snapshots Safely"
description: "Auditing debug heap endpoints and preventing sensitive secrets from leaking in dumps — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-05-18"
slug: "picoctf-2025-head-dump-node-heap-snapshot-triage"
category: "Web"
series: "picoctf"
seriesOrder: 45
difficulty: "Beginner"
tags: ["picoctf", "web", "forensics", "api-security"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 5
---

Every Node.js engineer has seen the temptation during a memory-leak fire drill: wire up a quick `/heapdump` route using `node:v8`, expose it next to Swagger UI (`/api-docs`) in staging, and forget to strip it before shipping. Unlike `/healthz` or Prometheus `/metrics`, `v8.getHeapSnapshot()` serializes the entire live V8 isolate heap on demand—streaming `process.env` secrets, active bearer tokens, parsed request headers, and database connection strings straight to any HTTP client that asks. **picoCTF 2025 — Head-Dump** models that exact misconfiguration and gives us a clean excuse to examine how `.heapsnapshot` files work under the hood and how to triage huge captures without locking up your machine.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## What Lives Inside a V8 Heap (and Why Secrets Linger)

Inside a Node.js worker, V8 partitions memory across several heap spaces: **New Space** (a small semi-space collected frequently by the Scavenger), **Old Space** (long-lived objects managed by Mark-Sweep-Compact), **Code Space**, and **Large Object Space**. Even after an Express route handler finishes and returns `200 OK`, parsed JSON bodies, `req.headers` objects, and temporary auth strings remain readable in heap pages until the next GC sweep reclaims them.

Worse, anything reachable from module scope—configuration singletons, `process.env` bindings, connection pools, or a forgotten array caching request metadata—gets promoted to Old Space and stays pinned for the lifetime of the process. When **Head-Dump** pairs an unauthenticated Swagger UI (`/api-docs`) with a `/heapdump` route, discovering the endpoint takes seconds and pulling it dumps every reachable string in the isolate.

---

## Recon & Anatomy of a `.heapsnapshot` File

Before pulling a diagnostic artifact during an authorized test, inspect the HTTP response headers first; production heap dumps routinely cross hundreds of megabytes and can saturate a slow tunnel or fill `/tmp`:

```bash
curl -sSI http://localhost:3000/api-docs/
curl -sS -D - http://localhost:3000/heapdump -o lab_capture.heapsnapshot | head -n 15
ls -lh lab_capture.heapsnapshot
head -c 300 lab_capture.heapsnapshot
```

A `.heapsnapshot` artifact is not a raw core dump—it is a single JSON object representing V8's object graph using four top-level keys (`snapshot`, `nodes`, `edges`, and `strings`):

```text
.heapsnapshot JSON Graph
 ├── snapshot.meta ──► node_fields (7 ints/node), edge_fields (3 ints/edge)
 ├── nodes[]       ──► [type, name_idx, id, self_size, edge_count, trace_id, detached]
 ├── edges[]       ──► [type, name_or_idx, to_node_offset]
 └── strings[]     ──► ["<dummy>", "", "global", "process", "JWT_SECRET=...", ...]
                              ▲
                              └── nodes[i + 1] indexes directly into strings[]
```

Understanding this layout explains why naive searching behaves weirdly. First, `nodes[]` and `edges[]` come *before* `strings[]`, meaning millions of integers sit at the top of the file while every human-readable string sits at the bottom. Second, V8 deduplicates strings—property names, JS source snippets, and heap string literals—into that single flat `"strings"` table, and references them by integer offset inside `nodes[]`.

---

## Low-Memory Triage Without Freezing Your Laptop

Real production Node.js heap snapshots frequently weigh 250 MB to 1.5 GB. Opening one in VS Code or calling `json.loads()` in Python allocates 4x–8x the file size in Python `list` and `int` objects—turning a 500 MB capture into a 3 GB RAM spike.

For fast keyword triage, stream *only* the `"strings"` array with `jq` (or Python's `ijson` incremental parser) so `nodes[]` and `edges[]` never materialize in memory:

```bash
# Stream only the strings table without loading the graph into RAM
jq -r '.strings[]' lab_capture.heapsnapshot | rg -n "picoCTF|SECRET|Bearer|-----BEGIN"
```

If `jq` is unavailable or you are inspecting a truncated capture that failed mid-transfer, `rg -a` (or GNU `strings`) still scans raw UTF-8 bytes without requiring valid JSON. For repeatable automated triage on modest captures—or wrapped around `ijson.items(f, "strings.item")` on large ones—filter `"strings"` against targeted credential patterns in Python:

```python
import json
import re
from pathlib import Path

SECRET_PATTERNS = re.compile(
    r"(picoCTF\{[^}]+\}|Bearer\s+[A-Za-z0-9\-_.]+|-----BEGIN [A-Z ]+KEY-----|(?:SECRET|TOKEN|PASSWORD)=[^\s\"']+)"
)

def scan_heapsnapshot_strings(snapshot_path: str) -> list[str]:
    data = json.loads(Path(snapshot_path).read_text(encoding="utf-8"))
    strings = data.get("strings", [])
    findings = []

    for idx, value in enumerate(strings):
        if isinstance(value, str) and SECRET_PATTERNS.search(value):
            findings.append(f"[strings[{idx}]] {value[:160]}")
    return findings

if __name__ == "__main__":
    for match in scan_heapsnapshot_strings("lab_capture.heapsnapshot"):
        print(match)
```

Keep three practical caveats in mind during real incident forensics:

1. **String tables lack ownership context:** Seeing a leaked JWT in `"strings"` proves exposure, not root cause. To find *why* it survived GC (e.g., retained by a global `Map` or Express closure), load the `.heapsnapshot` into **Chrome DevTools → Memory → Load**, search with `Ctrl+F`, and inspect the **Retainers** tree and **Distance** from GC roots.
2. **Binary `Buffer` quirks:** Raw `Buffer` / `Uint8Array` payloads live in off-heap / `ArrayBuffer` backing stores rather than JS UTF-16 string objects, so secrets held strictly in binary buffers may not appear cleanly inside `"strings"`.
3. **Single-request DoS impact:** Calling `v8.getHeapSnapshot()` blocks the single-threaded Node.js event loop synchronously while V8 walks the entire heap graph. Even if no secret were present, an unauthenticated `/heapdump` endpoint lets any client stall API worker threads with one request.

---

## Hardening Diagnostics & Detecting Exposure

Securing diagnostic routes means removing HTTP-triggered memory dumps from production altogether—not hiding them from Swagger UI:

1. **Trigger dumps out-of-band with signals:** Launch production services with `node --heapsnapshot-signal=SIGUSR2 server.js` so operators (or a Kubernetes ephemeral debug container) can trigger a snapshot to a locked-down root-only volume with zero network exposure. Never bind `--inspect=0.0.0.0:9229` on reachable interfaces either; the V8 Inspector protocol grants full code execution.
2. **Disable Swagger UI in production:** Gate `/api-docs` behind `NODE_ENV !== "production"` or internal SSO/VPN auth so internal routes are never advertised publicly.
3. **Fail closed on internal diagnostic middleware:** If staging requires an on-demand capture endpoint, require an explicit opt-in flag, RBAC authorization, and local disk output instead of streaming memory to the caller:

```javascript
import v8 from "node:v8";
import express from "express";

const app = express();

function requireInternalAdmin(req, res, next) {
  if (process.env.ENABLE_HEAP_DIAGNOSTICS !== "true") {
    return res.status(404).end();
  }
  if (!req.user?.roles?.includes("sre-admin")) {
    return res.status(403).json({ error: "Forbidden" });
  }
  return next();
}

app.post("/internal/diagnostics/heapsnapshot", requireInternalAdmin, (_req, res) => {
  const filename = v8.writeHeapSnapshot("/var/log/node-diagnostics/heap.heapsnapshot");
  res.status(202).json({ status: "captured", artifact: filename });
});
```

### Operational Detection & Hygiene
- **Block `v8` snapshot calls in CI:** Flag `getHeapSnapshot`, `writeHeapSnapshot`, or the legacy `heapdump` npm package during pull-request review (`rg -n "getHeapSnapshot|writeHeapSnapshot|heapdump" src/`).
- **Alert on abnormal response sizes:** Watch reverse-proxy and WAF logs for unexpected multi-megabyte `200 OK` downloads from API routes—especially responses carrying `application/octet-stream` or `.heapsnapshot` headers.
- **Rotate everything after exposure:** Treat any leaked `.heapsnapshot` as full credential compromise; scrub captures immediately after triage and rotate all JWT signing keys, API tokens, and DB passwords found in memory.

---

## Thanks for reading!

Keep your heap clean and your admin routes locked tight — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
