---
title: "CTF Field Lab — Rootless Containers, Dropped Capabilities & Seccomp Profiles"
description: "Hands-on Linux container hardening lab demonstrating non-root Dockerfiles, --cap-drop=ALL, read-only root filesystems, and custom seccomp profiles."
pubDate: "2026-04-04"
slug: "ctf-lab-rootless-containers-and-seccomp-hardening"
category: "Linux"
series: "ctf-labs"
seriesOrder: 8
difficulty: "Intermediate"
tags: ["ctf-labs", "docker", "seccomp", "cloud-security", "linux"]
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ In this **CTF Field Lab**, we're walking through how to lock down Linux container runtimes using **rootless execution, dropped capabilities, immutable filesystems, and custom seccomp-BPF profiles** so an RCE inside a service stays trapped inside a tiny sandbox.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Lab Setup: Auditing a Privileged Container Image

Most container breakout challenges start the exact same way: an API bug gives you a shell inside a container, and you check `/proc/self/status` to see what kernel powers the runtime forgot to strip away.

In a default Docker container running as root, `CapEff` still grants `CAP_NET_RAW`, `CAP_CHOWN`, `CAP_DAC_OVERRIDE`, `CAP_SYS_CHROOT`, and more — and if someone mounted `/var/run/docker.sock` or ran `--privileged`, game over:

```bash
# Inside an unhardened default container
$ grep -E '^(Uid|NoNewPrivs|CapEff):' /proc/self/status
Uid:    0       0       0       0
NoNewPrivs:     0
CapEff: 00000000a80425fb

$ capsh --decode=00000000a80425fb
0x00000000a80425fb=cap_chown,cap_dac_override,cap_fowner,cap_fsetid,cap_kill,
cap_setgid,cap_setuid,cap_setpcap,cap_net_bind_service,cap_net_raw,
cap_sys_chroot,cap_mknod,cap_audit_write,cap_setfcap
```

Our goal in this lab is driving `CapEff` down to `0000000000000000`, setting `NoNewPrivs: 1`, running as a non-zero UID mapped inside a rootless user namespace, and restricting syscalls to the bare minimum required by the app.

---

## Rootless Execution & User Namespace Mapping

Even when a container runs as `USER 10001` inside its namespace, a rootful Docker daemon still runs as host `root`. Switching to **rootless Docker or rootless Podman** uses Linux `user_namespaces(7)` via `newuidmap` / `newgidmap` so container UID `0` maps to an unprivileged host subordinate UID (e.g., `100000`), and container UID `10001` maps to `110000` on the host.

That means even if an attacker somehow compromises the container runtime process, they hold zero host root privileges outside the namespace.

---

## Dropping Capabilities, Immutable Rootfs & Non-Root Dockerfiles

Hardening starts in the image build itself. Use a multi-stage `Dockerfile` so compilers, package managers, and debug shells never ship to production, and create an explicit unprivileged service account:

```dockerfile
# Stage 1: Build binary
FROM golang:1.23-alpine AS builder
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/webapi ./cmd/api

# Stage 2: Minimal distroless/scratch runtime with non-root user
FROM alpine:3.21
RUN addgroup -g 10001 -S appgroup \
 && adduser -u 10001 -S appuser -G appgroup \
 && rm -rf /var/cache/apk/*
COPY --from=builder --chown=10001:10001 /out/webapi /usr/local/bin/webapi
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/webapi"]
```

Notice we bind port `8080` instead of `80` so the service never needs `CAP_NET_BIND_SERVICE` (or on modern kernels >= 4.11 with `net.ipv4.ip_unprivileged_port_start=0` / rootless namespaces, it doesn't anyway).

---

## Crafting and Testing a Minimal Seccomp Profile

Docker's default seccomp profile blocks roughly 44 syscalls (`kexec_load`, `ptrace` on older kernels, `bpf`, `mount`), yet still leaves ~300 syscalls open. For a focused HTTP microservice, an allowlist profile (`SCMP_ACT_ERRNO`) shrinks the kernel attack surface dramatically:

```json
{
  "defaultAction": "SCMP_ACT_ERRNO",
  "defaultErrnoRet": 1,
  "archMap": [
    { "architecture": "SCMP_ARCH_X86_64", "subArchitectures": ["SCMP_ARCH_X86", "SCMP_ARCH_X32"] }
  ],
  "syscalls": [
    {
      "names": [
        "read", "write", "openat", "close", "fstat", "newfstatat", "lseek",
        "mmap", "mprotect", "munmap", "brk", "rt_sigaction", "rt_sigprocmask",
        "rt_sigreturn", "ioctl", "pread64", "nanosleep", "clock_nanosleep",
        "socket", "connect", "accept4", "bind", "listen", "getsockname",
        "setsockopt", "sendto", "recvfrom", "epoll_create1", "epoll_ctl",
        "epoll_pwait", "clone", "futex", "execve", "exit", "exit_group",
        "getpid", "getuid", "getgid", "geteuid", "getegid", "getrandom",
        "arch_prctl", "set_tid_address", "set_robust_list", "rseq"
      ],
      "action": "SCMP_ACT_ALLOW"
    }
  ]
}
```

Any attempt to invoke `unshare`, `mount`, `ptrace`, `keyctl`, or `init_module` returns `-EPERM` immediately before reaching kernel subsystem handlers.

---

## Runtime Verification & CI Gate

Launch the container in rootless Podman or Docker with `--cap-drop=ALL`, `--read-only`, `no-new-privileges`, a `noexec` `/tmp` tmpfs, and your custom seccomp profile, then verify the kernel boundary directly:

```bash
$ podman run -d --name webapi-hardened \
  --read-only \
  --user 10001:10001 \
  --cap-drop=ALL \
  --security-opt=no-new-privileges:true \
  --security-opt=seccomp=./seccomp-web.json \
  --tmpfs /tmp:rw,noexec,nosuid,nodev,size=32m \
  --pids-limit=64 \
  --memory=128m \
  localhost/webapi:hardened

$ podman exec webapi-hardened grep -E '^(Uid|NoNewPrivs|CapEff):' /proc/self/status
Uid:    10001   10001   10001   10001
NoNewPrivs:     1
CapEff: 0000000000000000

$ podman exec webapi-hardened sh -c 'unshare -Ur id'
unshare: unshare failed: Operation not permitted
```

- **Drop everything first:** Always pair `--cap-drop=ALL` with `--security-opt=no-new-privileges:true` so setuid binaries cannot re-acquire capabilities.
- **Keep rootfs immutable:** Use `--read-only` and mount scratch paths as `noexec,nosuid,nodev` `tmpfs` so dropped payloads cannot execute from `/tmp`.
- **Gate deployments in CI:** Scan images with Trivy/Grype and validate runtime flags (`nonRoot`, `readOnlyRootFilesystem`, `allowPrivilegeEscalation: false`, `seccompProfile: Localhost`) via Kubernetes admission policies.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
