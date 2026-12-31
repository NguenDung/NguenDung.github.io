---
title: "PortSwigger — DOM Clobbering: Protecting JavaScript Globals from HTML IDs"
description: "How user-controlled HTML `id`/`name` attributes shadow `window.*` defaults and how explicit type checks + strict sanitizers prevent DOM clobbering."
pubDate: "2024-08-31"
slug: "portswigger-dom-clobbering-and-global-namespace-safety"
category: "Web"
series: "portswigger"
seriesOrder: 12
difficulty: "Advanced"
tags: ["portswigger","web","xss","prototype-pollution","http"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're tackling **DOM Clobbering**, a sneaky client-side bug where plain HTML markup—with zero `<script>` tags or `on*` event handlers—hijacks JavaScript variables simply by injecting `id` and `name` attributes.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Why HTML Elements Shadow JavaScript Properties

Under the HTML Living Standard's *named access on the `Window` object*, elements carrying an `id` attribute (and specific tags like `<form>`, `<img>`, `<embed>`, `<object>`, or `<iframe>` carrying `name`) are exposed directly as properties on `window` and `document`.

If an application writes defensive-looking fallback code such as `const cfg = window.APP_CONFIG || { endpoint: "/api" }`, an attacker who can inject sanitized HTML without `script` tags can still define `window.APP_CONFIG` before the script runs. Worse yet, `HTMLAnchorElement` and `HTMLAreaElement` implement custom `.toString()` methods that return their `href` string—so any sink treating a clobbered object as a URL string receives an attacker-controlled URI.

```html
<!-- 1) Single-level clobbering: window.defaultAvatar.toString() returns href -->
<a id="defaultAvatar" href="https://cdn.attacker.test/payload.js"></a>

<!-- 2) Two-level clobbering via HTMLCollection (same id, second has name) -->
<a id="someObject"></a>
<a id="someObject" name="url" href="https://cdn.attacker.test/evil.js"></a>
```

In the two-element pattern above, two elements sharing `id="someObject"` make `window.someObject` resolve to an `HTMLCollection`, and `window.someObject.url` resolves to the second `<a>` element. Even `document` methods aren't immune: injecting `<img name="getElementById">` or `<form><input name="submit">` shadows prototype methods (`Document.prototype.getElementById` or `HTMLFormElement.prototype.submit`) on that instance!

A common misconception is that `var` or `let` declarations always win. While an already-initialized global variable takes precedence on `window`, **uninitialized or conditional globals** (`window.featureFlags || defaults`) and properties read off `document` (such as `document.currentScript` or `document.defaultView` lookalikes, or custom `document.config` lookups) remain vulnerable whenever markup parses before or alongside the script. Deeply nested `<form>` + `<input>` or `<fieldset>` chains can even construct three-level object trees without a single line of JavaScript.

---

## Hardening Global Reads & Eliminating Loose `window` Config

The cleanest architectural fix is keeping configuration out of `window.*` completely. Store server-rendered config inside an inert `<script type="application/json">` element (with `<` escaped as `\u003c` during serialization) and parse it strictly:

```javascript
// Vulnerable pattern: trusts `window.APP_CONFIG` even if an HTML element shadows it
const rawCfg = window.APP_CONFIG || { scriptUrl: '/static/widget.js' };
// If `rawCfg` is an HTMLCollection/Element, `rawCfg.scriptUrl` may coerce to an attacker URL

// Hardened pattern: parse JSON from an inert script block + verify types and origin
function loadAppConfig() {
  const node = document.querySelector('script[type="application/json"][data-app-config]');
  if (!node) return { scriptUrl: '/static/widget.js' };

  const parsed = JSON.parse(node.textContent || '{}');
  const candidate = typeof parsed.scriptUrl === 'string' ? parsed.scriptUrl : '/static/widget.js';
  const resolved = new URL(candidate, window.location.origin);

  if (resolved.origin !== window.location.origin) {
    throw new Error('Blocked cross-origin widget URL');
  }
  return { scriptUrl: resolved.href };
}
```

When interacting with legacy code that *must* read `window` or `document` properties, explicitly guard against DOM nodes and collections (`!(val instanceof Node) && !(val instanceof HTMLCollection)`) and verify primitive types (`typeof val === 'string'`) before passing values to URL or DOM sinks.

---

## Configuring DOMPurify Against Named-Property Collisions

If your application allows user-authored rich HTML (comments, markdown renders, profile bios), stripping `<script>` and `onerror` is **not enough**. Configure DOMPurify with both `SANITIZE_DOM` (protects `document.*` built-ins) and `SANITIZE_NAMED_PROPS` (prefixes `id` and `name` attributes with `user-content-` so they cannot clobber application variables):

```javascript
import DOMPurify from 'dompurify';

const untrustedHtml = '<a id="APP_CONFIG" name="url" href="https://evil.test/x.js">bio</a>';

const clean = DOMPurify.sanitize(untrustedHtml, {
  SANITIZE_DOM: true,
  SANITIZE_NAMED_PROPS: true,
  ALLOWED_TAGS: ['a', 'p', 'b', 'i', 'code'],
  ALLOWED_ATTR: ['href', 'id', 'name'],
});

// Output prefixes both attributes: id="user-content-APP_CONFIG" name="user-content-url"
console.log(clean);
```

---

## Defense-in-Depth with Content Security Policy

Even if a clobbered attribute redirects a script loader or `<base>` reference, a strict Content Security Policy blocks unexpected script origins and inline execution at the browser layer:

```http
Content-Security-Policy: default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self';
```

- **Avoid `window.*` fallback configs** (`window.cfg || ...`); prefer ES module state or `<script type="application/json">`.
- **Enable `SANITIZE_DOM: true` and `SANITIZE_NAMED_PROPS: true`** in DOMPurify for any user-controlled HTML.
- **Check `typeof` and reject `Node` / `HTMLCollection` instances** before reading config properties or calling DOM methods.
- **Enforce `script-src 'self'` and `base-uri 'self'`** in CSP to blunt clobbered script/base URLs.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
