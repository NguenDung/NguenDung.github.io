---
title: "Cloud & Container Security Fundamentals: Docker, IAM & Kubernetes Hardening"
description: "Practical container and cloud hardening guide covering non-root Dockerfiles, distroless images, least-privilege IAM, network policies, and runtime guardrails."
pubDate: "2026-08-04"
slug: "cloud-docker-kubernetes-security-hardening"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "docker", "cloud-security", "linux", "blue-team", "lab-setup"]
featured: false
comments: true
readingTime: 11
---

Hello again — **SuiiKawaii** here! 👋✨ Containers are NOT virtual machines — they share the host Linux kernel via namespaces and cgroups. One careless `--privileged` flag or mounted `/var/run/docker.sock` turns a small app bug into full host compromise. Here's a crisp hardening baseline for Docker and Kubernetes workloads.

![Suisei Linux](/assets/images/advice/linux.gif)

---

## 🎬 Reference Talks: Docker & Kubernetes Security

<div class="embed-16x9">
  <iframe src="https://www.youtube.com/embed/8vXoMqWgbQQ"
          title="Top 8 Docker Best Practices for Production — TechWorld with Nana"
          allowfullscreen loading="lazy"></iframe>
</div>

<div class="embed-16x9">
  <iframe src="https://www.youtube.com/embed/oBf5lrmquYI"
          title="Kubernetes Security Best Practices — TechWorld with Nana"
          allowfullscreen loading="lazy"></iframe>
</div>

---

## 1. Hardened Multi-Stage Dockerfile Pattern

Never ship build compilers, `curl`, secrets, or `root` shells into your production image:

```dockerfile
# Stage 1: Build with full toolchain
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Stage 2: Minimal non-root runtime
FROM gcr.io/distroless/nodejs22-debian12:nonroot
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
USER nonroot
EXPOSE 8080
CMD ["dist/server.js"]
```

---

## 2. Runtime & Kubernetes Hardening Controls

| Control | Risk If Misconfigured | Hardened Setting |
|---|---|---|
| **Root user in container** | File/UID escalation on shared volumes or kernel bugs. | `runAsNonRoot: true`, `allowPrivilegeEscalation: false`. |
| **Linux Capabilities** | Extra capabilities (`CAP_SYS_ADMIN`, `CAP_NET_RAW`) enable escapes/sniffing. | Drop `ALL` capabilities; add back only what is strictly required. |
| **Writable Root FS** | Attackers can drop binaries or tamper with scripts at runtime. | `readOnlyRootFilesystem: true` + tiny `emptyDir` for `/tmp`. |
| **Exposed Docker Socket** | Mounting `/var/run/docker.sock` grants instant root on the host. | Never mount the Docker socket into app containers. |
| **Flat Cluster Network** | Any compromised pod can probe internal databases and metadata services. | Enforce default-deny `NetworkPolicy` + IMDSv2 hop limits (`HttpPutResponseHopLimit=1`). |

---

## 3. Fast Pre-Deploy Image Audit

```bash
# Scan images for OS & library CVEs + misconfigurations before pushing
trivy image --severity HIGH,CRITICAL myapp:latest
trivy config ./deploy/k8s/
```

---

### Thanks for reading!

Drop capabilities, run non-root, lock down egress, and scan in CI — your cloud footprint instantly becomes 10× harder to abuse.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
