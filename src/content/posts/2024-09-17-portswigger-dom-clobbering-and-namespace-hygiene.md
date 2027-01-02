---
title: "PortSwigger — DOM Clobbering: Preventing Global Window Property Shadowing"
description: "Sanitizing HTML id/name attributes and avoiding implicit global lookups — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-11-12"
slug: "portswigger-dom-clobbering-and-namespace-hygiene"
category: "Web"
series: "portswigger"
seriesOrder: 18
difficulty: "Advanced"
tags: ["portswigger", "web", "xss", "prototype-pollution"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 4
---

Halloo — **SuiiKawaii** dessu! ✨ Today we are diving into one of the sneakiest client-side pitfalls in the PortSwigger curriculum: **DOM Clobbering**. Even when an application strips `<script>` tags and inline event handlers, letting user-supplied HTML keep arbitrary `id` or `name` attributes can silently hijack JavaScript globals and `document` properties.

![Suisei Book](/assets/images/picoctf/suisei-4.gif)

---

## How Named Access on `window` and `document` Works

Under the HTML Living Standard, browsers implement **named access on the `Window` object**. Any element with an `id` attribute—and certain elements such as `<form>`, `<img>`, `<embed>`, or `<object>` with a `name` attribute—is automatically exposed as a property on `window`. Similarly, `<form>`, `<img>`, `<embed>`, and `<iframe>` elements with `name` attributes are exposed directly on `document`.

Problems arise whenever application code falls back to an implicit global lookup:

```javascript
// Vulnerable pattern: relies on an undeclared global property
function renderUserBadge(commentHtml) {
  const container = document.getElementById('comments');
  container.innerHTML = sanitizeBasicHtml(commentHtml);

  // If window.defaultAvatar was never declared via const/let,
  // an injected element with id="defaultAvatar" shadows it!
  const config = window.defaultAvatar || { avatar: '/assets/default-avatar.png' };
  const img = document.createElement('img');
  img.src = config.avatar;
  container.appendChild(img);
}
```

If an earlier script did not define `window.defaultAvatar` unconditionally, the expression `window.defaultAvatar` resolves to the attacker-controlled DOM node instead of `undefined`, bypassing the `|| { avatar: ... }` default entirely.

---

## Multi-Level Clobbering & String Coercion Tricks

A single `<a>` tag gives you a string representation when coerced (`String(el)` returns `el.href`), whereas nested or duplicate elements let you populate named sub-properties like `config.avatar`.

When two elements share the same `id`, `window.defaultAvatar` becomes an `HTMLCollection` containing both elements. Adding a `name="avatar"` attribute on the second element exposes it at `window.defaultAvatar.avatar`. And because `HTMLAnchorElement.prototype.toString()` returns the `href` attribute, setting `href` supplies a controlled string value:

```html
<!-- Lab inspection markup demonstrating two-element HTMLCollection clobbering -->
<a id="defaultAvatar"></a>
<a id="defaultAvatar" name="avatar" href="https://assets.example.test/custom.png"></a>

<script>
  console.log(window.defaultAvatar instanceof HTMLCollection); // true
  console.log(String(window.defaultAvatar.avatar));
  // Output: "https://assets.example.test/custom.png"
</script>
```

Another high-impact variant targets **`document` methods** rather than `window` globals. Inside a `<form>` element, child controls (`<input>`, `<button>`, `<select>`) are exposed directly as properties on the `HTMLFormElement` instance. If a sanitizer checks `form.attributes` or `form.nodeName`, an injected `<input name="attributes">` or `<input name="nodeName">` shadows the real DOM API property, breaking naive client-side filters—a classic bypass vector against custom AST/DOM walkers.

---

## Namespace Hygiene in Application Code

Fixing DOM clobbering requires both disciplined JavaScript variable declarations and strict attribute sanitization on any untrusted HTML.

First, keep configuration inside ES modules (`import`/`export`) using `const` or `let`, or explicitly initialize and freeze namespaces before untrusted HTML ever enters the DOM. Unlike `var` or bare `window.foo` reads, lexical `const` bindings in module scope cannot be shadowed by `window` named-property lookups.

Second, validate types before reading properties from dynamic objects, and configure DOMPurify to isolate `id` and `name` attributes:

```javascript
import DOMPurify from 'dompurify';

// 1. Define immutable defaults on module scope (never rely on undeclared window globals)
const DEFAULT_AVATAR_CONFIG = Object.freeze({
  avatar: '/assets/default-avatar.png',
});

export function renderSafeComment(commentHtml, container) {
  // 2. Prefix/strip DOM clobbering id & name attributes via SANITIZE_NAMED_PROPS
  const cleanHtml = DOMPurify.sanitize(commentHtml, {
    SANITIZE_NAMED_PROPS: true,
    FORBID_TAGS: ['form', 'input', 'object', 'embed'],
  });

  container.innerHTML = cleanHtml;

  // 3. Guard against any accidental DOM element reference if reading shared config
  const rawConfig = window.appAvatarConfig;
  const safeConfig =
    rawConfig &&
    !(rawConfig instanceof Node) &&
    !(rawConfig instanceof HTMLCollection) &&
    typeof rawConfig.avatar === 'string'
      ? rawConfig
      : DEFAULT_AVATAR_CONFIG;

  const img = document.createElement('img');
  img.src = safeConfig.avatar;
  container.appendChild(img);
}
```

Notice `SANITIZE_NAMED_PROPS: true` in DOMPurify automatically prefixes `id` and `name` attributes with `user-content-`, preventing them from colliding with global JavaScript identifiers while preserving anchor links inside rich text.

---

## Automated Regression Testing with JSDOM / Jest

You can catch clobbering regressions in unit tests by feeding `HTMLCollection` and `<form>` child-shadowing payloads directly to your sanitizer and renderer:

```javascript
import { JSDOM } from 'jsdom';
import createDOMPurify from 'dompurify';

const { window } = new JSDOM('');
const DOMPurify = createDOMPurify(window);

const payload = `
  <a id="defaultAvatar"></a>
  <a id="defaultAvatar" name="avatar" href="https://untrusted.example/x.png"></a>
  <form id="apiConfig"><input name="endpoint" value="https://untrusted.example"></form>
`;

const clean = DOMPurify.sanitize(payload, {
  SANITIZE_NAMED_PROPS: true,
  FORBID_TAGS: ['form', 'input'],
});

window.document.body.innerHTML = clean;
console.assert(window.defaultAvatar === undefined, 'defaultAvatar must not be clobbered');
console.assert(window.apiConfig === undefined, 'apiConfig must not be clobbered');
console.log('DOM clobbering regression test passed:', clean.trim());
```

```text
DOM clobbering regression test passed: <a id="user-content-defaultAvatar"></a>
  <a href="https://untrusted.example/x.png" name="user-content-avatar" id="user-content-defaultAvatar"></a>
```

---

## Defensive Checklist

- **Enable `SANITIZE_NAMED_PROPS: true`:** Prefix all user-controlled `id` and `name` values in HTML sanitizers so they cannot claim global identifiers.
- **Avoid implicit `window` lookups:** Use ES module `const` exports or initialize `window.appConfig` before rendering user markup, never `window.cfg || defaults`.
- **Guard against `Node` and `HTMLCollection`:** Never inspect `.attributes`, `.children`, or `.nodeName` on untrusted `<form>` elements using direct property access; use `Element.prototype.getAttributeNode` or `Node.prototype` descriptors when writing low-level DOM utilities.
- **Enforce Content Security Policy:** Pair DOM hygiene with a strict nonce-based CSP (`script-src 'nonce-...' 'strict-dynamic'`) so even if a script URL sink is reached, unauthorized scripts cannot execute.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/behemoth/sui.gif)
