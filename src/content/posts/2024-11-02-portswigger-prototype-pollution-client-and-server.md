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
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ JavaScript's prototype chain makes object composition effortless, right up until a recursive merge helper lets an untrusted JSON payload rewrite `Object.prototype` across an entire process or browser tab. In this field note, we dissect how client-side and server-side prototype pollution take root and how to eliminate them structurally using `Map`, strict JSON schemas, frozen prototypes, and Node's `--disable-proto=throw` flag.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Why Prototype Chains Leak Across Merge Boundaries

Every plain object created with `{}` inherits properties from `Object.prototype` unless explicitly detached with `Object.create(null)`. When an application copies keys dynamically via `target[key] = source[key]`, three special property names—`__proto__`, `constructor`, and `prototype`—cross the boundary between instance data and language metadata.

The subtle trap in web applications is `JSON.parse()`. Unlike an inline JavaScript object literal `{ "__proto__": { "isAdmin": true } }` (where the engine treats `__proto__` as a prototype setter), `JSON.parse` creates an **own enumerable property** literally named `"__proto__"`. When a naive `deepMerge(target, payload)` iterates over `Object.keys(payload)` and recursively assigns `target["__proto__"]`, it resolves `target.__proto__`, which is `Object.prototype`. Any downstream object lacking an own `isAdmin` property now inherits `true` through prototype lookup.

---

## Tracing Client-Side and Server-Side Sinks

On the browser side, prototype pollution rarely ends at the merge itself; it becomes dangerous when a DOM gadget reads an undefined configuration key from an options object. Common client gadgets include `innerHTML`, script `src` URLs, `transport_url`, or `data-*` attribute builders that check `if (config.scriptUrl)` before injecting a `<script>` element.

On Node.js servers, the impact shifts from DOM XSS to authorization bypass, denial of service, and gadget chains inside template engines or `child_process` wrappers:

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
const userPrefs = JSON.parse('{"theme":"dark","__proto__":{"env":{"NODE_OPTIONS":"--require /tmp/hook.js"},"shell":"/bin/sh"}}');
unsafeMerge({}, userPrefs);

// Later, an unrelated object missing own `shell` or `isAdmin` inherits the polluted value
const check = {};
console.log(check.shell); // "/bin/sh"
```

Notice that `target[key]` evaluates `Object.prototype` even before the recursive call finishes, so every newly allocated `{}` in the same V8 isolate sees the injected keys.

---

## Hardening Object Cloning, Schemas, and Node Runtime Flags

Patching prototype pollution reliably requires layered defenses so neither a third-party dependency nor a newly added endpoint reintroduces the sink:

1. **Use `Map` or `Object.create(null)` for dynamic dictionaries:** Keys stored in a `Map` never touch `Object.prototype`, and `Object.create(null)` has no prototype chain at all.
2. **Validate payloads before merging:** Enforce strict JSON Schema rules (`additionalProperties: false`) with Ajv so unexpected keys like `__proto__` or `constructor` are rejected at the HTTP edge.
3. **Filter prototype-walking keys inside utility helpers:** Explicitly skip `__proto__`, `constructor`, and `prototype`, and use `Object.hasOwn(source, key)` rather than `in` or bare truthy lookups.
4. **Lock down the runtime:** Boot Node.js with `--disable-proto=throw` (or `delete` mode) and freeze `Object.prototype` early during application startup where third-party polyfills permit.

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
const validatePrefs = ajv.compile(prefsSchema);

const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function safeCloneAndMerge(base, untrusted) {
  const out = structuredClone(base);
  for (const key of Object.keys(untrusted)) {
    if (BLOCKED_KEYS.has(key) || !Object.hasOwn(untrusted, key)) continue;
    const val = untrusted[key];
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const current = Object.hasOwn(out, key) && typeof out[key] === "object" ? out[key] : {};
      out[key] = safeCloneAndMerge(current, val);
    } else {
      out[key] = val;
    }
  }
  return out;
}
```

Note that `structuredClone()` also avoids copying prototype links and throws on non-cloneable function values, making it a safer baseline than ad-hoc recursive object spreaders.

---

## Regression Tests & Verification Output

Always verify runtime flags and merge helpers in CI so an upgrade to Node or a dependency change cannot silently re-expose `Object.prototype`.

```bash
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

Alongside the CLI check, maintain a unit test asserting both `Object.freeze(Object.prototype)` invariants and nested `constructor.prototype` rejection:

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

---

## Production Hardening Checklist

- Launch production Node services with `NODE_OPTIONS="--disable-proto=throw"` to fail closed on any dependency touching `__proto__`.
- Replace custom deep-merge utilities with `structuredClone` plus explicit key allowlists or `Map` collections for user-controlled keys.
- Enforce `additionalProperties: false` in JSON schema validators at every API ingress boundary.
- Freeze `Object.prototype` in security-critical workers after initializing trusted modules, and run `npm audit` alongside prototype-pollution regression tests in CI.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
