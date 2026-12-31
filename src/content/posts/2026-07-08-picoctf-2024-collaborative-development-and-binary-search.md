---
title: "picoCTF 2024 — Collaborative Development & Binary Search"
description: "Walkthrough for picoCTF 2024 Collaborative Development (Git multi-branch forensics) and Binary Search (O(log N) interactive bisection over SSH)."
pubDate: "2026-11-07"
slug: "picoctf-2024-collaborative-development-and-binary-search"
category: "Linux"
series: "picoctf"
seriesOrder: 29
difficulty: "Beginner"
tags: ["picoctf", "linux", "git", "ssh", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

# picoCTF 2024 — Collaborative Development & Binary Search

Halloo **SuiiKawaii** here! 👋✨ Two crisp **picoCTF 2024** Linux challenges—**Collaborative Development** and **Binary Search**—pair everyday developer workflows with classic CTF problem solving. One tests how well you navigate a multi-branch Git DAG without clobbering your working tree; the other tests whether you can turn a strict 10-guess interactive SSH oracle into a guaranteed win!

![Suisei](/assets/images/picoctf/suisei-1.gif)

---

## Part 1 — Collaborative Development: Multi-Branch Git Forensics

### Challenge Context

Extracting `challenge.zip` drops a Git repository (`drop-in/`) containing a single starter script `flag.py` on `main`. The prompt explains that three teammates each worked on a separate part of the flag in parallel—meaning those commits live on unmerged feature branches inside `.git/objects`.

### Mapping the Commit Graph Read-Only

Before checking out anything (which alters your working directory and, on untrusted repos, could even trigger Git hooks if misconfigured), inspect all branches, tags, and commit history read-only:

```bash
$ unzip -q challenge.zip && cd drop-in
$ git branch -a
* main
  feature/part-1
  feature/part-2
  feature/part-3
$ git log --all --graph --oneline --decorate
* 9c41a2b (feature/part-3) add final part
| * 4d18e0f (feature/part-2) add middle part
|/
| * 7a02c11 (feature/part-1) add first part
|/
* 1f8b904 (HEAD -> main) init flag.py
```

Look how cleanly `--graph --all` exposes the divergence: all three feature branches split directly from `1f8b904` on `main`. Instead of running `git checkout` three times, use `git show <ref>:<path>` to read each branch's snapshot straight out of the object database:

```bash
$ for b in $(git for-each-ref --format="%(refname:short)" refs/heads/ | sort); do
    echo "=== $b ==="
    git show "$b:flag.py"
  done
=== feature/part-1 ===
print("picoCTF{t3@mw0rk_", end="")
=== feature/part-2 ===
print("m@k3s_th3_dr3@m_", end="")
=== feature/part-3 ===
print("w0rk_798f9981}")
=== main ===
print("Printing the flag...")
```

Stitching parts 1, 2, and 3 in order yields `picoCTF{t3@mw0rk_m@k3s_th3_dr3@m_w0rk_798f9981}`.

### What If a Commit Isn't on a Named Branch?

In real-world repository leaks and tougher Git CTFs, sensitive data often hides outside `refs/heads/`:
- **Tags & stashes:** `git tag -l` and `git stash list`
- **Reflog & dangling commits:** `git reflog --all` or `git fsck --unreachable --no-reflogs` finds orphaned commits created before a `git reset --hard` or force-push.

---

## Part 2 — Binary Search: $O(\log_2 N)$ Bisection Over SSH

### Challenge Context

In **Binary Search**, you connect over SSH to an interactive guessing game. The server picks a secret integer in `[1, 1000]` and gives you **at most 10 guesses**, responding with `"Higher! Try again."` or `"Lower! Try again."` after each attempt.

### Why 10 Guesses Always Suffices

Linear guessing (`1, 2, 3, ...`) fails immediately, while random guessing wastes entropy. Binary search splits the candidate interval `[low, high]` in half on every probe:

$$
\lceil \log_2(1000) \rceil = 10 \quad (\text{since } 2^{10} = 1024 \ge 1000)
$$

Start at `mid = (1 + 1000) // 2 = 500`. After `"Higher"`, update `low = mid + 1` (never `low = mid`, or you risk repeating `mid` on a 2-element boundary and burning your 10th turn); after `"Lower"`, update `high = mid - 1`.

```text
$ ssh -p 54321 ctf-player@atlas.picoctf.net
Welcome to the Binary Search Game!
I'm thinking of a number between 1 and 1000.
Enter your guess: 500
Higher! Try again.
Enter your guess: 750
Lower! Try again.
Enter your guess: 625
Higher! Try again.
Enter your guess: 687
Lower! Try again.
Enter your guess: 656
Congratulations! You guessed the right number!
Here's your flag: picoCTF{g00d_gu355_f3738b91}
```

### Automating the SSH Oracle in Python

Manual arithmetic works fine for 10 rounds, yet automating interactive protocols with Python prevents fat-fingered boundaries when a challenge scales to `[1, 1_000_000]` or adds a tight socket timeout. Using `pexpect` (or `pwntools`), the solver stays under 25 lines:

```python
import pexpect

child = pexpect.spawn("ssh -p 54321 ctf-player@atlas.picoctf.net", encoding="utf-8", timeout=10)
low, high = 1, 1000

for turn in range(1, 11):
    child.expect(r"Enter your guess:")
    mid = low + (high - low) // 2
    child.sendline(str(mid))
    idx = child.expect([r"Higher!", r"Lower!", r"picoCTF\{[^}]+\}"])
    if idx == 0:
        low = mid + 1
    elif idx == 1:
        high = mid - 1
    else:
        print(f"[+] Solved in {turn} turns: {child.after}")
        break
```

---

## Defensive & Engineering Takeaways

- **Never "delete" secrets with a follow-up commit:** Any API key or token committed to a branch, tag, or orphaned ref stays intact inside `.git/objects` until history is rewritten (e.g., `git filter-repo`) **and** the secret itself is rotated.
- **Oracles leak information logarithmically:** Anytime an endpoint leaks comparison feedback (`higher`/`lower`, timing differences, or sorted-order errors), an attacker needs only $O(\log N)$ requests rather than $O(N)$ brute force.

Thanks for reading! — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
