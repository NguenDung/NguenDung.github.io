---
title: "HTB Retired — Shocker (Shellshock CVE-2014-6271 Analysis & Mitigation)"
description: "Technical breakdown of HTB Shocker: enumerating /cgi-bin/ scripts, understanding why GNU Bash parsed trailing function definitions in HTTP headers, and auditing sudo perl rules."
pubDate: "2025-10-08"
slug: "htb-retired-shocker"
category: "Web"
series: "hackthebox"
seriesOrder: 10
difficulty: "Intermediate"
tags: ["hackthebox", "web", "linux", "bash-cli", "priv-esc"]
officialUrl: "https://app.hackthebox.com/machines/Shocker"
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! ✨ **Shocker** revolves around **Shellshock (CVE-2014-6271)** — one of the most educational parser bugs in Unix history — paired with a classic `sudoers` audit lesson.

![Suisei Sparkle](/assets/images/picoctf/suisei-8.gif)

## Anatomy of CVE-2014-6271 (Why It Happened)
- When Apache invokes a legacy `/cgi-bin/*.sh` script, it exports HTTP request headers (`User-Agent`, `Referer`, `Cookie`) as environment variables (`HTTP_USER_AGENT`, etc.) before spawning `/bin/bash`.
- Vulnerable GNU Bash releases (`<= 4.3`) evaluated exported function definitions starting with `() { ... };` and accidentally kept executing any trailing commands after the closing brace!
- **Discovery Clue:** Scanning `/cgi-bin/` with script extensions (`.sh`, `.cgi`, `.pl`) uncovers `/cgi-bin/user.sh`, which outputs `uptime` via a Bash CGI script.
- **Secondary Lesson:** `sudo -l` reveals `NOPASSWD: /usr/bin/perl` — another reminder never to allow unrestricted scripting interpreters in `/etc/sudoers`.

## Remediation
- Patch GNU Bash (modern Bash isolates exported functions under `BASH_FUNC_*%%` names and stops parsing after function definitions).
- Retire legacy Bash CGI scripts in favor of application servers or hardened WSGI/ASGI workers.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
