---
title: "OverTheWire Bandit — Level 30 → 31"
description: "A step by step tutorial for OverTheWire Bandit Level 30 → 31."
pubDate: "2023-06-21"
slug: "overTheWire-Bandit-Level-30-to-31"
category: "Linux"
series: "bandit"
seriesOrder: 31
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "git", "networking", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit31.html"
comments: true
readingTime: 2
---

## Login

Log in as **bandit30** using the password you obtained from Level 29 → 30.

```bash
ssh bandit30@bandit.labs.overthewire.org -p 2220
# password: qp30ex3VLz5MDG1n91YowTv4Q8l7CDZL
```

> Why? Each Bandit level is a separate UNIX user. To solve 30 → 31, you must be the `bandit30` user.

## Task

![Task placeholder](/assets/images/bandit/level-30-to-31/task.jpg)

There is a **git repository** at
`ssh://bandit30-git@localhost:2220/home/bandit30-git/repo`
The password for `bandit30-git` is the **same** as for `bandit30`.
Clone the repo and find the password for **bandit31**.

## A little bit of Theory

* Git doesn’t only track commits/branches; it also has **tags** (often used for releases).
* **Annotated tags** store a message (and metadata). Bandit hides secrets **inside the tag message**.
* Commands you’ll need:

  * `git tag -l` — list tags
  * `git show <tag>` — display what a tag points to (and the message)
  * (alt) `git cat-file -p <tag>` — print raw tag object

**Further reading:**

* <a href="https://git-scm.com/docs/git-tag" target="_blank" rel="noopener">`git tag` manual</a> 
* <a href="https://git-scm.com/docs/git-cat-file" target="_blank" rel="noopener">`git cat-file` manual</a>

## Solution

1. **Clone the repository into a writable temp dir**

   ```bash
   WORKDIR=$(mktemp -d)
   cd "$WORKDIR"
   git clone ssh://bandit30-git@localhost:2220/home/bandit30-git/repo "repo-$RANDOM"
   cd repo-*
   ```

   *Why?* `/tmp` is writable. When prompted for `bandit30-git@localhost`’s password, use your **bandit30** password.

   ![git clone placeholder](/assets/images/bandit/level-30-to-31/git-clone.jpg)

2. **Quick look at the repo**

   ```bash
   ls -la
   cat README.md
   ```

   *Why?* Often the working tree looks clean; the hint is that the secret isn’t in files but elsewhere (tags).

   ![ls placeholder](/assets/images/bandit/level-30-to-31/ls.jpg)

3. **List tags**

   ```bash
   git tag -l
   ```

   You should see something like:

   ```
   secret
   ```

   *Why?* Tags are another place to stash data; here the tag name is a dead giveaway.


4. **Show the tag’s contents**

   ```bash
   git show secret
   # alt: git cat-file -p secret
   ```

   The annotated tag message prints the **password for bandit31**.

   *Why?* `git show` renders the tag message; Bandit places the password right there.

   ![git show placeholder](/assets/images/bandit/level-30-to-31/git-show.jpg)

## Password

> This is the password revealed by the tag in my run (use the one your terminal prints):

```
fb5S2xb7bRyFmAvQYQGEqsbhVyJqhnDy
```

---

**Troubleshooting**

* **“unknown revision or path not in the working tree”** → Make sure you’re inside the cloned repo folder (`cd repo-*`) and that the tag exists (`git tag -l`).
* **Tag name differs** → List with `git tag -n` and show the one you see, or run `git show refs/tags/<name>`.
* **Auth issues cloning** → Use the exact URL and port: `ssh://bandit30-git@localhost:2220/...` and enter your **bandit30** password when prompted.

---

**Congrats 🎉** You used **git tags** to uncover a hidden secret. On to **bandit31**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
