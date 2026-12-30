---
title: "CTF Field Lab — Rootless Containers, Dropped Capabilities & Seccomp Profiles"
description: "Hands-on Linux container hardening lab demonstrating non-root Dockerfiles, --cap-drop=ALL, read-only root filesystems, and custom seccomp profiles."
pubDate: "2026-02-19"
slug: "ctf-lab-rootless-containers-and-seccomp-hardening"
category: "Linux"
series: "ctf-labs"
seriesOrder: 17
difficulty: "Intermediate"
tags: ["ctf-labs", "docker", "seccomp", "cloud-security", "linux"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **CTF Field Lab — Rootless Containers, Dropped Capabilities & Seccomp Profiles**, breaking down **Defense-in-depth Linux container runtime hardening** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Overview & Technical Context

Hands-on Linux container hardening lab demonstrating non-root Dockerfiles, --cap-drop=ALL, read-only root filesystems, and custom seccomp profiles.

### Root Cause & Security Principle
Running containers as UID 0 with default capabilities and mounted host sockets turns an application bug into full host compromise.

| Field | Detail |
|---|---|
| **Core Focus** | Defense-in-depth Linux container runtime hardening |
| **Difficulty** | Intermediate |
| **Tags** | `#ctf-labs` · `#docker` · `#seccomp` · `#cloud-security` · `#linux` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```bash
# Run a strictly hardened container with zero extra Linux capabilities
docker run --rm --read-only   --user 10001:10001   --cap-drop=ALL   --security-opt=no-new-privileges:true   --tmpfs /tmp:rw,noexec,nosuid,size=64m   myapp:hardened
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Never mount /var/run/docker.sock into untrusted application containers.
- **Action:** Always set --cap-drop=ALL, --read-only, and non-root USER in Dockerfiles.
- **Action:** Scan container images in CI with Trivy or Grype before deployment.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/homelab/Suiw.gif)
