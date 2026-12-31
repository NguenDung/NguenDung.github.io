---
title: "Cloud CTF — Kubernetes Goat: Secret Hygiene vs ConfigMaps & External Secrets"
description: "Encrypting etcd Secrets at rest and syncing credentials via External Secrets Operator — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-02-12"
slug: "cloudctf-k8s-goat-sensitive-keys-in-configmaps"
category: "Linux"
series: "cloudctf"
seriesOrder: 15
difficulty: "Beginner"
tags: ["cloudctf", "kubernetes", "cloud-security", "docker"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Cloud CTF — Kubernetes Goat: Secret Hygiene vs ConfigMaps & External Secrets**, focusing on **Encrypting etcd Secrets at rest and syncing credentials via External Secrets Operator** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Overview & Security Context

Encrypting etcd Secrets at rest and syncing credentials via External Secrets Operator — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Linux** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Encrypting etcd Secrets at rest and syncing credentials via External Secrets Operator |
| **Difficulty** | Beginner |
| **Category** | Linux |
| **Tags** | `#cloudctf` · `#kubernetes` · `#cloud-security` · `#docker` |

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

![Otsumachi](/assets/wah.gif)
