---
title: "SOC Log Analysis & Threat Hunting Playbook: Sysmon, Auditd & Sigma"
description: "A hands-on Blue Team playbook for collecting high-signal Windows Sysmon and Linux auditd telemetry, translating attacker TTPs into Sigma rules, and triaging alerts cleanly."
pubDate: "2026-08-26"
slug: "soc-log-analysis-sysmon-auditd-sigma-playbook"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "blue-team", "sysmon", "linux", "automation", "sigma", "threat-hunting"]
featured: false
comments: true
readingTime: 11
---

Hello again — **SuiiKawaii** here! 👋✨ You can't detect what you don't log — and if you log *everything* blindly, your SOC drowns in alert fatigue. This playbook focuses on high-signal host telemetry (**Sysmon** on Windows, **auditd** on Linux) paired with portable **Sigma** detection rules.

![Suisei Study](/assets/images/advice/book.gif)

---

## 🎬 Reference Talks: Sysmon & Sigma Threat Hunting

<div class="embed-16x9">
  <iframe src="https://www.youtube.com/embed/WI3C3stHtcI"
          title="Hunting for Hackers with Sigma Rules — John Hammond"
          allowfullscreen loading="lazy"></iframe>
</div>

<div class="embed-16x9">
  <iframe src="https://www.youtube.com/embed/xhFjEdJ4A40"
          title="How Blue Teams Catch Hackers Using Sysmon"
          allowfullscreen loading="lazy"></iframe>
</div>

---

## 1. The Highest-Signal Telemetry Events

| Platform | Event / Source | Why Analysts Love It |
|---|---|---|
| **Windows Sysmon** | **Event ID 1** (Process Creation) | Full command-line args, parent process tree, SHA-256 hash. |
| **Windows Sysmon** | **Event ID 3 & 22** (Network & DNS) | Maps outbound connections and DNS lookups back to exact PIDs. |
| **Windows Sysmon** | **Event ID 11 & 13** (File & Registry) | Catches persistence drops in Run keys, Scheduled Tasks, and Startup folders. |
| **Linux `auditd`** | `execve` syscall rules | Captures every executed binary + UID/EUID changes (crucial for SUID/priv-esc triage). |
| **Linux Auth** | `/var/log/auth.log` / `journald` | Tracks SSH key logins, failed brute-forces, and `sudo` command history. |

---

## 2. Minimal Linux `auditd` High-Signal Rules

```text
# /etc/audit/rules.d/50-blue-team.rules
-w /etc/passwd -p wa -k identity_changes
-w /etc/shadow -p wa -k identity_changes
-w /etc/sudoers -p wa -k sudoers_changes
-w /etc/sudoers.d/ -p wa -k sudoers_changes
-a always,exit -F arch=b64 -S execve -k proc_exec
```

Query those events rapidly during an incident:
```bash
ausearch -k sudoers_changes -ts today | aureport -f -i
```

---

## 3. Writing Maintainable Sigma Rules

A good Sigma rule targets **attacker behavior**, not brittle single file hashes:

```yaml
title: Suspicious Encoded PowerShell Spawned by Office App
status: experimental
logsource:
  category: process_creation
  product: windows
detection:
  parent:
    ParentImage|endswith:
      - '\WINWORD.EXE'
      - '\EXCEL.EXE'
      - '\POWERPNT.EXE'
  child:
    Image|endswith:
      - '\powershell.exe'
      - '\pwsh.exe'
    CommandLine|contains:
      - '-enc'
      - '-EncodedCommand'
  condition: parent and child
level: high
```

Always validate new rules against 7–14 days of baseline logs first to tune out legitimate admin scripts before paging an on-call analyst!

---

### Thanks for reading!

Clean parent-child process trees + tested Sigma detections beat guesswork every single time.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
