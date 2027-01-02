---
title: "PortSwigger — Prototype Pollution: Freezing Prototypes & Safe Object Cloning"
description: "Using Map/Set or strict JSON validators and running Node with --disable-proto=throw — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-01-25"
slug: "portswigger-prototype-pollution-client-and-server"
category: "Web"
series: "portswigger"
seriesOrder: 26
difficulty: "Advanced"
tags: ["portswigger", "web", "prototype-pollution", "xss"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 7
---

A single `JSON.parse()` payload hitting an unremarkable user-preferences endpoint should not be able to hijack `child_process.spawn` in an unrelated background worker ten routes away. Yet in Node.js and browser JavaScript alike, that is exactly what happens when recursive object merging lets untrusted keys cross from instance data into `Object.prototype`. Once a shared prototype carries an attacker-chosen property, every plain `{}` allocated in that V8 isolate inherits it on lookup—turning seemingly harmless defaults like `options.shell`, `config.scriptUrl`, or `opts.outputFunctionName` into live execution gadgets.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Inside `[[Get]]`, `[[Set]]`, and the `JSON.parse()` Trap

Every plain object created with `{}` has an internal `[[Prototype]]` slot pointing to `Object.prototype` unless explicitly detached with `Object.create(null)`. During normal property access (`obj.isAdmin`), the ECMAScript `[[Get]]` operation checks own properties on `obj` first; if absent, it walks up the `[[Prototype]]` chain until it either finds a match or reaches `null`.

Why does `JSON.parse()` make prototype pollution so effortless compared to ordinary JavaScript literals? In source code, `{ "__proto__": { "isAdmin": true } }` triggers the special object-literal `__proto__` syntax, which mutates the literal's own prototype rather than creating a string-keyed own property. `JSON.parse()`, by contrast, strictly defines an **own enumerable data property** literally named `"__proto__"`. When a recursive helper iterates `Object.keys(payload)` and executes `target[key] = ...`, JavaScript's `[[Set]]` semantics invoke the setter `Object.prototype.__proto__` on `target` (or resolve `target["__proto__"]` directly to `Object.prototype`), allowing subsequent assignments to write properties onto the global prototype object itself.

```text
HTTP JSON body: {"__proto__": {"shell": "/bin/sh", "env": {"NODE_OPTIONS": "..."}}}
        │
        ▼  JSON.parse() creates own key "__proto__"
  parsedPayload ──▶ unsafeMerge(target, parsedPayload)
                          │
                          ▼  target["__proto__"] resolves to Object.prototype
                  Object.prototype
                    ├── shell: "/bin/sh"
                    └── env: { NODE_OPTIONS: "..." }
                          │
        ┌─────────────────┴─────────────────┐
        ▼                                   ▼
  reqA: const opts = {};              reqB: spawn("git", ["status"], {})
  opts.isAdmin / opts.role            reads opts.shell & opts.env via [[Get]]!
```

Blocking only the literal string `"__proto__"` is not enough. Every constructor's prototype is equally reachable through `constructor.prototype`: reading `target["constructor"]` walks up to `Object.prototype.constructor` (`Object`), and reading `["prototype"]` on `Object` lands right back on `Object.prototype`. Worse, if an application merges arrays or nested instances, `constructor.prototype` can target `Array.prototype` or `Function.prototype` just as easily.

---

## Client-Side DOM Gadgets vs. Server-Side Node Gadgets

Prototype pollution by itself only plants a dormant property; exploitation depends on a **gadget**—downstream code that reads an unset property from an object and feeds it into a dangerous sink. Finding gadgets is mostly an exercise in tracing where an application trusts `opts.foo || defaultFoo` on an object that might not own `foo`.

In the browser, gadgets routinely hide inside analytics loaders, router query-string parsers (`?__proto__[transport_url]=data:,alert(1)`), and third-party widgets that merge URL parameters into a global config object. Even frameworks that sanitize HTML can lose ground if a pollution gadget alters sanitizer configuration before sanitization runs. Common DOM sinks include:
- **Script and iframe loaders:** `if (config.transport_url) { s.src = config.transport_url; }` or dynamic `srcdoc` builders that check an optional `config.frameUrl` property.
- **Template and sanitizer options:** Passing `{}` options into libraries that check `options.ALLOWED_TAGS`, `options.WHOLE_DOCUMENT`, or `options.allowScript` via bare property lookup rather than `Object.hasOwn`.
- **Fetch/XHR wrappers and event bridges:** Reading `headers`, `credentials`, or `targetOrigin` from an inherited `Object.prototype` property when a caller passes a sparse options literal, letting an attacker leak `Authorization` headers or loosen `postMessage` origin checks.

On Node.js servers, the blast radius spans the entire process because a single V8 isolate serves all concurrent requests. Even if your own endpoint rejects `__proto__`, a single unpatched utility dependency in `node_modules` can poison `Object.prototype` for every route in the worker:

```javascript
// Vulnerable recursive merge and downstream gadget pattern
function unsafeMerge(target, source) {
  for (const key of Object.keys(source)) {
    if (typeof source[key] === "object" && source[key] !== null) {
      if (!target[key]) target[key] = {};
      unsafeMerge(target[key], source[key]);
    } else {
      target[key] = source[key];
    }
  }
  return target;
}

// Attacker-controlled JSON parsed from an HTTP request body
const userPrefs = JSON.parse(
  '{"theme":"dark","constructor":{"prototype":{"env":{"NODE_OPTIONS":"--require /tmp/hook.js"},"shell":"/bin/sh"}}}'
);
unsafeMerge({}, userPrefs);

// Later, an unrelated object missing own `shell` or `env` inherits the polluted values
const spawnOpts = {};
console.log(spawnOpts.shell); // "/bin/sh"
```

Notice the dual-layer failure here: first, `if (!target[key])` reads `target["constructor"]` from `Object.prototype` (which is truthy—it is `Function Object()`), so the helper does not allocate a fresh `{}` and instead recurses directly into `Object`. Second, downstream Node internals such as `child_process.spawn` / `fork` options (`shell`, `env`, `execArgv`, `cwd`), Express `res.status` / CORS middleware flags, and template engines like EJS (`outputFunctionName`, `escapeFunction`, `client`), Pug (`self`, `compileDebug`), or Handlebars (`allowProtoPropertiesByDefault`) historically checked optional fields directly on plain option objects. Polluting `Object.prototype.outputFunctionName` with a JavaScript snippet turns an ordinary `ejs.render()` call on static data into remote code execution inside the template compiler.

---

## Subtle Edge Cases That Break Half-Measures

Teams that try to patch prototype pollution piecemeal often hit three subtle traps:

1. **Freezing `Object.prototype` in sloppy vs. strict mode:** Calling `Object.freeze(Object.prototype)` prevents new properties from being added to `Object.prototype`, and in ES modules (`"use strict"`), assigning to a frozen prototype throws a `TypeError`. However, in non-strict CommonJS scripts, failed writes to frozen properties silently no-op—masking an attempted attack—while legacy polyfills (`core-js`, older `lodash`, or test runners that patch `Object.prototype` or `Array.prototype`) may crash at startup if you freeze prototypes before all trusted shims load.
2. **Assuming `structuredClone()` strips dangerous keys:** `structuredClone()` preserves own data properties, rejects functions/symbols with `DataCloneError`, and produces plain objects—meaning it will not *execute* a prototype setter during cloning itself. Yet if you pass the cloned object afterward into an unsafe `merge(target, cloned)` loop, `"__proto__"` and `"constructor"` still survive inside the cloned object as own keys!
3. **Validating with Ajv after `Object.prototype` is already tainted:** Even `additionalProperties: false` only protects the endpoint it guards. If another route lacks schema validation and pollutes `Object.prototype`, downstream code calling `for (const k in obj)` or checking `if (req.user.isAdmin)` can still read the polluted prototype key.

---

## Layered Defense: `Map`, Strict Schemas, Safe Cloning & `--disable-proto=throw`

Eliminating prototype pollution permanently requires defense across data structures, ingress validation, utility helpers, and runtime flags:

- **Use `Map` or `Object.create(null)` for arbitrary key-value dictionaries:** `Map.prototype.set("__proto__", ...)` never interacts with `Object.prototype`, and null-prototype objects have no `constructor` or `__proto__` accessor to traverse.
- **Enforce strict JSON Schemas at the API boundary:** Configure Ajv with `additionalProperties: false` and explicit property allowlists so unexpected keys fail closed before business logic touches them.
- **Sanitize recursive helpers:** Skip `["__proto__", "constructor", "prototype"]`, verify own properties with `Object.hasOwn()`, and avoid truthy checks like `if (!target[key])` that fall through to `Object.prototype`.
- **Harden the Node runtime:** Pass `--disable-proto=throw` (or `delete`) via `NODE_OPTIONS` so any dependency attempting to touch `Object.prototype.__proto__` raises an immediate `TypeError`.

```javascript
import Ajv from "ajv";

const ajv = new Ajv({ allErrors: true, removeAdditional: false });
const prefsSchema = {
  type: "object",
  properties: {
    theme: { type: "string", enum: ["light", "dark"] },
    locale: { type: "string", pattern: "^[a-z]{2}(-[A-Z]{2})?$" }
  },
  additionalProperties: false
};
export const validatePrefs = ajv.compile(prefsSchema);

const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function safeCloneAndMerge(base, untrusted) {
  const out = structuredClone(base);
  for (const key of Object.keys(untrusted)) {
    if (BLOCKED_KEYS.has(key) || !Object.hasOwn(untrusted, key)) continue;
    const val = untrusted[key];
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const current =
        Object.hasOwn(out, key) && out[key] && typeof out[key] === "object"
          ? out[key]
          : {};
      out[key] = safeCloneAndMerge(current, val);
    } else {
      out[key] = val;
    }
  }
  return out;
}
```

---

## Auditing, Runtime Verification & Detection

Before shipping, sweep your repository for bracket-notation assignments and verify both the Node CLI flag and unit-level invariants in CI:

```bash
# Audit codebase for dynamic bracket assignments and recursive merge patterns
$ rg -n '\[\s*(key|prop|k)\s*\]\s*=' src/

# Verify Node runtime blocks __proto__ setter/getter access
$ node --disable-proto=throw -e '
const payload = JSON.parse("{\"__proto__\":{\"isAdmin\":true}}");
const dst = {};
Object.assign(dst, payload);
console.log("dst.isAdmin:", dst.isAdmin);
console.log("plain.isAdmin:", ({}).isAdmin);
dst.__proto__ = { polluted: true };
'
dst.isAdmin: undefined
plain.isAdmin: undefined
TypeError: Accessing Object.prototype.__proto__ has been disallowed
    at [eval]:6:15
```

Keep an automated regression test covering both `__proto__` and `constructor.prototype` payloads:

```javascript
import test from "node:test";
import assert from "node:assert/strict";
import { safeCloneAndMerge } from "./safe-merge.js";

test("blocks __proto__ and constructor.prototype pollution", () => {
  const crafted = JSON.parse(
    '{"__proto__":{"isAdmin":true},"constructor":{"prototype":{"role":"root"}}}'
  );
  const merged = safeCloneAndMerge({ role: "guest" }, crafted);
  assert.equal(({}).isAdmin, undefined);
  assert.equal(({}).role, undefined);
  assert.equal(merged.role, "guest");
});
```

For production telemetry, alert on unexpected `TypeError: Accessing Object.prototype.__proto__ has been disallowed` crashes in Node logs (which immediately pinpoints an attempted exploit or a vulnerable dependency), and deploy WAF/ingress rules that log or block JSON bodies and query strings containing `"__proto__"` or `"constructor"` paired with `"prototype"`.

---

## Production Hardening Checklist

- Boot production Node services with `NODE_OPTIONS="--disable-proto=throw"` so legacy dependencies fail closed on `__proto__` access.
- Store user-controlled key maps in `Map` or `Object.create(null)`, never plain `{}` dictionaries.
- Enforce `additionalProperties: false` in JSON schema validators at every HTTP/WebSocket ingress boundary.
- Replace ad-hoc recursive extenders with `structuredClone` plus explicit `BLOCKED_KEYS` and `Object.hasOwn` guards.
- Freeze `Object.prototype` in security-critical workers after module initialization, and enforce Semgrep/CI checks for dynamic `target[key] = ...` writes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
