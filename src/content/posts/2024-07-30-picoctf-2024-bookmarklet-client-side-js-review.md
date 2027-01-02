---
title: "picoCTF 2024 — Bookmarklet: Inspecting Client-Side JavaScript Transforms"
description: "Understanding why client-side obfuscation never protects business logic — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-09-15"
slug: "picoctf-2024-bookmarklet-client-side-js-review"
category: "Web"
series: "picoctf"
seriesOrder: 53
difficulty: "Beginner"
tags: ["picoctf", "web", "xss", "recon"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 5
---

Try pasting `javascript:alert(1)` directly into Chrome or Firefox's address bar and the browser silently strips the `javascript:` scheme right off the front, turning it into a harmless text query. Browsers added that guardrail specifically to blunt **Self-XSS** social engineering, where attackers convince users to paste obfuscated payloads into the URL bar or DevTools console and hand over their active session.

Yet **picoCTF 2024 — Bookmarklet** hands you a `javascript:(function() { ... })();` snippet in a read-only box and invites you to run it. Treating that as a static code-review task instead of blindly executing it in a live browser tab (**SuiiKawaii** checking in from a quick web audit) teaches two fundamentals at once: how bookmarklets actually execute against an origin, and why client-side transforms never protect secrets.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## Inspecting `javascript:` URIs Without Executing Them

A bookmarklet is simply a URL using the `javascript:` pseudo-protocol. When clicked from a bookmark, the browser evaluates the expression inside the **currently open document's origin**—meaning it inherits full read/write access to the DOM, `localStorage`, non-`HttpOnly` cookies, and authenticated `fetch()` requests to that origin.

```text
  [Untrusted Snippet]
         |
         +---> Pasted / clicked in Browser ---> Runs in Active Origin DOM (cookies, storage, CSRF)
         |
         +---> Fetched via curl & read offline ---> Zero execution; inspect algorithm & constants safely
```

Pulling the challenge page with `curl` lets you read the exact script as plain text before a JavaScript engine ever touches it:

```bash
$ curl -sS http://challenge.picoctf.local/ | grep -A 15 "textarea"
<textarea id="bookmarkletCode" readonly>
javascript:(function() {
    var encryptedFlag = "àÒÆÞ¦È¬ëÙ£Ö–ÓÚåÛÑ¢ÕÓœÒ¦ìØ";
    var key = "picoctf";
    var decryptedFlag = "";
    for (var i = 0; i < encryptedFlag.length; i++) {
        decryptedFlag += String.fromCharCode(
            (encryptedFlag.charCodeAt(i) - key.charCodeAt(i % key.length) + 256) % 256
        );
    }
    alert(decryptedFlag);
})();
</textarea>
```

No remote API endpoint is contacted, and nothing is computed on the server—the ciphertext, key, and decoding routine are all shipped verbatim in the HTML response.

That distinction also explains why browsers treat bookmarklets and page links differently under **Content Security Policy (CSP)**: a user-saved bookmark explicitly bypasses the active site's CSP in most browsers because the user installed it intentionally, whereas clicking `<a href="javascript:...">` injected into page markup *is* blocked by a strict `script-src` policy lacking `'unsafe-inline'`. On the other hand, pasting raw `javascript:` URIs from untrusted sites into the address bar or DevTools console runs entirely with your own privilege—which is why browsers strip the scheme on paste and display Self-XSS warnings before allowing console input.

---

## JavaScript Modulo Quirks & UTF-16 Code Units

Looking closely at the arithmetic inside the loop reveals two language details worth understanding:

1. **JavaScript `%` is remainder, not Euclidean modulo:** In JavaScript, `-5 % 256` evaluates to `-5` rather than `251`. Passing `-5` into `String.fromCharCode()` wraps via 16-bit unsigned integer conversion (`65531`), producing garbage instead of a printable ASCII byte. Adding `+ 256` keeps the dividend positive (`251`) before `% 256` reduces it cleanly into `0..255`.
2. **UTF-8 on the wire vs. UTF-16 in the DOM:** Characters like `à` (`U+00E0`) or `–` (`U+2013`) travel over HTTP as multi-byte UTF-8 sequences (`0xC3 0xA0`, `0xE2 0x80 0x93`), which the browser parses into single 16-bit UTF-16 code units (`charCodeAt` returning `224` or `8211`). Because JavaScript reduces `(8211 - k + 256) % 256`, the modulo operation folds decoded Unicode code points cleanly back into a single byte—whereas running raw byte-wise subtraction on un-decoded UTF-8 bytes in C or Python `bytes` would misalign indices!

When auditing real-world frontends where similar transforms are buried inside minified webpack chunks, Chrome DevTools **Pretty-print (`{}`)**, **Logpoints** (which print variable values without pausing or modifying production code), and local AST beautifiers recover the exact control flow without ever running an unknown `eval()` payload inside your primary browser profile.

---

## Offline Verification in Python & Node

Because Python's `%` operator returns a non-negative remainder for positive divisors (`(-5) % 256 == 251`), and Python strings iterate over Unicode code points (`ord(ch)`), a standalone Python decoder matches the browser's `charCodeAt` math without touching a DOM:

```python
# Offline decoder for repeating-key mod-256 character subtraction
def decode_flag(encrypted_flag: str, key: str) -> str:
    chars = []
    for i, ch in enumerate(encrypted_flag):
        shifted = (ord(ch) - ord(key[i % len(key)])) % 256
        chars.append(chr(shifted))
    return "".join(chars)

if __name__ == "__main__":
    # Paste the UTF-8 string exactly as extracted from the HTML response
    sample_cipher = input("Ciphertext: ")
    print(decode_flag(sample_cipher, "picoctf"))
```

You can verify the exact same behavior locally in headless Node without an active browser profile:

```bash
node -e '
const enc = process.argv[1], key = "picoctf";
let out = "";
for (let i = 0; i < enc.length; i++) {
  out += String.fromCharCode((enc.charCodeAt(i) - key.charCodeAt(i % key.length) + 256) % 256);
}
console.log(out);
' "àÒÆÞ¦È¬ëÙ£Ö–ÓÚåÛÑ¢ÕÓœÒ¦ìØ"
```

Note one shell gotcha when passing non-ASCII characters via `process.argv`: ensure your terminal locale is UTF-8 (`LANG=C.UTF-8` or `[Console]::OutputEncoding = [Text.Encoding]::UTF8`), otherwise shell transcoding corrupts characters above `0x7f` before Node or Python sees them.

---

## Production Hardening: Client Secrets & `javascript:` URLs

Even though Bookmarklet is a beginner puzzle, both failure modes appear constantly in real web applications:

- **Client-side transforms are never access control:** Minification, Base64, XOR, or custom `charCodeAt` math only delay casual skimming. Never place API secrets, pricing rules, license checks, or authorization gates in browser JavaScript—every client calculation can be inspected and bypassed with `curl`.
- **Sanitize user-supplied URLs against `javascript:` and `data:`:** Whenever a web app renders user-provided links (`<a href={profileUrl}>`, Markdown links, or OAuth `redirect_uri` values), accepting `javascript:` turns a clickable link into Stored XSS. Parse the URL explicitly and allowlist only `http:` and `https:`:

```javascript
export function safeHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "#";
  } catch {
    return "#";
  }
}
```

- **Defense-in-depth with CSP & CI linting:** Ship a strict `Content-Security-Policy` header (`script-src 'self'; object-src 'none'`, omitting `'unsafe-inline'` and `'unsafe-eval'`) so injected `javascript:` handlers fail to execute in modern browsers, and add static rules (`semgrep` / `eslint-plugin-security`) in CI to flag unvalidated `href` bindings and `dangerouslySetInnerHTML`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
