---
title: "picoCTF 2023 — findme: Tracing HTTP 302 Redirects & Query Tokens"
description: "Capturing intermediate redirect headers before browsers follow Location URLs — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-09-07"
slug: "picoctf-2023-findme-redirect-chain-inspection"
category: "Web"
series: "picoctf"
seriesOrder: 58
difficulty: "Beginner"
tags: ["picoctf", "web", "http", "burp-suite"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're walking through **picoCTF 2023 — findme: Tracing HTTP 302 Redirects & Query Tokens**. Web browsers try to be helpful by automatically following redirects in milliseconds, which makes it super easy to miss sensitive tokens tucked into intermediate `Location` headers!

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## Challenge Context

`findme` drops you onto a simple login portal (`test` / `test!`, hinted right in the challenge description). Once you authenticate, the browser flashes briefly and lands on `/home` showing a search form that doesn't appear to reveal anything useful. The clue is right in the challenge title and browser behavior: something interesting happens *between* submitting the login request and landing on `/home`.

---

## Why Browsers Hide Intermediate 302 Redirects

When a server responds with `302 Found` (or `301`, `303`, `307`, `308`) and a `Location` header, your browser immediately issues a follow-up `GET` request to the new URL and replaces the visible address bar. By default, Chrome/Firefox DevTools also clears the Network panel across top-level navigations unless **Preserve log** is checked.

As a result, any multi-hop redirect chain—like `/login` → `/next-page/id=...` → `/next-page/id=...` → `/home`—is completely invisible to a casual user watching the address bar. An intercepting proxy like **Burp Suite** or a non-redirecting `curl` request captures every hop cleanly.

```http
POST / HTTP/1.1
Host: saturn.picoctf.net:PORT
Content-Type: application/x-www-form-urlencoded

username=test&password=test!

HTTP/1.1 302 Found
Set-Cookie: connect.sid=s%3A...; Path=/; HttpOnly
Location: /next-page/id=cGljb0NURntwcm94aWVzX2Fs
Content-Length: 0
```

Look closely at that `id=` query parameter (`cGljb0NURntwcm94aWVzX2Fs...`). Notice `cGljb0NURns`—that's the unmistakable Base64 prefix for `picoCTF{`!

---

## Step-by-Step Redirect Chain Inspection

You don't even need a GUI proxy to trace the entire chain. With `curl`, omitting `-L` stops at the first `302`, while combining `-v -L` (or `-D -`) prints every intermediate status line and `Location:` header sequentially:

```bash
# Trace all redirect hops and headers from login through final destination
curl -sS -D - -o /dev/null -L -c cookies.txt -b cookies.txt \
  -X POST "http://saturn.picoctf.net:PORT/" \
  -d "username=test&password=test!" | grep -E "^(HTTP/|Location:|Set-Cookie:)"
```

In `findme`, following the redirects reveals two consecutive `302 Found` responses carrying `id=` Base64 fragments in their `Location` headers before redirecting to `/home`:

1. **Hop 1 (`Location`):** `/next-page/id=cGljb0NURntwcm94aWVzX2Fs...`
2. **Hop 2 (`Location`):** `/next-page/id=bF90aGVfd2F5X...`
3. **Hop 3 (`Location`):** `/home` (`200 OK`)

If you're inspecting inside Chrome/Firefox DevTools instead of `curl`, open **Network → Preserve log** before submitting the login form, then inspect each `302` entry's **Response Headers** tab (or review **Proxy → HTTP history** in Burp Suite).

---

## Automating Hop Extraction & Token Decoding

In Python, `requests.Session()` records every intermediate response inside `resp.history`, or you can step manually with `allow_redirects=False` so you have full control over each hop:

```python
import base64
from urllib.parse import urljoin, urlparse, parse_qs
import requests

BASE_URL = "http://saturn.picoctf.net:PORT/"
session = requests.Session()

resp = session.post(
    BASE_URL,
    data={"username": "test", "password": "test!"},
    allow_redirects=False,
    timeout=5,
)

fragments = []
while resp.is_redirect:
    next_url = urljoin(BASE_URL, resp.headers["Location"])
    print(f"[{resp.status_code}] -> {next_url}")

    # Extract Base64 chunk from path/query segment (e.g. /next-page/id=...)
    if "id=" in next_url:
        token = next_url.split("id=", 1)[1].split("&", 1)[0]
        # Pad Base64 cleanly if missing '=' padding
        padded = token + "=" * (-len(token) % 4)
        fragments.append(base64.b64decode(padded).decode("utf-8", errors="replace"))

    resp = session.get(next_url, allow_redirects=False, timeout=5)

print("Reassembled payload:", "".join(fragments))
```

Running that loop captures both chunks in order and prints the full `picoCTF{...}` flag without needing manual copy-pasting across proxy tabs.

---

## Hardening & Key Takeaways

- **Never place secrets or session state in URLs or `302 Location` query strings:** Query parameters and redirect URLs are routinely logged in plain text by reverse proxies, CDNs, browser histories, and analytics tools, and can leak to third-party origins via the `Referer` header.
- **Use server-side state + `HttpOnly` cookies:** Pass opaque, short-lived, single-use authorization codes only where RFCs require them (like OAuth2 PKCE), and store actual session state server-side behind `HttpOnly; Secure; SameSite=Lax` cookies.
- **Set `Referrer-Policy: strict-origin-when-cross-origin` (or `no-referrer`)** so path and query strings never leak across external links.
- **Inspect with `allow_redirects=False` during testing:** Anytime you audit an auth or SSO flow, trace every intermediate `3xx` hop rather than only checking the final `200 OK` page.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
