---
title: "CTF Field Lab — Complete Git Forensics & Secret Recovery Guide"
description: "Comprehensive Git forensics reference covering commits, branches, tags, stashes, reflogs, and dangling blob objects inside .git/objects."
pubDate: "2026-06-05"
slug: "ctf-lab-git-repository-forensics"
category: "Linux"
series: "ctf-labs"
seriesOrder: 13
difficulty: "Intermediate"
tags: ["ctf-labs", "linux", "git", "forensics", "recon"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

# CTF Field Lab — Complete Git Forensics & Secret Recovery Guide

Halloo **SuiiKawaii** dessu!! Beyond `git log -p`! Here is my complete **Git Forensics checklist** for uncovering secrets hidden in branches, tags, stashes, and dangling objects.

![Suisei](/assets/images/picoctf/suisei-6.gif)

## Task

Audit every hidden corner of a `.git/` directory during a CTF or internal security review.

---

## A little bit of Theory

- Git doesn't delete old blobs immediately — deleted branches, popped stashes, and amended commits leave **dangling objects** inside `.git/objects/` until `git gc` runs.
- `git fsck --full --no-reflogs --unreachable` exposes every unreferenced commit and blob!

---

## Solution

```bash
# 1. All branches, tags, and full commit diffs
git log --all --graph --oneline --decorate
git tag -l
git stash list

# 2. Search across EVERY commit in history for a regex (-G / -S)
git log --all -G "picoCTF|FLAG|SECRET" -p

# 3. Inspect unreachable / dangling objects
git fsck --full --unreachable
# Then inspect any discovered SHA with: git cat-file -p <sha>
```

---

## Troubleshooting & Defense

- Never expose `.git/` publicly on a web server — block `location ~ /\.git { deny all; }` in Nginx/Apache configs!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
