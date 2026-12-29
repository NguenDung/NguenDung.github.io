---
title: "picoCTF 2023 — HideToSee"
description: "Combined stego & crypto walkthrough for picoCTF 2023 HideToSee: extracting an encrypted text payload from atbash.jpg with steghide and decoding the Atbash cipher."
pubDate: "2026-06-29"
slug: "picoctf-2023-hidetosee"
category: "Crypto"
series: "picoctf"
seriesOrder: 41
difficulty: "Beginner"
tags: ["picoctf", "crypto", "steganography", "classical-cipher"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2023 — HideToSee

Halloo **SuiiKawaii** dessu!! Crypto meets Stego in **picoCTF 2023 — HideToSee** — notice the filename clue `atbash.jpg`!

![Suisei](/assets/images/wsl/hi.gif)

## Task

You download `atbash.jpg`. Extract the hidden file inside and decrypt the resulting ciphertext.

---

## A little bit of Theory

- **Steghide** embeds secret files in JPEG images — often with an empty passphrase (`""`) in beginner CTFs.
- **Atbash** mirrors the alphabet: `A↔Z`, `B↔Y`, `C↔X` (`chr(ord("z") - (ord(c) - ord("a")))`).

---

## Solution

### 1. Extract hidden file with empty passphrase

```bash
steghide extract -sf atbash.jpg -p ""
cat encrypted.txt
# krxlXGU{zgyzhs_xizxp_...}
```

### 2. Decode Atbash in Python

```python
ct = open("encrypted.txt").read().strip()
out = []
for c in ct:
    if "a" <= c <= "z": out.append(chr(219 - ord(c)))
    elif "A" <= c <= "Z": out.append(chr(155 - ord(c)))
    else: out.append(c)
print("".join(out))
```

---

## Troubleshooting & Defense

- Always try `steghide extract -sf file.jpg -p ""` first before reaching for wordlists!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
