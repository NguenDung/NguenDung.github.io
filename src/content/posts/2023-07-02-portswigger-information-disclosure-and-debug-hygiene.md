---
title: "PortSwigger Academy — Eliminating Information Disclosure & Debug Leaks"
description: "Auditing stack traces, exposed .git folders, verbose server headers, and staging artifacts that leak internal architecture during reconnaissance."
pubDate: "2023-07-26"
slug: "portswigger-information-disclosure-and-debug-hygiene"
category: "Web"
series: "portswigger"
seriesOrder: 6
difficulty: "Beginner"
tags: ["portswigger", "web", "recon", "http", "git", "sql-injection"]
featured: false
comments: true
readingTime: 5
---

Sending `?productId=invalid` to a staging endpoint shouldn't hand a stranger your database engine, absolute filesystem paths, and ORM query structure—yet that single type-mismatch probe is how most black-box reconnaissance turns into white-box exploitation. Information disclosure rarely compromises a system on its own, which is why teams routinely mark it "low severity" and leave it in the backlog. In practice, leaked framework versions, stack frames, `.git` object stores, and leftover source maps supply the exact blueprints attackers need to chain SQL injection, SSRF, or authentication bypasses.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Where Web Stacks Bleed Context

Every production request traverses multiple layers before returning an HTTP response, and each boundary can leak internal context if observability isn't deliberately separated from external output:

```text
  [Client] ──(GET /.git/HEAD, ?id=abc, TRACE /)──▶ [Edge Proxy / CDN]
                                                          │
       ┌──────────────────────────────────────────────────┘
       ▼
  [App Runtime]  ──▶ Unhandled TypeError / SQL error -> verbose HTML/JSON stack trace
  [Build Layer]  ──▶ Unstripped .git/, .env, *.js.map inside container / webroot
  [Proxy Layer]  ──▶ Echoes TRACE headers, Server banners, X-Powered-By versions
```

Defensive hygiene here is not "security through obscurity." It is **least-privilege observability**: engineers inspect full stack traces, SQL parameters, and commit history inside private log pipelines, while unauthenticated HTTP clients see only minimal, uniform failure envelopes.

---

## How Debuggers, Git Objects, and Source Maps Expose Internals

In PortSwigger's Information Disclosure labs and real-world audits, four recurring implementation mistakes account for nearly every high-signal leak:

1. **Verbose exception handlers and interactive debuggers:** Leaving `DEBUG=True` in Django/Flask or running Express with `NODE_ENV` unset causes unhandled exceptions—like passing an array `?id[]=1` or non-numeric string `?id=abc`—to render raw SQL statements, environment variables, and local file paths. Worse, Werkzeug's interactive debugger exposes an in-browser Python console protected only by a PIN derived from predictable machine metadata (such as `/etc/machine-id`, `/proc/net/arp`, and the application module path). Whenever an app combines debug mode with any file-read bug, an attacker can recompute that PIN offline and get remote code execution.
2. **Exposed `.git` metadata and object stores:** Copying a working repository into a webroot or container without excluding `.git/` exposes Git's internal database. Fetching `.git/HEAD` reveals the active branch (`ref: refs/heads/main`), while `.git/index` is a binary `DIRC` file listing every tracked path alongside its 20-byte SHA-1 (or 32-byte SHA-256) blob hash. Each hash maps directly to `.git/objects/xx/yyyy...`, which stores zlib-compressed blobs, directory trees, and commit messages. Even if a developer deleted a hardcoded API key in a later commit, the older commit object still sits inside `.git/objects/` (or `.git/objects/pack/*.pack`) ready to be reconstructed.
3. **Diagnostic endpoints and HTTP `TRACE`:** Legacy routes such as `/phpinfo.php`, `/server-status`, or Spring Boot `/actuator/env` dump live process environments and connection strings. Similarly, if an origin server still answers HTTP `TRACE`, it echoes the entire received request back in the response body—revealing internal headers like `X-Custom-IP-Authorization` or `X-Forwarded-For` that an upstream proxy injected before forwarding.
4. **Shipped source maps and HTML comments:** Bundlers (`vite`, `webpack`) append a `//# sourceMappingURL=app.js.map` comment at the bottom of minified bundles. When `*.js.map` files ship to production, their `sourcesContent` JSON array often embeds the entire original TypeScript/JSX source code, unreleased API routes, and developer `TODO` comments unless explicitly withheld from public static buckets.

---

## Probing & Inspecting Leak Surfaces with CLI Tools

Before shipping any service, run a quick baseline sweep against staging using `curl` and standard CLI tools to verify that none of these surfaces answer with internal metadata:

```bash
# 1. Confirm VCS metadata and dotenv files return a clean 404 (not 200 or 403 directory hints)
curl -s -o /dev/null -w "%{http_code} %{url_effective}\n" \
  https://staging.example.internal/.git/HEAD \
  https://staging.example.internal/.git/index \
  https://staging.example.internal/.env

# 2. Verify HTTP TRACE is rejected (405) and check banners for exact runtime versions
curl -i -s -X TRACE https://staging.example.internal/ | sed -n '1,15p'

# 3. Trigger a controlled type-mismatch to confirm no stack frame or SQL leaks
curl -s "https://staging.example.internal/product?id=invalid_type"
```

If an incident responder finds an exposed `.git/objects` file on a server, you can verify what data was actually exposed by decompressing a raw Git object blob locally with `python3` rather than guessing:

```bash
python3 -c 'import zlib, sys; print(zlib.decompress(open(sys.argv[1], "rb").read()).decode("utf-8", "replace"))' \
  ./recovered-object-blob
```

Also watch out for a classic Docker build trap: running `RUN rm -rf .git` *after* `COPY . .` in a `Dockerfile` only hides `.git` in the top overlay layer. Anyone who pulls the image can still extract `.git` from the earlier layer with `docker save` or inspect layer sizes via `docker history --no-trunc <image>`. Always exclude `.git`, `.env*`, `*.map`, and editor swap files in `.dockerignore` before the build context is even sent to the daemon.

---

## Guardrails at the Proxy, App, and CI Layers

Start at the reverse proxy so dotfiles, backup extensions, source maps, and diagnostic HTTP methods are dropped before reaching application workers:

```nginx
server_tokens off;

server {
    listen 443 ssl http2;
    server_name app.example.internal;

    if ($request_method ~* ^(TRACE|TRACK)$) {
        return 405;
    }

    # Return uniform 404 for dotfiles (.git, .env, .svn) while keeping ACME challenges working
    location ~ /\.(?!well-known/) {
        return 404;
    }

    # Block backup artifacts and production JS source maps from public serving
    location ~* \.(bak|old|orig|swp|sql|map)$ {
        return 404;
    }

    proxy_hide_header X-Powered-By;
    proxy_hide_header Server;
}
```

Inside the application, catch unhandled exceptions with a single boundary middleware that mints a random correlation ID. Log the stack trace privately to your structured telemetry sink and return only the correlation ID externally:

```typescript
import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";

export function safeErrorMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const correlationId = crypto.randomUUID();
  const isProd = process.env.NODE_ENV === "production";

  console.error(
    JSON.stringify({
      level: "error",
      correlationId,
      method: req.method,
      path: req.path,
      error: err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : err,
    })
  );

  res.status(500).json({
    error: "Internal server error",
    correlationId,
    ...(isProd ? {} : { detail: err instanceof Error ? err.message : String(err) }),
  });
}
```

Finally, enforce artifact hygiene in CI and monitor edge logs for reconnaissance patterns:

```yaml
# .github/workflows/artifact-hygiene.yml (excerpt)
- name: Fail build if debug leaks or VCS metadata exist in dist/
  run: |
    if find dist/ -name ".git" -o -name "*.map" -o -name ".env*" | grep -q .; then
      echo "Forbidden debug or VCS artifact detected in dist/"
      exit 1
    fi
```

- **Production configuration:** Keep `DEBUG=False` and `NODE_ENV=production` enforced via startup assertions so a missing environment variable fails closed rather than booting in debug mode.
- **Detection & telemetry:** Alert in your SIEM/WAF logs on bursts of `404` probes targeting `/.git/`, `/.env`, `/actuator`, or `*.js.map`, and track `5xx` error rates by `correlationId` internally rather than exposing error details over HTTP.
- **Secret hygiene:** Run `gitleaks` or `trufflehog` in pre-commit and CI hooks so credentials never enter Git history in the first place.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
