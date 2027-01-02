---
title: "Kubernetes Runtime Security with eBPF & Falco Detection Rules"
description: "Detecting container escapes, unexpected shell spawns, sensitive file reads, and outbound C2 sockets in real time using eBPF kernel probes and Falco."
pubDate: "2026-03-20"
slug: "ebpf-falco-kubernetes-runtime-detection-playbook"
category: "Playbooks"
difficulty: "Advanced"
tags: ["playbook","cloud-security","docker","blue-team","kernel"]
featured: false
comments: true
readingTime: 4
---

Halloo — **SuiiKawaii** here! 👋✨ Admission controllers and image vulnerability scanners are great at stopping known bad containers before they start, but once a pod is running, static checks go blind. Today we are diving into **kernel-level Kubernetes runtime detection using modern eBPF and Falco**, tuning high-signal rules for shell spawns, container escapes, and credential theft without drowning your SOC in false positives.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Architecture & Kernel Threat Model

Container isolation is an illusion built out of Linux namespaces, cgroups, seccomp filters, and capabilities — every container on a node still shares the **host Linux kernel**. When an attacker lands RCE inside a pod (via an unpatched dependency, deserialization bug, or SSRF), their post-exploitation moves happen entirely in memory or via syscalls:

- Spawning interactive shells (`sh`, `bash`, `ash`) or living-off-the-land fetchers (`curl`, `wget`, `python3`) inside supposedly immutable workloads.
- Reading Kubernetes ServiceAccount JWTs at `/var/run/secrets/kubernetes.io/serviceaccount/token` or probing cloud IMDS (`169.254.169.254`).
- Attempting namespace or host-filesystem escapes via mounted `/var/run/docker.sock`, `nsenter`, `unshare`, `setns`, or `/proc/*/root` traversal.
- Staging fileless payloads via `memfd_create` + `execveat` so nothing touches the overlay filesystem.

By attaching **CO-RE (Compile Once – Run Everywhere) eBPF** programs via Falco's `modern_ebpf` engine directly to kernel tracepoints (`raw_syscalls/sys_enter`, `sched/sched_process_exec`), Falco observes every syscall across all pods from ring-0 before userland rootkits or `LD_PRELOAD` hooks can hide them, enriching events over the CRI socket (`containerd.sock` / `crio.sock`) with pod name, namespace, and image digest.

---

## Common Deployment Failure Modes

Before writing custom rules, watch out for three mistakes that break Falco in production clusters:

1. **Legacy Kernel Module vs. `modern_ebpf`:** Out-of-tree kernel modules (`kmod`) risk kernel panics on managed node upgrades (EKS Bottlerocket, Talos, COS). Use `modern_ebpf` on Linux kernels ≥ 5.8, which ships embedded CO-RE bytecode using BTF (`CONFIG_DEBUG_INFO_BTF=y`).
2. **Unscoped Rules Causing Alert Fatigue:** Alerting on every `bash` process without filtering `container.id != host` or legitimate init/sidecar images buries real incidents under thousands of cronjob and health-check events.
3. **Ignoring Ring-Buffer Drops:** High-throughput nodes running busy API gateways can overflow small syscall buffers unless `cpus_for_each_buffer` and `buf_size_preset` are tuned.

---

## Concrete Reference Implementation

### 1. Configuring Falco with `modern_ebpf`

In your Helm `values.yaml` (or `/etc/falco/falco.yaml`), enable the CO-RE eBPF engine, JSON logging for SIEM ingestion, and container metadata enrichment:

```yaml
driver:
  kind: modern_ebpf
  modernEbpf:
    cpusForEachBuffer: 2
    bufSizePreset: 4

falco:
  json_output: true
  json_include_output_property: true
  json_include_tags_property: true
  log_level: info
  rules_files:
    - /etc/falco/falco_rules.yaml
    - /etc/falco/falco_rules.local.yaml

tty: false
falcosidekick:
  enabled: true
```

### 2. High-Signal Custom Rules (`falco_rules.local.yaml`)

Instead of relying purely on noisy default rules, define tight behavioral detections scoped to production namespaces (`prod-*`) and explicit workload exceptions:

```yaml
- list: prod_distroless_images
  items: [ghcr.io/org/payment-api, ghcr.io/org/auth-gateway]

- macro: in_prod_workload
  condition: >
    container and container.id != host and
    k8s.ns.name startswith "prod-"

- rule: Shell Spawned in Immutable Production Pod
  desc: Detect interactive shell execution inside distroless or immutable pods
  condition: >
    spawned_process and in_prod_workload and
    proc.name in (sh, bash, dash, zsh, ash, busybox) and
    container.image.repository in (prod_distroless_images)
  output: >
    Shell spawned in immutable pod (user=%user.name ns=%k8s.ns.name
    pod=%k8s.pod.name image=%container.image.repository:%container.image.tag
    digest=%container.image.digest parent=%proc.pname cmd=%proc.cmdline)
  priority: CRITICAL
  tags: [container, shell, T1059]

- rule: Kubernetes ServiceAccount Token Read by Network Utility
  desc: Flag curl/wget/python reading the mounted K8s SA JWT outside init
  condition: >
    open_read and in_prod_workload and
    fd.name = "/var/run/secrets/kubernetes.io/serviceaccount/token" and
    proc.name in (curl, wget, python, python3, nc, socat)
  output: >
    Suspicious SA token read (proc=%proc.name cmd=%proc.cmdline
    pod=%k8s.pod.name ns=%k8s.ns.name uid=%user.uid)
  priority: WARNING
  tags: [k8s, credential_access, T1552]

- rule: Container Escape Primitive or Host Socket Access
  desc: Detect nsenter, setns, or container runtime socket inspection
  condition: >
    in_prod_workload and
    ((spawned_process and proc.name in (nsenter, unshare)) or
     (open_read and fd.name in (/var/run/docker.sock, /run/containerd/containerd.sock, /proc/kcore)))
  output: >
    Container escape indicator (proc=%proc.name fd=%fd.name
    pod=%k8s.pod.name ns=%k8s.ns.name cap_effective=%proc.cap_effective)
  priority: CRITICAL
  tags: [escape, T1611]
```

---

## Verification & SIEM Telemetry

In an authorized staging cluster, validate that your rules fire with complete Kubernetes lineage before rolling into alert-blocking or Tetragon enforcement:

```bash
# Confirm Falco pods are healthy on the modern_ebpf driver
kubectl -n falco logs daemonset/falco -c falco --tail=20 | grep -E "modern_ebpf|Enabled event"

# Trigger a controlled test in a labeled staging pod
kubectl -n prod-sandbox exec deploy/payment-api -- /bin/sh -c "id"
```

Expected structured JSON alert forwarded via Falcosidekick to your SIEM:

```json
{
  "priority": "Critical",
  "rule": "Shell Spawned in Immutable Pod",
  "time": "2026-03-20T09:14:22.418204Z",
  "output_fields": {
    "k8s.ns.name": "prod-sandbox",
    "k8s.pod.name": "payment-api-6d8f9c7b4-xk2lp",
    "container.image.repository": "ghcr.io/org/payment-api",
    "proc.pname": "containerd-shim",
    "proc.cmdline": "sh -c id"
  }
}
```

---

## Production Rollout Checklist

- **Enforce `modern_ebpf` with BTF:** Verify `/sys/kernel/btf/vmlinux` exists on all node pools prior to DaemonSet rollout.
- **Tune exceptions by digest or service account, not pod name:** Pod hashes rotate every deploy; whitelist narrow `(namespace, image, parent_process)` tuples.
- **Pair detection with prevention:** Use Kubernetes `Restricted` Pod Security Standards (`runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true`) so attackers cannot drop binaries in `/tmp`.
- **Monitor Falco self-metrics:** Scrape `falco_ebpf_drops` via Prometheus so silent ring-buffer loss never creates blind spots.

---

## Thanks for reading!

Keep your kernel probes noisy only for attackers — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/leviathan/sui.gif)
