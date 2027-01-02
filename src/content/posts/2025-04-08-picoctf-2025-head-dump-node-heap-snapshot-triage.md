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

An engineer wires up a `/heapdump` diagnostic route next to `/api-docs` to chase down a slow memory leak in staging, forgets to gate it behind auth, and deploys to production. Unlike `/healthz` or Prometheus `/metrics`, calling `v8.getHeapSnapshot()` serializes the entire live V8 isolate heap on demand—streaming environment secrets, active JWTs, HTTP headers, and database strings straight to anyone who hits the endpoint. **picoCTF 2025 — Head-Dump** models that exact misconfiguration and shows how to triage large `.heapsnapshot` artifacts safely without locking up your workstation.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## Why V8 Heap Snapshots Expose Live Secrets

In Node.js, the V8 heap holds almost everything currently reachable inside the JavaScript runtime: module singletons, closure variables, parsed JSON bodies, and cached `process.env` strings. Even objects that went out of scope seconds ago remain in memory until V8's mark-sweep-compact garbage collector sweeps that generation.

Because **Head-Dump** pairs an exposed Swagger UI (`/api-docs`) with a heap snapshot endpoint (`/heapdump`), any unauthenticated caller can discover the route from the OpenAPI spec and pull a complete memory snapshot of the worker process.

---

## Recon & How V8 Indexes Heap Objects

During an authorized web assessment, inspect HTTP headers and the OpenAPI specification before downloading potentially huge diagnostic blobs:

```bash
curl -sSI http://localhost:3000/api-docs/
curl -sS http://localhost:3000/heapdump -o lab_capture.heapsnapshot
ls -lh lab_capture.heapsnapshot
head -c 300 lab_capture.heapsnapshot
```

A `.heapsnapshot` file is a structured JSON graph made of four primary top-level keys (`snapshot`, `nodes`, `edges`, and `strings`):

```text
.heapsnapshot JSON Graph
 ├── snapshot.meta ──► node_fields (7 ints/node), edge_fields (3 ints/edge)
 ├── nodes[]       ──► [type, name_idx, id, self_size, edge_count, trace_id, detached]
 ├── edges[]       ──► [type, name_or_idx, to_node_offset]
 └── strings[]     ──► ["<dummy>", "", "global", "process", "JWT_SECRET=...", ...]
                              ▲
                              └── nodes[i + 1] indexes directly into strings[]
```

Understanding that layout explains why raw `grep` across the file is messy: `"nodes"` and `"edges"` can easily contain tens of millions of integers before `"strings"` even begins at the bottom of the file, and V8 deduplicates every string literal, property name, and heap string into that single `"strings"` array.

---

## Fast, Low-Memory Triage (`jq`, `ripgrep`, `ijson`, and DevTools)

Real Node.js production heap dumps commonly reach 200 MB to 1.5 GB. Opening one in a GUI editor freezes most laptops, and `json.loads()` in Python allocates several times the file size in RAM. For quick string triage on large captures, extract only `"strings"` using `jq` streaming or Python's `ijson` instead of loading the entire graph:

```bash
# Stream strings directly without loading the full node/edge graph into Python RAM
jq -r '.strings[]' lab_capture.heapsnapshot | rg -n "picoCTF|SECRET|Bearer|-----BEGIN"
```

For repeatable automated triage on smaller captures (or with `ijson` streaming on huge ones), filter against targeted credential patterns in Python:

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

Note two practical caveats when hunting secrets in V8 dumps:

1. **String-only scans miss ownership context:** If you need to know *why* a token stayed in memory (e.g., stuck inside a leaked Express `req` closure or global cache array), load the `.heapsnapshot` file into **Chrome DevTools -> Memory -> Load**, search with `Ctrl+F`, and walk the **Retainers** tree at the bottom.
2. **Binary `Buffer` quirks & DoS impact:** Raw `Buffer` / `Uint8Array` payloads live in off-heap/backing-store byte arrays rather than UTF-16 entries in `"strings"`. Worse yet, `v8.getHeapSnapshot()` blocks the Node.js event loop synchronously during the heap walk—meaning an unauthenticated `/heapdump` endpoint isn't just a secret-leak bug, it's also a trivial single-request availability DoS vector!

---

## Locking Down Node.js Diagnostics in Production

Never rely on undocumented paths or hiding links from Swagger UI to secure diagnostic routes. Remove HTTP-triggered memory dumps from production altogether and capture snapshots out-of-band:

1. **Use process signals instead of HTTP routes:** Start production services with `node --heapsnapshot-signal=SIGUSR2 server.js` so operators (or a Kubernetes ephemeral debug container) can trigger a dump straight to a restricted root-only volume without exposing any network listener.
2. **Disable or SSO-gate Swagger UI:** Turn off `/api-docs` when `NODE_ENV === "production"` or place it behind internal VPN/SSO authentication.
3. **Fail closed on diagnostic middleware:** If an internal admin diagnostic route must exist in staging, require an explicit opt-in flag, RBAC verification, and local disk output rather than streaming raw memory over HTTP:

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
  // Write to restricted local storage instead of streaming raw memory to HTTP clients
  const filename = v8.writeHeapSnapshot("/var/log/node-diagnostics/heap.heapsnapshot");
  res.status(202).json({ status: "captured", artifact: filename });
});
```

### Operational Detection & Hygiene Checklist
- **Hunt accidental `v8` imports in CI:** Run `rg -n "getHeapSnapshot|writeHeapSnapshot|heapdump" src/` in pull-request checks so debug endpoints never ship unnoticed.
- **Treat captures like key material:** Encrypt `.heapsnapshot` artifacts at rest, scrub them immediately after root-cause analysis, and rotate any credentials found inside an accidentally exposed dump.
- **Monitor anomalous response sizes:** Alert in reverse-proxy or WAF logs on unauthenticated `200 OK` responses exceeding tens of megabytes from API routes, especially with `application/octet-stream` or `.heapsnapshot` filenames.

---

## Thanks for reading!

Keep your heap clean and your admin routes locked tight — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
