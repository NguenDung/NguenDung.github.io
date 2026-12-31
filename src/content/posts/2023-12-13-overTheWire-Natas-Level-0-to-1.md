---
title: "OverTheWire Natas — Level 0 → 1"
description: "A step by step tutorial for OverTheWire Natas Level 0 → 1."
pubDate: "2024-01-11"
slug: "overTheWire-Natas-Level-0-to-1"
category: "Web"
series: "natas"
seriesOrder: 1
difficulty: "Intermediate"
tags: ["overthewire", "web", "http", "recon"]
officialUrl: "https://overthewire.org/wargames/natas/natas1.html"
comments: true
readingTime: 3
---

## Target & Credentials

URL: <http://natas1.natas.labs.overthewire.org>  
Credentials: **natas1:0nzCigAq7t2iALyvU9xcHlYN4MlkIwlq**

![homepage](/assets/images/natas/level-0-to-1/file.jpg)

> 💡 Tip: you can also use `curl -u natas1:<password> <URL>` if you prefer the terminal, but the intended solution is straight from the browser.

## What Changed Here

Right-clicking anywhere on the page does nothing—**the context menu has been disabled**. Just like Level 0, the password for **natas2** is still sitting inside an HTML comment in the page source, so the real lesson here is understanding why a mouse lock cannot hide data that already reached your machine.

## Why Client-Side Locks Fail

A web page cannot prevent a user from reading bytes the server already delivered over TCP. To block right-clicking, the page attaches an inline `oncontextmenu="return false;"` attribute (or a `document.addEventListener('contextmenu', e => e.preventDefault())` hook) inside the document.

```text
[Server] --(HTML + JS bytes)--> [Browser Network Buffer]
                                        |
                         +--------------+--------------+
                         v                             v
                 [View Source / curl]        [DOM + JS Event Loop]
                  Reads raw response          Runs preventDefault()
                  (unaffected by JS)          (blocks right-click UI)
```

That JavaScript only runs inside the browser's UI event loop *after* the full HTTP response has landed in local memory. Even if a site goes further—disabling text selection with CSS `user-select: none` or trapping `F12` via `keydown` listeners—it is only intercepting browser UI events. None of those hooks can touch keyboard shortcuts outside the document, the browser's `view-source:` handler, DevTools opened from the browser menu, or non-browser HTTP clients.

**Further reading:**

* <a href="https://developer.mozilla.org/en-US/docs/Web/HTTP/Authentication#basic_authentication_scheme" target="_blank" rel="noopener">MDN: Basic Authentication</a>  
* <a href="https://developer.mozilla.org/en-US/docs/Learn/Common_questions/View_source" target="_blank" rel="noopener">MDN: View Source vs. DevTools</a>  
* <a href="https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Event/preventDefault" target="_blank" rel="noopener">MDN: Event.preventDefault()</a>  

## Bypassing the Block

1. **Log in** at <http://natas1.natas.labs.overthewire.org> using the `natas1` credentials.
2. **Skip the right-click menu** and open the source through any route the page script cannot intercept:
   * **Keyboard shortcut:** Press `Ctrl+U` (Windows/Linux) or `⌥ Option + ⌘ Command + U` (macOS).
   * **URI scheme:** Prepend `view-source:` directly in the address bar (`view-source:http://natas1.natas.labs.overthewire.org`).
   * **DevTools:** Open DevTools from the browser menu (`F12` / `Ctrl+Shift+I` / `⌥+⌘+I`), or hit `Ctrl+Shift+P` inside DevTools and run **Disable JavaScript** before reloading.
3. **Locate the HTML comment** in the source:

```html
<!--The password for natas2 is TguMNxKo1DSa1tujBLuZJnDUlCcUAPlI -->
```

![view-source](/assets/images/natas/level-0-to-1/succes.jpg)

4. **Copy the password** cleanly and log in to Level 2:
   * URL: <http://natas2.natas.labs.overthewire.org>
   * Username: `natas2`
   * Password: `TguMNxKo1DSa1tujBLuZJnDUlCcUAPlI`

### Terminal Fallback & Pitfalls

If an extension or desktop shortcut intercepts `Ctrl+U`, `view-source:` in the address bar works reliably, or you can fetch the raw HTML from a shell:

```bash
curl -s -u natas1:0nzCigAq7t2iALyvU9xcHlYN4MlkIwlq http://natas1.natas.labs.overthewire.org
```

* **macOS shortcut not firing?** Click once inside the page body to focus the document before pressing `⌥+⌘+U`, or use the `view-source:` URL prefix.
* **Watch the trailing space:** Notice the space right before `-->` in the comment—copy only the 32-character password token.
* **Using `curl` with later passwords:** Wrap credentials in quotes if a shell-special character ever appears so bash/zsh doesn't expand it.

## Password

```text
TguMNxKo1DSa1tujBLuZJnDUlCcUAPlI
```

## Hardening Note

Disabling right-click, hiding DOM elements with `display: none`, or gating actions behind front-end JavaScript is UI friction, never access control. Real applications fall into this exact trap with soft client-side paywalls, `disabled` admin buttons in SPAs, or API endpoints that return full user objects and rely on React/Vue to filter sensitive fields on screen.

**Defensive rule:** Once bytes leave your server in an HTTP response, the client owns them. Enforce authentication and field-level authorization on the server before serializing the response.

---

**Congrats 🎉** You bypassed a simple JavaScript trick and revealed the hidden password for **natas2**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
