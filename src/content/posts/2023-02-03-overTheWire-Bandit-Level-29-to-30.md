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
readingTime: 2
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

* Git projects can use **branches**. Production code typically lives on **`master`**, while work-in-progress lives on branches like **`dev`**.
* Use `git branch -a` to list local and **remote** branches.
* Switch with `git checkout <branch>` (or `git switch <branch>`).
* Secrets are often left in non-master branches (e.g., `dev`).

**Further reading:**

* <a href="https://git-scm.com/docs/git-branch" target="_blank" rel="noopener">`git branch` manual</a> 
* <a href="https://git-scm.com/docs/git-checkout" target="_blank" rel="noopener">`git checkout` manual</a>  
* <a href="https://git-scm.com/docs/git-switch" target="_blank" rel="noopener">`git switch` manual</a>

## Solution

1. **Clone the repository into a writable temp dir**

   ```bash
   WORKDIR=$(mktemp -d)
   cd "$WORKDIR"
   git clone ssh://bandit29-git@localhost:2220/home/bandit29-git/repo "repo-$RANDOM"
   cd repo-*
   ```

   Why? `/tmp` is writable. When prompted for `bandit29-git@localhost`’s password, use your **bandit29** password.

   ![git clone placeholder](/assets/images/bandit/level-29-to-30/git-clone.jpg)

2. **List what’s in the repo (on master)**

   ```bash
   ls -la
   cat README.md
   ```

   Why? A quick peek shows the hint: the master README usually says something like **“no passwords in production!”**, nudging us toward another branch.

   ![repo contents placeholder](/assets/images/bandit/level-29-to-30/ls.jpg)

3. **Check what branches exist**

   ```bash
   git branch -a
   ```

   Why? We expect additional remote branches (e.g., `origin/dev`, maybe `origin/sploits-dev`) that may contain the secret.

   ![branches placeholder](/assets/images/bandit/level-29-to-30/branches.jpg)

4. **Switch to the `dev` branch**

   ```bash
   git checkout dev     # or: git switch dev
   ```

   Why? The README on `master` said “no passwords in production,” hinting the **dev** branch holds it.

   ![checkout placeholder](/assets/images/bandit/level-29-to-30/checkout.jpg)

5. **Read the README on `dev`**

   ```bash
   cat README.md
   ```

   Why? The credentials for the next level are stored right in the development branch’s README.

   ![readme placeholder](/assets/images/bandit/level-29-to-30/readme.jpg)

## Password

> This is the password I got for **bandit30** (from the `dev` branch README):

```
qp30ex3VLz5MDG1n91YowTv4Q8l7CDZL
```

---

**Troubleshooting**

* **“Permission denied (publickey)”** → Make sure you used `ssh://bandit29-git@localhost:2220/...` and typed the **bandit29** password at the prompt.
* **No dev branch?** → Run `git fetch --all` then `git branch -a` again.
* **Detached HEAD or mistakes** → `git switch -` jumps back to the previous branch; `git status` shows where you are.

---

**Congrats 🎉** You explored **git branches** and dug the secret out of the **dev** branch. On to **bandit30**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
