---
title: "picoCTF 2024 — Collaborative Development & Binary Search"
description: "Walkthrough for picoCTF 2024 Collaborative Development (Git multi-branch forensics) and Binary Search (O(log N) interactive bisection over SSH)."
pubDate: "2026-12-16"
slug: "picoctf-2024-collaborative-development-and-binary-search"
category: "Linux"
series: "picoctf"
seriesOrder: 64
difficulty: "Beginner"
tags: ["picoctf", "linux", "git", "ssh", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2024 — Collaborative Development & Binary Search

Halloo **SuiiKawaii** dessu!! Finishing our 64-challenge picoCTF collection with two crisp 2024 favorites: **Collaborative Development** (Git branches) and **Binary Search**!

![Suisei](/assets/images/picoctf/suisei-1.gif)

## Task

1. **Collaborative Development:** Three teammates committed separate flag parts onto 3 different Git branches.
2. **Binary Search:** Guess a secret number in `[1, 1000]` in at most 10 tries over SSH.

---

## A little bit of Theory

- `git branch -a` lists every branch; `git show <branch>:flag.py` inspects a file on another branch cleanly without switching branches.
- Binary search halves the interval each guess: `ceil(log2(1000)) = 10` guesses guarantees a 100% win every single time!

---

## Solution

```bash
# 1. Collaborative Development — inspect all branches at once!
unzip -q challenge.zip && cd drop-in
for b in $(git for-each-ref --format="%(refname:short)" refs/heads/); do
  echo "=== $b ==="
  git show "$b:flag.py"
done
```

For **Binary Search**, always pick `mid = (low + high) // 2` (`500`, then `250` or `750`, etc.) to narrow `[1, 1000]` to 1 exact number in ≤ 10 turns!

---

## Troubleshooting & Defense

- `git log --all --graph --oneline` is the quickest way to visualize multi-branch repositories in any Git CTF!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
