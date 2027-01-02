---
title: "picoCTF 2024 — WebDecode: Auditing HTML Attributes & Client Secrets"
description: "Ensuring internal identifiers and tokens are never embedded in public HTML — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-09-26"
slug: "picoctf-2024-webdecode-base64-and-dom-attributes"
category: "Web"
series: "picoctf"
seriesOrder: 54
difficulty: "Beginner"
tags: ["picoctf", "web", "encoding", "recon"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 5
---

When a web target renders three clean static pages—`index.html`, `about.html`, and `contact.html`—with zero login forms, zero query parameters, and zero XHR calls, reaching for a directory brute-forcer right away is usually wasted noise. A browser's layout engine ignores unknown attributes, template comments, and hidden inputs when painting pixels, yet the HTTP server still transmits every byte of that markup over the wire.

That gap between **what renders visually** and **what arrives in the HTTP body** is the entire lesson behind **picoCTF 2024 — WebDecode** (**SuiiKawaii** here with a quick recon breakdown). Auditing raw responses before running active scanners catches leaked metadata in seconds.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

---

## Wire Payload vs. Browser Rendering

Because HTML5 parsers are intentionally permissive, unrecognized attributes do not raise syntax errors—they stay attached to the DOM node (`element.attributes`) while CSS ignores them completely:

```text
  HTTP 200 Response (Wire Bytes)
    └─> <section class="about" notify_true="cGljb0NURnt...">
          │
          ├──> Visual Layout Engine: skips unknown attribute (nothing drawn)
          └──> DOM & View Source    : preserves full attribute string intact
```

Before opening DevTools or guessing hidden endpoints, pull every linked HTML route and response header from the shell:

```bash
# Check response headers and scan linked HTML routes for non-standard attributes/comments
curl -sI "http://titan.picoctf.net:PORT/about.html"

for page in index.html about.html contact.html; do
  echo "=== $page ==="
  curl -sS "http://titan.picoctf.net:PORT/$page" | grep -niE 'notify|data-|base64|flag|<!--'
done
```

Inside `about.html`, an unrendered custom attribute stands out immediately on the `<section>` element:

```html
<section class="about" notify_true="cGljb0NURnt3ZWJfc3VjYzNzc2Z1bGx5X2QzYzBkZWRfMDdiOTFlMmF9">
  <div class="container">
    <h1>About Us</h1>
    <p>Keep digging through the source...</p>
  </div>
</section>
```

---

## Recognizing Base64 Mechanics (`RFC 4648`)

Even before invoking a decoder, two structural traits tell you what you are looking at:

1. **Alphabet & padding:** The value uses strictly `[A-Za-z0-9+/]` with `=` padding when needed—standard **Base64** (`RFC 4648`), which packs every group of three 8-bit input bytes (24 bits) into four 6-bit Base64 characters (`0..63`). When the input length leaves 1 or 2 leftover bytes (`mod 3`), the encoder pads the final quantum with `==` or `=`.
2. **Deterministic prefix alignment:** Because 3 bytes align cleanly to 4 Base64 characters, the ASCII prefix `picoCT` (6 bytes) always encodes to `cGljb0NU`, and the following `F{` locks the next two characters to `Rn` followed by `[s-v]` depending on the top two bits of the ninth byte. Whenever you spot `cGljb0NURn` in a response header, cookie, or DOM attribute, you already know `picoCTF{` is underneath.

Base64 is a **transport encoding**, not confidentiality. Without an HMAC tag or authenticated encryption (AEAD), encoding an internal tenant ID, debug token, or staging path in Base64 provides zero secrecy and zero tamper resistance.

---

## Where Real Apps Leak Client-Side Artifacts

While WebDecode hides its payload inside a custom `notify_true` attribute on a static `<section>`, the exact same anti-pattern appears across modern web stacks in four common places during AppSec reviews:

- **Non-standard & `data-*` attributes:** Build plugins, A/B testing wrappers, and legacy templates attach internal role flags (`data-is-admin`, `data-feature-key`) directly to DOM elements for frontend toggles.
- **Template comments & hidden inputs:** Server-rendered templates leave `<!-- staging API: ... -->` notes or `<input type="hidden">` fields containing raw database primary keys.
- **SSR hydration blobs:** Frameworks such as Next.js (`<script id="__NEXT_DATA__">`) and Nuxt serialize server-fetched props as JSON into the HTML response. Passing an entire ORM user object instead of an explicit allowlisted DTO silently leaks email addresses, internal flags, or password reset metadata to every visitor.
- **Response headers & unencrypted cookies:** Diagnostic headers (`X-Debug-Token`, `X-Upstream-Host`) or Base64-encoded JSON session cookies expose internal state before any JavaScript even runs.

Checking `curl -sD -` alongside the HTML body ensures you inspect both HTTP headers and markup together in one pass.

---

## Verification & Automated Attribute Auditing

Verify the extracted string directly with `base64 -d`:

```bash
$ printf '%s' 'cGljb0NURnt3ZWJfc3VjYzNzc2Z1bGx5X2QzYzBkZWRfMDdiOTFlMmF9' | base64 -d; echo
picoCTF{web_succ3ssfully_d3c0ded_07b91e2a}
```

*(Swap in the exact attribute value from your own running instance when testing.)*

Two subtle edge cases often break quick shell checks on real engagements:

- **URL-safe Base64 (`RFC 4648 §5`):** JWTs, OAuth `state` values, and query parameters replace `+` and `/` with `-` and `_` and strip trailing `=` padding. Passing unpadded URL-safe Base64 to `base64 -d` throws `invalid input` unless you normalize characters and restore padding (`len % 4`).
- **False positives on hashes & CSS tokens:** Scanning raw HTML with naive regexes flags random 32-character hex strings or minified class names. Requiring `validate=True` plus UTF-8 decodability and printable-character checks filters out noise cleanly.

Here is a compact standard-library Python auditor that handles both standard and URL-safe Base64 across HTML attributes:

```python
import base64
import re
from html.parser import HTMLParser

B64_CANDIDATE = re.compile(r"^[A-Za-z0-9+/_-]{16,}={0,2}$")

class AttributeAuditor(HTMLParser):
    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        for name, value in attrs:
            if not value or not B64_CANDIDATE.match(value):
                continue
            normalized = value.replace("-", "+").replace("_", "/")
            normalized += "=" * (-len(normalized) % 4)
            try:
                decoded = base64.b64decode(normalized, validate=True).decode("utf-8")
                if decoded.isprintable():
                    print(f"[!] <{tag} {name}=...> -> {decoded}")
            except Exception:
                pass

sample_html = '<section class="about" notify_true="cGljb0NURntkZW1vX2ZsYWd9"></section>'
AttributeAuditor().feed(sample_html)
```

---

## Production Hardening & Leak Detection

Modern frameworks hit this exact class of bug far more often than raw static HTML—think React/Next.js SSR hydration blobs (`window.__NEXT_DATA__`), server-rendered `data-internal-*` attributes, or Jinja2 templates leaking internal flags in HTML comments:

- **Strip build & debug metadata before shipping:** Configure template compilers and bundlers to drop HTML comments, source-map references, and `data-debug-*` attributes in production builds.
- **Audit SSR hydration payloads:** Review what server props serialize into `<script id="__NEXT_DATA__">` or inline JSON state; anything passed to a client component ships to every anonymous visitor.
- **Sign client state instead of hiding it:** When a browser genuinely needs to carry opaque state (pagination cursors, CSRF nonces), generate random server-referenced tokens or sign payloads with HMAC-SHA256.
- **Gate builds with automated scanners:** Run `gitleaks` or `trufflehog` plus an HTML attribute/hydration smoke check in CI against compiled build output before deploying behind a CDN.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
