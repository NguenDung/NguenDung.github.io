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
readingTime: 5
---

# picoCTF 2024 — Collaborative Development & Binary Search

Running `git checkout` on an unfamiliar repository archive alters your working tree, overwrites timestamps, and can trigger repository hooks if local config isn't clean. Yet Git's content-addressable store already holds every committed file snapshot compressed inside `.git/objects/`—so you can read every branch, tag, and orphaned commit without moving `HEAD` once. Pair that with a 10-guess SSH number oracle where a single off-by-one boundary wastes your final turn, and you have the two **picoCTF 2024** Linux challenges covered here: **Collaborative Development** and **Binary Search**.

![Suisei](/assets/images/aboutme/suisei.gif)

---

## Part 1 — Collaborative Development: Read-Only Git Forensics

Unzipping `challenge.zip` produces a `drop-in/` repository with one starter script `flag.py` on `main`. Because three teammates committed their pieces independently, those changes live on separate feature branches rather than `main`.

Before modifying anything, map every ref and commit in the repository DAG read-only:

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

The DAG tells the whole story in four lines:

```text
               +--> 7a02c11 (feature/part-1)
               |
  1f8b904 -----+--> 4d18e0f (feature/part-2)
  (main/HEAD)  |
               +--> 9c41a2b (feature/part-3)
```

Every commit in Git points to a tree object, which points to zlib-compressed blob objects keyed by their SHA-1 (or SHA-256) digest. Instead of switching branches three times, read each branch's `flag.py` blob directly out of `.git/objects/` via `git show <ref>:<path>`:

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

Stitching the three feature branches together gives `picoCTF{t3@mw0rk_m@k3s_th3_dr3@m_w0rk_798f9981}`.

### Hunting Beyond Named Branches

When an engineer deletes a branch or runs `git reset --hard`, the old commit object is not immediately deleted from `.git/objects/`—it simply loses a pointer in `refs/heads/` until `git gc` prunes unreferenced objects (by default after 14–30 days). During real incident response or harder Git forensics, check four extra places:
- **Tags and stashes:** `git tag -l` and `git stash list`
- **Reflogs:** `git reflog --all` tracks recent local `HEAD` and branch movements.
- **Unreachable blobs/commits:** `git fsck --unreachable --no-reflogs` lists orphaned hashes you can inspect with `git cat-file -p <hash>`.
- **Hook safety on untrusted repos:** Inspect `.git/config` (`core.hooksPath`, `fsmonitor`) and `.git/hooks/` before running mutating commands on archives downloaded from third parties.

---

## Part 2 — Binary Search: $O(\log_2 N)$ Bisection Over SSH

**Binary Search** drops you into an SSH guessing game. The remote script picks a secret integer in `[1, 1000]` and grants **10 guesses**, replying `"Higher! Try again."` or `"Lower! Try again."` after every turn.

Each comparison leaks 1 bit of information, halving the remaining search space `[low, high]`:

$$
\lceil \log_2(1000) \rceil = 10 \quad (\text{because } 2^{10} = 1024 \ge 1000)
$$

Start at `mid = 500`. Notice the subtle boundary rule that trips up manual runs and rushed scripts alike: if the server says `"Higher!"`, `mid` itself is already ruled out, so you **must** set `low = mid + 1` (never `low = mid`, which can stall on a 2-element interval like `[999, 1000]` because `(999 + 1000) // 2 == 999` repeats forever). Likewise, `"Lower!"` sets `high = mid - 1`.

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

### Automating the SSH Oracle with `pexpect`

Doing 10 mental divisions works once, yet automating interactive protocols pays off immediately when a challenge scales to `[1, 1_000_000]` or imposes a tight socket timeout. Using `pexpect`, the solver stays concise and handles SSH prompts cleanly:

```python
import pexpect

cmd = (
    "ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null "
    "-p 54321 ctf-player@atlas.picoctf.net"
)
child = pexpect.spawn(cmd, encoding="utf-8", timeout=10)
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

Passing `-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null` prevents ephemeral CTF host ports from hanging on `"Are you sure you want to continue connecting?"` or failing on reused `known_hosts` keys, while `low + (high - low) // 2` avoids midpoint overflow in fixed-width integer languages.

---

## Defensive & Engineering Takeaways

- **Rotate leaked credentials, don't just commit a deletion:** Any secret pushed to a branch, tag, or orphaned commit remains recoverable from `.git/objects/` until history is scrubbed with `git filter-repo` **and** the key itself is revoked. Also ensure production web servers block `.git/` paths (`location ~ /\.git { deny all; }` in Nginx) and run `gitleaks` in pre-commit/CI pipelines.
- **Eliminate comparison and timing oracles:** Returning directional feedback (`higher`/`lower`, sorted-order hints, or byte-by-byte string-comparison timing) collapses an $O(N)$ search space to $O(\log N)$. Enforce strict per-session attempt caps, lockout/rate limits, and constant-time comparisons (`hmac.compare_digest`) for sensitive checks.

Thanks for reading! — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
