---
title: "TryHackMe — OWASP Juice Shop: Mapping Modern SPA & API Vulnerabilities"
description: "Reviewing classic OWASP Top 10 flaws inside an Angular/Node.js SPA: login SQLi, basket IDOR, DOM XSS, and exposed `/ftp` backups."
pubDate: "2024-02-25"
slug: "thm-owasp-juice-shop-appsec-triage"
category: "Web"
series: "tryhackme"
seriesOrder: 13
difficulty: "Beginner"
tags: ["tryhackme","web","sql-injection","xss","idor"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 5
---

Open DevTools on an Angular single-page application and the login screen looks airtight—client-side route guards hide `#/administration`, forms validate inputs, and templates auto-escape text. Yet one `curl` command against the Express API underneath can bypass the entire frontend model. TryHackMe's **OWASP Juice Shop** turns that architectural split—an **Angular SPA paired with a Node.js/Express REST API and SQLite**—into a hands-on AppSec triage lab where every real trust boundary sits behind HTTP, JWTs, ORM calls, and static file handlers.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Where Trust Boundaries Live in an Angular + Express Stack

In a traditional server-rendered app, the server decides which HTML views exist for a user. In an SPA, the server ships compiled JavaScript bundles (`main.js`) to every unauthenticated browser, and client-side routing (`#/score-board`, `#/administration`) merely toggles which Angular component mounts in the DOM:

```text
[Browser: Angular SPA (main.js)]
   │  Client route guards (#/administration) = UX only, ZERO enforcement
   ▼
────────────────────── HTTP / JWT Trust Boundary ──────────────────────
   │
   ├──► [Express Router + JWT Middleware] ──► [Sequelize / SQLite]
   │        (AuthN vs AuthZ: req.auth.bid?)       (Raw SQL vs ORM params)
   └──► [Static Middleware (/ftp)]
            (serve-index listing + extension parser mismatch)
```

Because `main.js` executes on the client, every endpoint path, client-side validation rule, and hidden UI route is public source code. Any authorization check that only lives inside Angular (`CanActivate`) collapses the moment someone replays requests directly with `curl` or a proxy. In practice, extracting Angular route tables and `/rest/` paths directly from `main.js` (or shipped `.js.map` source maps left on production servers) is often faster than brute-forcing endpoints with a wordlist, because the frontend literally documents the exact HTTP verbs, parameter names, and expected JSON fields the backend accepts.

---

## Bundle Recon, Exposed `/ftp` Listings, and Null-Byte Truncation

AppSec triage on an Express target starts by inspecting static directories and checking how extension filters parse filenames:

```bash
# Check if /ftp exposes directory indexing via serve-index
curl -s -I http://10.10.90.12/ftp/ | head -n 5

# Enumerate exposed artifacts (backups, operational markdown, test manifests)
curl -s http://10.10.90.12/ftp/ | grep -oE 'href="[^"]+"' | head -n 8
```

Typical output returns `HTTP/1.1 200 OK` alongside entries like `acquisitions.md`, `coupons_2013.md.bak`, and `package.json.bak`. Even when a middleware check attempts to restrict downloads to `.md` or `.pdf` files using `endsWith('.md')`, a double-encoded null byte (`%2500.md`) exposes a classic **parser differential**:

1. Express URL-decodes `%2500.md` once into `%00.md` (or a downstream decoder turns `%00` into a literal `0x00` byte).
2. The JavaScript allowlist checks the trailing characters (`.md`) and passes the request.
3. The underlying C/POSIX filesystem layer treats `0x00` as a string terminator, truncating `package.json.bak%00.md` to `package.json.bak` and serving the backup anyway.

Any internal artifact, `.bak` archive, or dependency manifest has no business sitting inside a public static root; move operational files to private object storage served via short-lived pre-signed URLs.

---

## SQLite Query Concatenation and Broken Object Level Authorization

Two backend flaws in Juice Shop show how authentication and authorization fail independently in Express APIs.

First, on `POST /rest/user/login`, concatenating `req.body.email` directly into a `sequelize.query()` string lets a payload like `' OR 1=1--` terminate the string literal and comment out the password check in SQLite. Because `findAll`/`query` returns the first matching row, the API logs the caller in as `admin@juice-sh.op` without knowing the password.

Second, on `GET /rest/basket/:id`, the middleware validates the JWT signature—proving *who* sent the request—but never checks whether `:id` belongs to the caller's token claims:

```http
GET /rest/basket/2 HTTP/1.1
Host: 10.10.90.12
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9... (claims: bid=1)

HTTP/1.1 200 OK
Content-Type: application/json

{"status":"success","data":{"id":2,"UserId":2,"Products":[{"name":"Apple Juice","BasketItem":{"quantity":1}}]}}
```

Returning `UserId: 2` to a token issued for `bid=1` is **Broken Object Level Authorization (BOLA / IDOR)**. Watch out for subtle JavaScript type-parsing bugs when fixing IDOR handlers, too: `Number.parseInt("2abc", 10)` silently parses to `2` instead of failing, and loose equality (`req.params.id == req.auth.bid`) coerces strings and empty values unexpectedly. Always validate strict integer syntax (`/^\d+$/`) before casting, or derive the basket ID directly from `req.auth.bid` without accepting a mutable path parameter at all. Fix both classes at the Express/Sequelize boundary using parameterized ORM queries and explicit ownership checks derived from verified token claims:

```javascript
// Parameterized ORM query prevents SQLi in login
const user = await UserModel.findOne({
  where: { email: String(req.body.email || '') }
});

// Enforce object ownership against verified JWT claims, never trust :id alone
app.get('/rest/basket/:id', authenticateJwt(), async (req, res) => {
  const basketId = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(basketId) || basketId !== req.auth.bid) {
    return res.status(403).json({ error: 'Forbidden: basket ownership mismatch' });
  }
  const basket = await BasketModel.findByPk(basketId, { include: [ProductModel] });
  return res.json({ status: 'success', data: basket });
});
```

---

## Angular Escaping vs. `DomSanitizer` Opt-Outs

Modern frameworks like Angular prevent most reflected and stored XSS automatically: `{{ query }}` HTML-encodes output, and `[innerHTML]` strips `<script>`, `<iframe>`, and inline event handlers. DOM XSS enters when a developer explicitly disables that safeguard with `DomSanitizer.bypassSecurityTrustHtml()`—for example, to render bold search highlights from `#/search?q=`:

```typescript
// VULNERABLE: disables Angular's contextual DOM sanitizer on user-controlled query data
this.searchValue = this.sanitizer.bypassSecurityTrustHtml(queryParam);

// HARDENED: rely on default interpolation, or pass untrusted HTML through DOMPurify
this.searchValue = queryParam; // rendered via {{ searchValue }}
```

If rich markup is genuinely needed, pass the string through `DOMPurify.sanitize(input, { ALLOWED_TAGS: ['b', 'em'], ALLOWED_ATTR: [] })` rather than writing custom regex filters. Regex stripping (`replace(/<script>/gi, '')`) reliably breaks on nested tags (`<scr<script>ipt>`), SVG payloads (`<svg onload=...>`), and unquoted attributes that browsers parse leniently.

---

## AppSec Verification & Production Guardrails

To catch these exact patterns before code hits production, combine automated static checks with HTTP integration tests:

- **Static code scanning:** Run `semgrep` or CI grep rules flagging `sequelize.query(` string concatenation, `serveIndex(` usage, and every call site of `bypassSecurityTrustHtml` / `bypassSecurityTrustResourceUrl`.
- **Negative authorization tests:** Add automated API tests asserting that `GET /rest/basket/<otherUserId>` returns `403 Forbidden` even with a valid, non-expired JWT. Also verify that JWT verification enforces explicit algorithm allowlists (`algorithms: ['RS256']`) rather than accepting arbitrary `alg` headers (`none` or `HS256` symmetric key confusion).
- **Defense-in-depth headers:** Serve the Angular app with `Content-Security-Policy: default-src 'self'; script-src 'self'; object-src 'none'` and `X-Content-Type-Options: nosniff` so even a missed DOM sanitizer call cannot execute arbitrary inline scripts, and ensure Express disables `X-Powered-By` and `serve-index` directory listings in every environment.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
