---
title: "CryptoHack — Lemur XOR (Visual Key Reuse)"
description: "CryptoHack visual crypto walkthrough: combining two RGB PNG images encrypted with the same key via pixel-wise XOR using Pillow & NumPy."
pubDate: "2025-08-21"
slug: "cryptohack-lemur-xor-image-overlay"
category: "Crypto"
series: "cryptohack"
seriesOrder: 6
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "xor", "forensics"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — Lemur XOR (Visual Key Reuse)

Halloo **SuiiKawaii** dessu!! One of the most visually iconic crypto demos ever: **Lemur XOR** shows why reusing a key across two images reveals the secret right before your eyes!

![Suisei](/assets/images/picoctf/suisei-4.gif)

## Task

You receive `lemur.png` (`L ⊕ K`) and `flag.png` (`F ⊕ K`), both encrypted with the exact same pixel key `K`.

---

## A little bit of Theory

- Computing `(L ⊕ K) ⊕ (F ⊕ K)` cancels `K` completely, leaving `L ⊕ F` — enough visual contrast to read the flag directly!

---

## Solution

```python
import numpy as np
from PIL import Image

img1 = np.array(Image.open("lemur.png"))
img2 = np.array(Image.open("flag.png"))

Image.fromarray(np.bitwise_xor(img1, img2)).save("recovered.png")
print("Saved recovered.png!")
```

---

## Troubleshooting & Defense

- This is the exact visual analogue of the "two-time pad" mistake — never reuse a keystream!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
