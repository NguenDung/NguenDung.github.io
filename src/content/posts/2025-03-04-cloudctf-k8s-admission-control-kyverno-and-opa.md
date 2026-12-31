---
title: "Cloud CTF — Policy-as-Code in Kubernetes with Kyverno & OPA Gatekeeper"
description: "Blocking unsigned images, hostPath mounts, and latest tags at admission time — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-03-04"
slug: "cloudctf-k8s-admission-control-kyverno-and-opa"
category: "Linux"
series: "cloudctf"
seriesOrder: 22
difficulty: "Intermediate"
tags: ["cloudctf", "kubernetes", "cloud-security", "cicd-security"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Cloud CTF — Policy-as-Code in Kubernetes with Kyverno & OPA Gatekeeper**, focusing on **Blocking unsigned images, hostPath mounts, and latest tags at admission time** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## 1. Overview & Security Context

Blocking unsigned images, hostPath mounts, and latest tags at admission time — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Linux** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Blocking unsigned images, hostPath mounts, and latest tags at admission time |
| **Difficulty** | Intermediate |
| **Category** | Linux |
| **Tags** | `#cloudctf` · `#kubernetes` · `#cloud-security` · `#cicd-security` |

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

![Otsumachi](/assets/wink.gif)
