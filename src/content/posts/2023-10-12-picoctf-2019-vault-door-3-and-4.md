---
title: "picoCTF (2019) — Vault Door 3 & 4"
description: "Reversing Java password validators in picoCTF Vault Door 3 and 4 by inverting array index permutations and decoding decimal/hex/octal byte literals."
pubDate: "2023-10-12"
slug: "picoctf-2019-vault-door-3-and-4"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 66
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "encoding", "ctf"]
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Vault Door 3 & 4** continue picoCTF's Java reversing track — moving from character-by-character checks into array permutations and mixed radix byte arrays.

![Suisei RE](/assets/images/re/sui.gif)

## Vault Door 3 — Inverting the Index Permutation
The Java code shuffles a 32-char buffer across four loop ranges (`0..7`, `8..15`, `16..31` even indices, and `16..31` odd indices) and compares against `"jU5t_a_sna_3lpm18g947_u_4_m9r54f"`. Inverting the exact index mapping in Python recovers the flag immediately:

```python
s = "jU5t_a_sna_3lpm18g947_u_4_m9r54f"
out = [""] * 32
for i in range(8):          out[i] = s[i]
for i in range(8, 16):      out[i] = s[23 - i]
for i in range(16, 32, 2):  out[i] = s[46 - i]
for i in range(31, 16, -2): out[i] = s[i]
print("picoCTF{" + "".join(out) + "}")
```

## Vault Door 4 — Mixed Radix Byte Array
`VaultDoor4.java` checks `password.getBytes()` against a `byte[]` mixing decimal (`106`), hex (`0x35`), octal (`0141`), and char (`'_'`) literals — simply convert every element to ASCII via `bytes([...]).decode()`.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
