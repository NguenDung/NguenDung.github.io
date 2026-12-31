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
readingTime: 5
---

Konbanwa, **SuiiKawaii** here! 💙✨ In **Cloud CTF — Kubernetes Runtime Security with eBPF, Tetragon & Falco**, admission controls and RBAC are only half the battle. Once an attacker exploits an application-layer RCE or SSRF inside an already-running pod, static Pod Security Admission (PSA) policies cannot stop them—you need kernel-level visibility into process execution, file opens, and outbound sockets.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## 1. Runtime Blind Spots in Hardened Clusters

Even a pod configured under Kubernetes' `Restricted` PSA profile (`runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true`, `capabilities.drop: ["ALL"]`) can still suffer severe post-exploitation abuse if the workload has a vulnerability:

- **Spawning interactive interpreters:** Running `/bin/sh`, `python3`, or `curl` inside a production microservice container that should only ever run a single Go or Node binary.
- **Reading mounted ServiceAccount credentials:** Opening `/var/run/secrets/kubernetes.io/serviceaccount/token` from an unexpected child process to pivot against the Kubernetes API server.
- **Unexpected egress sockets:** Initiating outbound `connect()` syscalls to cloud metadata endpoints (`169.254.169.254`) or external staging servers.

Traditional sidecar agents fail because attackers can disable or bypass userspace hooks. By attaching **eBPF** programs directly to kernel tracepoints and LSM/kprobe hooks, both **Falco** (modern eBPF driver) and **Cilium Tetragon** observe every syscall across all containers on a node from outside the container boundary.

---

## 2. Detecting Abuse with Falco Rules

Falco streams kernel syscall events from its eBPF ring buffer to userspace and evaluates expressive rule conditions enriched with Kubernetes pod/namespace metadata from the container runtime socket.

Below is a practical Falco rules file covering two classic Cloud CTF runtime indicators: spawning a shell inside an application pod and reading a mounted Kubernetes ServiceAccount token from a non-whitelisted binary:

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
    ns=%k8s.ns.name proc=%proc.cmdline parent=%proc.pname image=%container.image.repository)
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
    proc=%proc.name cmd=%proc.cmdline file=%fd.name)
  priority: CRITICAL
  tags: [k8s, credential_access]
```

Notice the crucial filtering on `k8s.ns.name` and `proc.name` / `proc.pname`. Without baselining legitimate startup scripts (`entrypoint.sh`), production readiness probes or init containers will flood your SIEM with false positives.

---

## 3. Kernel-Level Filtering & Enforcement with Tetragon

While Falco focuses on userspace rule evaluation and alerting, **Cilium Tetragon** pushes filtering logic directly into eBPF maps inside the kernel via `TracingPolicy` CRDs. Only matching events cross into userspace—dramatically lowering CPU overhead under heavy syscall rates—and Tetragon can optionally invoke `Sigkill` synchronously before the malicious syscall returns.

Here is a `TracingPolicyNamespaced` policy that monitors `security_file_open` for ServiceAccount token reads and `sys_connect` for metadata-service access (`169.254.169.254`):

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

Using `security_file_open` (an LSM hook receiving the resolved kernel `struct file *`) is strictly stronger than hooking raw `openat` path strings: **it defeats relative paths, symlinks, and `../` traversal tricks** because the kernel has already resolved the canonical dentry path.

---

## 4. Validating Telemetry in a Lab Namespace

Always verify both detection recall and baseline noise in an isolated lab namespace before enabling `Sigkill` in production. Deploy a test policy in audit mode (omit `matchActions: Sigkill` initially), trigger benign probe traffic alongside controlled test commands, and inspect Tetragon's structured output:

```bash
# Apply the audit policy to the lab namespace and stream compact kernel telemetry
kubectl apply -f detect-sa-token-and-imds.yaml
kubectl -n kube-system exec ds/tetragon -c tetragon -- \
  tetra getevents -n prod -o compact

# In a separate terminal, simulate an authorized read vs. unexpected shell access
kubectl -n prod exec deploy/demo-api -- /bin/sh -c "cat /var/run/secrets/kubernetes.io/serviceaccount/token >/dev/null"
```

Tetragon emits structured JSON correlating the exact container image, pod name, parent process lineage, and resolved file path:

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

---

## 5. Production Rollout Checklist

- **Start in audit mode, enforce incrementally:** Run new `TracingPolicy` rules without `Sigkill` for 7–14 days to capture cronjobs, sidecars, and debug tools in your baseline.
- **Disable unneeded token mounts first:** Set `automountServiceAccountToken: false` on pods that never call the Kubernetes API so there is no JWT to steal in the first place.
- **Hook resolved kernel objects over raw strings:** Prefer LSM/socket hooks (`security_file_open`, `tcp_connect`) over raw pathname string matching to resist path obfuscation.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
