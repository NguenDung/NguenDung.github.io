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
readingTime: 5
---

# picoCTF 2024 — Unminify & Bookmarklet

Production frontend toolchains routinely pass HTML, CSS, and JavaScript through Terser, `esbuild`, or `html-minifier` to trim kilobytes off Time to First Byte. Because the resulting single-line output looks dense and unreadable in *View Source*, beginners sometimes assume minification hides application secrets. Two beginner web challenges from **picoCTF 2024**—**Unminify** and **Bookmarklet**—sit right on that client-side trust boundary, showing why compression never equals confidentiality and how `javascript:` URIs execute inside a browser origin.

![Suisei Web](/assets/images/natas/suipad.gif)

## Challenge Context

1. **Unminify:**
   > *"I don't like scrolling down to read the code of my website, so I've squished it. As a bonus, my pages load faster!"*
2. **Bookmarklet:**
   > *"Why search for the flag when I can make a bookmarklet to print it for me?"*

Both challenges run lightweight HTTP servers where every byte required to recover the flag arrives in the initial `200 OK` response—no authentication bypass, SQL injection, or server-side vulnerability is involved.

---

## What Minifiers Actually Strip (and What Survives)

A minifier is a **syntax-preserving transform**, not an encryption layer. Its job is to drop non-semantic bytes so the browser's HTML tokenizer and JavaScript parser build the exact same DOM tree and Abstract Syntax Tree (AST) with less network bandwidth:

- **HTML tags, attribute values, and string literals stay intact.** A class name like `class="picoCTF{...}"`, a `data-*` attribute, or a hardcoded API endpoint cannot be renamed without breaking CSS selectors or DOM queries.
- **Local JS identifiers may shrink, but runtime values remain observable.** Even when a bundler renames `encryptedFlag` to `a`, the literal string and the loop operations remain identical in the AST—and if a build accidentally ships `.map` files (`//# sourceMappingURL=...`), DevTools reconstructs the original variable names and comments automatically.

```text
  HTTP 200 OK (single-line HTML/JS)
         │
         ├──► Browser HTML5 Tokenizer ──► Live DOM Tree (Elements / Inspector)
         │
         ├──► DevTools Pretty-Print {} ──► Indented Source (Sources / Debugger)
         │
         └──► curl + python3 / grep    ──► Deterministic CLI Extraction
```

A **bookmarklet** builds on a related browser feature: a `javascript:` URI saved inside a bookmark. When clicked, the browser evaluates that expression inside the **currently active tab's origin**, giving it full access to the page's DOM, `localStorage`, and non-`HttpOnly` cookies. That convenience is also why you should always read a `javascript:` URI statically before running it anywhere near an authenticated session.

---

## Unminify: From Single-Line Response to Readable DOM

Opening **Unminify** in a browser and hitting `Ctrl + U` (*View Source*) shows a single horizontal line of compressed HTML:

```html
<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Unminify</title></head><body><section class="hero"><p class="picoCTF{example_flag_placeholder}"></p></section></body></html>
```

### Inspecting Inside Browser DevTools
1. Press **`F12`** to open DevTools and switch to **Sources** (Chromium) or **Debugger** (Firefox).
2. Click the **`{}` (Pretty-print)** icon at the bottom-left of the source pane so DevTools re-indents the markup and scripts without touching semantics.
3. Search with **`Ctrl + F`** for `picoCTF{`, or query the live DOM directly from the **Console** with `document.querySelectorAll('[class*="picoCTF"]')`. Even if CSS sets `display: none` or `visibility: hidden`, the attribute remains in the DOM tree.

### Fast Verification from the CLI
In a terminal, inspecting the HTTP response headers first (`curl -sD -`) confirms whether compression is just `gzip`/`br` transport encoding or minified markup, and Python's `html.parser` or `BeautifulSoup` formats the document cleanly:

```bash
# Check response headers and format the HTML body cleanly
curl -sD - http://<challenge-host>:<port>/ \
  | python3 -c 'import sys, bs4; print(bs4.BeautifulSoup(sys.stdin.read(), "html.parser").prettify())' \
  | grep -n "picoCTF{"

# One-pass regex extraction when you just need the flag pattern
curl -s http://<challenge-host>:<port>/ | grep -oE 'picoCTF\{[^}]+\}'
```

*(Edge case: if a server returns `Content-Encoding: gzip` without `curl --compressed`, `grep` runs against compressed binary bytes and finds nothing—pass `--compressed` to `curl` whenever raw responses look garbled.)*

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

Reading the loop reveals two important details:
- **The math:** It performs a repeating-key **Vigenère-style byte shift modulo `256`** against `"picoctf"`, adding `256` before `% 256` because JavaScript's `%` operator preserves negative signs (unlike Python's `%`, where `-5 % 256 == 251`).
- **A subtle encoding edge case:** `String.prototype.charCodeAt()` returns **UTF-16 code units** (`0..65535`), not UTF-8 byte values. If a bookmarklet contains characters outside ISO-8859-1 (`U+00FF`) or gets copy-pasted through a terminal with mismatched encoding, `charCodeAt` changes silently. Always copy the exact string literal from the HTTP response when auditing offline.

Once audited, you can run it safely in two ways:
1. **Offline in Node.js:** Replace `alert(decryptedFlag)` with `console.log(decryptedFlag)` and execute it outside any browser profile (`node decode_bookmarklet.js`).
2. **In-browser:** Save the full `javascript:(function(){...})();` string as a bookmark URL and click it on the challenge tab, or execute the inner IIFE directly inside DevTools Console.

### Why Browsers Strip `javascript:` on Paste
If you paste `javascript:...` into the Chromium or Firefox address bar, the browser silently deletes the `javascript:` scheme prefix—and DevTools Console even prompts you to type `allow pasting` the first time. That is an intentional **anti-Self-XSS** control built to block social-engineering attacks that trick users into executing token-stealing snippets against their own logged-in banking or cloud sessions.

---

## Production Hardening & Detection

- **Keep secrets out of client bundles:** Anything shipped in HTML, CSS, or JS—minified, webpack-chunked, or base64-encoded—belongs to the user's machine. Keep API credentials, authorization decisions, and private flags strictly server-side, and run `gitleaks` or `semgrep` against built `dist/` artifacts in CI.
- **Protect `.map` files:** Disable public JavaScript source maps in production or restrict `.js.map` routes to internal VPN/SSO access so internal file paths and comments are not exposed.
- **Limit blast radius if scripts run:** Enforce `HttpOnly` on session cookies and deploy a strict `Content-Security-Policy` (`script-src` without `'unsafe-inline'`) so untrusted inline execution or bookmarklet mistakes cannot trivially exfiltrate session material.

---

Good DevTools habits and a couple of `curl` one-liners carry you through the vast majority of client-side recon—always inspect what the wire actually sends.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/wah.gif)
