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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ TryHackMe's **OWASP Juice Shop** room swaps legacy server-rendered PHP pages for a modern **Angular SPA backed by a Node.js/Express REST API and SQLite**. Triaging an SPA requires looking past what the browser hides in client-side navigation and inspecting the actual HTTP endpoints, JWT claims, and static asset handlers underneath.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Application Architecture & Trust Boundaries

In Juice Shop, the Angular frontend ships compiled JavaScript bundles (`main.js`) to every unauthenticated browser. Because client-side routing (`#/administration`, `#/score-board`) only controls which component renders in the DOM, hiding a link in the UI provides **zero** authorization. Every security boundary must live on the Express API endpoints (`/rest/...`, `/api/...`) and static file middleware (`/ftp`). Treating the SPA as a trusted gatekeeper is one of the most common architectural mistakes in modern JavaScript stacks, especially when backend routes assume "only the admin page calls this endpoint."

---

## Client-Side Bundle Inspection & Exposed `/ftp` Directories

During reconnaissance, fetching the compiled frontend bundle or probing static directories frequently uncovers administrative routes, API schemas, and forgotten files:

```bash
# Inspect static /ftp directory exposure (often misconfigured with serve-index)
$ curl -s -I http://10.10.90.12/ftp/ | head -n 5
HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8

# List exposed files inside /ftp (backups, acquisition docs, quarantine archives)
$ curl -s http://10.10.90.12/ftp/ | grep -oE 'href="[^"]+"' | head -n 8
href="acquisitions.md"
href="coupons_2013.md.bak"
href="eastere.gg"
href="package.json.bak"
```

Notice two stacked mistakes here: directory indexing (`serve-index`) exposes sensitive internal documents, and naive extension checks (`endsWith('.md') || endsWith('.pdf')`) can be tricked by URL-encoded null bytes (`%2500.md`) when the underlying filesystem handler truncates at `0x00`. In practice, static asset directories should never store `.bak` archives, package manifests, or operational notes alongside downloadable customer documents; any artifact intended for internal review belongs behind authenticated object storage with pre-signed URLs.

---

## Triage 1: Authentication SQL Injection & Basket IDOR

On `POST /rest/user/login`, concatenating `req.body.email` directly into a Sequelize raw SQL string lets an attacker short-circuit the `WHERE` clause (for example logging in as the first record in `Users`, `admin@juice-sh.op`). Meanwhile, on `GET /rest/basket/<id>`, the API checks that a valid JWT is present—but forgets to verify that the requested basket ID actually belongs to the authenticated user:

```http
GET /rest/basket/2 HTTP/1.1
Host: 10.10.90.12
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9... (sub: user_id=1)

HTTP/1.1 200 OK
Content-Type: application/json

{"status":"success","data":{"id":2,"UserId":2,"Products":[{"name":"Apple Juice","BasketItem":{"quantity":1}}]}}
```

Returning `UserId: 2` to a token issued for `UserId: 1` is textbook **Broken Object Level Authorization (BOLA / IDOR)**. Fix both classes cleanly at the Express/Sequelize layer with strict parameterization and server-side ownership enforcement:

```javascript
// Safe login lookup using Sequelize ORM parameterization
const user = await UserModel.findOne({
  where: { email: String(req.body.email || '') }
});

// Safe basket handler deriving ownership from verified JWT, never URL params alone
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

## Triage 2: DOM XSS via `DomSanitizer` Bypass

Angular escapes template expressions (`{{ query }}`) automatically, so DOM XSS usually appears only when developers explicitly opt out of built-in sanitization with `DomSanitizer.bypassSecurityTrustHtml(...)` (as seen in Juice Shop's `#/search?q=` handler):

```typescript
// VULNERABLE: trusting URL query parameter as raw HTML
this.searchValue = this.sanitizer.bypassSecurityTrustHtml(queryParam);

// HARDENED: keep default Angular contextual escaping, or sanitize strictly via DOMPurify
this.searchValue = queryParam; // rendered safely with {{ searchValue }} in template
```

If rich HTML formatting is genuinely required, run untrusted strings through a strict allowlist sanitizer like `DOMPurify.sanitize()` with an explicit `ALLOWED_TAGS` policy and enforce a strict `Content-Security-Policy` (`script-src 'self'`) to block inline script execution. Never rely on regex replacements for HTML tags, because browser parsers handle malformed attributes, SVG payloads, and nested tags very differently from simple string filters.

---

## AppSec Remediation Summary

1. Remove `sequelize.query()` string interpolation across auth and search routes; enforce parameterized ORM queries everywhere.
2. Bind every `/rest/basket/:id` and `/api/Users/:id` read/write to `req.auth` claims rather than trusting client-supplied IDs.
3. Disable directory listings on `/ftp`, store backups outside public static paths, and never strip sanitization via `bypassSecurityTrustHtml`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
