---
title: "HTB Retired — Jerry (Apache Tomcat Manager Credentials Audit)"
description: "Walkthrough and hardening notes for HTB Jerry: identifying exposed Apache Tomcat Manager consoles, default credential risks, and least-privilege service accounts."
pubDate: "2025-05-06"
slug: "htb-retired-jerry"
category: "Web"
series: "hackthebox"
seriesOrder: 8
difficulty: "Intermediate"
tags: ["hackthebox", "web", "auth-bypass", "recon", "blue-team", "nmap"]
officialUrl: "https://app.hackthebox.com/machines/Jerry"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Jerry** is a concise Apache Tomcat case study showing how **two tiny ops mistakes** — default admin credentials + running Tomcat as `NT AUTHORITY\SYSTEM` — compound into instant full host exposure.

![Suisei Pad](/assets/images/natas/suipad.gif)

## Audit Findings
1. **Service Discovery:** `nmap -sV` exposes Apache Tomcat `7.0.88` on port `8080/TCP`.
2. **Default Config Exposure:** Navigating to `/manager/html` prompts for Basic Auth and even displays example credentials in its default `401` error page (`tomcat:s3cret` — unchanged in `tomcat-users.xml`!).
3. **Excess Service Privilege:** Because the Tomcat Windows service runs as `SYSTEM` instead of a dedicated low-privilege service account, any unauthorized `.war` deployment inherits maximum OS rights.

## Tomcat Hardening Checklist
- Remove `/manager` and `/host-manager` in production (or bind strictly to `127.0.0.1` / admin VPN).
- Delete all example accounts in `tomcat-users.xml` and run Tomcat under an unprivileged dedicated service user.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
