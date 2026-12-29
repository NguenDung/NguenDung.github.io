---
title: "picoCTF 2024 — Time Machine & Commitment Issues"
description: "Git repository forensics walkthrough for picoCTF 2024 Time Machine and Commitment Issues: inspecting commit messages, diffs, and deleted secrets with git log -p."
pubDate: "2026-01-03"
slug: "picoctf-2024-git-time-machine-and-commitment-issues"
category: "Linux"
series: "picoctf"
seriesOrder: 17
difficulty: "Beginner"
tags: ["picoctf", "linux", "git", "forensics", "recon"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2024 — Time Machine & Commitment Issues

Halloo **SuiiKawaii** dessu!! Two super realistic **picoCTF 2024** Git forensics challenges in one note: **Time Machine** and **Commitment Issues** — proving why deleting a secret in a newer commit does **not** erase it from Git history!!

![Suisei Git](/assets/images/bandit/suipad.gif)

## Task

1. **Time Machine:**
   > *"What was I last working on? I remember writing a note to help me remember..."*
2. **Commitment Issues:**
   > *"I accidentally wrote the flag down. Good thing I deleted it!"*

Both challenges give you a `challenge.zip` containing a local Git repository (`drop-in/`) with a `.git/` folder intact.

---

## A little bit of Theory

Git stores an **immutable snapshot history** of every commit inside `.git/objects/`.
- Even if a developer edits `message.txt` to replace a password with `"TOP SECRET"` and makes a second commit, the previous commit remains completely readable via **`git log -p`** (show full patches/diffs across commits) or **`git show <hash>`**.
- In real-world red teaming & AppSec audits, leaked `.git/` folders and accidental secret commits are one of the highest-signal findings you can discover!

---

## Solution

### Part A — Solving Time Machine (`git log`)

Unzip and inspect the commit log:

```bash
unzip challenge.zip
cd drop-in
git log --oneline
```

Right inside the commit message sits the flag (`This is what I was working on, but I'd need to look at my commit history to know why... picoCTF{...}`)!

---

### Part B — Solving Commitment Issues (`git log -p`)

Unzip and inspect the file currently on `HEAD`:

```bash
unzip challenge.zip
cd drop-in
cat message.txt
# TOP SECRET
```

Now inspect the **full patch history** across all commits:

```bash
git log -p
```

The diff immediately shows the earlier commit where the flag was originally written into `message.txt` before being overwritten by `TOP SECRET`:

```diff
-picoCTF{s@n1t1z3_y0ur_g1t_...}
+TOP SECRET
```

You can also inspect all branches/tags/reflogs in harder Git CTFs with:

```bash
git log --all --stat -p
```

---

## Troubleshooting & Defense

- **Want to inspect an older snapshot directly?** Grab the commit hash from `git log --oneline` and run `git show <hash>:message.txt` without even changing your working tree.
- **How to handle accidental secret leaks in real repos:**
  1. **Immediately rotate/revoke the leaked credential** (assume any pushed secret is already compromised).
  2. Rewrite history with `git filter-repo` if necessary, and enable secret scanning / pre-commit hooks (`gitleaks`, `trufflehog`) so keys never enter Git history in the first place.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
