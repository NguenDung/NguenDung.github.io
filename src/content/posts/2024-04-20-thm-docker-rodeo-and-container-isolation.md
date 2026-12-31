---
title: "TryHackMe — Container Hardening: Rootless Docker & Socket Isolation"
description: "Why mounting `/var/run/docker.sock` or running `--privileged` breaks container isolation, and how user namespaces + read-only roots secure workloads."
pubDate: "2024-06-08"
slug: "thm-docker-rodeo-and-container-isolation"
category: "Linux"
series: "tryhackme"
seriesOrder: 16
difficulty: "Intermediate"
tags: ["tryhackme","docker","cloud-security","linux","seccomp"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 💙☄️ Containers feel like lightweight virtual machines until you check `ps` on the host and realize every containerized process is just a regular Linux process sharing the same host kernel. In TryHackMe's container-security labs, misconfigured flags like `--privileged` or exposed `/var/run/docker.sock` sockets collapse that isolation completely. Let's break down *why* those boundaries fail and how to harden Docker workloads properly.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Containers Share One Kernel: Namespaces, Cgroups & Capabilities

Docker builds isolation out of three Linux kernel primitives rather than a hypervisor:
- **Namespaces** (`pid`, `mnt`, `net`, `ipc`, `uts`, `user`) control what a process can *see*.
- **Cgroups** throttle how much CPU, RAM, and PIDs a group can *consume*.
- **Capabilities + Seccomp + AppArmor/SELinux** restrict which privileged syscalls a process can *invoke*.

Without **user namespace remapping**, UID `0` inside a container is still UID `0` in the host kernel's eyes. Docker protects the host by dropping dangerous capabilities from the default set and blocking risky syscalls (like `kexec_load` or `init_module`) with its default seccomp profile—unless an operator disables those guardrails.

---

## Why `--privileged` and `docker.sock` Collapse Isolation

Running a container with `--privileged` undoes almost every kernel guardrail at once: it restores all Linux capabilities (`CapEff`), disables seccomp and AppArmor filtering, and exposes host block devices under `/dev`. Any root process inside a `--privileged` container can inspect or mount host disk partitions directly.

Bind-mounting `/var/run/docker.sock` into a container (often done for CI runners or monitoring agents) is equally dangerous. That Unix domain socket is the unauthenticated control plane for the root-owned Docker daemon on the host. Anyone inside the container who can reach that socket can query daemon state, list secrets in environment variables, or instruct the host daemon to launch another container:

```bash
# Inside a container with /var/run/docker.sock mounted:
ls -l /var/run/docker.sock
# srw-rw---- 1 root 999 /var/run/docker.sock

# Querying the host Docker daemon directly over the Unix socket
curl -s --unix-socket /var/run/docker.sock http://localhost/v1.43/info \
  | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['Name'], d['ContainersRunning'], d['SecurityOptions'])"
# prod-node-01 7 ['name=apparmor', 'name=seccomp,profile=builtin']
```

Even if the container itself runs as a non-root user, if that user belongs to GID `999` (`docker` group) or the socket is world-accessible, container isolation is effectively bypassed.

---

## Inspecting Capabilities Inside Running Containers

You can verify a container's real kernel privilege level in one command by reading `/proc/self/status`. Compare a default container, a `--privileged` container, and a properly hardened runtime:

```bash
# 1. Default Docker container (still retains capabilities like NET_RAW, CHOWN, SETUID)
docker run --rm alpine grep CapEff /proc/self/status
# CapEff: 00000000a80425fb

# 2. Privileged container (full capability mask exposed)
docker run --rm --privileged alpine grep CapEff /proc/self/status
# CapEff: 000001ffffffffff

# 3. Hardened container: non-root, all capabilities dropped, no-new-privileges
docker run --rm --user 10001:10001 --cap-drop=ALL \
  --security-opt=no-new-privileges:true alpine grep CapEff /proc/self/status
# CapEff: 0000000000000000
```

Seeing `CapEff: 0000000000000000` confirms the process holds zero ambient Linux capabilities, while `no-new-privileges:true` blocks SUID/SGID binaries inside the image from ever raising `euid` via `execve()`.

---

## Defense-in-Depth Runtime & Rootless Architecture

For production services and CI workers, layer read-only filesystems, PID limits, and explicit capability drops into your Compose or orchestrator manifests:

```yaml
services:
  api-worker:
    image: ghcr.io/org/api-worker:1.4.2
    user: "10001:10001"
    read_only: true
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    pids_limit: 128
    mem_limit: 512m
    tmpfs:
      - /tmp:rw,noexec,nosuid,nodev,size=64m
    networks:
      - internal_net
```

Beyond container flags, **Rootless Docker** (or **Podman**) runs the container daemon itself as an unprivileged host user via `newuidmap`/`newgidmap` (`/etc/subuid` and `/etc/subgid`). Even if a process escapes container namespaces, it lands in the host as an unprivileged user rather than host `root`. If a workload genuinely needs to build images without `docker.sock`, use rootless `buildkitd` or Kaniko instead of mounting the host daemon socket.

Finally, audit running containers continuously so a single forgotten flag never slips into staging or production:

```bash
# Flag any running container with Privileged=true, host mounts, or missing CapDrop
docker ps -q | xargs -r docker inspect \
  --format '{{.Name}} | Priv={{.HostConfig.Privileged}} | User={{.Config.User}} | CapDrop={{.HostConfig.CapDrop}} | Mounts={{range .Mounts}}{{.Source}} {{end}}'
```

---

## Thanks for reading!

Keep your sockets off the bind mounts and your capabilities at zero — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
