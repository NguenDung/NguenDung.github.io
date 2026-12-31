---
title: "pwn.college — Sandboxing: Why chroot Alone Is Not a Security Boundary"
description: "Combining user namespaces, pivot_root, dropped caps, and seccomp for real isolation — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-07-15"
slug: "pwncollege-sandboxing-chroot-vs-pivot-root"
category: "Linux"
series: "pwncollege"
seriesOrder: 37
difficulty: "Intermediate"
tags: ["pwncollege", "linux", "seccomp", "docker"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **pwn.college — Sandboxing: Why chroot Alone Is Not a Security Boundary**, focusing on **Combining user namespaces, pivot_root, dropped caps, and seccomp for real isolation** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/linux/suimaid.gif)

---

## 1. Overview & Security Context

Combining user namespaces, pivot_root, dropped caps, and seccomp for real isolation — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Linux** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Combining user namespaces, pivot_root, dropped caps, and seccomp for real isolation |
| **Difficulty** | Intermediate |
| **Category** | Linux |
| **Tags** | `#pwncollege` · `#linux` · `#seccomp` · `#docker` |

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
