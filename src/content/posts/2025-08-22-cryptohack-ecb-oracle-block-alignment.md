---
title: "CryptoHack — AES ECB Oracle & Block Alignment"
description: "Understanding byte-at-a-time ECB block-alignment leakage when attacker-controlled prefixes sit before a secret in AES-ECB mode."
pubDate: "2025-08-22"
slug: "cryptohack-ecb-oracle-block-alignment"
category: "Crypto"
series: "cryptohack"
seriesOrder: 18
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "aes", "automation"]
officialUrl: "https://cryptohack.org/challenges/aes/"
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! ✨ **ECB Oracle** is the canonical proof of why **AES-ECB is unsafe even with a completely secret 256-bit key**.

![Suisei Sparkle](/assets/images/picoctf/suisei-3.gif)

## Why Block Alignment Leaks Secret Bytes
When a server encrypts `AES_ECB(user_prefix + secret_flag)`:
1. Send `15` padding bytes (`"A" * 15`) so the **16th byte of Block 0** is the **1st unknown byte of `secret_flag`**.
2. Query the oracle with `"A" * 15 + guess` across printable ASCII bytes — because ECB is deterministic and stateless, the exact byte whose Block 0 ciphertext matches reveals `flag[0]`!
3. Shorten the prefix to `14`, `13`, ... bytes and repeat across 16-byte blocks until the entire secret is recovered.

## Defensive Lesson
Never use **ECB mode** for variable-length or multi-block data — switch to **AES-GCM** or **ChaCha20-Poly1305** with a fresh random nonce per encryption.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
