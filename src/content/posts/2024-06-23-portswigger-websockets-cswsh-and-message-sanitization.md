---
title: "PortSwigger — WebSockets Security: CSWSH Origin Checks & Frame Encoding"
description: "Preventing Cross-Site WebSocket Hijacking (CSWSH) and stored XSS delivered over real-time WebSocket message frames."
pubDate: "2024-06-23"
slug: "portswigger-websockets-cswsh-and-message-sanitization"
category: "Web"
series: "portswigger"
seriesOrder: 22
difficulty: "Intermediate"
tags: ["portswigger","web","xss","csrf","http"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **PortSwigger — WebSockets Security: CSWSH Origin Checks & Frame Encoding**, focusing on **WebSocket handshake `Origin` + CSRF token validation and safe client-side rendering** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## 1. Overview & Security Context

Preventing Cross-Site WebSocket Hijacking (CSWSH) and stored XSS delivered over real-time WebSocket message frames.

### Root Cause & Core Principle
Browsers attach cookies automatically to cross-origin WebSocket upgrades without enforcing CORS, enabling CSWSH if the server skips handshake `Origin` validation.

| Field | Detail |
|---|---|
| **Core Focus** | WebSocket handshake `Origin` + CSRF token validation and safe client-side rendering |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#portswigger` · `#web` · `#xss` · `#csrf` · `#http` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```javascript
// Validate WebSocket Upgrade Origin strictly before completing handshake
wss.on('connection', (ws, req) => {
  if (req.headers.origin !== 'https://app.example.com') {
    ws.close(1008, 'Invalid origin');
    return;
  }
});
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Enforce exact `Origin` validation and per-session CSRF tokens during the WebSocket HTTP Upgrade handshake.
- **Action:** Render incoming WebSocket text with `textContent` instead of `innerHTML`.
- **Action:** Always use `wss://` over TLS and apply per-connection rate & message-size limits.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
