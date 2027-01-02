---
title: "OverTheWire Natas — Level 7 → 8"
description: "A step by step tutorial for OverTheWire Natas Level 7 → 8."
pubDate: "2024-02-12"
slug: "overTheWire-Natas-Level-7-to-8"
category: "Web"
series: "natas"
seriesOrder: 8
difficulty: "Intermediate"
tags: ["overthewire", "web", "php", "encoding"]
officialUrl: "https://overthewire.org/wargames/natas/natas8.html"
comments: true
readingTime: 4
---

## Login

URL: [http://natas8.natas.labs.overthewire.org](http://natas8.natas.labs.overthewire.org)
Credentials: **natas8\:xcoXLmzMkoIP9D7hlgPlh9XD7OgLAe5Q**

```bash
# Using curl (optional):
curl -u natas8:xcoXLmzMkoIP9D7hlgPlh9XD7OgLAe5Q http://natas8.natas.labs.overthewire.org/
```

![homepage](/assets/images/natas/level-7-to-8/file.jpg)

## Task

The page asks for a **secret**. Unlike Level 6, there’s no separate `.inc` file exposed on disk—clicking *View sourcecode* reveals the comparison logic and the encoded target constant right inside the PHP file.

## Encoding vs. hashing (and inverting the pipeline)

Here is the core snippet from `index-source.html`:

```php
<?php
$encodedSecret = "3d3d516343746d4d6d6c315669563362";

function encodeSecret($secret) {
  return bin2hex(strrev(base64_encode($secret)));
}
```

The server takes our input `$_POST['secret']`, passes it through `encodeSecret()`, and checks whether the result matches `$encodedSecret`.

Why is this broken as a security check? Because **encoding is not hashing or encryption**. Every operation in `encodeSecret()` is deterministic, keyless, and strictly reversible (a bijection on byte strings):

```text
Forward (encodeSecret):
  "oubWYf2kBq"
     |-- base64_encode() --> "b3ViV1lmMmtCcQ=="
     |-- strrev()        --> "==QcCtmMml1ViV3b"
     '-- bin2hex()       --> "3d3d516343746d4d6d6c315669563362"

Inverse (decode in reverse order):
  "3d3d516343746d4d6d6c315669563362"
     |-- hex -> bytes    --> "==QcCtmMml1ViV3b"
     |-- reverse bytes   --> "b3ViV1lmMmtCcQ=="
     '-- base64_decode() --> "oubWYf2kBq"
```

Even before running a script, two structural clues jump out of `$encodedSecret`:

1. **Padding signature (`3d3d`):** Look at the first four hex characters: `3d3d`. In ASCII, `0x3d` is `=`, and two trailing `==` characters are the unmistakable padding signature of a Base64 string—sitting at the *front* because `strrev()` flipped the string end-to-end! Spotting format artifacts like `0x3d` (`=`), magic headers, or alphabet distributions in raw hex dumps is a habit that pays off constantly in reverse engineering and web audits.
2. **Predictable length expansion:** `bin2hex()` doubles byte length (`32` hex characters → `16` raw ASCII bytes). Base64 encodes every 3 input bytes into 4 output characters, and with `==` padding at the end, 16 Base64 characters always decode to `3 * 3 + 1 = 10` bytes (`oubWYf2kBq`). Every single step leaks structural metadata about the input.

One subtle detail: `strrev()` in PHP reverses **bytes**, not Unicode characters. That behaves cleanly here only because `base64_encode()` emits strictly 1-byte printable ASCII (`A-Z`, `a-z`, `0-9`, `+`, `/`, `=`). Applying `strrev()` to multi-byte UTF-8 text would scramble byte sequences into invalid characters—which is why our decoder reverses raw bytes *before* Base64 decoding.

Also notice the server’s request flow: when you submit the form, PHP checks `array_key_exists("secret", $_POST)`, calls `encodeSecret($_POST['secret'])`, and compares that 32-character hex output against `$encodedSecret` using `==`. There is no rate limit, no salt, and no one-way trapdoor—once you see the transformation pipeline in source, inverting it gives the exact input in one shot.

To recover the secret, we unwrap the three layers in exact reverse order (last applied, first removed):

1. **hex → bytes** (undoes `bin2hex`, shrinking 32 hex chars back into 16 ASCII bytes)
2. **reverse bytes** (undoes `strrev`, restoring the original Base64 string with `==` at the end)
3. **base64 decode** (undoes `base64_encode`, yielding the 10-byte plaintext secret)

**Further reading:**

* <a href="https://www.php.net/manual/en/function.base64-encode.php" target="_blank" rel="noopener">PHP: `base64_encode`</a>
* <a href="https://www.php.net/manual/en/function.bin2hex.php" target="_blank" rel="noopener">PHP: `bin2hex`</a>

## Solution

1. **Open source and copy the encoded string**

   Click *View sourcecode* and grab `$encodedSecret`:

   ![source](/assets/images/natas/level-7-to-8/code.jpg)

   ```text
   3d3d516343746d4d6d6c315669563362
   ```

2. **Reverse the transform (quick script)**

   Python:

   ```python
   import base64
   s = bytes.fromhex("3d3d516343746d4d6d6c315669563362")
   s = s[::-1]
   secret = base64.b64decode(s)
   print(secret.decode())
   # -> oubWYf2kBq
   ```

   Or JS Console (right inside browser DevTools):

   ```js
   const h="3d3d516343746d4d6d6c315669563362";
   const bytes=h.match(/../g).map(x=>parseInt(x,16));
   const b64=String.fromCharCode(...bytes.reverse());
   console.log(atob(b64)); // "oubWYf2kBq"
   ```

3. **Submit the secret** `oubWYf2kBq` into the form and read the result.

   ![success](/assets/images/natas/level-7-to-8/success.jpg)

## One-liner alternatives (shell & `curl`)

On Linux/macOS (or WSL/Git Bash), you can decode and submit without opening Python or a browser at all:

```bash
# Decode with standard Unix tools (xxd + rev + base64)
SECRET=$(echo -n "3d3d516343746d4d6d6c315669563362" | xxd -r -p | rev | base64 -d)
echo "$SECRET"

# Submit directly via curl
curl -s -u natas8:xcoXLmzMkoIP9D7hlgPlh9XD7OgLAe5Q \
  -d "secret=${SECRET}&submit=Submit" \
  http://natas8.natas.labs.overthewire.org/
```

If you prefer visual pipelines, CyberChef’s `From Hex` → `Reverse (By character)` → `From Base64` produces the same `oubWYf2kBq` in three drag-and-drop steps.

## Password

```text
ZE1ck82lmdGIoErlhQgWND6j2Wzz6b6t
```

## Common pitfalls

* **“Wrong secret”?** → Order must be **hex → reverse → base64 decode**. Running Base64 decode first or reversing after Base64 breaks the padding alignment.
* **Garbled output?** → Treat the hex string as **pairs** (raw bytes) before reversing (`bytes.fromhex(...)`, or `.match(/../g)` in JS). Reversing the raw hex string character-by-character flips the nibbles inside every byte (`3d` turns into `d3`), producing garbage.
* **Still stuck?** → Copy/paste the Python snippet verbatim and double-check there are no stray newlines when pasting `oubWYf2kBq`.

## Real-world takeaway

Whenever an application hides secrets or license checks behind custom encoding chains (Base64 + hex + string reversal, or static XOR keys), it’s relying purely on obscurity—anyone who reads the source, decompiles a client binary, or inspects a protocol trace can invert it in seconds. Worse, using loose `==` comparisons in PHP against hex strings opens the door to type-juggling surprises if an encoded value ever starts with `0e` followed by digits (which PHP historically interpreted as scientific notation `0`).

For real secret or password verification, store a one-way salted cryptographic hash (`password_hash($secret, PASSWORD_ARGON2ID)` in PHP) and verify with `password_verify()`, or compare high-entropy API keys using constant-time `hash_equals()` rather than exposing reversible encodings.

---

**Nice! 🎉** You reversed a custom encoder and pulled the secret for **natas9**. Onward!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/automation/sui.gif)
