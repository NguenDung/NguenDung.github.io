---
title: "Software Supply Chain Security: SLSA Provenance, Sigstore & Lockfiles"
description: "Hardening CI/CD pipelines against dependency confusion, compromised GitHub Actions, and artifact tampering using pinned SHAs, OIDC keyless signing, and SBOMs."
pubDate: "2026-03-03"
slug: "slsa-sigstore-software-supply-chain-hardening"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook","cicd-security","git","blue-team","cloud-security"]
featured: false
comments: true
readingTime: 9
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Software Supply Chain Security: SLSA Provenance, Sigstore & Lockfiles**, focusing on **SLSA build provenance, commit-SHA action pinning, and cryptographic artifact verification** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## 1. Overview & Security Context

Hardening CI/CD pipelines against dependency confusion, compromised GitHub Actions, and artifact tampering using pinned SHAs, OIDC keyless signing, and SBOMs.

### Root Cause & Core Principle
Mutable branch tags (`@v4`) and unscoped CI tokens allow an upstream compromise to inject malicious code silently during build or release stages.

| Field | Detail |
|---|---|
| **Core Focus** | SLSA build provenance, commit-SHA action pinning, and cryptographic artifact verification |
| **Difficulty** | Intermediate |
| **Category** | Playbooks |
| **Tags** | `#playbook` · `#cicd-security` · `#git` · `#blue-team` · `#cloud-security` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```yaml
# GitHub Actions least-privilege build job with pinned action SHAs
permissions:
  contents: read
  id-token: write
steps:
  - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2
    with:
      persist-credentials: false
  - run: npm ci --ignore-scripts
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Pin all third-party GitHub Actions to full 40-character commit SHAs and set `persist-credentials: false`.
- **Action:** Use `npm ci` / locked hashes and disable unnecessary install lifecycle scripts in CI.
- **Action:** Generate CycloneDX/SPDX SBOMs and verify Sigstore Cosign signatures before production deployment.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
