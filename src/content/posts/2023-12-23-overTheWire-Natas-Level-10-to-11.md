---
title: "OverTheWire Natas — Level 10 → 11"
description: "A step by step tutorial for OverTheWire Natas Level 10 → 11."
pubDate: "2024-02-24"
slug: "overTheWire-Natas-Level-10-to-11"
category: "Web"
series: "natas"
seriesOrder: 11
difficulty: "Intermediate"
tags: ["overthewire", "web", "php", "cookies-sessions", "xor"]
officialUrl: "https://overthewire.org/wargames/natas/natas11.html"
comments: true
readingTime: 5
---

## Login

URL: [http://natas11.natas.labs.overthewire.org](http://natas11.natas.labs.overthewire.org)
Credentials: **natas11:UJdqkK1pTu6VLt9UHWAgRZz6sVUZ3lEk**

```bash
# Using curl (optional):
curl -u natas11:UJdqkK1pTu6VLt9UHWAgRZz6sVUZ3lEk http://natas11.natas.labs.overthewire.org/
```

![homepage](/assets/images/natas/level-10-to-11/homepage.jpg)

---

## Task

The page says: **“Cookies are protected with XOR encryption.”**
We’ll recover the repeating XOR key using a known-plaintext attack, then forge a valid cookie that flips `showpassword` from `no` to `yes`.

---

## A little bit of Theory

`index-source.html` shows the flow:

```php
$defaultdata = array("showpassword"=>"no", "bgcolor"=>"#ffffff");

function xor_encrypt($in) {
  $key = '<censored>';
  $out = '';
  for ($i=0; $i<strlen($in); $i++) {
    $out .= $in[$i] ^ $key[$i % strlen($key)];
  }
  return $out;            // then base64-encoded into the cookie
}
```

The cookie pipeline is:

```
json_encode(data) → XOR with key → base64 → Cookie “data=…”
```

Because we know the exact default plaintext structure:

```
{"showpassword":"no","bgcolor":"#ffffff"}
```

and we can read the base64 ciphertext directly from our own `Set-Cookie` header, we can apply the XOR involution property:

```
Plaintext ⊕ Key = Ciphertext  ⇒  Ciphertext ⊕ Plaintext = Key
```

Since $(P \oplus K) \oplus P = K \oplus (P \oplus P) = K \oplus 0 = K$, XORing the known JSON bytes against our decoded cookie bytes strips away the plaintext and leaves the repeating keystream exposed.

Why is the plaintext so predictable? PHP's `json_encode($defaultdata)` serializes associative arrays in insertion order with zero extra whitespace, so `"showpassword"` always comes first and `"bgcolor"` second. Raw XOR output can contain non-printable control characters, `;`, or null bytes (`\x00`) that would corrupt an HTTP `Cookie` header—which is why the app Base64-encodes the ciphertext before passing it to `setcookie()`. Conversely, when the server receives our cookie on the next request, it Base64-decodes it, XORs it with the secret key, and feeds the result into `json_decode($tempdata, true)`. If even one byte is wrong and produces invalid JSON, `json_decode()` returns `null` and the backend silently falls back to `$defaultdata`.

### Why bit-flipping isn't enough here

If `"no"` and `"yes"` were the same length, you could flip two bytes in place without even knowing the key. Here, `"no"` is 2 bytes and `"yes"` is 3 bytes—changing the total JSON length from 41 bytes to 42 bytes:

```
Byte index:   0  1  2  3 |  4  5  6  7 | ... | 16 17 18 19 | ...
Key stream:   e  D  W  o |  e  D  W  o | ... |  e  D  W  o | ...
Plaintext:    {  "  s  h |  o  w  p  a | ... |  n  o  "  , | ...
```

Changing `"no"` to `"yes"` shifts `","bgcolor":"#ffffff"}` one byte to the right, which misaligns every trailing byte against `$key[$i % strlen($key)]`. That's why we recover the short repeating **key period** first, then re-encrypt the entire 42-byte `yes` JSON cleanly from index `0`.

---

## Solution (Python)

### 1) Capture the encrypted cookie

Use DevTools (Application → Cookies) or Burp to grab `data=...`. Note that PHP's `setcookie()` URL-encodes cookie values by default, so trailing Base64 `=` padding often shows up as `%3D` (and `+` or `/` as `%2B` / `%2F`). URL-decode it before Base64-decoding.

![burp](/assets/images/natas/level-10-to-11/cookie-before.jpg)

### 2) Recover the XOR key

> **Note:** PHP’s `json_encode()` has **no spaces** around `:` or `,`. We’ll match that byte-for-byte with Python's `separators=(',', ':')`.

```python
# derive_key.py
import base64, json

# Paste your cookie value here (URL-decoded, the base64 blob *after* data=)
cipher_b64 = "HmYkBwozJw4WNyAAFyB1VUcqOE1JZjUIBis7ABdmbU1GIjEJAyIxTRg="
cipher = base64.b64decode(cipher_b64)

# Match PHP's json: no spaces
plain = json.dumps({"showpassword":"no","bgcolor":"#ffffff"}, separators=(',', ':')).encode()

# Repeat-plaintext XOR (same length as cipher) to recover repeating key stream
key_stream = bytes(c ^ p for c, p in zip(cipher, (plain * ((len(cipher)//len(plain))+1))[:len(cipher)]))

# The actual secret key is the smallest repeating period of key_stream.
# Quick & practical: try to guess a short period by eye OR print both forms.
print("Key (hex):", key_stream.hex())
print("Key (ASCII best-guess):", key_stream.decode('latin-1', errors='ignore'))
```

You’ll see a clean repeating 4-byte ASCII pattern (`eDWoeDWoeDWo...`) spanning all 41 bytes of the default JSON payload. That gives us 10+ full repetitions to verify visually (or programmatically by checking `key_stream[:p] * ...`), confirming `eDWo` is the exact secret XOR key rather than a coincidence. Any 1 full period of that pattern (`eDWo`) is enough to encrypt arbitrary payloads of any length.

### 3) Forge a new cookie (`showpassword":"yes"`)

```python
# forge_cookie.py
import base64, json, itertools

# Put the repeating key you inferred here (one period). Example:
key_period = b"eDWo"   # ← replace with the period you recovered

def xorb(data, key):
    return bytes(d ^ k for d, k in zip(data, itertools.cycle(key)))

pt_yes = json.dumps({"showpassword":"yes","bgcolor":"#ffffff"},
                    separators=(',', ':')).encode()

new_cookie_b64 = base64.b64encode(xorb(pt_yes, key_period)).decode()
print(new_cookie_b64)
```

Set the forged cookie in DevTools (Application → Cookies → `data`), or via console:

```js
document.cookie = 'data=' + '<PASTE_BASE64_FROM_SCRIPT>';
```

![cookie-after](/assets/images/natas/level-10-to-11/cookie-after.jpg)

Refresh the page—if `showpassword` is **yes**, the server decrypts your forged JSON, sets the background, and reveals the next credential.

![success](/assets/images/natas/level-10-to-11/success.jpg)

### Shortcut: testing via curl

You don't actually need Burp or DevTools if you're already in a terminal. Grab the `Set-Cookie` header with `-I` and replay the forged value directly with `-b`:

```bash
curl -s -I -u natas11:UJdqkK1pTu6VLt9UHWAgRZz6sVUZ3lEk http://natas11.natas.labs.overthewire.org/ | grep -i set-cookie
curl -s -u natas11:UJdqkK1pTu6VLt9UHWAgRZz6sVUZ3lEk -b "data=$(python3 forge_cookie.py)" http://natas11.natas.labs.overthewire.org/
```

---

## Password

```
yZdkjAYZRd3R7tq7T5kXMjMJlOIkzDeB
```

---

## Troubleshooting

* **Gibberish key output?** Make sure the plaintext JSON exactly matches PHP’s format (use `separators=(',', ':')` and keep `"showpassword"` before `"bgcolor"`) and that your cookie value is **URL-decoded** (`%3D` → `=`) before base64 decoding.
* **Key looks longer than expected?** That’s fine; `key_stream` is 41 bytes long because it repeats the key across the entire JSON string. Identify the **shortest repeating period** (e.g., `eDWo`) and use that as your `key_period`.
* **No password after setting cookie?**
  * Confirm the cookie name is `data` and its path is `/`.
  * Ensure it’s just the **base64 string** (no `data=` prefix inside the value).
  * Clear old cookies (or test in an incognito tab / `curl -b`) and refresh.

---

## Why this matters in production

Two cryptographic mistakes combine here: **key reuse** and **encryption without authentication**. Repeating a short key turns XOR into a trivial Vigenère cipher, and even if the server used a real stream cipher like AES-CTR or ChaCha20 with a reused nonce/IV, known plaintext would still leak the keystream directly.

More broadly, **confidentiality is not integrity**. Even when data is encrypted, an attacker who knows the schema can often flip bits or forge payloads unless the server verifies authenticity first. Never trust client-side cookies unless they carry a cryptographic MAC (for example `hash_hmac('sha256', $payload, $secret)` verified in constant time with `hash_equals()`) or use an AEAD cipher like AES-GCM / ChaCha20-Poly1305 with a fresh random nonce per cookie—or better yet, keep sensitive authorization flags like `showpassword` strictly on the server behind an opaque, high-entropy session token.

---

**Nice! 🎉** You performed a classic known-plaintext attack on a repeating-key XOR cookie and forged your way to **natas12**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
