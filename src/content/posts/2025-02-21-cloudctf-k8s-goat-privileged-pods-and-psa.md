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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 💙☄️ Container isolation in Kubernetes is only as strong as the `securityContext` your admission controller permits. In Kubernetes Goat, one of the fastest ways a web RCE escalates to full node compromise is landing inside an overly permissive pod. Let's trace why those pods break out and how **Pod Security Admission (PSA)** stops them at the API server gate.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Lab Setup: Privileged Pods in Kubernetes Goat

A Linux container is not a hardware VM; it is a set of kernel namespaces (`pid`, `mnt`, `net`, `ipc`, `uts`, `user`), cgroups, capabilities, and a seccomp filter. When a Kubernetes manifest disables those boundaries — for instance via `privileged: true`, `hostPID: true`, `hostNetwork: true`, or a sensitive `hostPath` mount — a process inside the container shares kernel privileges directly with the underlying worker node.

In a Kubernetes Goat lab cluster, you can immediately audit running pods for these high-risk attributes using `kubectl` and `jq`:

```bash
# Enumerate pods with privileged containers, host namespaces, or hostPath mounts
kubectl get pods -A -o json | jq -r '
  .items[] | {
    ns: .metadata.namespace,
    pod: .metadata.name,
    hostPID: (.spec.hostPID // false),
    hostNetwork: (.spec.hostNetwork // false),
    privileged: ([.spec.containers[].securityContext.privileged // false] | any),
    hostPaths: ([.spec.volumes[]?.hostPath?.path // empty])
  } | select(.hostPID or .hostNetwork or .privileged or (.hostPaths | length > 0))'
```

In vulnerable lab deployments like `system-monitor` or `health-check`, this query flags pods running with `privileged: true` or mounting `/var/run/docker.sock` / `/host` directly into the container filesystem.

---

## Inspecting Host Escape Surfaces

Why is `privileged: true` (or retaining `CAP_SYS_ADMIN` with `hostPID: true`) so fatal? Inside a privileged container, `CapEff` equals `000001ffffffffff` (every Linux capability enabled), device cgroup restrictions are lifted, and seccomp/AppArmor profiles are bypassed. Even without `privileged: true`, mounting `/var/run/containerd/containerd.sock` or `/` via `hostPath` allows reading node-level kubelet credentials and every Secret mounted on that node.

Rather than chasing individual bad flags with brittle admission scripts, Kubernetes v1.25+ replaced the deprecated `PodSecurityPolicy` (PSP) with the built-in **Pod Security Admission (PSA)** controller, which enforces three standardized profiles: `privileged`, `baseline`, and `restricted`.

---

## Enforcing Pod Security Admission at the Namespace Boundary

PSA is configured via labels directly on each Namespace, supporting three independent modes:

- **`enforce`:** Rejects non-compliant pods at admission time.
- **`audit`:** Admits the pod but records a policy violation annotation in the Kubernetes audit log.
- **`warn`:** Returns a user-facing warning on `kubectl apply` without blocking deployment.

Using `warn` and `audit` before flipping `enforce: restricted` prevents unexpected downtime during rollout:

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

Testing a non-compliant manifest against this namespace via server-side dry-run immediately demonstrates the API server rejection:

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

## Refactoring a Workload to Pass the Restricted Profile

To satisfy `restricted:v1.30` while also locking down the container filesystem against post-exploitation persistence, combine PSA-mandated fields with `readOnlyRootFilesystem: true` and an ephemeral `emptyDir` for scratch writes:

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

Notice `automountServiceAccountToken: false` as well: if the pod does not call the Kubernetes API, removing the projected token eliminates lateral movement via `kubectl` / API requests if the app itself has an RCE bug.

---

## Runtime Verification & Operational Gotchas

Once the pod is running, verify the kernel enforcement state inside the container:

```bash
kubectl exec -n production-apps deploy/hardened-api -- sh -c '
  id
  grep -E "^(CapEff|Seccomp|NoNewPrivs):" /proc/self/status
  touch /etc/probe 2>&1 || true
'
# uid=10001 gid=10001 groups=10001
# NoNewPrivs:     1
# CapEff: 0000000000000000
# Seccomp:        2
# touch: /etc/probe: Read-only file system
```

`NoNewPrivs: 1` confirms `setuid` binaries cannot elevate privileges, `CapEff: 0000000000000000` proves all capabilities are dropped, `Seccomp: 2` verifies filter mode (`RuntimeDefault`) is active, and `/etc` is immutable. Keep in mind that `Deployment` updates only enforce PSA on **newly created Pods** — always trigger a `kubectl rollout restart` after labeling an existing namespace, and ensure your `emptyDir` mounts cover any paths (like `/var/cache/nginx` or `/tmp`) your runtime writes to at startup.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
