---
title: "picoCTF (2021) — Shop (Signed Integer Logic Bug)"
description: "Analyzing a classic signed integer validation bug in a Go binary where negative purchase quantities increase the buyer's coin balance."
pubDate: "2024-01-29"
slug: "picoctf-2021-shop-and-stonks"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 68
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "pwn", "elf-internals", "ghidra"]
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Shop** gives us a compiled Go CLI storefront where the flag item costs `100` coins, yet our wallet starts with only `40` coins.

![Suisei Cheer](/assets/images/picoctf/suisei-4.gif)

## Root Cause Analysis
Inspecting the purchase routine in Ghidra shows the wallet check verifies `wallet >= price * quantity` **without verifying `quantity > 0`**. Because `quantity` is a signed integer:
- Entering a negative quantity like `-5` makes `price * quantity` negative.
- Subtracting a negative cost (`wallet -= price * quantity`) **adds coins** to the balance!
- With `>= 100` coins in the wallet, buying the flag prints an array of ASCII decimal values that decode directly in Python:
  ```python
  print("".join(chr(x) for x in flag_bytes))
  ```

## Developer Fix
Always enforce explicit lower & upper bounds (`if qty <= 0 || qty > maxQty { return err }`) and use unsigned or checked arithmetic for monetary quantities!

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
