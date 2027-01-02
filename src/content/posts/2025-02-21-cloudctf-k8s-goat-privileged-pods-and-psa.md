---
title: "Cloud CTF — Kubernetes Goat: Pod Security Admission (Restricted Profile)"
description: "Enforcing runAsNonRoot, readOnlyRootFilesystem, and dropping ALL Linux capabilities — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-04-19"
slug: "cloudctf-k8s-goat-privileged-pods-and-psa"
category: "Linux"
series: "cloudctf"
seriesOrder: 6
difficulty: "Intermediate"
tags: ["cloudctf", "kubernetes", "docker", "priv-esc"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 7
---

Run `grep CapEff /proc/self/status` inside a seemingly ordinary monitoring pod in Kubernetes Goat and you might see `000001ffffffffff` staring back at you, alongside `/dev/sda1` sitting directly under `/dev`. That single hex mask means the container boundary is already gone: any application-layer RCE inside that pod turns straight into root on the worker node.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## What `privileged: true` Actually Unlocks in the Kernel

A Linux container is not a hypervisor boundary. Isolation rests on four kernel primitives working together: namespaces (`pid`, `mnt`, `net`, `ipc`, `uts`, `user`, `cgroup`), cgroup resource and device controls, the Linux capability bitmask, and a seccomp-BPF syscall filter (often paired with AppArmor or SELinux).

When a manifest sets `privileged: true`, the container runtime disables almost all of those guardrails at once:

```text
  Default / Restricted Pod                     Privileged / Host-Mounted Pod
+---------------------------+                +----------------------------------+
| UID 10001 (non-root)      |                | UID 0 (root)                     |
| CapEff: 0000000000000000  |                | CapEff: 000001ffffffffff         |
| NoNewPrivs: 1             |                | Device cgroup: allow all (rwm)   |
| Seccomp: 2 (filter mode)  |                | Seccomp/AppArmor: disabled       |
| Private PID + Mount NS    |                | hostPID / hostPath: / or sock    |
+-------------+-------------+                +----------------+-----------------+
              |                                               |
              v (syscalls filtered)                           v (direct host access)
        [ Linux Kernel ]                                [ Linux Kernel + Node FS ]
```

Because `CapEff` holds every capability—including `CAP_SYS_ADMIN`, `CAP_SYS_MODULE`, and `CAP_DAC_OVERRIDE`—and the device cgroup allows raw block access, a shell inside the pod can mount the host root filesystem, load kernel modules, or abuse cgroup `release_agent` hooks. Even without `privileged: true`, a pod with `hostPID: true` and `CAP_SYS_PTRACE` can inspect host processes, while mounting `/var/run/containerd/containerd.sock` or `/` via `hostPath` lets an attacker read node kubelet credentials and every `Secret` scheduled onto that node.

---

## Hunting Escape Surfaces in Kubernetes Goat

Before enforcing admission rules, you need an accurate inventory of what is already running. In a Kubernetes Goat lab cluster, `kubectl` piped into `jq` quickly surfaces pods that share host namespaces, enable privilege escalation, mount host paths, or retain dangerous capabilities:

```bash
# Enumerate pods with privileged containers, host namespaces, hostPath mounts, or dangerous caps
kubectl get pods -A -o json | jq -r '
  .items[] | {
    ns: .metadata.namespace,
    pod: .metadata.name,
    hostPID: (.spec.hostPID // false),
    hostNetwork: (.spec.hostNetwork // false),
    hostIPC: (.spec.hostIPC // false),
    saToken: (.spec.automountServiceAccountToken // true),
    privileged: ([.spec.containers[].securityContext.privileged // false] | any),
    allowPrivEsc: ([.spec.containers[].securityContext.allowPrivilegeEscalation // true] | any),
    addedCaps: ([.spec.containers[].securityContext.capabilities.add[]?] | unique),
    hostPaths: ([.spec.volumes[]?.hostPath?.path // empty])
  } | select(
    .hostPID or .hostNetwork or .hostIPC or .privileged or
    (.addedCaps | length > 0) or (.hostPaths | length > 0)
  )'
```

In vulnerable lab deployments such as `system-monitor` or `health-check`, this query immediately flags pods running with `privileged: true` or mounting `/var/run/docker.sock` and `/host` straight into the container filesystem. Also pay attention to `allowPrivEsc`: if `allowPrivilegeEscalation` is omitted in a manifest, Kubernetes defaults it to `true`—meaning a setuid binary inside the image (like `sudo` or a misconfigured helper) can still elevate privileges unless `NoNewPrivs` is locked down.

---

## How Pod Security Admission Gates the API Server

Kubernetes removed the deprecated `PodSecurityPolicy` (PSP) resource in v1.25 and replaced it with **Pod Security Admission (PSA)**, a built-in admission controller compiled directly into `kube-apiserver`. Instead of juggling custom CRD bindings, PSA evaluates every incoming Pod specification against three standardized profiles defined in the Kubernetes Pod Security Standards:

- **`privileged`:** Unrestricted; intended only for core node daemons like CNI plugins or CSI storage drivers.
- **`baseline`:** Blocks known host-escape vectors (`privileged: true`, `hostPID`, `hostNetwork`, `hostPath` volumes, dangerous `capabilities.add`, and hostPorts) while still allowing containers to run as UID 0 if the image requires it.
- **`restricted`:** Builds on `baseline` by requiring non-root execution (`runAsNonRoot: true`), `allowPrivilegeEscalation: false`, `capabilities.drop: ["ALL"]`, and an explicit `seccompProfile` (`RuntimeDefault` or `Localhost`).

PSA applies per Namespace through labels across three independent modes: `enforce` (rejects violating Pods), `audit` (permits creation but writes a `pod-security.kubernetes.io/audit-violations` annotation into the API audit event), and `warn` (prints a warning back to `kubectl` callers). Rolling out `warn` and `audit` before flipping `enforce: restricted` avoids a nasty operational surprise: if a `Deployment` fails `enforce`, the `Deployment` object itself still succeeds (`201 Created`), while the underlying `ReplicaSet` controller silently fails to create Pods until you inspect `kubectl describe rs`.

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: production-apps
  labels:
    pod-security.kubernetes.io/enforce: restricted
    pod-security.kubernetes.io/enforce-version: v1.30
    pod-security.kubernetes.io/audit: restricted
    pod-security.kubernetes.io/audit-version: v1.30
    pod-security.kubernetes.io/warn: restricted
    pod-security.kubernetes.io/warn-version: v1.30
```

Testing an unhardened manifest with `--dry-run=server` proves the API server runs PSA prior to persistence:

```bash
kubectl apply -n production-apps --dry-run=server -f legacy-pod.yaml
# Error from server (Forbidden): error when creating "legacy-pod.yaml":
# pods "legacy-app" is forbidden: violates PodSecurity "restricted:v1.30":
# allowPrivilegeEscalation != false (container "web" must set securityContext.allowPrivilegeEscalation=false),
# unrestricted capabilities (container "web" must set securityContext.capabilities.drop=["ALL"]),
# runAsNonRoot != true (pod or container "web" must set securityContext.runAsNonRoot=true),
# seccompProfile (pod or container "web" must set securityContext.seccompProfile.type to "RuntimeDefault" or "Localhost")
```

---

## Hardening a Real Deployment Under `restricted:v1.30`

Satisfying the `restricted` profile is the baseline; pairing it with `readOnlyRootFilesystem: true` and disabling unnecessary Kubernetes API tokens prevents post-exploitation tool drops and lateral movement if the application itself has an RCE bug:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: hardened-api
  namespace: production-apps
spec:
  replicas: 2
  selector:
    matchLabels:
      app: hardened-api
  template:
    metadata:
      labels:
        app: hardened-api
    spec:
      automountServiceAccountToken: false
      securityContext:
        runAsNonRoot: true
        runAsUser: 10001
        runAsGroup: 10001
        fsGroup: 10001
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: api
          image: ghcr.io/example/hardened-api:1.4.2
          ports:
            - containerPort: 8080
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
          volumeMounts:
            - name: tmp-scratch
              mountPath: /tmp
      volumes:
        - name: tmp-scratch
          emptyDir:
            sizeLimit: 64Mi
```

A few details matter in practice here. First, setting `fsGroup: 10001` ensures kubelet sets group ownership on mounted volumes (`emptyDir`, PVCs) so the non-root process can write to `/tmp` without falling back to world-writable permissions. Second, `containerPort: 8080` avoids binding privileged ports (`< 1024`), because `capabilities.drop: ["ALL"]` strips `CAP_NET_BIND_SERVICE`—if an image truly needs port `80` or `443`, `restricted` only permits adding `NET_BIND_SERVICE` back explicitly rather than keeping default capabilities. Third, `sizeLimit: 64Mi` on `emptyDir` prevents an attacker (or runaway logger) from filling the node's ephemeral disk and triggering pod eviction across neighbors.

---

## Kernel Verification & Subtle Rollout Gotchas

Once the deployment rolls out, verify that the Linux kernel actually applied the requested flags inside the live process rather than trusting the YAML alone:

```bash
kubectl exec -n production-apps deploy/hardened-api -- sh -c '
  id
  grep -E "^(Uid|Gid|NoNewPrivs|CapPrm|CapEff|CapBnd|Seccomp):" /proc/self/status
  touch /etc/probe 2>&1 || true
'
# uid=10001 gid=10001 groups=10001
# NoNewPrivs:     1
# CapPrm: 0000000000000000
# CapEff: 0000000000000000
# Seccomp:        2
# touch: /etc/probe: Read-only file system
```

`NoNewPrivs: 1` confirms `execve` cannot honor setuid/setgid bits on binaries inside the container, `CapEff: 0000000000000000` proves all capabilities are dropped, and `Seccomp: 2` verifies BPF filter mode (`SECCOMP_MODE_FILTER`) is active rather than disabled (`0`).

Watch out for four common edge cases when rolling this into live clusters:

1. **Existing Pods are untouched:** Adding `enforce: restricted` to a Namespace only evaluates *new* Pod admission requests. Already-running privileged pods stay alive until you run `kubectl rollout restart` or drain the node.
2. **Init and ephemeral containers count:** PSA checks `initContainers` and `ephemeralContainers` (`kubectl debug`) too. An init container running as root to `chown` a volume will fail `restricted` admission unless converted or moved out.
3. **Runtime scratch directories:** Applications like NGINX, Gunicorn, or JVM services routinely write PID files, caches, or JIT artifacts to `/var/cache/nginx`, `/var/run`, or `/tmp`. Test with `readOnlyRootFilesystem: true` in staging with `emptyDir` mounts covering every writable path.
4. **Control-plane `audit` vs `enforce` parity:** Note that `readOnlyRootFilesystem` and `automountServiceAccountToken: false` are *not* enforced by Kubernetes' built-in `restricted` PSA profile—they require your own admission policy.

---

## Detection & Cluster-Wide Guardrails

PSA stops basic container breakouts at admission time, but defense in depth still needs policy enforcement and audit alerts for the gaps PSA does not cover:

- **Pair PSA with Kyverno or OPA Gatekeeper:** Enforce `readOnlyRootFilesystem: true`, deny `automountServiceAccountToken: true` by default, and block `CAP_NET_RAW` (which `restricted` forbids anyway, though `baseline` allows it for packet crafting/ARP spoofing).
- **Alert on PSA audit violations and exemptions:** Stream `kube-apiserver` audit logs to your SIEM and alert whenever `annotations["pod-security.kubernetes.io/audit-violations"]` appears, or whenever a Namespace's `pod-security.kubernetes.io/enforce` label is downgraded to `baseline` or `privileged`.
- **Monitor `pods/ephemeralcontainers` subresource calls:** Attackers with RBAC `update` on `pods/ephemeralcontainers` can attach debug containers into running namespaces; restrict that subresource strictly to break-glass SRE roles.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
