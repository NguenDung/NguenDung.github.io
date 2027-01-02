---
title: "PortSwigger — Clickjacking (UI Redressing): `frame-ancestors` & SameSite"
description: "Blocking invisible iframe overlays with CSP `frame-ancestors` and `X-Frame-Options` instead of bypassable JavaScript frame-busters."
pubDate: "2024-09-21"
slug: "portswigger-clickjacking-frame-ancestors-defense"
category: "Web"
series: "portswigger"
seriesOrder: 13
difficulty: "Beginner"
tags: ["portswigger","web","http","csrf","xss"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 4
---

Konbanwa — **SuiiKawaii** here! 💙✨ Today we are looking at **Clickjacking (UI Redressing)** through the lens of the PortSwigger Web Security Academy labs: why an invisible `<iframe>` can hijack a user's authenticated clicks even when anti-CSRF tokens are present, and how `Content-Security-Policy: frame-ancestors` shuts the attack down at the browser compositor layer.

![Suisei Intro](/assets/images/manpage/suipad.gif)

---

## Threat Model & Anatomy of UI Redressing

Clickjacking tricks a victim into clicking an interactive element on a target site while believing they are clicking an innocent button on an attacker-controlled page. Because the target page renders inside a real `<iframe>` loaded directly from the vulnerable origin, the browser includes the victim's session cookies (subject to `SameSite` rules) and any hidden anti-CSRF tokens already embedded in that page's DOM.

That distinction is why CSRF tokens alone do not prevent clickjacking: the state-changing `POST` is legitimately submitted from the target application's own form, not forged cross-origin.

---

## Lab Inspection & Minimal PoC

The first step in any framing audit is checking the HTTP response headers returned by sensitive authenticated routes (account deletion, email change, OAuth consent, or admin toggles):

```bash
$ curl -sI https://lab.example.test/my-account | grep -iE '^(http/|x-frame-options|content-security-policy|set-cookie)'
HTTP/2 200
set-cookie: session=9f8e7d6c; Path=/; HttpOnly; Secure
```

Notice what is missing: there is neither an `X-Frame-Options` header nor a `Content-Security-Policy` header specifying `frame-ancestors`, and the `session` cookie omits `SameSite`. When a page lacks framing restrictions, an attacker page can layer the target inside a nearly transparent iframe directly above a decoy button, optionally pre-filling form fields via URL query parameters if the application reflects them:

```html
<!doctype html>
<html lang="en">
<head>
  <style>
    .stage { position: relative; width: 600px; height: 420px; }
    iframe {
      position: relative;
      width: 600px; height: 420px;
      opacity: 0.0001; /* Visually hidden, still receives pointer events */
      z-index: 2;
    }
    .decoy {
      position: absolute;
      top: 295px; left: 52px;
      z-index: 1;
      padding: 10px 18px;
    }
  </style>
</head>
<body>
  <div class="stage">
    <button class="decoy">Claim Free Wallpaper</button>
    <iframe src="https://lab.example.test/my-account?email=audit@attacker.example"></iframe>
  </div>
</body>
</html>
```

In PortSwigger's multi-step clickjacking labs, the same technique simply shifts the decoy button or uses two sequential overlays so the victim clicks "Delete account" and then "Confirm".

---

## Why JavaScript Frame-Busters & `ALLOW-FROM` Fail

Older applications sometimes try to resist framing from inside JavaScript by checking whether `window.top` differs from `window.self`:

```javascript
// Legacy frame-buster — trivially neutralized by <iframe sandbox>
if (window.top !== window.self) {
  window.top.location = window.self.location;
}
```

Any attacker can neutralize that script using the HTML5 `sandbox` attribute:

```html
<iframe
  sandbox="allow-forms allow-scripts allow-same-origin"
  src="https://lab.example.test/my-account">
</iframe>
```

Because `allow-top-navigation` is omitted from `sandbox`, the browser blocks `window.top.location = ...` with a security error while still allowing forms and scripts inside the frame to run normally. Similarly, `X-Frame-Options: ALLOW-FROM <origin>` was never standardized uniformly across modern browsers and is ignored by Chrome and Safari in favor of CSP.

---

## Layered Defense: `frame-ancestors`, `X-Frame-Options` & `SameSite`

Durable protection requires declarative browser policies enforced before the document paints:

```nginx
# Nginx reverse-proxy baseline for authenticated web routes
add_header Content-Security-Policy "frame-ancestors 'none';" always;
add_header X-Frame-Options "DENY" always;
```

Key design choices:

1. **Prefer CSP `frame-ancestors`**: Use `'none'` when no external site should ever frame the page, `'self'` when only same-origin modals/widgets embed it, or an explicit space-separated origin allowlist (`frame-ancestors 'self' https://portal.partner.example`). Unlike `X-Frame-Options`, `frame-ancestors` validates the *entire* ancestor chain—preventing double-framing tricks where an allowed origin wraps a malicious outer frame.
2. **Retain `X-Frame-Options: DENY` (or `SAMEORIGIN`)**: Keep it alongside CSP solely as defense-in-depth for legacy user agents. Note that if you intentionally embed a route inside a third-party origin listed in `frame-ancestors`, omit `X-Frame-Options` on that specific route so legacy checks do not conflict.
3. **Set `SameSite=Lax` or `SameSite=Strict` on session cookies**: When `SameSite=Strict` is set, browsers refuse to send the session cookie on *any* cross-site iframe load, rendering the framed view unauthenticated. Even `SameSite=Lax` strips cookies on cross-site `<iframe>` GET and POST navigations in modern browsers (though top-level GET navigations still carry them).
4. **Require re-authentication or out-of-band confirmation** for destructive actions (password changes, MFA removal, account deletion), so a single stray click cannot complete irreversible changes.

---

## Production Verification Checklist

- [ ] Audit every HTML response (including error pages and OAuth consent screens) for `Content-Security-Policy: frame-ancestors`.
- [ ] Confirm `add_header ... always;` is used on proxies so `4xx`/`5xx` or redirect responses do not drop framing headers.
- [ ] Verify session cookies carry `HttpOnly; Secure; SameSite=Lax` (or `Strict` for high-sensitivity admin panels).
- [ ] Remove legacy `top !== self` scripts that create a false sense of security.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
