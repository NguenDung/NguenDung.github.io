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
readingTime: 6
---

Run `ps aux` or `lsns` on any Docker host and the illusion disappears fast: there is no hypervisor underneath your containers, just ordinary Linux processes sharing a single host kernel. In TryHackMe's container-isolation labs, a single `--privileged` flag or a bind-mounted `/var/run/docker.sock` collapses that boundary in seconds—not through a zero-day kernel exploit, but because the operator explicitly handed the container the keys to the host kernel or control plane.

![Suisei Intro](/assets/images/markdown/suii.gif)

---

## What Docker Actually Gives You (and What It Doesn't)

Docker stitches container isolation together from three kernel mechanisms rather than hardware virtualization:

- **Namespaces** (`pid`, `mnt`, `net`, `ipc`, `uts`, `user`, `cgroup`) scope what a process can *observe*—its process tree, mount table, network interfaces, and hostname.
- **Cgroups v2** cap how much CPU, memory, I/O, and PID count a slice can *consume*, preventing noisy-neighbor fork bombs.
- **Capabilities, Seccomp-BPF, and LSMs (AppArmor/SELinux)** restrict which privileged kernel operations and syscalls a process is allowed to *execute*.

The catch is **user namespaces**. Unless user namespace remapping or Rootless mode is enabled, UID `0` inside a container maps directly to UID `0` in the host kernel. What keeps a default `root` container from owning the host is that `runc` strips dangerous Linux capabilities, masks sensitive `/proc` and `/sys` paths, attaches an AppArmor/SELinux label, and loads a default seccomp profile blocking roughly 44 high-risk syscalls (such as `kexec_load`, `init_module`, `bpf`, and `reboot`).

```text
+-------------------------------------------------------------------+
| Host Kernel (shared PID table, VFS, syscalls, netfilter, cgroups) |
+-------+------------------------+-----------------------+----------+
        ^                        ^                       ^
        | blocked by CapDrop     | full caps + /dev      | mapped UID 100000+
        | + Seccomp + AppArmor   | + unconfined seccomp  | + unprivileged daemon
+-------+--------+      +--------+-------+      +--------+--------+
| Default        |      | --privileged   |      | Rootless /      |
| Container      |      | Container      |      | userns-remap    |
| (host UID 0)   |      | (host root eq) |      | Container       |
+----------------+      +----------------+      +-----------------+
        |
        | bind-mounted /var/run/docker.sock
        v
+-------+----------------------------------------+
| Host dockerd (root) -> spawns privileged sibling|
+------------------------------------------------+
```

---

## Inside `--privileged`: Capabilities, Device Nodes, and Cgroup Escapes

Passing `--privileged` to `docker run` does not just add one permission—it dismantles almost every runtime guardrail simultaneously:

1. **Full capability bitmask:** All Linux capabilities are restored into `CapEff`, `CapPrm`, and `CapBnd`.
2. **Unconfined syscall and MAC profiles:** Both the default seccomp-BPF filter and AppArmor/SELinux confinement are disabled (`seccomp=unconfined`, `label=disable`).
3. **Host `/dev` and writable `/sys`:** Every host block and character device (`/dev/sda1`, `/dev/nvme0n1`, `/dev/mem` where permitted) appears inside the container, and `/proc`/`/sys` are mounted read-write instead of read-only or masked.

Even without `--privileged`, granting just `--cap-add=SYS_ADMIN` reopens classic escape vectors: mounting host block devices directly or abusing cgroup v1 `notify_on_release` / `release_agent` triggers. Under cgroup v1, a process holding `CAP_SYS_ADMIN` can mount a spare cgroup controller inside the container, set `notify_on_release=1`, point `release_agent` at a shell script whose path is resolved from the *host* overlayfs `upperdir` mount option, and exit a child cgroup so the host kernel runs that script as `root`. Migrating hosts to the unified **cgroup v2** hierarchy (`systemd.unified_cgroup_hierarchy=1`) eliminates the `release_agent` file mechanism altogether, though `CAP_SYS_ADMIN` still leaves `mount()`, `bpf()`, and `setns()` exposed.

You can verify a container's true kernel privilege state from inside by reading `/proc/self/status` and decoding the hex capability masks with `capsh`. Notice that the kernel tracks five separate bitmasks per thread: `CapInh` (inheritable), `CapPrm` (permitted), `CapEff` (effective—what the kernel actually checks), `CapBnd` (bounding set ceiling), and `CapAmb` (ambient capabilities preserved across non-SUID `execve()`):

```bash
# 1. Default Docker container (still retains NET_RAW, CHOWN, SETUID, etc.)
docker run --rm alpine grep -E 'CapEff|CapBnd|Seccomp|NoNewPrivs' /proc/self/status
# CapEff:     00000000a80425fb
# CapBnd:     00000000a80425fb
# NoNewPrivs: 0
# Seccomp:    2

# 2. Privileged container (all capabilities exposed, seccomp disabled)
docker run --rm --privileged alpine grep -E 'CapEff|Seccomp' /proc/self/status
# CapEff:     000001ffffffffff
# Seccomp:    0

# 3. Hardened container: non-root, zero capabilities, no-new-privileges
docker run --rm --user 10001:10001 --cap-drop=ALL \
  --security-opt=no-new-privileges:true alpine grep -E 'CapEff|NoNewPrivs|Seccomp' /proc/self/status
# CapEff:     0000000000000000
# NoNewPrivs: 1
# Seccomp:    2
```

Notice `Seccomp: 2` (filter mode active) alongside `NoNewPrivs: 1` and `CapEff: 0000000000000000`. That combination guarantees no ambient capabilities exist and no SUID/SGID binary inside the image can raise `euid` across `execve()`.

---

## The Unix Socket Trap: `/var/run/docker.sock` as Root Equivalent

Bind-mounting `/var/run/docker.sock` into CI runners, log shippers, or dashboard containers is arguably the most common production container anti-pattern. That Unix domain socket is the unauthenticated HTTP control plane for `dockerd` running as `root` on the host. Any process that can `connect()` to that socket can inspect environment variables on every running container, pull images, or instruct `dockerd` to start a *sibling* container with `Binds: ["/:/hostroot"]` and `Privileged: true`.

```bash
# Inside a container with /var/run/docker.sock mounted:
ls -l /var/run/docker.sock
# srw-rw---- 1 root 999 /var/run/docker.sock

# Query daemon metadata directly over the Unix socket
curl -s --unix-socket /var/run/docker.sock http://localhost/v1.43/info \
  | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['Name'], d['ContainersRunning'], d['SecurityOptions'])"
# prod-node-01 7 ['name=apparmor', 'name=seccomp,profile=builtin']
```

Two subtle failure modes catch teams off guard here:

- **Read-only mount illusion (`:ro`):** Mounting `-v /var/run/docker.sock:/var/run/docker.sock:ro` does **not** make the Docker API read-only. In Linux VFS semantics, `:ro` only prevents mutating the socket directory entry (unlinking or renaming it); `connect()`, `read()`, and `write()` on a Unix stream socket still succeed, so `POST /containers/create` works as normal.
- **GID `999` collision:** Even when a container runs as non-root UID `1000`, if the image or entrypoint assigns supplementary GID `999` (often matching the host's `docker` group), the process still gets full read-write access to `srw-rw---- 1 root 999`.

---

## Rootless Mode, User Namespaces, and Runtime Verification

To eliminate host-root blast radius altogether, combine strict per-container runtime constraints with user namespace isolation:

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

At the daemon layer, **Rootless Docker** (or **Podman**) goes further than `--userns-remap`. With `userns-remap`, `dockerd` itself still runs as host `root` while containers map into `/etc/subuid` and `/etc/subgid` ranges (`100000:65536`). In true **Rootless mode**, the daemon runs inside a user namespace owned by an unprivileged host user via `newuidmap`/`newgidmap`, paired with `slirp4netns` or `pasta` for unprivileged networking. Even a complete daemon or runtime escape lands as an unprivileged user on the host.

Real-world Rootless deployments do come with predictable operational quirks: unprivileged users cannot bind host ports below `1024` without `net.ipv4.ip_unprivileged_port_start=0` (or a reverse proxy in front), `overlay2` requires kernel `>= 5.11` (or `fuse-overlayfs`), and bind-mounted host directories inherit the mapped sub-UID rather than `1000`, which surprises stateful databases if `chown` isn't planned. And when CI pipelines genuinely need to build container images without `docker.sock`, replace Docker-in-Docker with rootless `buildkitd` or Kaniko inside an ephemeral pod.

---

## Continuous Fleet Audits & Escape Detection

Flags drift over time when someone debugs a staging incident with `--privileged` and forgets to revert the Compose file. Run periodic daemon-level audits and monitor kernel telemetry for escape behavior:

```bash
# Flag running containers with Privileged=true, host mounts, PidMode=host, or missing CapDrop
docker ps -q | xargs -r docker inspect \
  --format '{{.Name}} | Priv={{.HostConfig.Privileged}} | Pid={{.HostConfig.PidMode}} | User={{.Config.User}} | CapDrop={{.HostConfig.CapDrop}} | Mounts={{range .Mounts}}{{.Source}} {{end}}'
```

On the detection side, wire `auditd` or eBPF runtime sensors (Falco, Tetragon) to alert on:
- Any containerized PID opening `/var/run/docker.sock` or `/run/containerd/containerd.sock`.
- `mount()`, `ptrace()`, or `unshare()` syscalls invoked from inside application containers.
- Unexpected writes to `/proc/sys/kernel/core_pattern` or cgroup `release_agent` files.

---

## Thanks for reading!

Keep your sockets off the bind mounts and your capabilities at zero — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
