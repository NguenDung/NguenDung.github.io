---
title: "picoCTF 2024 — Unminify & Bookmarklet"
description: "Web source analysis walkthrough for picoCTF 2024 Unminify & Bookmarklet: inspecting minified HTML/CSS, browser DevTools formatting, and JavaScript bookmarklets."
pubDate: "2025-10-12"
slug: "picoctf-2024-unminify-and-bookmarklet"
category: "Web"
series: "picoctf"
seriesOrder: 6
difficulty: "Beginner"
tags: ["picoctf", "web", "http", "recon", "ctf", "xss"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

# picoCTF 2024 — Unminify & Bookmarklet

Halloo **SuiiKawaii** dessu!! Before jumping into server-side injection or auth flaws, every web pentester and CTF player builds strong **client-side recon** habits. In this note we break down two beginner-friendly **picoCTF 2024** web challenges—**Unminify** and **Bookmarklet**—using both browser DevTools and clean CLI tooling.

![Suisei Web](/assets/images/picoctf/suisei-7.gif)

## Challenge Context

1. **Unminify:**
   > *"I don't like scrolling down to read the code of my website, so I've squished it. As a bonus, my pages load faster!"*
2. **Bookmarklet:**
   > *"Why search for the flag when I can make a bookmarklet to print it for me?"*

Both challenges run lightweight HTTP servers where all logic and data needed to recover the flag are delivered directly to your browser in the initial response.

---

## Minification vs. Obfuscation: What Actually Changes

A frequent misconception among newcomers is treating **minification** as a security control. In reality, minification only removes non-semantic bytes—newlines, indentation, comments, and sometimes local JS variable names—to reduce transfer size and parse time:

- **HTML tags, attributes, and string literals stay untouched.** A class name like `class="picoCTF{...}"` or a hardcoded API token remains verbatim in the DOM.
- **Browsers and formatters reverse it trivially.** Any HTML/JS pretty-printer reconstructs readable indentation because the AST hasn't changed.

Similarly, a **bookmarklet** is simply a `javascript:` URL stored in a browser bookmark. Clicking it executes JavaScript inside the active tab's origin—which is convenient for benign page helpers, and also why you should always **read** a `javascript:` URI statically before executing it in an authenticated browser session.

---

## Unminify: Inspecting Squished HTML via DevTools & CLI

Opening **Unminify** in a browser and pressing `Ctrl + U` (*View Source*) shows one long, horizontally scrolling line of HTML:

```html
<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Unminify</title></head><body><section class="hero"><p class="picoCTF{example_flag_placeholder}"></p></section></body></html>
```

### Method 1: Browser DevTools Pretty-Print
1. Press **`F12`** to open DevTools and switch to **Sources** (Chromium) or **Debugger** (Firefox), or inspect the live DOM in **Elements / Inspector**.
2. Click the **`{}` (Pretty-print)** button at the bottom of the source pane to expand the compressed markup into indented lines.
3. Press **`Ctrl + F`** and search for `picoCTF{`. You'll find the flag tucked inside a `<p class="...">` attribute.

### Method 2: Fast CLI Extraction
From a terminal, you can format the HTML or extract the pattern directly with `curl`, `grep`, or Python's `html.parser`:

```bash
# Pretty-print HTML with Python and grep for the flag marker
curl -s http://<challenge-host>:<port>/ \
  | python3 -c 'import sys, bs4; print(bs4.BeautifulSoup(sys.stdin.read(), "html.parser").prettify())' \
  | grep -n "picoCTF{"

# Or extract directly in one pass
curl -s http://<challenge-host>:<port>/ | grep -oE 'picoCTF\{[^}]+\}'
```

---

## Bookmarklet: Auditing `javascript:` URIs Safely

On the **Bookmarklet** page, the application displays a `<textarea>` or `<pre>` block containing a short `javascript:` URL. Instead of blindly pasting unknown JavaScript into your browser console, read the decryption loop first:

```javascript
// Simplified structure of the bookmarklet logic (static inspection)
(function () {
  var encryptedFlag = "àÒÆÞ¦È¬ëÙ£ÖÓÚåÛÑ¢ÕÓÒË"; // cipher characters
  var key = "picoctf";
  var decryptedFlag = "";
  for (var i = 0; i < encryptedFlag.length; i++) {
    decryptedFlag += String.fromCharCode(
      (encryptedFlag.charCodeAt(i) - key.charCodeAt(i % key.length) + 256) % 256
    );
  }
  console.log(decryptedFlag); // Replaced alert(decryptedFlag) for CLI verification
})();
```

Notice what the loop actually does: it applies a repeating-key **Vigenère-style byte shift** modulo `256` against each character code in `encryptedFlag` using `"picoctf"` as the key, then calls `alert(decryptedFlag)`.

You have two clean ways to run it after auditing:
1. **In the browser:** Create a temporary bookmark, paste the full `javascript:(function(){...})();` string into the **URL** field, and click the bookmark while on the challenge tab—or run the `(function(){...})();` body inside DevTools Console (`F12`).
2. **Offline in Node.js:** Save the audited function locally, swap `alert(...)` for `console.log(...)`, and evaluate it outside the browser entirely:

```bash
$ node decode_bookmarklet.js
picoCTF{...}
```

### Why Chromium & Firefox Strip `javascript:` on Paste
If you try pasting `javascript:...` straight into the browser address bar, modern browsers automatically delete the `javascript:` prefix! That is an intentional anti-**Self-XSS** safeguard designed to stop social-engineering attacks that trick users into running malicious scripts against their own logged-in accounts.

---

## Client-Side AppSec Lessons

- **Never ship secrets in frontend bundles:** Anything delivered in HTML, CSS, or JavaScript—minified, bundled, or lightly encoded—is visible to every user with `curl` or DevTools. Keep API secrets, authorization checks, and private flags strictly on the server.
- **Audit before executing:** Treat unfamiliar bookmarklets like untrusted code; inspect the source in a text editor or `node` sandbox rather than pasting snippets into an active browser tab.

---

## Wrap-Up

Clean DevTools formatting and quick `curl` one-liners save huge amounts of time across every web challenge—never underestimate thorough source recon!

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
