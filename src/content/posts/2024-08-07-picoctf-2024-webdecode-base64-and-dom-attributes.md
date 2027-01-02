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
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 💙✨ In **picoCTF 2024 — WebDecode**, we step away from noisy exploitation payloads and focus on one of the highest-signal habits in web security: systematically auditing raw HTML responses, custom DOM attributes, and encoded client-side artifacts before touching any active scanner.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

---

## Challenge Context

WebDecode presents a clean, static-looking portfolio site with navigation links between `index.html`, `about.html`, and `contact.html`. Nothing in the visible UI asks for login credentials, and there are no obvious query parameters, API calls, or form handlers. Yet the challenge prompt points toward web inspection—meaning the hidden artifact lives inside the markup or client assets delivered directly to the browser.

---

## Initial Recon & Source Inspection

Whenever a web target looks purely static, your first move is fetching the raw HTML of every linked route rather than trusting what the browser renders on screen. Browsers silently ignore unrecognized HTML attributes, `<!-- developer comments -->`, and invisible `data-*` metadata during layout, which makes them common hiding spots for staging configuration or leaked tokens.

```bash
# Enumerate internal HTML pages and inspect non-standard tags/attributes
for page in index.html about.html contact.html; do
  echo "=== $page ==="
  curl -sS "http://titan.picoctf.net:PORT/$page" | grep -niE 'notify|data-|base64|flag|<!--'
done
```

Running that quick pass immediately surfaces an unusual attribute attached to a section element inside `about.html`:

```html
<section class="about" notify_true="cGljb0NURnt3ZWJfc3VjYzNzc2Z1bGx5X2QzYzBkZWRfMDdiOTFlMmF9">
  <div class="container">
    <h1>About Us</h1>
    <p>Keep digging through the source...</p>
  </div>
</section>
```

Even without running a decoder yet, two visual clues jump out immediately:
1. `notify_true` is not a standard HTML5 attribute; a developer or build template explicitly attached it to the `<section>` element.
2. The attribute value uses the Base64 alphabet (`A-Z`, `a-z`, `0-9`, `+`, `/`, `=`) and starts with `cGljb0NURns` (or `cGljb0NURnt`)—the unmistakable Base64 prefix of `picoCTF{`, because the ASCII bytes `p i c o C T F {` encode deterministically in 6-bit groups.

---

## Root Cause: Encoding Is Not Confidentiality

WebDecode illustrates a recurring real-world mistake across frontend and full-stack applications: **treating Base64 encoding or unrendered DOM storage as access control**. Production web apps routinely serialize internal tenant IDs, feature flags, staging URLs, debug signatures, or third-party API tokens into `data-*` attributes, `<input type="hidden">`, inline `<script>` hydration objects (`window.__INITIAL_STATE__`), or template comments.

Because the HTTP server transmits the complete HTML document over the wire to the user agent, anyone using `curl`, `View Source`, or browser DevTools (`Elements` / `Network` panels) can read and decode every byte. Base64 is a reversible 6-bit-per-character transport encoding defined in `RFC 4648`, not encryption—it provides zero secrecy and zero tamper resistance without an HMAC or AEAD wrapper.

---

## Step-by-Step Verification & Automated Extraction

We can decode the extracted attribute directly in a shell pipeline to confirm its contents:

```bash
$ printf '%s' 'cGljb0NURnt3ZWJfc3VjYzNzc2Z1bGx5X2QzYzBkZWRfMDdiOTFlMmF9' | base64 -d; echo
picoCTF{web_succ3ssfully_d3c0ded_07b91e2a}
```

*(Replace the sample token with your spawned container's exact attribute value when solving the challenge.)*

In larger web audits where manually inspecting dozens of HTML templates or server-rendered pages is error-prone, a small Python script built on the standard library's `HTMLParser` can scan rendered markup, check every attribute value, and flag valid Base64-encoded ASCII strings automatically:

```python
import base64
import re
from html.parser import HTMLParser

B64_CANDIDATE = re.compile(r"^[A-Za-z0-9+/]{16,}={0,2}$")

class AttributeAuditor(HTMLParser):
    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        for name, value in attrs:
            if not value or not B64_CANDIDATE.match(value):
                continue
            try:
                decoded = base64.b64decode(value, validate=True).decode("utf-8")
                if decoded.isprintable():
                    print(f"[!] <{tag} {name}=...> -> {decoded}")
            except Exception:
                pass

sample_html = '<section class="about" notify_true="cGljb0NURntkZW1vX2ZsYWd9"></section>'
auditor = AttributeAuditor()
auditor.feed(sample_html)
```

Integrating a lightweight DOM attribute auditor into pre-release smoke tests helps AppSec and QA teams catch accidental debug attributes or encoded internal identifiers before they ship behind a CDN.

---

## Hardening & Key Takeaways

- **Keep secrets strictly server-side:** Never place API keys, internal database identifiers, debug flags, or authorization markers inside HTML attributes, comments, or client-side JavaScript bundles.
- **Strip build-time metadata:** Configure template engines (Jinja2, React SSR, Astro) to strip HTML comments and internal `data-debug-*` attributes in production builds.
- **Sign or omit client state:** When a client genuinely needs to hold a state token (such as a pagination cursor or CSRF token), sign it server-side with HMAC-SHA256 rather than hiding raw values behind Base64.
- **Automate source scanning in CI:** Run secret scanners (`gitleaks`, `trufflehog`) and static HTML checks against compiled build artifacts prior to deployment.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
