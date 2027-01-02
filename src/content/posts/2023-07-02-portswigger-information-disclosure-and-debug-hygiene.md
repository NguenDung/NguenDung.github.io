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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're examining **PortSwigger Academy — Eliminating Information Disclosure & Debug Leaks**. Information disclosure rarely crashes an application on its own, yet it hands attackers the exact blueprint—framework versions, database schemas, hardcoded API keys, and hidden admin paths—needed to chain higher-impact exploits.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Architecture & Threat Model

Information leaks happen across three layers of a web stack: the **application framework** (verbose error pages and debug consoles), the **reverse proxy / HTTP layer** (diagnostic headers and dangerous HTTP methods), and the **build/deployment pipeline** (version-control directories, backup files, and client-side source maps accidentally shipped into production).

From a defensive perspective, the goal isn't "security through obscurity"—it's enforcing **least-privilege observability**: developers get rich stack traces inside private logs, while external HTTP clients receive minimal, uniform responses.

---

## Common Information Leak Surfaces

In PortSwigger's Information Disclosure labs and real-world assessments, four recurring misconfigurations account for the majority of findings:

1. **Verbose exception handlers (`DEBUG=True`):** Sending malformed query types (e.g., `?productId=abc` or `?id[]=1`) triggers raw SQL errors, ORM queries, file paths, or even an interactive Werkzeug/Django debug page.
2. **Exposed `.git` and backup artifacts:** Deploying a working directory without excluding `.git/` lets anyone download `.git/HEAD`, `.git/index`, and object packs to reconstruct server-side source code and historical secrets.
3. **Diagnostic endpoints & HTTP `TRACE`:** Leftover routes like `/phpinfo.php`, `/server-status`, `/actuator/env`, or enabled `TRACE` methods echo internal headers (`X-Custom-IP-Authorization` or injected proxy secrets).
4. **JavaScript source maps & comments:** Shipping `*.js.map` files or HTML comments (`<!-- TODO: admin panel at /admin-staging -->`) exposes internal endpoints and business logic before authentication.

You can audit an authorized staging host in seconds with `curl` to verify none of these surfaces respond unexpectedly:

```bash
# 1. Check for exposed VCS / env files (expect 404, never 200 or 403 directory hints)
curl -s -o /dev/null -w "%{http_code} %{url_effective}\n" \
  https://staging.example.internal/.git/HEAD \
  https://staging.example.internal/.env

# 2. Verify TRACE is disabled and inspect response headers for version banners
curl -i -s -X TRACE https://staging.example.internal/ | head -n 15

# 3. Trigger a controlled type-mismatch error to confirm no stack trace leaks
curl -s "https://staging.example.internal/product?id=invalid_type"
```

---

## Concrete Reference Implementation

Harden the edge proxy first so dotfiles, source maps, and diagnostic HTTP methods never reach application containers:

```nginx
server_tokens off;

server {
    listen 443 ssl http2;
    server_name app.example.internal;

    # Reject HTTP TRACE/TRACK cleanly
    if ($request_method ~* ^(TRACE|TRACK)$) {
        return 405;
    }

    # Block hidden files (.git, .env, .svn) except ACME challenges
    location ~ /\.(?!well-known/) {
        return 404;
    }

    # Block backup artifacts and production JS source maps
    location ~* \.(bak|old|orig|swp|sql|map)$ {
        return 404;
    }

    proxy_hide_header X-Powered-By;
    proxy_hide_header Server;
}
```

Inside the application itself, install a global error handler that assigns a random correlation ID to every unhandled exception. Log the stack trace privately to structured telemetry, and return only a generic error object externally:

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

  // Emit full diagnostic context strictly to internal structured logs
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

---

## Verification & CI Artifact Auditing

Remember that deleting `.git` in a later `Dockerfile` `RUN rm -rf .git` instruction **still leaves `.git` inside earlier image layers**. Exclude sensitive files at build context time via `.dockerignore` (`.git`, `.env*`, `*.map`, `*.bak`) and enforce a pre-deploy CI gate that scans built artifacts:

```yaml
# .github/workflows/artifact-hygiene.yml (excerpt)
- name: Fail build if debug leaks or VCS metadata exist in dist/
  run: |
    if find dist/ -name ".git" -o -name "*.map" -o -name ".env*" | grep -q .; then
      echo "Forbidden debug or VCS artifact detected in dist/"
      exit 1
    fi
```

---

## Production Checklist

- Disable framework debug flags (`DEBUG=False`, `NODE_ENV=production`) and replace default exception pages with correlation-ID JSON/HTML templates.
- Strip `Server`, `X-Powered-By`, and `X-AspNet-Version` headers and disable `TRACE` at the reverse proxy.
- Exclude `.git`, `.env`, editor swap files, and source maps via `.dockerignore` and block dotfile routes with `404` at the ingress layer.
- Run secret scanning (`gitleaks` / `trufflehog`) in CI so credentials never enter git history in the first place.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
