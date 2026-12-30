---
title: "TryHackMe — OWASP Top 10 Triage Notes"
description: "Key root causes and remediation takeaways from TryHackMe's OWASP Top 10 lab: broken access control, sensitive data exposure, XML external entities, and XSS hygiene."
pubDate: "2023-10-19"
slug: "thm-owasp-top-10-triage"
category: "Web"
series: "tryhackme"
seriesOrder: 5
difficulty: "Beginner"
tags: ["tryhackme", "web", "auth-bypass", "sql-injection", "cookies-sessions", "xss", "xxe"]
officialUrl: "https://tryhackme.com/room/owasptop10"
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! ✨ TryHackMe's **OWASP Top 10** room gives quick sandboxed demos of classic web vulnerability classes. Here is my condensed root-cause & fix reference table.

![Suisei Protections](/assets/images/protections/sui.gif)

## Root Cause vs. Remediation Summary

| Category | Classic Lab Mistake | Production Fix |
|---|---|---|
| **Broken Access Control (IDOR)** | Relying on sequential `?note=1` IDs without checking session ownership. | Verify `record.owner_id == current_user.id` server-side. |
| **Cryptographic Failures** | Storing passwords with unsalted MD5/SHA1 or serving DB backups in webroot. | Hash passwords with **Argon2id / bcrypt** and move backups outside webroot. |
| **Injection (SQL / OS)** | String-concatenating request parameters into queries or shell calls. | Prepared statements / parameterized queries + `subprocess` arg lists (`shell=False`). |
| **XXE (XML External Entities)** | XML parsers resolving external `SYSTEM` entities by default. | Disable DTDs & external entity resolution (`defusedxml` in Python). |
| **Cross-Site Scripting (XSS)** | Inserting unescaped user input into raw HTML templates. | Context-aware auto-escaping + strict `Content-Security-Policy` headers. |

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
