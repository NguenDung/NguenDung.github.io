---
title: "OverTheWire Natas — Level 3 → 4"
description: "A step by step tutorial for OverTheWire Natas Level 3 → 4."
pubDate: "2024-01-26"
slug: "overTheWire-Natas-Level-3-to-4"
category: "Web"
series: "natas"
seriesOrder: 4
difficulty: "Intermediate"
tags: ["overthewire", "web", "http", "auth-bypass", "burp-suite"]
officialUrl: "https://overthewire.org/wargames/natas/natas4.html"
comments: true
readingTime: 3
---

## Login

URL: <http://natas4.natas.labs.overthewire.org>  
Credentials: **natas4:QryZXc2e0zahULdHrtHxzyYkj59kUxLQ**

![homepage](/assets/images/natas/level-3-to-4/file.jpg)

---

## The Gatekeeper

After logging in, the page blocks you with:

```text
Access disallowed. You are visiting from "" while authorized users should come only from "http://natas5.natas.labs.overthewire.org/"
```

Because you opened the URL straight from the address bar (or refreshed it), there was no prior link click—so your browser sent an empty **HTTP `Referer`** header (`""`), and the server turned you away.

---

## Why HTTP `Referer` Is Not Auth

When you click a link on Page A pointing to Page B, the browser normally attaches a `Referer` header (carrying the famous 1990s spelling typo from RFC 1945) containing Page A's URL. Unlike `Origin`—which only sends scheme, host, and port on cross-origin or `POST` requests—`Referer` can carry the full path. On the backend, PHP reads that header straight from `$_SERVER['HTTP_REFERER']`.

There are two reasons `Referer` breaks down as an authorization check:

* **Legitimate browsers drop or trim it:** Modern browsers default to `Referrer-Policy: strict-origin-when-cross-origin`, which strips URL paths on cross-origin requests and omits `Referer` entirely on HTTPS-to-HTTP transitions. Privacy extensions and corporate proxies strip it completely—meaning real users get `""` too.
* **Attackers control the wire:** `Referer` is just a plain-text header sent by the client. Using an intercepting proxy like **Burp Suite**, we sit between browser and server and rewrite any header before it hits the network:

```text
[Browser] ---> [Burp Proxy 127.0.0.1:8080] ---> [natas4 Server]
  Referer:       Edit header inline to:           Reads $_SERVER['HTTP_REFERER']
  (empty)        http://natas5.../                Exact match -> Access granted!
```

**Further reading:**

* <a href="https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Referer" target="_blank" rel="noopener">MDN: Referer</a>  
* <a href="https://portswigger.net/burp" target="_blank" rel="noopener">Burp Suite</a>

---

## Intercepting with Burp Suite

1. **Setup Burp Proxy**  
   - In Burp: *Proxy → Options → Proxy Listeners* (or *Proxy Settings*), ensure a listener is running on `127.0.0.1:8080`.  
   - Configure your browser (or FoxyProxy) to route HTTP traffic through `127.0.0.1:8080`.  

   ![proxy-setup](/assets/images/natas/level-3-to-4/proxy.jpg)

2. **Intercept the request**  
   - Turn **Intercept on** in Burp and visit <http://natas4.natas.labs.overthewire.org>.  
   - Burp holds the outgoing HTTP request in the Proxy tab. *(Tip: once captured, you can also send it to **Repeater** with `Ctrl+R` to iterate without re-intercepting.)*

   ![intercept](/assets/images/natas/level-3-to-4/intercept.jpg)

3. **Modify the `Referer` header**  
   Change the existing header (or add it if missing) from:

   ```http
   Referer: http://natas4.natas.labs.overthewire.org/
   ```

   to:

   ```http
   Referer: http://natas5.natas.labs.overthewire.org/
   ```

   ![edit-header](/assets/images/natas/level-3-to-4/edit.jpg)

4. **Forward the request**  
   Once forwarded, the server accepts the spoofed header and prints the password for `natas5`:

   ```text
   Access granted. The password for natas5 is 0n35PkggAPm2zbEpOU802c0x0Msn1ToK
   ```

   ![success](/assets/images/natas/level-3-to-4/success.jpg)
   ![final](/assets/images/natas/level-3-to-4/final.jpg)

---

## One-Line `curl` Alternative & Troubleshooting

You don't even need a proxy just to spoof a single header—`curl`'s `-e` (`--referer`) flag sets `Referer` directly:

```bash
curl -s -u natas4:QryZXc2e0zahULdHrtHxzyYkj59kUxLQ -e "http://natas5.natas.labs.overthewire.org/" http://natas4.natas.labs.overthewire.org/
```

* **No traffic in Burp?** Verify your browser proxy points to `127.0.0.1:8080` and isn't bypassing HTTP traffic.
* **Still blocked?** The server checks an exact string match—make sure `Referer` is `http://natas5.natas.labs.overthewire.org/` with `http://` (not `https://`) and the trailing `/`.
* **Forgot to forward?** The browser will spin until you click **Forward** (or toggle **Intercept off**) in Burp.

---

## Password

```text
0n35PkggAPm2zbEpOU802c0x0Msn1ToK
```

---

## Production Lesson

Production apps still occasionally trust `Referer` for "partner portal" bypasses, download gates, hotlink checks, or half-baked CSRF defenses. While browser JavaScript restricts scripts from forging `Referer` inside `fetch()`, non-browser clients (`curl`, Python `requests`, Burp Suite) send whatever headers they choose—and strict privacy browsers drop `Referer` altogether, breaking legitimate users while stopping zero attackers.

**Hardening:** Never treat client-supplied headers (`Referer`, `Origin`, `User-Agent`, `X-Forwarded-For`) as proof of identity or authorization. Enforce real server-side sessions (`401`/`403`) and protect state-changing endpoints with anti-CSRF tokens alongside `SameSite` cookies.

---

**Nice 🎉** You’ve just spoofed an HTTP header and bypassed weak Referer-based controls with Burp Suite!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
