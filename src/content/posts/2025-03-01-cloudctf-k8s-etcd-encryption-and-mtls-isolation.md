---
title: "Cloud CTF — Securing Kubernetes etcd: Peer mTLS & KMS v2 Envelope Encryption"
description: "Restricting etcd port 2379 strictly to API servers and enabling KMS encryption — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-03-01"
slug: "cloudctf-k8s-etcd-encryption-and-mtls-isolation"
category: "Linux"
series: "cloudctf"
seriesOrder: 21
difficulty: "Advanced"
tags: ["cloudctf", "kubernetes", "cloud-security", "crypto"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Cloud CTF — Securing Kubernetes etcd: Peer mTLS & KMS v2 Envelope Encryption**, focusing on **Restricting etcd port 2379 strictly to API servers and enabling KMS encryption** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/bandit/suipad.gif)

---

## 1. Overview & Security Context

Restricting etcd port 2379 strictly to API servers and enabling KMS encryption — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Linux** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Restricting etcd port 2379 strictly to API servers and enabling KMS encryption |
| **Difficulty** | Advanced |
| **Category** | Linux |
| **Tags** | `#cloudctf` · `#kubernetes` · `#cloud-security` · `#crypto` |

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
