---
title: "OverTheWire Natas — Level 21 → 22"
description: "A step by step tutorial for OverTheWire Natas Level 21 → 22."
pubDate: "2024-04-13"
slug: "overTheWire-Natas-Level-21-to-22"
category: "Web"
series: "natas"
seriesOrder: 22
difficulty: "Intermediate"
tags: ["overthewire", "web", "php", "http", "auth-bypass"]
officialUrl: "https://overthewire.org/wargames/natas/natas22.html"
comments: true
readingTime: 5
---

## Login

URL: [http://natas22.natas.labs.overthewire.org](http://natas22.natas.labs.overthewire.org)

Credentials: **natas22\:d8rwGBl0Xslg3b76uh3fEbSlnOUBlozz**

```bash
# Using curl (optional):
curl -u natas22:d8rwGBl0Xslg3b76uh3fEbSlnOUBlozz 
  "http://natas22.natas.labs.overthewire.org/?revelio=1"
```

![homepage](/assets/images/natas/level-21-to-22/homepage.jpg)

---

## Task

The source shows:

```php
session_start();

if (array_key_exists("revelio", $_GET)) {
  // only admins can reveal the password
  if (!($_SESSION && array_key_exists("admin", $_SESSION) && $_SESSION["admin"] == 1)) {
    header("Location: /");
  }
}

if (array_key_exists("revelio", $_GET)) {
  print "You are an admin. The credentials for the next level are:<br>";
  ...
}
```

The page **prints the password** when `?revelio=1` is present — *even for non-admins* — right after sending a **redirect**. Browsers automatically follow the redirect and hide the printed content. If we **do not follow redirects**, we can read the leaked credentials straight off the wire.

---

## Under the hood: PHP redirects don't stop execution

This vulnerability comes from a classic misconception about how HTTP redirects work inside PHP's runtime:

1. Calling `header("Location: /")` **only queues a response header** and sets the HTTP status code to `302 Found` in PHP's SAPI header table. It does **not** return from the script, raise an exception, or terminate execution.
2. Unless the developer explicitly writes `exit;` or `die;` immediately after `header(...)`, the Zend engine keeps marching straight into the second `if (array_key_exists("revelio", $_GET))` block.
3. Even if `output_buffering` were disabled (`Off` in `php.ini`), `header("Location: /")` runs *before* any `print` statement—so PHP never hits a `"Cannot modify header information - headers already sent"` error. It emits the `302 Found` status line and `Location: /` header cleanly, then streams the entire HTML body holding the `natas23` password right behind it!

Here is why a browser hides the leak while a raw HTTP client exposes it:

```text
Client: GET /?revelio=1 HTTP/1.1
          │
          ▼
Server: HTTP/1.1 302 Found
        Location: /
        Content-Type: text/html
        ──────────────────────────────────────────────────────────
        You are an admin. The credentials for the next level are:
        Username: natas23  Password: <secret>
          │
          ├──> Browser sees 302 + Location: /
          │      └─ Discards body without rendering, immediately sends GET /
          │         (attaches cached Basic Auth, displays clean "/" page)
          │
          └──> Raw client (curl without -L / requests allow_redirects=False)
                 └─ Stops at the 302 and prints the response body directly!
```

Under HTTP/1.1 (`RFC 9110`), `3xx` redirect responses are completely allowed to include a message body—traditionally used for fallback `"Click here if you are not redirected"` HTML links. Browsers simply ignore that body whenever a `Location` header is present, creating a massive blind spot if you only test applications by clicking around in Chrome or Firefox.

Even more interesting: notice how HTTP Basic Auth interacts with that second hop. Both browsers and `requests` (with redirects enabled) automatically replay your `Authorization: Basic ...` header on the same-origin redirect to `/`, discarding `r.text` from hop 1 and overwriting it with the clean homepage HTML. Everything looks like a normal, authorized page load—even though the server actually dumped the admin secret inside the `302` body on the very first response. By flipping `allow_redirects=False`, we freeze the HTTP exchange at hop 1 before the client can chase `Location: /`.

---

## Solution 

### Python `requests`

Python's `requests.get()` follows `3xx` redirects automatically by default, so we explicitly pass `allow_redirects=False` to stop as soon as the `302` arrives and inspect its body:

```python
import requests

url = "http://natas22.natas.labs.overthewire.org/?revelio=1"
auth = ("natas22", "d8rwGBl0Xslg3b76uh3fEbSlnOUBlozz")

# Do not follow the Location redirect
r = requests.get(url, auth=auth, allow_redirects=False)
print(r.text)
```

Output includes the creds straight in the body.

![result](/assets/images/natas/level-21-to-22/result.jpg)

### Quick `curl` & proxy alternatives

Different HTTP clients have opposite defaults for redirects—knowing which tools follow automatically saves time during assessments:

* **`curl` (does NOT follow by default):** As long as you omit `-L` (`--location`), `curl` stops at the `302` and prints the leaked body immediately. Add `-i` (or `-sD -`) to view the `HTTP/1.1 302 Found` and `Location: /` headers right above the credentials:

```bash
curl -i -u natas22:d8rwGBl0Xslg3b76uh3fEbSlnOUBlozz \
  "http://natas22.natas.labs.overthewire.org/?revelio=1"
```

* **`wget` (DOES follow by default):** You must pass `--max-redirect=0` to prevent `wget` from chasing `Location: /` and overwriting the output with the homepage.
* **Burp Suite Proxy / Repeater:** Burp Repeater leaves redirect-following disabled by default, and **Proxy → HTTP history** captures the raw `302` response body even while your browser skips past it. Browser DevTools → **Network** tab (with **Preserve log** checked) records the `302` entry as well, though Chrome and Firefox frequently refuse to display the response body for redirected navigations in the UI—making `curl`, `requests`, or Burp far more reliable.

---

## Password

```
dIUQcI3uSus1JEOSSWRAEXBG8KbR8tRs
```

---

## Why this works

* PHP **echoes content** even after calling `header("Location: /")` because `header()` does not halt script execution.
* Browsers **follow** the redirect immediately, so users never see the echoed content on screen.
* Tools like `curl` / `requests` can **disable redirects** and read the original `302` response body.

---

## Troubleshooting

* **Seeing only the homepage?** → Ensure you requested `?revelio=1` (in fact any value, even `?revelio`, satisfies `array_key_exists("revelio", $_GET)`). Also remember that opening the URL in a normal browser tab *always* looks like only the homepage because of the instant redirect.
* **Still getting redirected?** → Turn off following redirects:
  * `curl` → omit `-L` or add `--max-redirs 0`
  * `requests` → pass `allow_redirects=False`
* **Blank or `401 Unauthorized`?** → Your HTTP Basic auth might be wrong; recheck username/password (`natas22` / `d8rwGBl0Xslg3b76uh3fEbSlnOUBlozz`). If you test in `curl` without `-i`, remember that a `302` with a body prints HTML quietly without printing headers, so look inside the body for `natas23`.

---

## Real-world takeaway

This bug pattern has its own weakness class: **Execution After Redirect (EAR, CWE-698)**. It shows up frequently in legacy PHP apps, Ruby on Rails (`redirect_to` without `and return`), and custom Express/Flask middleware where a developer sends a redirect for unauthenticated users and assumes the handler exits.

In production, EAR can be far worse than an HTML info leak: if an admin-only `POST` endpoint redirects an unauthenticated caller without `exit;`, the browser dutifully navigates away to `/login`—while the server finishes executing the user deletion, role promotion, or password reset sitting three lines below the `header()` call.

**Hardening fix:**
* Always terminate execution immediately after setting a redirect header (`header("Location: /"); exit;`).
* Better yet, enforce authentication and authorization in centralized middleware or guards that short-circuit *before* protected controller logic or template rendering are ever invoked.
* During pentests and code reviews, never ignore `301`/`302`/`307` responses in Burp HTTP history—an unexpectedly large `Content-Length` on a `302` is a classic giveaway for leaked response bodies.

---

**Nice! 🎉** That’s a neat example of leaking sensitive data **before** a redirect. Onward to **natas23**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
