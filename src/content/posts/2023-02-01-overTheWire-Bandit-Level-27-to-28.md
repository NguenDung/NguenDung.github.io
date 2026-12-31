---
title: "OverTheWire Bandit — Level 27 → 28"
description: "A step by step tutorial for OverTheWire Bandit Level 27 → 28."
pubDate: "2023-06-11"
slug: "overTheWire-Bandit-Level-27-to-28"
category: "Linux"
series: "bandit"
seriesOrder: 28
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "git", "networking", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit28.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit27** using the password you obtained from Level 26 → 27.

```bash
ssh bandit27@bandit.labs.overthewire.org -p 2220
# password: upsNCc7vzaRDx6oZC6GiR6ERwe1MowGB
```

> Why? Each Bandit level is a separate UNIX user. To solve 27 → 28, you must be the `bandit27` user.

## Task

![Task placeholder](/assets/images/bandit/level-27-to-28/task.jpg)

There is a **git repository** at `ssh://bandit27-git@localhost/home/bandit27-git/repo` via port `2220` (served over SSH).
Your task: clone it, explore the history, and recover the password for **bandit28**.

## A little bit of Theory: Why Git Never Forgets

Developers treat Git like a folder with an "undo" button, when under the hood it’s actually an **append-only, content-addressable object database** inside `.git/objects/`. Every time you make a commit, Git stores three kinds of immutable objects, each addressed by its cryptographic hash:

* **Blob:** The exact raw bytes of a file at a point in time.
* **Tree:** A directory listing mapping filenames to blob hashes (and sub-tree hashes).
* **Commit:** A snapshot wrapper holding the author, commit message, root tree hash, and pointer(s) to parent commit(s).

Because every commit points backward to its parent, creating a new commit that edits or deletes a password only writes a *brand-new* blob and tree. The old commit, old tree, and old blob remain completely intact in the DAG (Directed Acyclic Graph) inside `.git/objects/`:

```text
  [Commit A: initial] ──► [Tree A] ──► [Blob: README with password]
          ▲
          │ parent
  [Commit B: current HEAD] ──► [Tree B] ──► [Blob: README without password]
```

When you run `git clone ssh://bandit27-git@localhost:2220/home/bandit27-git/repo`, SSH launches `git-upload-pack` on the server, bundles that entire reachable commit graph into a packfile, and downloads every historical blob straight onto your disk. Even if `HEAD` looks spotless, `git log` and `git show` can walk straight back to Commit A.

Also note a practical Bandit quirk: `/home/bandit27` is owned by `root` (or non-writable to you), so running `git clone` directly inside `~` fails with `Permission denied`. Creating a temporary directory under `/tmp` with `mktemp -d` sidesteps that cleanly.

**Further reading:**

* <a href="https://git-scm.com/docs/git-log" target="_blank" rel="noopener">`git log` manual</a>
* <a href="https://git-scm.com/docs/git-show" target="_blank" rel="noopener">`git show` manual</a>

## Step-by-step Solution

1. **Clone the repository to a writable temp folder**

   ```bash
   WORKDIR=$(mktemp -d)
   cd "$WORKDIR"
   git clone ssh://bandit27-git@localhost:2220/home/bandit27-git/repo "repo-$RANDOM"
   cd repo-*
   ```

   *Why?* `mktemp -d` creates a unique, private directory inside `/tmp` (usually mode `0700`, so other users on the Bandit box can’t snoop on your clone). Notice the `ssh://` URI syntax: unlike `scp`-style `user@host:path`, `ssh://` lets us specify the non-standard SSH port `:2220` cleanly before the absolute repository path `/home/bandit27-git/repo`. When prompted for `bandit27-git`’s password, enter the **bandit27 password** (`upsNCc7vzaRDx6oZC6GiR6ERwe1MowGB`).

   ![git clone placeholder](/assets/images/bandit/level-27-to-28/git-clone.jpg)

2. **List the history**

   ```bash
   git log --oneline --decorate --graph
   ```

   *Why?* `--oneline` condenses each commit to its short hash and subject line, `--decorate` labels branch tips like `HEAD -> master`, and `--graph` draws ASCII branch lines if there are merges. Look at the files in the working tree first (`ls -la && cat README`)—when `HEAD` doesn’t have the secret (or says something cheeky), this history view immediately points you to earlier commits.

   ![git log placeholder](/assets/images/bandit/level-27-to-28/git-log.jpg)

3. **Show the commit content**

   ```bash
   git show <commit-id>
   ```

   *Why?* `git show <hash>` diffs that commit’s tree against its parent’s tree (or prints the whole added file for the initial root commit). Walk down the hashes from `git log`—the password is typically sitting right there in the initial commit or an early revision.

   ![git show placeholder](/assets/images/bandit/level-27-to-28/git-show.jpg)

4. **Extract the password**

   Copy the password string you find in the relevant commit, then verify it by logging into `bandit28`.

### Faster Alternatives for Bigger Repos

In a tiny wargame repo with 2–4 commits, running `git show` on each hash takes five seconds. On a real-world repo with 5,000 commits, manual inspection doesn’t scale—here are three commands worth memorizing:

* **`git log -p`** — prints the full patch/diff of every commit in chronological reverse order in one pager (`less`).
* **`git log -S "password" -p`** — ("pickaxe search") only shows commits where the literal string `"password"` was added or removed.
* **`git grep "bandit28" $(git rev-list --all)`** — searches file contents across *every* commit across *all* branches at once.

You can even skip `git show` and inspect the raw object database directly with `git cat-file -p <commit-hash>` to see the `tree` and `parent` pointers, then walk down into the tree’s blob hashes—a handy reminder that nothing in a standard clone is hidden from someone with read access. Note too that `--depth 1` (shallow clone) on a real engagement only fetches `HEAD`, so when hunting for historical secrets you always want a full clone.

---

## Password

> The password revealed in the commit on my run:

```
Yz9IpL0sBcCeuG7m9uQFt8ZNpS4HZRcN
```

---

**Troubleshooting**

* **Permission denied (publickey,password) or wrong port?** → Double-check the URL uses `ssh://bandit27-git@localhost:2220/home/bandit27-git/repo` (port `2220`, *not* default port `22`), and enter your **bandit27** password when prompted.
* **Host key verification failed / prompt?** → Accept the `localhost:2220` fingerprint with `yes` on the first clone.
* **`fatal: could not create work tree dir 'repo': Permission denied`** → You tried to clone inside `/home/bandit27` instead of `/tmp`. Use `mktemp -d` first.
* **“not a git repository”** → Make sure you `cd` into the cloned `repo-*` directory before running `git log` or `git show`.
* **No secret in `HEAD`?** → That’s expected—check older commit hashes from `git log` with `git show <hash>`.

---

## Why this matters in production

Deleting an API key or DB password in a follow-up commit and pushing it to GitHub/GitLab does **zero** security work—it just adds one more commit on top of the leak. Anyone with read access (or any bot scraping public GitHub events) can clone the repo and read the earlier blob from `.git/objects/` in milliseconds.

If a secret ever touches a Git commit:

1. **Rotate and revoke the credential first.** Treat any pushed secret as permanently compromised, even in a private repo.
2. **Rewrite history properly** if you must scrub it (`git filter-repo`, *not* a regular commit), then force-push and prune caches/tags/PR refs.
3. **Prevent it upstream** with pre-commit hooks (`gitleaks`, `detect-secrets`) and server-side push protection so secrets are rejected before the blob ever lands on the remote.

---

**Congrats 🎉** You used **git history forensics** to recover a removed secret. On to **bandit28**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
