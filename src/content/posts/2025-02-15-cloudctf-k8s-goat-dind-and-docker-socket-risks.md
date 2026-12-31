---
title: "Cloud CTF — Kubernetes Goat: Why Mounting /var/run/docker.sock Breaks Isolation"
description: "Eliminating host Docker socket mounts and building images rootlessly with Kaniko/BuildKit — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-02-15"
slug: "cloudctf-k8s-goat-dind-and-docker-socket-risks"
category: "Linux"
series: "cloudctf"
seriesOrder: 16
difficulty: "Intermediate"
tags: ["cloudctf", "kubernetes", "docker", "priv-esc"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Cloud CTF — Kubernetes Goat: Why Mounting /var/run/docker.sock Breaks Isolation**, focusing on **Eliminating host Docker socket mounts and building images rootlessly with Kaniko/BuildKit** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/linux/suimaid.gif)

---

## 1. Overview & Security Context

Eliminating host Docker socket mounts and building images rootlessly with Kaniko/BuildKit — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Linux** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Eliminating host Docker socket mounts and building images rootlessly with Kaniko/BuildKit |
| **Difficulty** | Intermediate |
| **Category** | Linux |
| **Tags** | `#cloudctf` · `#kubernetes` · `#docker` · `#priv-esc` |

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
