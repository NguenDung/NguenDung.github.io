---
title: "CyberDefenders — Apache/Nginx Log Investigation: Spotting SQLi & Webshells"
description: "Parsing raw web access logs with `awk`/`jq` to reconstruct attacker reconnaissance, SQLi extraction timing, and post-upload webshell hits."
pubDate: "2023-05-30"
slug: "blueteam-web-access-log-webshell-and-sqli-hunt"
category: "Forensics"
series: "blueteam"
seriesOrder: 17
difficulty: "Beginner"
tags: ["cyberdefenders","blue-team","web","threat-hunting","forensics"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **CyberDefenders — Apache/Nginx Log Investigation: Spotting SQLi & Webshells**, focusing on **Web server log timeline reconstruction, HTTP status anomalies, and webshell detection** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## 1. Overview & Security Context

Parsing raw web access logs with `awk`/`jq` to reconstruct attacker reconnaissance, SQLi extraction timing, and post-upload webshell hits.

### Root Cause & Core Principle
Post-compromise webshells stand out in web access logs as sudden `POST` requests to unusual `.php`/`.jsp` paths inside upload folders from a single IP.

| Field | Detail |
|---|---|
| **Core Focus** | Web server log timeline reconstruction, HTTP status anomalies, and webshell detection |
| **Difficulty** | Beginner |
| **Category** | Forensics |
| **Tags** | `#cyberdefenders` · `#blue-team` · `#web` · `#threat-hunting` · `#forensics` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Surface top 404/500 scanners and unusual POST requests to upload directories
awk '$9 ~ /^(404|500)$/ {print $1}' access.log | sort | uniq -c | sort -nr | head -10
grep -E '"POST /uploads/.*\.(php|jsp|aspx)' access.log | head -20
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Log full query strings, status codes, response bytes, User-Agent, and X-Forwarded-For cleanly in JSON.
- **Action:** Alert on executable script requests inside `/uploads/` or `/media/` directories.
- **Action:** Correlate first webshell hit timestamps with host `auditd`/Sysmon process creation logs.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
