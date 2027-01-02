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
readingTime: 7
---

Image vulnerability scanners and admission webhooks only inspect a container at rest and at `CREATE`/`UPDATE` time. Twenty minutes after a deployment goes green, a deserialization bug or SSRF inside a running pod can spawn an interactive shell, read a mounted ServiceAccount JWT, or stage an in-memory payload via `memfd_create` without modifying a single Kubernetes manifest. Catching that activity requires observing syscalls directly inside the shared host kernel with **eBPF and Falco**.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Shared-Kernel Reality & Post-Exploitation Footprints

Container isolation isn't a hypervisor boundary—it is a composition of Linux kernel primitives (`pid`, `mnt`, `net`, `uts`, `ipc`, `user`, and `cgroup` namespaces plus `seccomp` syscall filters and POSIX capability bounding sets) all executing against **one shared host kernel**. If a pod runs with `CAP_SYS_ADMIN`, `CAP_SYS_PTRACE`, or a writable hostPath mount, those isolation layers collapse rapidly. Even inside locked-down pods, once an attacker gains code execution in an application runtime, their post-exploitation steps translate into predictable syscall sequences:

- **Process execution (`execve`, `execveat`):** Launching `/bin/sh`, `dash`, `busybox`, or living-off-the-land utilities (`curl`, `wget`, `python3`) inside containers built from minimal or distroless images whose steady state only ever runs a single `PID 1` binary.
- **Credential harvesting (`openat`, `read`):** Opening `/var/run/secrets/kubernetes.io/serviceaccount/token` from unexpected binaries, or initiating TCP connections (`connect`) toward cloud IMDS (`169.254.169.254:80`) to exchange node IAM roles.
- **Escape & host-probing primitives:** Invoking `nsenter`, `unshare`, or `setns`, reading `/proc/*/root` across namespace boundaries, or probing mounted runtime sockets (`/var/run/docker.sock`, `/run/containerd/containerd.sock`).
- **Fileless execution:** Calling `memfd_create("kworker", MFD_CLOEXEC)` followed by `execveat(..., AT_EMPTY_PATH)` to run ELF payloads out of anonymous `shmem` RAM pages. Because nothing hits the container's `overlayfs` `upperdir`, file-integrity checks on disk remain blind while kernel tracepoints still catch the execution.

---

## Inside Falco's `modern_ebpf` CO-RE Pipeline

Older Falco deployments relied on out-of-tree kernel modules (`kmod`), which risked kernel panics on managed node upgrades and are blocked entirely on immutable container OSes like Bottlerocket, Talos, or Google Container-Optimized OS. On Linux kernels ≥ 5.8 compiled with `CONFIG_DEBUG_INFO_BTF=y`, Falco's **`modern_ebpf`** engine embeds **CO-RE (Compile Once – Run Everywhere)** eBPF bytecode directly in the userland binary. At startup, `libbpf` reads `/sys/kernel/btf/vmlinux` and relocates kernel struct field offsets dynamically—no kernel headers package, no DKMS compiler container, and no runtime `clang` toolchain on production nodes:

```text
  Pod Syscall (execve / openat / connect)
         |
         v
  Kernel Tracepoints (sched/sched_process_exec, raw_syscalls/sys_enter)
         |
         v
  CO-RE eBPF Ring Buffer (per-CPU / shared ringbuf, BTF-relocated)
         |
         v
  Falco Userland Engine + CRI Enrichment (containerd.sock / crio.sock)
    |-- Adds k8s.ns.name, k8s.pod.name, container.image.digest
    '-- Evaluates falco_rules.local.yaml -> Falcosidekick -> SIEM
```

Understanding *which* syscalls Falco instruments helps you balance visibility against CPU overhead. High-frequency data-plane calls like `read()` and `write()` would saturate ring buffers on busy nodes, so runtime engines focus on control-plane state transitions (`execve`, `openat`, `connect`, `socket`, `ptrace`, `setuid`). Even then, two operational failure modes trip up production clusters if you skip baseline tuning:

1. **Ring-Buffer Drops Under Burst Traffic:** Busy ingress gateways, Kafka consumers, or CI runners generate tens of thousands of `openat`/`connect` syscalls per second. If `cpusForEachBuffer` and `bufSizePreset` are undersized, the kernel ring buffer drops events silently, creating blind spots right during incident spikes.
2. **Noisy Default Rulesets:** Turning on every default rule without filtering `container.id != host` or known init/sidecar wrappers floods your SOC with cronjob and readiness-probe noise until responders mute alerts entirely.
3. **Spoofed Process Names (`comm` vs. `exepath`):** In Linux, `proc.name` reads the 15-byte `comm` field inside `task_struct`, which an unprivileged process can overwrite at runtime via `prctl(PR_SET_NAME)` or `argv[0]`. Always inspect `proc.exepath` (resolved from the kernel's `dentry` path) alongside `proc.name` so a renamed `/tmp/healthcheck` binary or `/memfd:` payload cannot impersonate a legitimate daemon.

---

## Tuning Helm Configuration & High-Signal Rules

### 1. Enabling `modern_ebpf` with Structured JSON Output

In your Helm `values.yaml`, select `modern_ebpf`, size the ring buffers for high-throughput nodes, and emit JSON with MITRE tags for SIEM correlation:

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

### 2. Tight Behavioral Rules (`falco_rules.local.yaml`)

Scope custom rules to production namespaces (`prod-*`) and match on immutable image repositories or digests rather than ephemeral pod names. Notice the subtlety around `proc.exepath` vs. `proc.name` and binary renaming: checking both process names and escape syscalls catches attackers who copy `/bin/sh` to `/tmp/healthcheck` or invoke `memfd_create`:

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
    (proc.name in (sh, bash, dash, zsh, ash, busybox) or
     proc.exepath startswith "/memfd:") and
    container.image.repository in (prod_distroless_images)
  output: >
    Shell or memfd execution in immutable pod (user=%user.name ns=%k8s.ns.name
    pod=%k8s.pod.name image=%container.image.repository:%container.image.tag
    digest=%container.image.digest parent=%proc.pname exe=%proc.exepath cmd=%proc.cmdline)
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
  desc: Detect nsenter, unshare, or container runtime socket inspection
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

Be careful with legitimate operational tooling and multi-container pods: ephemeral debug containers launched via `kubectl debug` attach to a target pod's PID/network namespace using a separate debug image, and `initContainers` often run shell scripts before the main distroless app starts. Scope exceptions tightly to `(k8s.ns.name, container.image.digest, proc.pname)` rather than widening `prod_distroless_images` or disabling rules across an entire namespace.

Also watch for **sidecar credential sharing** inside multi-container pods. By default, every container in a pod shares the same network namespace (loopback `127.0.0.1`) and mounts the pod's ServiceAccount token unless `automountServiceAccountToken: false` is set. If an ingress Envoy or logging sidecar suffers RCE while sharing a namespace with a privileged main container, `container.id` differs even though `k8s.pod.name` matches—another reason to emit both `container.image.repository` and `container.image.digest` in every Falco alert template.

---

## Staging Verification, Drop Metrics & SIEM Payloads

Before rolling rules out cluster-wide, verify BTF support on your node pool, confirm the DaemonSet initialized `modern_ebpf` cleanly, check Prometheus drop counters under realistic load, and trigger a controlled staging test:

```bash
# 1. Confirm BTF kernel metadata and modern_ebpf driver initialization
kubectl -n falco logs daemonset/falco -c falco --tail=30 | grep -E "modern_ebpf|Enabled event|btf"

# 2. Check Falco Prometheus metrics for ring-buffer drops (must stay 0)
kubectl -n falco exec daemonset/falco -c falco -- \
  curl -s http://127.0.0.1:8765/metrics | grep -E "falco_ebpf_drops|scap_n_drops"

# 3. Trigger a controlled test in an authorized staging namespace
kubectl -n prod-sandbox exec deploy/payment-api -- /bin/sh -c "id"
```

When running the `kubectl exec` check above, pay attention to `proc.pname`: `containerd-shim` spawns the `sh -c id` process directly instead of the application server, which gives incident responders an instant signal distinguishing an administrative `kubectl exec` session from an RCE child process (`java -> sh` or `node -> sh`). Also verify whether your cluster forwards Kubernetes API audit logs alongside Falco syscall events—correlating a `pods/exec` audit entry with the corresponding kernel `execve` trace proves who authorized the session, while an unauthenticated shell spawn lacking any API audit record points directly to in-container exploitation. Verify that Falcosidekick forwards that complete Kubernetes lineage to your SIEM:

```json
{
  "priority": "Critical",
  "rule": "Shell Spawned in Immutable Production Pod",
  "time": "2026-03-20T09:14:22.418204Z",
  "output_fields": {
    "k8s.ns.name": "prod-sandbox",
    "k8s.pod.name": "payment-api-6d8f9c7b4-xk2lp",
    "container.image.repository": "ghcr.io/org/payment-api",
    "proc.pname": "containerd-shim",
    "proc.exepath": "/bin/sh",
    "proc.cmdline": "sh -c id"
  }
}
```

---

## Coupling Detection with Hard Prevention

Detection alone buys time; combining it with Kubernetes prevention removes entire classes of post-exploitation before a syscall ever needs alerting:

- **Enforce `Restricted` Pod Security Standards:** Set `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true`, and `capabilities.drop: ["ALL"]` so attackers cannot drop tools into `/usr/local/bin` or retain capabilities. Setting `allowPrivilegeEscalation: false` toggles the kernel `PR_SET_NO_NEW_PRIVS` flag on the process, blocking SUID/SGID binaries and file capabilities permanently across all future `execve` calls.
- **Disable unneeded ServiceAccount auto-mounts:** Set `automountServiceAccountToken: false` on every workload that doesn't call the Kubernetes API, eliminating the JWT file completely from `/var/run/secrets`.
- **Block IMDS egress at the CNI layer:** Apply a default NetworkPolicy denying egress to `169.254.169.254/32` unless a pod explicitly requires node metadata, and enforce IMDSv2 hop-limit tokens where cloud VMs require metadata access.
- **Graduate critical invariants to inline enforcement:** Once rules show zero false positives over 14 days in staging and production, pair Falco alerting with **Cilium Tetragon** `TracingPolicy` or custom `seccomp` profiles to terminate forbidden syscalls synchronously in-kernel rather than only alerting asynchronously after execution completes.

Until next time — keep your kernel probes quiet for SREs and loud for attackers — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/leviathan/sui.gif)
