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
readingTime: 7
---

Drop `<form id="config"><input name="env" value="evil">` into a markdown comment or rich-text bio with zero `<script>` tags and zero `on*` event attributes, and most HTML sanitizers will pass it straight through without blinking. Yet the moment a downstream bundle reads `window.config.env` or `document.currentScript.src`, JavaScript quietly resolves those properties to live DOM nodes instead of strings or configuration objects.

That behavior is not a browser bug—it is mandated by the HTML Living Standard's **named access on `Window` and `Document`**, and it turns plain HTML injection into script gadget execution, CSP bypasses, and DOM XSS across codebases that thought sanitizing `<script>` was enough.

![Suisei Intro](/assets/images/aboutme/suisei.gif)

---

## Named Access Mechanics in the HTML Living Standard

Browsers maintain legacy DOM0 bindings that expose certain elements directly as properties on `window` and `document`. The two lookup surfaces behave differently enough that subtle vulnerabilities hide in the gap between them:

- **On `window` (`WindowProperties`):** Any element with an `id` attribute—plus `name` attributes on `<embed>`, `<form>`, `<img>`, and `<object>` (and `<iframe>` by browsing context name)—becomes accessible via `window.<token>`. Crucially, `WindowProperties` sits *below* own properties declared directly on `window` (like `var x = 1` or `window.x = ...`), so an already-initialized global wins. However, **uninitialized or conditional globals** such as `const cfg = window.APP_CONFIG || defaultCfg` evaluate to the injected DOM node when `window.APP_CONFIG` has not yet been assigned.
- **On `document` (`HTMLDocument`):** Named elements (`<embed>`, `<form>`, `<iframe>`, `<img>`, `<object>` with `name`, plus `<img id>` when it also has a non-empty `name`) are resolved by `document`'s own named-property getter **before** walking the `Document.prototype` chain. Injecting `<img name="getElementById">` or `<img name="currentScript">` therefore shadows built-in methods and getters on `document` itself!

```text
Lookup: window.foo                           Lookup: document.bar
  │                                            │
  ├─► 1. Own JS property on window?            ├─► 1. Own JS property on document?
  │      (var foo / window.foo = ...)          │
  ├─► 2. Window.prototype chain                ├─► 2. Named DOM element? (<img name="bar">, <form>)
  │                                            │      ▲ SHADOWS Document.prototype!
  └─► 3. WindowProperties (id / name)          └─► 3. Document.prototype (getElementById, body...)
```

Chaining multiple levels works without JavaScript too. When two elements share the same `id`, `window.<id>` returns an `HTMLCollection` whose properties map to the individual elements' `id` or `name` values. With `<form>` elements, every named control (`<input>`, `<button>`, `<fieldset>`, `<output>`) is exposed directly as a property on that `HTMLFormElement`:

```html
<!-- 1) Single-level clobbering: window.defaultAvatar + "" calls .toString() -> href -->
<a id="defaultAvatar" href="https://cdn.attacker.test/payload.js"></a>

<!-- 2) Two-level clobbering via HTMLCollection (same id, second has name) -->
<a id="someObject"></a>
<a id="someObject" name="url" href="https://cdn.attacker.test/evil.js"></a>

<!-- 3) Three-level form/fieldset chain + Document built-in shadowing -->
<form id="app" name="config">
  <fieldset name="flags">
    <input name="mode" value="debug">
  </fieldset>
</form>
<img name="currentScript" src="https://cdn.attacker.test/chunk.js">
```

In example (1) and (2), `HTMLAnchorElement` and `HTMLAreaElement` override `.toString()` to return their resolved `href` attribute. Any sink that concatenates or passes `someObject.url` into `script.src`, `fetch()`, or `import()` receives an attacker-controlled URL string—not `"[object HTMLAnchorElement]"`. Even `node.attributes` or `form.submit()` can be poisoned by placing `<input name="attributes">` or `<input name="submit">` inside a `<form>`, a classic trick that breaks naive client-side sanitizers iterating `for (const attr of el.attributes)`.

---

## Real-World Gadgets: Module Loaders, Sanitizer Bypass & `Node` Clobbering

In modern frontends, DOM clobbering rarely hits hand-written `window.myVar` alone; it frequently triggers inside third-party libraries and bundler runtimes:

- **`document.currentScript` hijacking:** Webpack, Rollup, and Vite chunk loaders commonly inspect `document.currentScript?.src` to compute the base URL for lazy-loaded `import()` bundles. If an attacker injects `<img name="currentScript" src="https://attacker.test/assets/fake.js">` above or alongside the runtime check—or uses two elements with `name="currentScript"` so `document.currentScript` becomes an `HTMLCollection` where `.src` or `.dataset` is controlled—the loader can derive its chunk origin from the attacker's host unless blocked by CSP.
- **Polyfill & feature-flag checks:** Code written as `if (!window.Promise)` or `const base = window.__ASSET_HOST__ || ''` assumes an undefined property is falsy. An injected `<div id="__ASSET_HOST__">` is truthy, breaks feature detection, or coerces via `<a id="__ASSET_HOST__" href="//evil.test">` (or even `cid:` / `data:` URIs when coerced inside email or rich-text viewers).
- **Client-side sanitizer self-sabotage:** Libraries that walk DOM trees manually using `el.attributes`, `el.children`, or `el.parentNode` can be tripped by `<form><input name="attributes"><input name="children"></form>`. Because `HTMLFormElement` exposes named form controls directly as own properties on the form element, `el.attributes` stops returning a `NamedNodeMap` and returns the `<input>` element instead—causing an `attributes.length` loop to skip every attribute on `<form>` unless the sanitizer reads `Element.prototype.attributes` via a stored descriptor (`Object.getOwnPropertyDescriptor(Element.prototype, 'attributes').get.call(el)`).

---

## Keeping Configuration Out of `window.*`

The cleanest architectural defense is removing `window.*` configuration globals altogether. Serialize server-provided settings into an inert `<script type="application/json">` element (escaping `<` as `\u003c`, `>` as `\u003e`, and `&` as `\u0026` to prevent premature `</script>` breakout) and validate every parsed field explicitly:

```javascript
// Vulnerable: trusts `window.APP_CONFIG` even if an HTML element shadows it
const rawCfg = window.APP_CONFIG || { scriptUrl: '/static/widget.js' };

// Hardened: parse JSON from an inert script block + verify primitive types and origin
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

When maintaining legacy code that still reads from `window` or `document`, never check truthiness alone and never rely solely on `val instanceof Node` if `Node` itself might be referenced globally without a local binding (an uninitialized global or overridden property can complicate naive `instanceof` checks). Instead, validate exact primitive shapes (`typeof val === 'string'`), verify plain objects via `Object.getPrototypeOf(val) === Object.prototype`, and reject anything exposing a numeric `nodeType` or an `HTMLCollection` tag (`Object.prototype.toString.call(val)`). Where a global namespace *must* exist on `window`, define it early in `<head>` with `Object.defineProperty(window, 'APP_CONFIG', { value: Object.freeze(...), writable: false, configurable: false })` before any user-controlled HTML parses into the document.

---

## Configuring DOMPurify Against Named-Property Collisions

Whenever your application renders user-supplied rich HTML (markdown comments, email previews, profile bios), stripping `<script>` and `on*` handlers leaves DOM clobbering completely open. Enable **both** `SANITIZE_DOM` (protects built-in `document` and `<form>` properties like `submit`, `attributes`, and `createElement`) and `SANITIZE_NAMED_PROPS` (rewrites `id` and `name` values with a `user-content-` prefix so user markup cannot collide with application globals):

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

Be aware of two practical caveats when turning on `SANITIZE_NAMED_PROPS`: first, it defaults to `false` unless explicitly configured (or enabled via custom prefix rules), so audit every `DOMPurify.sanitize()` call site across your frontend and SSR layers. Second, prefixing user `id` attributes as `user-content-<heading>` affects in-page `#fragment` links on markdown documentation unless your router resolves `#user-content-...` too, and allowing `<form>` or `<input>` elements in user HTML should still be avoided (`FORBID_TAGS: ['form', 'input', 'object', 'embed']`) unless a feature strictly requires them.

---

## Auditing Codebases & Enforcing Browser Guardrails

You can locate risky global fallback patterns and under-configured sanitizers across a JavaScript/TypeScript repository with targeted ripgrep or Semgrep sweeps:

```bash
# 1. Hunt conditional window.* fallbacks and document.currentScript lookups
rg -n "window\.[A-Za-z0-9_]+\s*(\|\||\?\?)|document\.currentScript" src/

# 2. Check every DOMPurify.sanitize call to verify SANITIZE_NAMED_PROPS is set
rg -n -A 6 "DOMPurify\.sanitize\(" src/
```

Pair code fixes with strict browser-layer containment so even an undiscovered clobbering gadget cannot load external scripts or hijack relative URLs:

```http
Content-Security-Policy: default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; require-trusted-types-for 'script';
```

Setting `script-src 'self'` blocks clobbered cross-origin script URLs, `base-uri 'self'` blocks injected `<base href="...">` redirects, `object-src 'none'` kills legacy plugin tags, and `require-trusted-types-for 'script'` forces DOM XSS sinks like `innerHTML` and `script.src` through vetted `TrustedHTML` / `TrustedScriptURL` policies—neutralizing string-coerced `<a>` clobbering payloads at the browser engine boundary.

---

## Defensive Summary

- **Never read mutable `window.*` config fallbacks:** Use ES module state or escaped `<script type="application/json">` blocks with explicit `typeof` and origin validation.
- **Namespace `id` and `name` attributes:** Enable `SANITIZE_DOM: true` and `SANITIZE_NAMED_PROPS: true` in DOMPurify, and avoid allowing `<form>`, `<img>`, `<object>`, or `<embed>` `name` attributes in untrusted HTML unless strictly needed.
- **Guard `document` lookups:** Wrap dynamic loader logic (`document.currentScript` or DOM traversal on user-controlled containers) with `HTMLScriptElement` checks (`document.currentScript instanceof HTMLScriptElement`).
- **Deploy CSP + Trusted Types:** Enforce `script-src 'self'`, `base-uri 'self'`, and `require-trusted-types-for 'script'` so a clobbered `href` cannot escalate into arbitrary code execution.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/binary/sui.gif)
