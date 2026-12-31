---
title: "Hack The Box — Vaccine: PostgreSQL Injection & Restricted `sudo` Editors"
description: "Examining PostgreSQL `COPY TO PROGRAM` risk when web apps connect as superuser, plus why granting `sudo vi` equals full root access."
pubDate: "2025-05-16"
slug: "htb-starting-point-vaccine-sqli-and-sudo-vi"
category: "Web"
series: "hackthebox"
seriesOrder: 23
difficulty: "Beginner"
tags: ["hackthebox","web","sql-injection","priv-esc","linux"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Hack The Box — Vaccine: PostgreSQL Injection & Restricted `sudo` Editors**, focusing on **Database role separation (`COPY TO PROGRAM` risk) and `sudoedit` safe delegation** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Overview & Security Context

Examining PostgreSQL `COPY TO PROGRAM` risk when web apps connect as superuser, plus why granting `sudo vi` equals full root access.

### Root Cause & Core Principle
Connecting a web app as PostgreSQL superuser turns SQLi into OS execution, and allowing `sudo /bin/vi` permits shell escapes (`:!sh`).

| Field | Detail |
|---|---|
| **Core Focus** | Database role separation (`COPY TO PROGRAM` risk) and `sudoedit` safe delegation |
| **Difficulty** | Beginner |
| **Category** | Web |
| **Tags** | `#hackthebox` · `#web` · `#sql-injection` · `#priv-esc` · `#linux` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Grant safe delegated config editing via sudoedit instead of raw sudo vi
# /etc/sudoers.d/app-config:
deploy ALL=(root) sudoedit /etc/postgresql/15/main/pg_hba.conf
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Connect web applications with least-privilege DB roles—never `postgres`/`sa` superuser.
- **Action:** Replace `sudo vi/nano/less` entries with `sudoedit` (`sudo -e`) and explicit file paths.
- **Action:** Parameterize every SQL query and monitor DB logs for `COPY ... PROGRAM`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
