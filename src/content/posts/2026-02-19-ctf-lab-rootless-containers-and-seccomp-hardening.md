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
readingTime: 6
---

Five seconds into a container shell—one `grep` on `/proc/self/status`—usually tells you whether a platform team treated containers as an actual isolation boundary or just a convenient packaging format. When `CapEff` still carries `00000000a80425fb` and `NoNewPrivs` sits at `0`, an application RCE starts with fourteen kernel capabilities and a writable filesystem.

![Suisei Intro](/assets/images/homelab/Suiw.gif)

This lab strips that privilege footprint down piece by piece: rootless user namespaces, capability dropping, immutable rootfs mounts, and a minimal seccomp-BPF allowlist.

---

## Reading the Kernel Boundary from Inside a Default Container

In an unhardened Docker container running as default root, the kernel keeps a broad capability mask active—and if someone mounted `/var/run/docker.sock` or passed `--privileged`, the container boundary disappears completely:

```bash
# Inside a default container
$ grep -E '^(Uid|NoNewPrivs|CapEff|CapBnd|Seccomp):' /proc/self/status
Uid:    0       0       0       0
NoNewPrivs:     0
CapEff: 00000000a80425fb
CapBnd: 00000000a80425fb
Seccomp:        2

$ capsh --decode=00000000a80425fb
0x00000000a80425fb=cap_chown,cap_dac_override,cap_fowner,cap_fsetid,cap_kill,
cap_setgid,cap_setuid,cap_setpcap,cap_net_bind_service,cap_net_raw,
cap_sys_chroot,cap_mknod,cap_audit_write,cap_setfcap
```

Look closely at what those flags allow even *without* `--privileged`: `CAP_NET_RAW` permits raw packet crafting and ARP spoofing across the container bridge, `CAP_DAC_OVERRIDE` lets UID 0 bypass discretionary read/write permissions on bind-mounted host paths, `CAP_SYS_PTRACE` (when granted or combined with shared PID namespaces) exposes `/proc/<pid>/mem` across sibling processes, and `NoNewPrivs: 0` leaves setuid binaries (`sudo`, `su`, custom helpers) able to elevate capabilities across `execve`. If the runtime additionally shares the host network or PID namespace, those remaining capabilities immediately expand from local annoyance to lateral movement across workloads.

Our target architecture layers four independent kernel checks between the app process and the host kernel:

```text
  [ App Process: UID 10001, read-only rootfs, tmpfs (noexec,nosuid) ]
         │
         ▼  User Namespace (uid_map: container 10001 ──▶ host subuid 110000)
         ▼  Capabilities   (CapEff=0, CapBnd=0, NoNewPrivs=1)
         ▼  Seccomp-BPF    (cBPF syscall allowlist ──▶ default -EPERM)
         ▼  Cgroups v2     (pids.max=64, memory.max=128M)
  [ Host Linux Kernel ]
```

---

## Rootless User Namespaces & UID Mapping Mechanics

Adding `USER 10001` in a `Dockerfile` drops privileges *inside* the container's PID/mount view, yet on a rootful Docker daemon the daemon itself still runs as host UID `0`, and container UID `0` (if ever reached) matches host UID `0`. **Rootless Podman** or **rootless Docker** uses Linux `user_namespaces(7)` via `newuidmap` and `/etc/subuid` to remap every container UID onto an unprivileged host range:

```bash
# Inspect subordinate UID allocation on the host and mapping inside the container
$ grep "$USER" /etc/subuid
labuser:100000:65536

$ podman run --rm alpine cat /proc/self/uid_map
         0     100000          1
         1     100001      65535
```

Container UID `0` maps to host `100000`, and container `10001` maps to host `110000`. Inside the user namespace, the kernel grants namespace-scoped capabilities (`ns_capable`) only over resources owned by that user namespace—never against `init_user_ns` host devices, global sysctls, or root-owned files.

Watch out for two rootless operational quirks before pushing to staging:
1. **Bind-mount ownership:** Host directories owned by your regular UID (`1000`) appear inside the container as UID `0` (because `0 -> 1000` in rootless Podman's default `--userns=host`/`keep-id` vs mapped mode). Use `:U` volume flags or `podman unshare chown 10001:10001 ./data` so UID `10001` can write to mounted volumes without world-writable `0777` hacks.
2. **Source IP visibility:** Classic `slirp4netns` NAT hides client IPs behind `10.0.2.2`; prefer `pasta` networking (`--network=pasta`) when application logs or rate limiters need real peer addresses.

---

## Multi-Stage Builds, Dropped Capabilities & Read-Only Rootfs

Build the binary in an SDK stage and copy only the static executable into a minimal runtime image with an explicit non-root user. Binding port `8080` instead of `80` removes the last common excuse for keeping `CAP_NET_BIND_SERVICE` (and modern Linux kernels also expose `net.ipv4.ip_unprivileged_port_start=0` per network namespace):

```dockerfile
# Stage 1: Compile static Go binary without shipping build toolchains
FROM golang:1.23-alpine AS builder
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/webapi ./cmd/api

# Stage 2: Minimal runtime with dedicated unprivileged UID/GID
FROM alpine:3.21
RUN addgroup -g 10001 -S appgroup \
 && adduser -u 10001 -S appuser -G appgroup \
 && rm -rf /var/cache/apk/*
COPY --from=builder --chown=10001:10001 /out/webapi /usr/local/bin/webapi
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/webapi"]
```

For single-binary Go or Rust services, replacing `alpine:3.21` with `gcr.io/distroless/static-debian12:nonroot` or `scratch` removes `/bin/sh`, `wget`, and `apk` altogether so post-exploitation shells don't even have a binary to exec.

When running with `--read-only`, apps that write PID files, Go build caches, or temporary uploads fail unless you give them dedicated writable scratch mounts. Keep those mounts in RAM with `noexec,nosuid,nodev` and cap their size (`size=32m`)—otherwise an attacker can fill `tmpfs` and trigger a container OOM kill.

---

## How Seccomp-BPF Evaluates Syscalls (and Architecture Pitfalls)

Docker's default seccomp profile blocks roughly 44 dangerous syscalls (`kexec_load`, `bpf`, `mount`, `keyctl`), leaving ~300 syscalls open. Under the hood, seccomp mode 2 attaches a classic BPF (`cBPF`) filter to `task_struct` that executes on every syscall entry *before* kernel subsystem dispatch. The filter inspects `struct seccomp_data`—syscall number `nr`, CPU architecture `arch`, instruction pointer, and up to six scalar register arguments (never user-space pointers, avoiding TOCTOU races).

Notice the `archMap` block in an OCI seccomp profile: **architecture validation is mandatory**. On x86_64 kernels, omitting `arch` checks lets a malicious payload trigger 32-bit compatibility syscalls (`int 0x80` / `SCMP_ARCH_X86`) whose numbers map to completely different kernel handlers than 64-bit `syscall` numbers.

An allowlist profile (`SCMP_ACT_ERRNO`) tailored for a small HTTP service rejects everything outside the service's verified footprint:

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

When profiling an unfamiliar microservice before locking down production, avoid guessing syscall names by hand. Record real execution in staging with `strace -f -c ./webapi` or use `SCMP_ACT_LOG` temporarily alongside `auditd` / `journalctl -k` so missed edge-case syscalls (like `getdents64` on directory reads or `sched_yield` in newer Go runtimes) surface cleanly without crashing requests. Keep `execve` allowed if your entrypoint spawns subprocesses or wrapper scripts; OCI runtimes apply the seccomp filter right before `execve`-ing the container entrypoint, though `runc`/`crun` handle that initial transition specially while subsequent `execve` calls inside the container require the allowlist entry.

---

## Runtime Verification & Kubernetes Admission Enforcement

Launch the hardened container with `--cap-drop=ALL`, `no-new-privileges`, read-only rootfs, `pids-limit`, and your seccomp JSON, then verify the kernel boundary directly:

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

$ podman exec webapi-hardened grep -E '^(Uid|NoNewPrivs|CapEff|Seccomp):' /proc/self/status
Uid:    10001   10001   10001   10001
NoNewPrivs:     1
CapEff: 0000000000000000
Seccomp:        2

$ podman exec webapi-hardened sh -c 'unshare -Ur id'
unshare: unshare failed: Operation not permitted
```

Notice `CapEff` is zeroed out, `NoNewPrivs` is `1`, `Seccomp` is `2` (filter mode), and `unshare` fails immediately with `-EPERM` before touching user-namespace allocation code.

For production clusters, enforce these exact invariants automatically in CI and admission control:
- Require Kubernetes **Pod Security Standards (`restricted`)**: `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true`, `capabilities.drop: ["ALL"]`, and `seccompProfile.type: RuntimeDefault` or `Localhost` (referencing a profile distributed under `/var/lib/kubelet/seccomp/profiles/` on every node).
- Pair image vulnerability scanning (`trivy image --severity HIGH,CRITICAL`) with Kyverno or OPA Gatekeeper policies so an unreviewed manifest can never quietly re-enable `NET_RAW` or mount a writable root filesystem.
- Monitor host audit logs (`type=SECCOMP`) in production: unexpected seccomp rejections inside an immutable container are a high-signal indicator of active exploit probing.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
