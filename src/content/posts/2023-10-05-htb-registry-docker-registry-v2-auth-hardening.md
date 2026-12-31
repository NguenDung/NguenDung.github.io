---
title: "HTB — Registry: Securing Private Docker Registries & SSH Key Passphrases"
description: "Enabling token authentication on Docker Registry v2 and enforcing restic backup permissions — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-10-05"
slug: "htb-registry-docker-registry-v2-auth-hardening"
category: "Linux"
series: "hackthebox"
seriesOrder: 41
difficulty: "Intermediate"
tags: ["hackthebox", "docker", "linux", "ssh"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **HTB — Registry: Securing Private Docker Registries & SSH Key Passphrases**, focusing on **Enabling token authentication on Docker Registry v2 and enforcing restic backup permissions** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## 1. Overview & Security Context

Enabling token authentication on Docker Registry v2 and enforcing restic backup permissions — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Linux** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Enabling token authentication on Docker Registry v2 and enforcing restic backup permissions |
| **Difficulty** | Intermediate |
| **Category** | Linux |
| **Tags** | `#hackthebox` · `#docker` · `#linux` · `#ssh` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```yaml
# Hardened Kubernetes Pod security baseline (Restricted PSA profile)
securityContext:
  runAsNonRoot: true
  runAsUser: 10001
  seccompProfile:
    type: RuntimeDefault
containers:
  - name: app
    securityContext:
      allowPrivilegeEscalation: false
      readOnlyRootFilesystem: true
      capabilities:
        drop: ["ALL"]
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
