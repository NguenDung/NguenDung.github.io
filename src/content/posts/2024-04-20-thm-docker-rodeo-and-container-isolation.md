---
title: "TryHackMe — Container Hardening: Rootless Docker & Socket Isolation"
description: "Why mounting `/var/run/docker.sock` or running `--privileged` breaks container isolation, and how user namespaces + read-only roots secure workloads."
pubDate: "2024-04-20"
slug: "thm-docker-rodeo-and-container-isolation"
category: "Linux"
series: "tryhackme"
seriesOrder: 34
difficulty: "Intermediate"
tags: ["tryhackme","docker","cloud-security","linux","seccomp"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **TryHackMe — Container Hardening: Rootless Docker & Socket Isolation**, focusing on **Eliminating privileged containers, socket mounts, and root UID mapping risks** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## 1. Overview & Security Context

Why mounting `/var/run/docker.sock` or running `--privileged` breaks container isolation, and how user namespaces + read-only roots secure workloads.

### Root Cause & Core Principle
Access to `/var/run/docker.sock` or `--privileged` gives a container equivalent control over the host kernel and filesystem.

| Field | Detail |
|---|---|
| **Core Focus** | Eliminating privileged containers, socket mounts, and root UID mapping risks |
| **Difficulty** | Intermediate |
| **Category** | Linux |
| **Tags** | `#tryhackme` · `#docker` · `#cloud-security` · `#linux` · `#seccomp` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Launch a locked-down container: non-root, read-only rootfs, all capabilities dropped
docker run --rm --read-only --user 10001:10001 --cap-drop=ALL \
  --security-opt=no-new-privileges:true --tmpfs /tmp:rw,noexec,nosuid app:1.0
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Never mount `/var/run/docker.sock` into untrusted or internet-facing containers.
- **Action:** Run containers with `--cap-drop=ALL`, `--read-only`, `--security-opt=no-new-privileges`, and non-root `USER`.
- **Action:** Use rootless Docker/Podman or gVisor/Kata sandboxes for multi-tenant workloads.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
