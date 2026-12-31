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
readingTime: 4
---

Hello, starlights — **SuiiKawaii** here! ✨ Production debugging tools are absolute lifesavers when tracking down a memory leak, right up until someone leaves an unauthenticated V8 heap endpoint exposed to the internet. In **picoCTF 2025 — Head-Dump**, we examine why Node.js `.heapsnapshot` dumps leak live application secrets and how to analyze and lock down diagnostic routes safely.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Challenge Context & Exposure Surface

In many Express or Fastify applications—and in the **Head-Dump** scenario—interactive API documentation (like `/api-docs` powered by Swagger UI) or a diagnostic route (`/heapdump`) ends up reachable without authentication. Triggering that endpoint invokes V8's `v8.writeHeapSnapshot()` or `v8.getHeapSnapshot()` and streams back a `.heapsnapshot` file.

Why is that catastrophic? Unlike a harmless health check (`/healthz`), a V8 heap snapshot serializes **every live JavaScript object, closure, string, and buffer reference** inside the Node.js isolate at that instant:

- Environment variables cached in `process.env` or configuration singletons
- In-flight HTTP headers, cookies, JWT signing keys, and session tokens
- Hardcoded flags, database connection strings, and recently queried records

---

## Recon & Inspecting the Snapshot Endpoint

During a web audit, start by checking HTTP response headers and Swagger/OpenAPI schemas before pulling down multi-megabyte artifacts blindly:

```bash
# Inspect headers and OpenAPI routes in an authorized lab
curl -sSI http://localhost:3000/api-docs/
curl -sS http://localhost:3000/heapdump -o lab_capture.heapsnapshot
ls -lh lab_capture.heapsnapshot
head -c 300 lab_capture.heapsnapshot
```

A valid V8 heap snapshot is structured JSON containing four primary top-level fields:

```json
{
  "snapshot": {
    "meta": {
      "node_fields": ["type", "name", "id", "self_size", "edge_count", "trace_node_id", "detachedness"],
      "edge_fields": ["type", "name_or_index", "to_node"]
    },
    "node_count": 148920,
    "edge_count": 612405
  },
  "nodes": [ ... ],
  "edges": [ ... ],
  "strings": [
    "<dummy>",
    "",
    "global",
    "process",
    "JWT_SECRET=..."
  ]
}
```

Understanding that `"strings"` table is the key to fast triage. V8 deduplicates string values into `"strings"` and references them by integer index inside `"nodes"`.

---

## Safe Triage Without Freezing Your Workstation

Real production heap snapshots routinely range from 150 MB to over 1.5 GB. Opening them in a GUI text editor can freeze your machine, and blind `grep` across raw JSON mixes graph indices with string data. Instead, inspect the `"strings"` array cleanly using Python or `jq`, or load the file directly into **Chrome DevTools -> Memory -> Load** when you need retainer paths.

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

For massive dumps (over 500 MB) where loading the entire JSON dictionary into Python RAM is undesirable, stream just the `"strings"` array with `ijson` (`ijson.items(f, "strings.item")`) or filter with `jq -r '.strings[]' lab_capture.heapsnapshot | rg 'picoCTF|SECRET|Authorization'` so memory usage stays flat.

When you *do* need to figure out **why** a secret was still sitting in memory—for example, whether a request object leaked via a global array or closure—load `.heapsnapshot` into Chrome DevTools' **Memory** panel, search for the string with `Ctrl+F`, and inspect the **Retainers** tree at the bottom. That pinpoints the exact variable or closure keeping the object alive.

---

## Locking Down Node.js Diagnostics in Production

Never rely on "obscure" route names or omitting links from the UI to protect heap dumps or Swagger specs. Enforce defense in depth at the application and network layers:

1. **Disable heap dump HTTP routes in production by default:** Capture heap snapshots out-of-band via `SIGUSR2` (`node --heapsnapshot-signal=SIGUSR2`) or an internal Kubernetes ephemeral debug container, writing directly to an access-controlled volume rather than serving over HTTP.
2. **Gate any remaining admin diagnostics behind strong auth & network isolation:** Require explicit service-to-service auth, RBAC admin claims, and loopback/private-CIDR binding.
3. **Gate OpenAPI/Swagger UI:** Strip `/api-docs` in `NODE_ENV=production` or put it behind internal SSO.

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

### Engineering Checklist
- **Signal over HTTP:** Prefer `node --heapsnapshot-signal=SIGUSR2` so no HTTP route can ever trigger or download a memory dump.
- **Scrub & rotate:** Treat captured `.heapsnapshot` files with the same sensitivity as production secret stores—encrypt at rest and delete immediately after root-cause analysis.
- **Minimize secret lifetime:** Keep raw credentials inside short-lived `Buffer` instances where practical and avoid cloning `process.env` into global state objects.

---

## Thanks for reading!

Keep your heap clean and your admin routes locked tight — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
