---
title: "CryptoHack — Bean Counter & CTR Keystream Reuse"
description: "Analyzing a broken AES-CTR counter implementation where a frozen counter turns CTR mode into a static 16-byte repeating XOR keystream over a PNG image."
pubDate: "2025-10-28"
slug: "cryptohack-bean-counter-ctr-nonce-reuse"
category: "Crypto"
series: "cryptohack"
seriesOrder: 20
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "aes", "xor", "forensics"]
officialUrl: "https://cryptohack.org/challenges/aes/"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Bean Counter** hides a hilarious one-character bug inside a custom AES-CTR counter class: `self.stup = False` keeps the counter from incrementing!

![Suisei Chill](/assets/images/picoctf/suisei-5.gif)

## Known-Plaintext Recovery (PNG Header Magic)
Because the counter never increments, **every 16-byte block of the encrypted PNG is XORed with the exact same 16-byte keystream block `KS`**. And every PNG file starts with a known 16-byte header (`89 50 4E 47 0D 0A 1A 0A 00 00 00 0D 49 48 44 52`):

```python
png_head = bytes.fromhex("89504e470d0a1a0a0000000d49484452")
keystream = bytes(c ^ p for c, p in zip(ct[:16], png_head))
plain_png = bytes(ct[i] ^ keystream[i % 16] for i in range(len(ct)))
open("bean_flag.png", "wb").write(plain_png)
```

One tiny broken counter bug collapses AES-128 into a 16-byte repeating XOR cipher!

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
