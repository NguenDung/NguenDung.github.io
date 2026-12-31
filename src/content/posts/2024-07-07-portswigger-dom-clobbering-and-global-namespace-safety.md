---
title: "PortSwigger — DOM Clobbering: Protecting JavaScript Globals from HTML IDs"
description: "How user-controlled HTML `id`/`name` attributes shadow `window.*` defaults and how explicit type checks + strict sanitizers prevent DOM clobbering."
pubDate: "2024-07-07"
slug: "portswigger-dom-clobbering-and-global-namespace-safety"
category: "Web"
series: "portswigger"
seriesOrder: 23
difficulty: "Advanced"
tags: ["portswigger","web","xss","prototype-pollution","http"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **PortSwigger — DOM Clobbering: Protecting JavaScript Globals from HTML IDs**, focusing on **HTML named-access shadowing, DOMPurify `SANITIZE_NAMED_PROPS`, and strict `typeof` guards** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Overview & Security Context

How user-controlled HTML `id`/`name` attributes shadow `window.*` defaults and how explicit type checks + strict sanitizers prevent DOM clobbering.

### Root Cause & Core Principle
Browsers expose named HTML elements on `window` and `document`; if code reads `window.defaultAvatar || ...`, an injected `<a id="defaultAvatar" href="...">` overrides the config.

| Field | Detail |
|---|---|
| **Core Focus** | HTML named-access shadowing, DOMPurify `SANITIZE_NAMED_PROPS`, and strict `typeof` guards |
| **Difficulty** | Advanced |
| **Category** | Web |
| **Tags** | `#portswigger` · `#web` · `#xss` · `#prototype-pollution` · `#http` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```javascript
// Guard global config reads against DOM element clobbering & strip dangerous id/name props
const cfg = typeof window.APP_CONFIG === 'object' && !(window.APP_CONFIG instanceof Element)
  ? window.APP_CONFIG
  : {};
const safeHtml = DOMPurify.sanitize(untrusted, { SANITIZE_DOM: true, SANITIZE_NAMED_PROPS: true });
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Configure DOMPurify with `SANITIZE_DOM: true` and `SANITIZE_NAMED_PROPS: true` when allowing rich HTML.
- **Action:** Keep app configuration inside module closures or `<script type="application/json">` rather than loose `window` globals.
- **Action:** Verify primitive types (`typeof val === "string"`) before passing config values to URL or DOM sinks.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
