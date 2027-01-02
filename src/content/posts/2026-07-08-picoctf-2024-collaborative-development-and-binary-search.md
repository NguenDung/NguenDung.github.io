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
readingTime: 6
---

# picoCTF 2024 — Collaborative Development & Binary Search

Checking out branches inside an unfamiliar `.zip` archive mutates your working tree, rewrites file mtimes, and can fire local `.git/hooks/` scripts before you read a single line of code. Yet Git stores every committed directory tree and file snapshot as immutable zlib-compressed objects inside `.git/objects/`—so you can inspect every branch, tag, and orphaned commit read-only without moving `HEAD` once. Pair that with a 10-guess SSH number oracle where one off-by-one interval bug burns your final attempt, and you have the two **picoCTF 2024** Linux challenges here: **Collaborative Development** and **Binary Search**.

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

Git's content-addressable database links four object types (`commit` → `tree` → `blob`, plus optional annotated `tag` objects), each keyed by its SHA-1 (or SHA-256) digest under `.git/objects/xx/yyyy...`. Named branches in `.git/refs/heads/*` (or consolidated inside `.git/packed-refs`) are just 40-character text pointers to commit hashes. When you run `git show <ref>:<path>`, Git resolves the branch pointer, walks the commit's root tree without touching your working directory or index, and decompresses only the target blob. On larger repositories where you want to inspect raw commit metadata or author emails too, `git cat-file -p <hash>` prints the raw uncompressed object directly:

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

When an engineer deletes a branch, amends a commit, or runs `git reset --hard`, the old commit object stays intact inside `.git/objects/`—it only loses its branch pointer in `refs/heads/` until `git gc` prunes unreachable objects (after 14–30 days by default). During incident response or tougher Git forensics, check four places beyond `git branch -a`:
- **Packed refs, tags, and stashes:** `git show-ref` dumps every branch, remote ref, and tag at once (including `.git/packed-refs`), while `git stash list` checks saved work-in-progress entries.
- **Reflogs:** `git reflog --all` exposes recent local `HEAD` and branch transitions that no longer appear in `git log --all`.
- **Unreachable blobs and commits:** `git fsck --unreachable --no-reflogs` lists dangling hashes you can dump with `git cat-file -p <hash>` without checking anything out.
- **Untrusted repository safety:** Inspect `.git/config` (`core.fsmonitor`, `core.hooksPath`, `diff.*.textconv`) and `.git/hooks/` before running mutating commands on third-party archives, or pass `git -c core.hooksPath=/dev/null` so an embedded `post-checkout` hook cannot execute on your machine.

---

## Part 2 — Binary Search: $O(\log_2 N)$ Bisection Over SSH

**Binary Search** drops you into an SSH guessing game. The remote script picks a secret integer in `[1, 1000]` and grants **10 guesses**, replying `"Higher! Try again."` or `"Lower! Try again."` after every turn.

Each comparison leaks 1 bit of information, halving the remaining search space `[low, high]`:

$$
\lceil \log_2(1000) \rceil = 10 \quad (\text{because } 2^{10} = 1024 \ge 1000)
$$

Maintain the closed interval `[low, high]` as a strict loop invariant: every number inside `[low, high]` remains a valid candidate, and every turn must strictly shrink the interval. Start at `mid = 500`. Notice the boundary error that ruins manual runs and rushed scripts alike: if the server replies `"Higher!"`, `mid` itself is already ruled out, so you **must** set `low = mid + 1` (never `low = mid`, which stalls forever on a 2-element range like `[999, 1000]` because `(999 + 1000) // 2 == 999`). Likewise, `"Lower!"` sets `high = mid - 1`. With `1000` candidates, `1000 -> 500 -> 250 -> 125 -> 62 -> 31 -> 15 -> 7 -> 3 -> 1` finishes within 10 turns in the worst case.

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

Passing `-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null` stops ephemeral CTF ports from hanging on `"Are you sure you want to continue connecting?"` or failing on rotated host keys. Why `pexpect` instead of raw `subprocess.PIPE`? Standard `stdin`/`stdout` pipes cause C/Python programs on the remote end to switch from line-buffered to 4–8 KB block-buffered output, which stalls interactive prompts before newline flushes; `pexpect` allocates a pseudo-terminal (`PTY`) so prompts flush immediately. Anchoring on `r"Enter your guess:"` before every `sendline()` also keeps the solver synchronized if SSH splits a banner across multiple TCP packets, while `low + (high - low) // 2` avoids integer addition overflow in fixed-width languages. Keep in mind that `timeout=10` guards against network stalls, and catching `pexpect.EOF` cleanly prints the last buffer if the server closes early after an incorrect final guess.

---

## Defensive & Engineering Takeaways

- **Rotate leaked secrets instead of committing a delete:** Any token pushed to a branch, tag, stash, or orphaned commit remains recoverable from `.git/objects/` until history is rewritten with `git filter-repo --invert-paths` **and** the credential itself is revoked. Block `.git/` directories in production web servers (`location ~ /\.git { deny all; return 404; }` in Nginx, verified afterward with `curl -i https://app.example/.git/HEAD`) and wire `gitleaks` into CI/pre-commit hooks.
- **Eliminate directional and timing oracles:** Returning ordered feedback (`higher`/`lower`, sorted search behavior, or early-exit string comparison latency) collapses an $O(N)$ brute-force search to $O(\log N)$—the exact math behind blind boolean SQL injection character extraction as well. Enforce per-session attempt limits, rate limiting, and constant-time checks (`hmac.compare_digest`) on sensitive comparisons.

Thanks for reading! — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
