---
title: "PortSwigger Academy — JavaScript Prototype Pollution & Safe Object Merging"
description: "How recursive object merge helpers accidentally mutate Object.prototype in Node.js and browsers, and how Map, Object.create(null), and key filtering prevent it."
pubDate: "2024-01-24"
slug: "portswigger-prototype-pollution-defensive-js"
category: "Web"
series: "portswigger"
seriesOrder: 18
difficulty: "Advanced"
tags: ["portswigger", "web", "prototype-pollution", "api-security", "xss", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — JavaScript Prototype Pollution & Safe Object Merging**, focusing on **JavaScript prototype chain inheritance and recursive property merging** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## 1. Core Concept & Architecture

How recursive object merge helpers accidentally mutate Object.prototype in Node.js and browsers, and how Map, Object.create(null), and key filtering prevent it.

### Why This Matters in Practice
Deep-merging untrusted JSON objects without blocking __proto__, constructor, and prototype keys lets attackers inject default properties inherited across objects.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | JavaScript prototype chain inheritance and recursive property merging |
| **Difficulty** | Advanced |
| **Key Tags** | `#portswigger` · `#web` · `#prototype-pollution` · `#api-security` · `#xss` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```javascript
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function safeMerge(target, src) {
  for (const [k, v] of Object.entries(src)) {
    if (FORBIDDEN_KEYS.has(k) || !Object.hasOwn(src, k)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      target[k] = safeMerge(target[k] ?? Object.create(null), v);
    } else {
      target[k] = v;
    }
  }
  return target;
}
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Use Map or Object.create(null) for dynamic key-value dictionaries.
- **Check:** Validate JSON request bodies against strict schemas (Zod/AJV) that strip unknown keys.
- **Check:** Freeze critical prototypes or run Node.js with --disable-proto=throw where compatible.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/homelab/Suiw.gif)
