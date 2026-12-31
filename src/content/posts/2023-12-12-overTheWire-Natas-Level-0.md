---
title: "OverTheWire Natas — Level 0"
description: "A step by step tutorial for OverTheWire Natas Level 0."
pubDate: "2024-01-08"
slug: "overTheWire-Natas-Level-0"
category: "Web"
series: "natas"
seriesOrder: 0
difficulty: "Intermediate"
tags: ["overthewire", "web", "http", "recon"]
officialUrl: "https://overthewire.org/wargames/natas/natas0.html"
comments: true
readingTime: 3
---

## Login

Natas uses HTTP **Basic Auth** to gate each level.  
Open <http://natas0.natas.labs.overthewire.org> in your browser. When the credential prompt pops up, log in with:

- **Username:** `natas0`  
- **Password:** `natas0`

![homepage](/assets/images/natas/level-0/file.jpg)

> 💡 Tip: You *could* also use `curl -u natas0:natas0 http://natas0.natas.labs.overthewire.org` from the terminal, but throughout this series we focus on solving directly in the **browser**.

## Task

The password for the next level (**natas1**) is hidden in the page’s **HTML source**.

## Under the Hood

When you visit a Natas URL, the server does not render an HTML login form—it rejects the initial unauthenticated request at the HTTP protocol layer and lets the browser prompt you:

```text
Browser                                     natas0 Server
  |--- GET / HTTP/1.1 -------------------------->|
  |<-- 401 Unauthorized -------------------------|
  |    WWW-Authenticate: Basic realm="natas0"    |
  |                                              |
  |--- GET / HTTP/1.1 -------------------------->|
  |    Authorization: Basic bmF0YXMwOm5hdGFzMA== |
  |<-- 200 OK (raw HTML response body) ----------|
```

* **HTTP Basic Auth:** Your browser joins `natas0:natas0` and Base64-encodes it (`bmF0YXMwOm5hdGFzMA==`). Base64 is reversible encoding, not encryption—anyone sniffing plain HTTP traffic can decode it immediately, which is why Basic Auth requires HTTPS in real deployments. Once you sign in, the browser caches the credential for that realm in memory and automatically sends the `Authorization` header on every refresh until the session ends.
* **Raw HTML vs. Live DOM:** **View Page Source** (`Ctrl+U` on Windows/Linux, `⌥ Option + ⌘ Command + U` on macOS) displays the exact HTML bytes returned by the server before the browser parses or mutates anything. DevTools **Elements / Inspector**, by contrast, shows the live DOM tree after HTML error-correction and script execution, where comment nodes are easy to overlook or collapse.
* **HTML comments (`<!-- ... -->`):** The browser's layout engine skips comments when painting pixels, yet every comment still ships over the wire inside the HTTP response body.

**Further reading:**

* <a href="https://developer.mozilla.org/en-US/docs/Web/HTTP/Authentication#basic_authentication_scheme" target="_blank" rel="noopener">MDN: Basic Authentication</a>  
* <a href="https://developer.mozilla.org/en-US/docs/Learn/Common_questions/View_source" target="_blank" rel="noopener">MDN: View Source vs. DevTools</a>

## Solution

1. **Authenticate as `natas0 / natas0`.**
2. **Open the raw HTML** by right-clicking the page and choosing **View Page Source** (or pressing `Ctrl+U` / `⌥+⌘+U`).
3. **Read the comment** inside the markup—the password for `natas1` is sitting right inside `<!-- ... -->`.

![view-source](/assets/images/natas/level-0/succes.jpg)

4. **Copy the password** cleanly without trailing spaces or newlines.
5. **Log in to Level 1:**  
   - URL: <http://natas1.natas.labs.overthewire.org>  
   - Username: `natas1`  
   - Password: *(the one you just found)*

### Terminal Alternative & Gotchas

If you prefer the CLI—or want to watch the two-step `401` challenge and `Authorization` header happen live—run `curl` with `-v` or filter the HTML directly:

```bash
curl -s -u natas0:natas0 http://natas0.natas.labs.overthewire.org | grep -i natas1
```

* **Re-prompted for credentials?** Double-check spelling and casing (`natas0`, not `Natas0`), and make sure a browser extension isn't forcing `https://` onto an `http://` lab host.
* **Can't find the comment?** Verify you opened **View Page Source** rather than searching a collapsed subtree in the DevTools Elements panel.

## Password

```text
0nzCigAq7t2iALyvU9xcHlYN4MlkIwlq
```

## Why This Matters in Production

Developers regularly drop temporary notes, internal hostnames, TODOs, debug flags, or test credentials into template comments and forget to strip them before shipping. Even though visitors never see `<!-- ... -->` rendered on screen, automated scanners and anyone hitting **View Source** pull those leftovers in seconds.

**Hardening:** Configure template engines and HTML minifiers to strip comments at build or render time, keep secrets in server-side environment variables rather than markup, and enforce secret-scanning checks (`gitleaks`, `trufflehog`) in CI before code reaches production.

---

**Congrats 🎉** You cracked your first Natas level by looking at the raw HTTP response instead of trusting what the browser renders.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
