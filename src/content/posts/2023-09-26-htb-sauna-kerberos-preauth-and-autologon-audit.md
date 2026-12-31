---
title: "HTB — Sauna: Auditing Windows AutoLogon Registry Keys & Pre-Auth Policies"
description: "Disabling cleartext Winlogon DefaultPassword keys and enforcing strong Kerberos policies — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-09-26"
slug: "htb-sauna-kerberos-preauth-and-autologon-audit"
category: "Linux"
series: "hackthebox"
seriesOrder: 38
difficulty: "Intermediate"
tags: ["hackthebox", "active-directory", "windows-logs", "priv-esc"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **HTB — Sauna: Auditing Windows AutoLogon Registry Keys & Pre-Auth Policies**, focusing on **Disabling cleartext Winlogon DefaultPassword keys and enforcing strong Kerberos policies** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Overview & Security Context

Disabling cleartext Winlogon DefaultPassword keys and enforcing strong Kerberos policies — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Linux** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Disabling cleartext Winlogon DefaultPassword keys and enforcing strong Kerberos policies |
| **Difficulty** | Intermediate |
| **Category** | Linux |
| **Tags** | `#hackthebox` · `#active-directory` · `#windows-logs` · `#priv-esc` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Linux least-privilege & service isolation verification commands
systemd-analyze security my-service.service | tail -n 12
find / -perm -4000 -type f 2>/dev/null | sort
ss -tulpn
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, binaries, or cloud events cross into privileged logic.
2. **Verify reproducibly:** Script deterministic verification checks so fixes remain testable in CI and post-patch audits.
3. **Harden structurally:** Replace brittle blocklists with architecture-level guarantees (strict schemas, AEAD, least privilege, and modern compiler mitigations).

---

## 3. Defensive Checklist

- **Action:** Apply least privilege across IAM roles, Kubernetes RBAC, SUID binaries, and `sudoers` policies.
- **Action:** Isolate workloads using non-root UIDs, dropped Linux capabilities, read-only roots, and seccomp-bpf.
- **Action:** Replace static credentials and shell interpolation with short-lived OIDC identities and argument arrays.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
