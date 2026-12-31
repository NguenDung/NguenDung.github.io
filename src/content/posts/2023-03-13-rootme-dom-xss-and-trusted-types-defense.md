---
title: "Root-Me — DOM XSS Sources/Sinks & Trusted Types Enforcement"
description: "Replacing innerHTML with textContent and gating dangerous DOM sinks via CSP — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-03-25"
slug: "rootme-dom-xss-and-trusted-types-defense"
category: "Web"
series: "rootme"
seriesOrder: 9
difficulty: "Intermediate"
tags: ["rootme", "web", "xss", "http"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 4
---

Konbanwa, Hoshiyomis — **SuiiKawaii** here! ☄️✨ Today we are diving into **DOM XSS Sources/Sinks & Trusted Types Enforcement**. Server-side template escaping will not save you when JavaScript reads untrusted client-side data—especially after the `#` fragment, which never even reaches the server—and writes it straight into an HTML-parsing DOM sink.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Client-Side Data Flow: From URL Fragment to DOM Sink

Reflected and stored XSS happen when an HTTP server embeds untrusted input into an HTML response. **DOM-based XSS**, by contrast, lives entirely inside browser-executed JavaScript:

- **Tainted sources:** `location.hash`, `location.search`, `document.referrer`, `window.name`, `localStorage`, and unvalidated `window.postMessage` event payloads.
- **Dangerous sinks:** `element.innerHTML`, `element.outerHTML`, `document.write()`, `insertAdjacentHTML()`, `eval()`, `setTimeout(string)`, and `javascript:` assignments on `a.href` or `iframe.src`.

Because `location.hash` is not transmitted in HTTP requests, Web Application Firewalls (WAFs) and server-side sanitizers never see payloads placed after `#`. Even when an application reads query parameters from `location.search` or receives cross-window messages via `postMessage`, client-side JavaScript often skips validation because developers assume anything already inside the browser is safe. In practice, every untrusted browser source must be treated identically to raw server input before touching the DOM tree.

---

## Tracing Tainted Sources & Dangerous Sinks

Consider a classic single-page greeting widget modeled after Root-Me's DOM XSS labs. It reads a `tab` or `msg` parameter from `location.hash` and renders a status banner:

```javascript
// VULNERABLE: reads untrusted fragment and passes it to an HTML-parsing sink
function renderBannerFromHash() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const notice = params.get("notice") || "Welcome back!";
  const banner = document.getElementById("status-banner");

  // HTML markup in `notice` (e.g., <img src=x onerror=...>) executes in origin context
  banner.innerHTML = `<span class="badge">Info:</span> ${notice}`;
}

window.addEventListener("hashchange", renderBannerFromHash);
renderBannerFromHash();
```

In Chrome DevTools, setting a DOM breakpoint (`Break on -> subtree modifications`) on `#status-banner` or auditing `innerHTML` assignments immediately pinpoints the source-to-sink path. Notice also that even `URLSearchParams` only URL-decodes values—it performs zero HTML encoding. Another subtle pitfall is assigning `a.href` directly from a URL query parameter: a value starting with `javascript:` passes naive angle-bracket filters untouched and triggers script execution on user click.

---

## Eliminating Sinks & Enforcing Trusted Types

The cleanest fix removes HTML parsing altogether. Construct DOM nodes explicitly and assign untrusted strings via `textContent`, which never interprets HTML tags or inline event handlers:

```javascript
// SAFE: strict DOM node construction with textContent
function renderBannerSafe() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const notice = params.get("notice") || "Welcome back!";
  const banner = document.getElementById("status-banner");

  const badge = document.createElement("span");
  badge.className = "badge";
  badge.textContent = "Info: ";

  const message = document.createTextNode(notice);
  banner.replaceChildren(badge, message);
}
```

At scale across large frontends, manual code review still misses occasional `innerHTML` or `document.write` calls in third-party packages. That is where **Trusted Types** shine: a browser-enforced Content Security Policy (`CSP`) locks down every DOM XSS sink so raw strings throw a `TypeError` unless wrapped by an audited policy.

```http
Content-Security-Policy:
  default-src 'self';
  object-src 'none';
  require-trusted-types-for 'script';
  trusted-types app-sanitizer dompurify;
  report-to csp-endpoint
```

When a component genuinely needs rich HTML rendering (such as Markdown preview), route it through one centralized policy backed by `DOMPurify`:

```javascript
import DOMPurify from "dompurify";

let sanitizerPolicy = null;
if (window.trustedTypes && window.trustedTypes.createPolicy) {
  sanitizerPolicy = window.trustedTypes.createPolicy("app-sanitizer", {
    createHTML: (dirty) => DOMPurify.sanitize(dirty, { RETURN_TRUSTED_TYPE: false }),
  });
}

export function renderRichPreview(container, untrustedHtml) {
  if (sanitizerPolicy) {
    container.innerHTML = sanitizerPolicy.createHTML(untrustedHtml);
  } else {
    container.textContent = untrustedHtml;
  }
}
```

---

## Browser Telemetry & Verification

Before switching `require-trusted-types-for 'script'` to enforcing mode on a legacy app, deploy `Content-Security-Policy-Report-Only` first to catch unmigrated sinks in real traffic:

```json
{
  "type": "csp-violation",
  "url": "https://app.example.local/dashboard#notice=test",
  "body": {
    "blockedURL": "trusted-types-sink",
    "effectiveDirective": "require-trusted-types-for",
    "sample": "Element innerHTML|<span class=\"badge\">Info:</span> test",
    "sourceFile": "https://app.example.local/static/banner.js",
    "lineNumber": 8,
    "disposition": "report"
  }
}
```

Each report identifies the exact `sourceFile`, `lineNumber`, and sink (`Element innerHTML`), letting teams eliminate raw string assignments systematically.

---

## Hardening Takeaways

- **Prefer safe DOM APIs by default:** Use `textContent`, `createElement`, `setAttribute` (for non-URL attributes), and `replaceChildren()` instead of `innerHTML` or `insertAdjacentHTML`.
- **Validate URL schemes on navigation sinks:** Ensure user-supplied links assigned to `href` or `src` parse cleanly via `new URL(input, location.origin)` and allow only `https:` or `http:`.
- **Enforce Trusted Types in CSP:** Gate all dangerous sinks with `require-trusted-types-for 'script'` and restrict `trusted-types` policy creation to a single audited sanitization module.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
