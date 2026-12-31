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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're walking through **picoCTF 2024 — Bookmarklet**, a clean beginner Web challenge that highlights two timeless lessons: client-side JavaScript never hides logic from a reader, and blindly running `javascript:` snippets in your browser is a habit worth unlearning early.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Challenge Context & Safe Recon

When you open the **Bookmarklet** challenge page, it presents a snippet formatted as a browser bookmarklet (`javascript:(function() { ... })();`) inside a read-only box and suggests running it in the browser.

Rather than pasting arbitrary `javascript:` code into a live browser tab—which executes with full access to that origin's DOM and cookies—it is good practice to fetch the page source with `curl` and inspect the JavaScript offline first:

```bash
$ curl -s http://challenge.picoctf.local/ | grep -A 15 "textarea"
<textarea id="bookmarkletCode" readonly>
javascript:(function() {
    var encryptedFlag = "àÒÆÞ¦È¬ëÙ£ÖÓÚåÛÑ¢ÕÓÒ¦ìØ";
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

---

## Deconstructing the JavaScript Transform

Reading the snippet reveals everything immediately—there is no server call, no hidden API, and no cryptographic secret:

1. **`encryptedFlag` and `key` live in plaintext** inside the client payload.
2. **Byte-wise repeating-key subtraction:** For every index `i`, the loop takes the UTF-16 code unit of `encryptedFlag[i]` and subtracts the corresponding character code of `key` (`"picoctf"`, cycling via `i % key.length`).
3. **Why `+ 256` appears before `% 256`:** In JavaScript, the `%` operator is *remainder*, not Euclidean modulo—so `-5 % 256` evaluates to `-5` rather than `251`. Adding `256` keeps the dividend positive before reducing modulo `256`, wrapping character codes cleanly back into `0..255`.

```javascript
// Equivalent readable breakdown of the bookmarklet core
function decodeBookmarklet(ciphertext, key) {
  let out = '';
  for (let i = 0; i < ciphertext.length; i++) {
    const c = ciphertext.charCodeAt(i);
    const k = key.charCodeAt(i % key.length);
    out += String.fromCharCode((c - k + 256) % 256);
  }
  return out;
}
```

---

## Reproducing the Decode Safely Offline

You can replicate the exact arithmetic in a standalone Python script (note that Python's `%` operator *already* returns a non-negative remainder for positive divisors, so `(c - k) % 256` behaves identically to JavaScript's `(c - k + 256) % 256`):

```python
# Offline decoder for repeating-key mod-256 character subtraction
def decode_flag(encrypted_flag: str, key: str) -> str:
    chars = []
    for i, ch in enumerate(encrypted_flag):
        shifted = (ord(ch) - ord(key[i % len(key)])) % 256
        chars.append(chr(shifted))
    return "".join(chars)

if __name__ == "__main__":
    # Paste the exact extracted string from your challenge instance
    sample_cipher = input("Ciphertext: ")
    print(decode_flag(sample_cipher, "picoctf"))
```

Running that locally prints `picoCTF{...}` without touching a browser DOM or trusting unfamiliar scripts in an active session.

Why does this habit matter beyond CTFs? Modern browsers actively strip the `javascript:` prefix when you paste a snippet into the address bar specifically to blunt **Self-XSS** social engineering, where attackers trick users into running obfuscated bookmarklets or console payloads that exfiltrate active session tokens. Inspecting client scripts as static text—using `curl`, DevTools **Sources**, or a local Python/Node interpreter—lets you audit the exact logic safely with zero side effects on your browser profile.

---

## Security Lessons: Client-Side Logic & `javascript:` URIs

Even though **Bookmarklet** is a beginner puzzle, the underlying pattern shows up constantly in production web apps:

- **Never put secrets or authorization checks in client JS:** Minification, custom char-code math, or bookmarklet wrappers only slow down casual skimming; DevTools and `curl` recover the exact algorithm and constants in seconds. Any license check, discount calculation, or feature flag enforced solely in browser code can be bypassed simply by replaying the underlying HTTP request.
- **Treat `javascript:` URIs as code execution:** In web applications that render user-supplied links (`<a href={userUrl}>`), accepting `javascript:` turns any clickable link into stored XSS. Always parse URLs and allowlist `http:` / `https:`:

```javascript
export function safeHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '#';
  } catch {
    return '#';
  }
}
```

- **Keep sensitive calculations and secrets server-side** behind authenticated endpoints.
- **Reject `javascript:` and `data:` schemes** in link sanitizers and Markdown renderers.
- **Enforce `Content-Security-Policy` without `'unsafe-inline'`** as defense-in-depth against injected script execution.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
