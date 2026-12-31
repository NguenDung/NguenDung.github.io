---
title: "OverTheWire Bandit — Level 29 → 30"
description: "A step by step tutorial for OverTheWire Bandit Level 29 → 30."
pubDate: "2023-06-18"
slug: "overTheWire-Bandit-Level-29-to-30"
category: "Linux"
series: "bandit"
seriesOrder: 30
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "git", "networking", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit30.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit29** using the password you obtained from Level 28 → 29.

```bash
ssh bandit29@bandit.labs.overthewire.org -p 2220
# password: 4pT1t5DENaYuqnqvadYs1oE4QLCdjmJ7
```

> Why? Each Bandit level is a separate UNIX user. To solve 29 → 30, you must be the `bandit29` user.

## Task

![Task placeholder](/assets/images/bandit/level-29-to-30/task.jpg)

There is a **git repository** at
`ssh://bandit29-git@localhost:2220/home/bandit29-git/repo`
The password for `bandit29-git` is the **same** as for `bandit29`.
Clone the repo and find the password for **bandit30**.

## A little bit of Theory

In Level 28 → 29, the leak lived inside older commits on the default branch. Here, the history on `master` is clean—the secret is sitting on a **different branch**.

Under the hood, a Git branch is not a separate folder of source files. It is just a 41-byte text file inside `.git/refs/heads/` (or a line in `.git/packed-refs`) holding the 40-character SHA-1 hash of a single commit plus a newline. Moving between branches updates the `HEAD` pointer and swaps your working tree to match that commit's tree object.

When you run a standard `git clone` without `--single-branch`, Git does **not** just pull `master`:

```text
Remote repo (bandit29-git)              Local clone (/tmp/...)
--------------------------              ----------------------
refs/heads/master  ──┐                  .git/refs/remotes/origin/master
refs/heads/dev     ──┼─ git clone ───▶  .git/refs/remotes/origin/dev
(all commits/blobs)──┘                  .git/objects/ (EVERY branch's objects!)
```

Notice what that means: the moment `git clone` finishes, every commit, directory tree, and file blob from `dev` (and any other remote branch) is **already on your local disk** inside `.git/objects/`. You just do not see those files in your working directory yet because Git only checked out `HEAD` (`master`).

If you open `.git/config` after cloning, you will see the default fetch refspec `fetch = +refs/heads/*:refs/remotes/origin/*`. That wildcard (`*`) is why `git clone` mirrors every remote branch into `.git/refs/remotes/origin/` (or compresses them into `.git/packed-refs`). Meanwhile, `.git/HEAD` stores a symbolic reference (`ref: refs/heads/master`), which tells Git which tree to materialize in your working directory.

* `git branch -a` lists both your local branches (`refs/heads/*`) and remote-tracking branches (`refs/remotes/origin/*`).
* `git checkout <branch>` (or `git switch <branch>`) creates a matching local tracking branch and rewrites the working directory to match it.
* `git log --oneline --graph --all --decorate` renders the full commit DAG across every branch at once so you can see where `dev` diverged from `master`.

**Further reading:**

* <a href="https://git-scm.com/docs/git-branch" target="_blank" rel="noopener">`git branch` manual</a>
* <a href="https://git-scm.com/docs/git-checkout" target="_blank" rel="noopener">`git checkout` manual</a>
* <a href="https://git-scm.com/docs/git-switch" target="_blank" rel="noopener">`git switch` manual</a>

## Solution

1. **Clone the repository into a writable temp dir**

   `/home/bandit29` is not writable by `bandit29`, so allocate a private temporary directory under `/tmp` first.

   ```bash
   WORKDIR=$(mktemp -d)
   cd "$WORKDIR"
   git clone ssh://bandit29-git@localhost:2220/home/bandit29-git/repo "repo-$RANDOM"
   cd repo-*
   ```

   Why? `mktemp -d` creates an isolated directory with `0700` permissions so other users on the shared Bandit box cannot peek at your clone. When SSH prompts for `bandit29-git@localhost`'s password, enter your **bandit29** password (`4pT1t5DENaYuqnqvadYs1oE4QLCdjmJ7`).

   ![git clone placeholder](/assets/images/bandit/level-29-to-30/git-clone.jpg)

2. **List what’s in the repo (on master)**

   ```bash
   ls -la
   cat README.md
   ```

   On `master`, `README.md` typically tells you there are **"no passwords in production!"**—a broad hint that production (`master`) was scrubbed while another branch was not.

   ![repo contents placeholder](/assets/images/bandit/level-29-to-30/ls.jpg)

3. **Check what branches exist**

   Running plain `git branch` only shows `master`, because local `refs/heads/` only has the default checkout so far. Pass `-a` to include remote-tracking refs under `refs/remotes/origin/`:

   ```bash
   git branch -a
   ```

   You will see `remotes/origin/dev` (and sometimes other non-production branches like `remotes/origin/sploits-dev`).

   ![branches placeholder](/assets/images/bandit/level-29-to-30/branches.jpg)

4. **Switch to the `dev` branch**

   ```bash
   git checkout dev     # or: git switch dev
   ```

   Why? Even though you only see `remotes/origin/dev`, Git's DWIM ("Do What I Mean") behavior notices there is no local `dev` branch yet, sees an exact match on `origin`, creates `refs/heads/dev` pointing to the same commit, and updates your working tree.

   ![checkout placeholder](/assets/images/bandit/level-29-to-30/checkout.jpg)

5. **Read the README on `dev`**

   ```bash
   cat README.md
   ```

   Because `dev` points to a different commit and tree than `master`, `README.md` in your working directory now holds the version committed to development—along with the **bandit30** credentials.

   ![readme placeholder](/assets/images/bandit/level-29-to-30/readme.jpg)

### Shortcut: reading without checking out

If you are auditing a large repository or do not want to dirty your working tree by switching branches, you can read files directly from Git's object database using `<ref>:<path>` syntax:

```bash
git show-ref
git show origin/dev:README.md
```

`git show-ref` prints every branch and tag ref along with its commit hash, and `git show origin/dev:README.md` extracts the blob straight from `.git/objects/` to stdout without touching a single file on disk. You can also run `git log -p --all` to stream diffs across every branch at once, or `git ls-tree -r --name-only origin/dev` to list every tracked file on `origin/dev` before deciding what to inspect. That read-only workflow is especially handy during incident response when you want to search across dozens of branches (`git grep <pattern> $(git for-each-ref --format='%(refname)' refs/remotes/)`) without triggering checkout hooks or overwriting local scratch files.

## Password

> This is the password I got for **bandit30** (from the `dev` branch README):

```
qp30ex3VLz5MDG1n91YowTv4Q8l7CDZL
```

---

## Pitfalls & Troubleshooting

* **"Permission denied (publickey)" or connection refused** → Make sure you used `ssh://bandit29-git@localhost:2220/home/bandit29-git/repo` (with port `2220` and `bandit29-git`, not `bandit29`) and typed the **bandit29** password at the prompt.
* **`git branch` shows only `* master`** → Plain `git branch` hides remote-tracking branches. Use `git branch -a` or `git branch -r` (or `git show-ref`).
* **Landed in `detached HEAD`?** → If you ran `git checkout origin/dev` instead of `git checkout dev`, Git warns you about detached `HEAD`. That still works for reading `README.md`, or you can run `git switch dev` to create a proper local branch.
* **No `dev` branch visible?** → Run `git fetch --all` and re-run `git branch -a`.
* **Stuck on another branch** → `git switch -` jumps back to whichever branch you were on previously, and `git status` confirms where `HEAD` currently points.

---

## Why this matters in production

Teams often put strict branch protection and secret-scanning checks on `main` or `master`, while treating `dev`, `staging`, or short-lived `feature/*` branches as scratchpads. Hardcoded API keys, test database URIs, or `.env` files committed on a feature branch stay reachable to **anyone** with read/clone access to the repository—even if those secrets are never merged into `main`.

To prevent this in real repositories:

1. Enforce server-side push protection (such as GitHub Secret Scanning push protection or `pre-receive` hooks running `gitleaks`) across **all** branches, not just `main`.
2. Delete stale feature/dev branches once merged, and run `git gc --prune=now` on bare servers if unreferenced objects remain.
3. Treat any secret that ever touched a remote ref as compromised: **rotate the credential immediately**, because cloning mirrors the object database to every developer machine and CI runner.

---

**Congrats 🎉** You explored **git branches** and dug the secret out of the **dev** branch. On to **bandit30**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
