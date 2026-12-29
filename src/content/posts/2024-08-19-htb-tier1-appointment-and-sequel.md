---
title: "Hack The Box Tier 1 — Appointment & Sequel (SQL & DB Hygiene)"
description: "HTB Starting Point Tier 1 notes for Appointment and Sequel: understanding authentication query flaws, parameterized statements, and MySQL network binding."
pubDate: "2024-08-19"
slug: "htb-tier1-appointment-and-sequel"
category: "Web"
series: "hackthebox"
seriesOrder: 3
difficulty: "Beginner"
tags: ["hackthebox", "web", "sql-injection", "auth-bypass"]
officialUrl: "https://app.hackthebox.com/starting-point"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Appointment** and **Sequel** introduce database security from two angles: **application-layer SQL query construction** and **network-layer MariaDB/MySQL access control**.

![Suisei Pad](/assets/images/natas/suipad.gif)

## Root Cause & Secure Pattern
- **Appointment (Login Logic):** String-interpolated SQL login checks allow untrusted input to alter boolean query evaluation. Fix with prepared statements:
  ```php
  $stmt = $pdo->prepare('SELECT id, password_hash FROM users WHERE username = ?');
  $stmt->execute([$username]);
  ```
- **Sequel (`3306/tcp` MariaDB):** Exposing MySQL directly to remote networks with a blank `root` password lets any host enumerate databases via `mysql -h <IP> -u root`. Bind databases to loopback/private subnets and disable remote root logins.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
