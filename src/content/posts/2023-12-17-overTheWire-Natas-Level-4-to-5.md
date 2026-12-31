---
title: "OverTheWire Natas — Level 4 → 5"
description: "A step by step tutorial for OverTheWire Natas Level 4 → 5."
pubDate: "2024-01-31"
slug: "overTheWire-Natas-Level-4-to-5"
category: "Web"
series: "natas"
seriesOrder: 5
difficulty: "Intermediate"
tags: ["overthewire", "web", "cookies-sessions", "auth-bypass"]
officialUrl: "https://overthewire.org/wargames/natas/natas5.html"
comments: true
readingTime: 3
---

## Login

URL: <http://natas5.natas.labs.overthewire.org>  
Credentials: **natas5:0n35PkggAPm2zbEpOU802c0x0Msn1ToK**

![homepage](/assets/images/natas/level-4-to-5/file.jpg)

---

## Task

The site shows:

```text
Access disallowed. You are not logged in
```

There’s no login form on the page at all—no username field, no password prompt, nothing to submit. That usually means the server is making its access decision from metadata sent automatically by the browser, so let’s inspect **HTTP cookies**.

---

## Why HTTP needs cookies (and how apps abuse them)

HTTP itself is stateless: each TCP/HTTP request lands on the server with no built-in memory of previous requests. To remember who you are across page loads, **HTTP Cookies** let a server hand the browser small key-value pairs in a `Set-Cookie` response header, which the browser dutifully echoes back in a `Cookie` header on subsequent requests to that origin.

Here is the round-trip Natas 5 performs:

```text
Browser                                   Server (natas5)
  |                                              |
  |--- GET / (Authorization: Basic ...) -------->|
  |<-- 200 OK + Set-Cookie: loggedin=0 ----------|  "Access disallowed..."
  |                                              |
  |    [Client edits Cookie value: 0 -> 1]       |
  |                                              |
  |--- GET / + Cookie: loggedin=1 -------------->|  PHP reads $_COOKIE['loggedin']
  |<-- 200 OK (prints natas6 password) ----------|
```

Notice the two completely separate auth layers happening at once:

1. **HTTP Basic Auth (`Authorization: Basic ...`)** gates the challenge itself so only players with `natas5` credentials can reach the app.
2. **Application Cookie (`loggedin=0`)** is what the PHP script inside the level checks to decide whether you are "logged in."

Because HTTP headers originate from the client, anything stored in a raw cookie is **user-controlled input**. When a server trusts a bare boolean flag like `loggedin=0` instead of an unguessable, server-verified session token, flipping `0` to `1` bypasses the check completely.

**Further reading:**

* <a href="https://developer.mozilla.org/en-US/docs/Web/HTTP/Cookies" target="_blank" rel="noopener">MDN: HTTP Cookies</a>
* <a href="https://developer.chrome.com/docs/devtools/storage/cookies" target="_blank" rel="noopener">Inspect & edit cookies with DevTools</a>

---

## Solution

1. **Check response headers in DevTools (Network tab)**

   Open DevTools (`F12`), reload the page, and click the main document request. Under **Response Headers**, look for:

   ![network-headers](/assets/images/natas/level-4-to-5/network.jpg)

   Notice `Set-Cookie: loggedin=0`. The server explicitly initialized our state to false.

2. **Open DevTools → Application → Cookies**

   Navigate to **Application → Storage → Cookies** and select `http://natas5.natas.labs.overthewire.org`.

   ![cookies-before](/assets/images/natas/level-4-to-5/cookies-before.jpg)

   You’ll should see `loggedin=0` but i change it to `1`. Double-click the **Value** cell to edit it directly in Chrome’s storage inspector.

3. **Edit the cookie value**

   Change it to:

   ```text
   loggedin=1
   ```

   Press Enter so Chrome commits the new value to its cookie jar.

4. **Refresh the page**

   Hit `F5` (or `Ctrl+R`) so the browser sends `Cookie: loggedin=1` on a fresh `GET /`. The site now grants access and shows the password for **natas6**.

   ![success](/assets/images/natas/level-4-to-5/success.jpg)

---

## Terminal alternative with `curl`

If you’d rather skip the browser UI, you can inspect the server header and forge the cookie in two quick commands:

```bash
# 1. Inspect the Set-Cookie header
curl -i -s -u natas5:0n35PkggAPm2zbEpOU802c0x0Msn1ToK \
  http://natas5.natas.labs.overthewire.org/ | grep -i set-cookie

# 2. Send the tampered Cookie header directly
curl -s -u natas5:0n35PkggAPm2zbEpOU802c0x0Msn1ToK \
  -b "loggedin=1" \
  http://natas5.natas.labs.overthewire.org/
```

The `-b` (`--cookie`) flag sends `Cookie: loggedin=1` without needing a cookie jar file or JavaScript console access.

---

## Password

```text
0RoJwHdSKWFTYR5WuiAewauSuNaBXned
```

---

## Pitfalls & Troubleshooting

* **Still “not logged in”?** → Double-check you set `loggedin=1` under the exact `natas5.natas.labs.overthewire.org` host and `/` path, and didn’t leave an extra space in the value.
* **`document.cookie` shows nothing or fails?** → If a real site marks a cookie `HttpOnly`, client-side JavaScript cannot read or overwrite it via `document.cookie`—but DevTools’ **Application** tab, proxy tools (like Burp/mitmproxy), and `curl -b` still modify HTTP headers freely.
* **Cookie keeps resetting?** → Disable auto-refresh extensions or check if you clicked a link that re-triggers a `Set-Cookie: loggedin=0` response.

---

## Hardening note

Never store authorization state (`loggedin=1`, `role=admin`, `tier=pro`) in a plain client-editable cookie. Keep session state server-side behind a high-entropy random session ID (`session_start()` in PHP, stored in Redis/DB), or protect stateless tokens with an HMAC/AEAD signature (`JWT` with server-side secret verification). Pair session cookies with `HttpOnly`, `Secure`, and `SameSite=Lax` (or `Strict`) attributes so scripts and cross-site requests can’t abuse them.

---

**Great job 🎉** You just bypassed authentication by flipping a cookie bit!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
