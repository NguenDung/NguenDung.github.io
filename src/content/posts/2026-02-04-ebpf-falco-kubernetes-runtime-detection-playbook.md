---
title: "Kubernetes Runtime Security with eBPF & Falco Detection Rules"
description: "Detecting container escapes, unexpected shell spawns, sensitive file reads, and outbound C2 sockets in real time using eBPF kernel probes and Falco."
pubDate: "2026-02-04"
slug: "ebpf-falco-kubernetes-runtime-detection-playbook"
category: "Playbooks"
difficulty: "Advanced"
tags: ["playbook","cloud-security","docker","blue-team","kernel"]
featured: false
comments: true
readingTime: 10
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Kubernetes Runtime Security with eBPF & Falco Detection Rules**, focusing on **Kernel-level syscall telemetry with eBPF and Falco rule tuning for containers** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. Overview & Security Context

Detecting container escapes, unexpected shell spawns, sensitive file reads, and outbound C2 sockets in real time using eBPF kernel probes and Falco.

### Root Cause & Core Principle
Static image scanning misses post-compromise runtime behavior such as in-memory execution, reverse shells, or mounted host socket abuse.

| Field | Detail |
|---|---|
| **Core Focus** | Kernel-level syscall telemetry with eBPF and Falco rule tuning for containers |
| **Difficulty** | Advanced |
| **Category** | Playbooks |
| **Tags** | `#playbook` · `#cloud-security` · `#docker` · `#blue-team` · `#kernel` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```yaml
- rule: Unexpected Shell Spawned in Production Container
  desc: Detect interactive shells launched inside immutable workload containers
  condition: >
    spawned_process and container and
    proc.name in (sh, bash, dash, zsh, ash) and
    not container.image.repository in (trusted_debug_images)
  output: "Shell in container (user=%user.name pod=%k8s.pod.name cmd=%proc.cmdline)"
  priority: WARNING
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Deploy distroless or minimal runtime images without shells, curl, or package managers in production.
- **Action:** Enable eBPF-backed Falco or Tetragon rules for `/var/run/docker.sock`, `/proc/kcore`, and namespace escape syscalls.
- **Action:** Forward runtime alerts with pod labels, image digest, and parent PID lineage to your SIEM.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
