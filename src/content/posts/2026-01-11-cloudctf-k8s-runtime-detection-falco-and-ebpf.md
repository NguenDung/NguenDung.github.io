---
title: "Cloud CTF — Kubernetes Runtime Security with eBPF, Tetragon & Falco"
description: "Detecting unexpected shells, sensitive file reads, and outbound sockets at kernel level — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-02-26"
slug: "cloudctf-k8s-runtime-detection-falco-and-ebpf"
category: "Forensics"
series: "cloudctf"
seriesOrder: 8
difficulty: "Advanced"
tags: ["cloudctf", "kubernetes", "ebpf", "blue-team"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 7
---

A pod can pass Pod Security Admission's `restricted` profile, run as UID `10001`, drop every Linux capability, and lock down `/` read-only—and still get compromised within milliseconds by an application-level SSRF or template injection. Once inside, the attacker either drops into `/bin/sh` or opens `/var/run/secrets/kubernetes.io/serviceaccount/token` straight from Python or Node without ever touching `execve`. Static admission checks stop before the pod starts; catching post-exploitation behavior requires kernel-level telemetry.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## Why Userspace Hooks Miss Container Breakouts

Userspace security agents relying on `LD_PRELOAD` or `ptrace` sit inside—or alongside—the same container boundary the attacker already owns. Statically linked Go binaries ignore `LD_PRELOAD` completely, and high-frequency `ptrace` traps wreck container throughput.

**eBPF** moves observation into the Linux kernel itself, outside the container's PID and mount namespaces. Before loading any bytecode, the in-kernel **eBPF verifier** runs static path analysis to prove every loop is bounded, stack depth stays within 512 bytes, and every pointer dereference (`task_struct`, `struct file`, `struct sock`) is type-checked and null-guarded. Once attached to kernel tracepoints, kprobes, or Linux Security Module (LSM) hooks, the program extracts container identity from the current task's cgroup inode and PID namespace, then emits structured records into a lockless `BPF_MAP_TYPE_RINGBUF` shared page ring:

```text
  [ Container Process ] ---> syscall / LSM hook (execve, security_file_open, tcp_connect)
                                    |
        +---------------------------+---------------------------+
        | (Falco: tracepoint / modern_ebpf)                     | (Tetragon: kprobe / LSM + eBPF maps)
        v                                                       v
  [ Ring Buffer ] -> [ Userspace Rule Engine ]          [ In-Kernel Selector Maps ]
                          |                                     |
                          v                                     +--> Drop noise in kernel
                    SIEM / Alerts                               +--> Optional Sigkill before return
```

On high-throughput nodes executing tens of thousands of syscalls per second, that ring-buffer boundary becomes the primary CPU bottleneck. If every `openat` and `read` event copies arguments across the kernel-userspace boundary before filtering, ring buffer drops start masking real attacker activity during bursty container traffic.

That architectural split explains why teams often pair **Falco** and **Cilium Tetragon** differently: Falco streams rich syscall records into an expressive userspace rule engine (`libsysdig` / `libscap`) for broad behavioral coverage and fast rule iteration, while Tetragon compiles `TracingPolicy` selectors directly into eBPF hash/LPM-trie maps inside the kernel—dropping benign syscalls before allocating a ring-buffer slot and optionally terminating offending processes synchronously with `Sigkill` before the kernel returns control to userspace.

---

## Writing Low-Noise Falco Rules with Lineage Context

Falco's `modern_ebpf` driver reads `task_struct` cgroup and namespace IDs directly via CO-RE (Compile Once – Run Everywhere) BTF without compiling out-of-tree kernel modules on every node OS upgrade, then joins kernel events against CRI container metadata (`k8s.pod.name`, `k8s.ns.name`, `container.image.repository`). When tuning Falco in Cloud CTF labs, pay attention to event drops (`falco_events_dropped` Prometheus metric): increasing the per-CPU ring buffer size or narrowing syscall interest sets prevents attackers from blinding alerts with a noisy fork loop.

Two high-signal Cloud CTF indicators are interactive shell spawns inside single-binary microservices and unexpected reads of the projected ServiceAccount JWT:

```yaml
- list: allowed_sa_token_readers
  items: [kube-proxy, coredns, fluent-bit, app-server]

- rule: Shell Spawned Inside Production Workload
  desc: Detects sh/bash/dash execution inside non-debug containers
  condition: >
    spawned_process and container and
    k8s.ns.name in (prod, payments) and
    proc.name in (sh, bash, dash, ash, zsh) and
    not proc.pname in (entrypoint.sh)
  output: >
    Unexpected shell in pod (user=%user.name pod=%k8s.pod.name
    ns=%k8s.ns.name exe=%proc.exepath cmd=%proc.cmdline
    parent=%proc.pname image=%container.image.repository)
  priority: WARNING
  tags: [container, shell, mitre_execution]

- rule: Kubernetes ServiceAccount Token Read by Untrusted Binary
  desc: Detects processes other than the primary service reading the mounted SA JWT
  condition: >
    open_read and container and
    fd.name startswith /var/run/secrets/kubernetes.io/serviceaccount and
    not proc.name in (allowed_sa_token_readers)
  output: >
    Suspicious SA token read (pod=%k8s.pod.name ns=%k8s.ns.name
    exe=%proc.exepath cmd=%proc.cmdline file=%fd.name)
  priority: CRITICAL
  tags: [k8s, credential_access]
```

Two practical details keep these rules reliable in production:

- **Log `proc.exepath` alongside `proc.name`:** An attacker can overwrite `argv[0]` via `execve` to masquerade as `app-server`, whereas `proc.exepath` resolves the actual executed binary path from the kernel's `mm->exe_file` struct. Similarly, remember that raw `execve` tracepoints capture arguments before `#!` shebang interpreters finish resolving, while LSM hooks (`security_bprm_check`) inspect the resolved `linux_binprm->file` binary and interpreter together.
- **Filter by namespace and parent process:** Without excluding legitimate wrapper scripts (`entrypoint.sh`) or limiting scope to non-debug namespaces, readiness probes and init jobs will bury SOC analysts in noise within minutes.

---

## Kernel-Space Filtering & Synchronous Prevention with Tetragon

When an RCE executes inside an app runtime that never spawns `/bin/sh`—for example, a compromised Node or Python process reading `/var/run/secrets/kubernetes.io/serviceaccount/token` or calling `connect()` against AWS/GCP/Azure IMDS (`169.254.169.254`)—userspace alerting alone arrives *after* the HTTP response returns the credential.

Tetragon's `TracingPolicyNamespaced` CRD lets you attach directly to kernel functions (`security_file_open`, `tcp_connect`) and filter inside eBPF maps:

```yaml
apiVersion: cilium.io/v1alpha1
kind: TracingPolicyNamespaced
metadata:
  name: detect-sa-token-and-imds
  namespace: prod
spec:
  kprobes:
    - call: "security_file_open"
      syscall: false
      args:
        - index: 0
          type: "file"
      selectors:
        - matchArgs:
            - index: 0
              operator: "Prefix"
              values:
                - "/var/run/secrets/kubernetes.io/serviceaccount"
          matchBinaries:
            - operator: "NotIn"
              values:
                - "/usr/local/bin/app-server"
    - call: "tcp_connect"
      syscall: false
      args:
        - index: 0
          type: "sock"
      selectors:
        - matchArgs:
            - index: 0
              operator: "DAddr"
              values:
                - "169.254.169.254/32"
          matchActions:
            - action: Sigkill
```

Hooking `security_file_open` instead of the raw `sys_enter_openat` syscall solves a classic detection bypass. At `openat` entry, the kernel only sees an unparsed userspace pointer—which an attacker can obscure with `../../../var/run/...`, relative working directories, symlinks, or TOCTOU pointer swaps between threads. By the time `security_file_open` runs, the VFS has already walked the dentry tree and constructed the canonical `struct file *`, so Tetragon inspects the resolved path in kernel memory. Likewise, `tcp_connect` inspects the `struct sock` destination address regardless of whether the client dialed raw IP, IPv4-mapped IPv6, or a local DNS rebinding trick.

---

## Live Verification & Avoiding Production Footguns

Never deploy `Sigkill` straight into production without observing your workload baseline in audit mode first. Strip `matchActions` temporarily, apply the policy in a staging namespace, confirm the eBPF programs loaded cleanly, and generate both normal probe traffic and a controlled violation:

```bash
# 1. Verify BTF is available on nodes and confirm Tetragon eBPF programs are loaded
ls -l /sys/kernel/btf/vmlinux
kubectl -n kube-system exec ds/tetragon -c tetragon -- bpftool prog list | grep -E "tetragon|tracepoint"

# 2. Apply the audit policy and stream compact kernel telemetry
kubectl apply -f detect-sa-token-and-imds.yaml
kubectl -n kube-system exec ds/tetragon -c tetragon -- \
  tetra getevents -n prod -o compact

# 3. Trigger a test token read in a separate terminal
kubectl -n prod exec deploy/demo-api -- /bin/sh -c "cat /var/run/secrets/kubernetes.io/serviceaccount/token >/dev/null"
```

Tetragon emits structured JSON binding the exact `exec_id`, parent binary, pod metadata, and resolved kernel file argument:

```json
{
  "process_kprobe": {
    "process": {
      "exec_id": "bm9kZS0xOjE5ODQ3MzI6MTQ0MDU=",
      "pid": 14405,
      "binary": "/bin/cat",
      "arguments": "/var/run/secrets/kubernetes.io/serviceaccount/token",
      "pod": {
        "namespace": "prod",
        "name": "demo-api-6d9f8c7b4-xk2lp"
      }
    },
    "parent": { "binary": "/bin/sh" },
    "function_name": "security_file_open",
    "args": [{ "file_arg": { "path": "/var/run/secrets/kubernetes.io/serviceaccount/token" } }],
    "action": "KPROBE_ACTION_POST"
  }
}
```

Keep three real-world failure modes in mind before flipping enforcement on:

1. **Killing PID 1 triggers `CrashLoopBackOff`:** If your rule matches the main microservice binary (`matchBinaries` misconfigured or an in-process RCE trips `Sigkill` on `app-server`), Tetragon kills PID 1, restarting the entire pod repeatedly. Baseline sidecars, health checkers, and runtime interpreters thoroughly in audit mode first.
2. **In-process token reads from the primary binary:** Because `app-server` itself might legitimately read its own SA token at startup, `NotIn: ["/usr/local/bin/app-server"]` won't catch an in-process RCE inside `app-server`. Pair file-open rules with outbound `tcp_connect` rules watching unexpected connections to the Kubernetes API VIP (`10.96.0.1/32` or cluster CIDR) and IMDS (`169.254.169.254/32`).
3. **Containerized debugging tools:** SRE troubleshooting via `kubectl exec` or `kubectl debug` looks identical to an attacker shell at the syscall layer; document approved debug workflows or enforce RBAC + audit alerts on `pods/exec`.
4. **Cgroup v1 vs. v2 container correlation:** Older worker kernels running legacy cgroup v1 hierarchies without BTF (`/sys/kernel/btf/vmlinux`) break CO-RE relocations; verify node kernel versions (`5.8+` recommended for `BPF_MAP_TYPE_RINGBUF` and full CO-RE) before rolling out `modern_ebpf` or Tetragon DaemonSets cluster-wide.

---

## Operational Hardening & Telemetry Pipeline

- **Eliminate tokens before detecting theft:** Set `automountServiceAccountToken: false` on pods that never talk to the Kubernetes API—the strongest detection is having no credential mounted at `/var/run/secrets/kubernetes.io/serviceaccount`.
- **Baseline 7–14 days in audit mode:** Capture weekly cronjobs, log shippers, and init containers before adding `Sigkill` actions.
- **Correlate `exec_id` across stages:** Forward Falco (via Falcosidekick) or Tetragon JSON events to your SIEM and join on `exec_id` / `parent_exec_id` so one alert links the initial `execve`, the secret file read, and the outbound `tcp_connect` call.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/automation/sui.gif)
