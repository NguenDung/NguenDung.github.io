---
title: "AI CTF — Hardening AI Code-Execution Sandboxes (gVisor, Firecracker & Seccomp)"
description: "Isolating untrusted agent-generated code with ephemeral microVMs and zero egress — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-04-01"
slug: "airedteam-llm-code-interpreter-container-isolation"
category: "Linux"
series: "airedteam"
seriesOrder: 5
difficulty: "Advanced"
tags: ["airedteam", "ai-security", "docker", "seccomp"]
officialUrl: "https://gandalf.lakera.ai/"
featured: false
comments: true
readingTime: 7
---

Run `docker run --rm python:3.12-slim` for an LLM code interpreter and the first thing a prompt-injected snippet sees is the host kernel's exact `uname -r`, a writable `/tmp`, and whichever syscalls `runc`'s default seccomp profile leaves open. A plain container uses Linux namespaces and cgroups for resource packaging, not for containing hostile, arbitrary code generated from untrusted user prompts or poisoned RAG documents.

![Suisei Intro](/assets/images/markdown/suii.gif)

---

## Probing Sandbox Weaknesses from Inside Python or Bash

When auditing an AI code-execution runner, check the actual kernel, capability, and network surface exposed to the interpreter before trusting it with untrusted prompts:

```bash
# Probing sandbox boundaries from inside an unhardened code-interpreter session
$ uname -r && id
6.8.0-45-generic
uid=0(root) gid=0(root) groups=0(root)

$ grep -E 'CapEff|Seccomp|NoNewPrivs' /proc/self/status
NoNewPrivs:     0
CapEff: 00000000a80425fb
Seccomp:        2

$ ls -ld /proc/sys/kernel /sys/fs/cgroup
dr-xr-xr-x 1 root root 0 Apr  1 08:12 /proc/sys/kernel
drwxr-xr-x 1 root root 0 Apr  1 08:12 /sys/fs/cgroup

$ curl -s --max-time 2 http://169.254.169.254/latest/meta-data/iam/
sandbox-worker-role
```

Every line of that output maps directly to a breakout or lateral-movement primitive: `uid=0` with `NoNewPrivs: 0` leaves privilege boundaries brittle, shared `/proc` and host kernel exposure turns any kernel privilege-escalation primitive into a host compromise, and live `169.254.169.254` reachability leaks cloud worker IAM credentials without touching a kernel bug at all.

The root issue is what standard `runc` containers actually isolate. Linux namespaces (`pid`, `net`, `mnt`, `ipc`, `uts`, `user`, `cgroup`) give the process an isolated *view* of system identifiers and mounts, while cgroups v2 meter CPU, memory, and PIDs. Underneath, however, every container still executes against the exact same host kernel text, slab allocator, eBPF/netfilter subsystems, and syscall table. If an attacker tricks an LLM into emitting a Python `ctypes` wrapper around an unpatched syscall bug or mounting a race condition in `io_uring`, namespaces alone do not stop kernel memory corruption.

---

## Syscall Boundaries: runc vs. gVisor vs. Firecracker

The central security question is **how many host kernel syscalls untrusted code can invoke directly**:

```text
[runc + Seccomp]    Untrusted Python ──▶ Host Linux Kernel (~300+ syscalls, filtered)
[gVisor (runsc)]    Untrusted Python ──▶ Sentry (Go user-space kernel) ──▶ Minimal Host Syscalls
[Firecracker]       Untrusted Python ──▶ Guest Linux Kernel ──▶ KVM / Minimal Host VMM
```

| Runtime | Isolation Boundary | Cold-Start Latency | Best Operational Fit |
|---|---|---|---|
| **runc + Seccomp-BPF** | Shared host kernel with syscall filter | ~15–40 ms | Trusted internal code + defense-in-depth |
| **gVisor (`runsc`)** | User-space Go Sentry re-implements syscalls | ~50–150 ms | Multi-tenant Kubernetes pods without nested KVM |
| **Firecracker MicroVM** | KVM hardware boundary + dedicated guest kernel | ~125 ms (or <10 ms snapshots) | Untrusted LLM-generated code execution |

With `runc`, a vulnerability in an allowed syscall—or an over-permissive profile leaving `io_uring`, `userfaultfd`, or `bpf` reachable—hits the shared host kernel directly. **Firecracker** gives each execution its own guest kernel inside a minimal Rust VMM with a stripped VirtIO device model (no legacy PCI/BIOS/USB emulation bloat), paired in production with Firecracker's `jailer` binary to drop privileges, `chroot`, and confine the VMM itself with cgroups and seccomp.

Where bare-metal or nested KVM is unavailable—such as standard managed cloud VMs—**gVisor (`runsc`)** provides the strongest practical alternative. Instead of forwarding container syscalls to the host kernel, gVisor's `Sentry` component (written in memory-safe Go) intercepts them via `systrap` or `kvm` and implements file descriptors, sockets, and virtualized `/proc`/`/sys` nodes in user space, delegating only a tiny, fixed syscall surface and isolated filesystem access (via a separate `gofer` process) to the host.

---

## Hardened Firecracker & gVisor Configurations

For **Firecracker**, boot a stripped guest kernel with a read-only rootfs, a bounded scratch block device, SMT disabled (`"smt": false` to reduce cross-vCPU hyperthreading side-channels), and **no `network-interfaces` stanza** whenever offline computation suffices:

```json
{
  "boot-source": {
    "kernel_image_path": "/var/lib/fc/vmlinux-6.1-minimal.bin",
    "boot_args": "console=ttyS0 reboot=k panic=1 pci=off quiet"
  },
  "drives": [
    {
      "drive_id": "rootfs",
      "path_on_host": "/var/lib/fc/python312-rootfs.ext4",
      "is_root_device": true,
      "is_read_only": true
    },
    {
      "drive_id": "scratch",
      "path_on_host": "/run/fc/session-9f2a-scratch.ext4",
      "is_root_device": false,
      "is_read_only": false
    }
  ],
  "machine-config": {
    "vcpu_count": 1,
    "mem_size_mib": 256,
    "smt": false
  }
}
```

When running containers under **gVisor (`runsc`)** in Docker or Kubernetes, enforce `--network=none`, `--read-only`, `--cap-drop=ALL`, an unprivileged UID, `noexec,nosuid,nodev` on writable tmpfs, equal `--memory` and `--memory-swap` (preventing swap-backed memory exhaustion), `--pids-limit` against fork bombs, and Python's `-I` isolated mode:

```python
import subprocess
import tempfile
from pathlib import Path

def execute_untrusted_python(code: str, timeout_s: int = 8) -> dict:
    with tempfile.TemporaryDirectory() as workdir:
        script_path = Path(workdir) / "snippet.py"
        script_path.write_text(code, encoding="utf-8")

        cmd = [
            "docker", "run", "--rm",
            "--runtime=runsc",
            "--network=none",
            "--read-only",
            "--user=65534:65534",
            "--cap-drop=ALL",
            "--security-opt=no-new-privileges:true",
            "--pids-limit=32",
            "--memory=256m",
            "--memory-swap=256m",
            "--cpus=0.5",
            "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=32m",
            "-v", f"{workdir}:/work:ro",
            "python-sandbox:3.12-slim",
            "python3", "-I", "/work/snippet.py",
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout_s)
        return {"rc": proc.returncode, "stdout": proc.stdout[:8192], "stderr": proc.stderr[:4096]}
```

Notice `python3 -I`: isolated mode ignores `PYTHONPATH`, `PYTHONUSERBASE`, and prevents the current working directory from sneaking onto `sys.path`. Just as importantly, pre-bake approved libraries (`numpy`, `pandas`, `matplotlib`) directly into the read-only rootfs during image build rather than permitting runtime `pip install` egress—removing both outbound network requirements and arbitrary wheel supply-chain execution at runtime. Under cgroups v2, setting `--memory-swap` equal to `--memory` (`memory.swap.max=0`) stops runaway allocations from thrashing host swap or stalling neighboring tenants.

---

## Seccomp-BPF & Subtle Runtime Edge Cases

If any fallback worker layer executes on `runc` (or inside a custom microVM guest), apply an explicit **seccomp-bpf** profile blocking high-risk kernel interfaces such as `io_uring_setup`, `io_uring_enter`, `userfaultfd`, `bpf`, `ptrace`, `kexec_load`, and `unshare`:

```json
{
  "defaultAction": "SCMP_ACT_ALLOW",
  "syscalls": [
    {
      "names": [
        "bpf",
        "io_uring_setup",
        "io_uring_enter",
        "kexec_load",
        "ptrace",
        "unshare",
        "userfaultfd"
      ],
      "action": "SCMP_ACT_ERRNO",
      "errnoRet": 1
    }
  ]
}
```

Watch four subtle failure modes that repeatedly bite production code-interpreter platforms:

1. **Warm pool cross-tenant residue:** Reusing a warm Python process or microVM across users to shave off 100 ms of latency lets Session A poison `/tmp`, monkeypatch `builtins`, or leave secrets in heap memory for Session B. Always destroy ephemeral sandboxes after one user session (or restore a clean read-only Firecracker memory snapshot per session).
2. **Subprocess timeout orphans:** Calling `subprocess.run(..., timeout=8)` kills the `docker` CLI client, not necessarily a detached container if `--rm` or daemon teardown races. Always assign a deterministic `--name` and run `docker rm -f <name>` in a `finally:` block.
3. **Host mount & symlink escapes:** Never mount a shared `:rw` host directory into an untrusted sandbox, and never tar/untar user artifacts on the host without resolving symlinks—otherwise a malicious script creates a symlink inside `/work` pointing to `/etc/shadow` or a cloud credentials file on the host parser.
4. **Output & artifact exfiltration:** Truncate `stdout`/`stderr` strictly before returning them to the LLM context, and validate any generated file downloads (magic bytes, size caps, strict MIME types) before staging them to object storage.

---

## Active Escape Probes & Host Telemetry

Treat sandbox constraints like production tests—probe them automatically in CI and monitor host syscall anomalies:

```bash
# 1. Verify fork-bomb containment hits --pids-limit cleanly
python3 -c 'import os; [os.fork() for _ in range(64)]'

# 2. Verify zero network egress fails immediately
python3 -c 'import socket; socket.create_connection(("169.254.169.254", 80), timeout=1)'

# 3. Verify read-only rootfs denies writes outside bounded /tmp
python3 -c 'open("/etc/passwd", "a").write("x")'
```

On the worker host, ship kernel `auditd` type `1326` (`SECCOMP`) events (which capture the blocked `syscall=` number, `uid=`, and `comm=`) alongside runtime security alerts from Falco or eBPF sensors watching for unexpected `execve`, `ptrace`, `clone(CLONE_NEWUSER)`, or outbound `connect()` calls from sandbox worker UIDs. You can verify seccomp logging directly in a staging VM with `ausearch -m SECCOMP -ts recent` after running a denied syscall probe.

---

## Production Hardening & Detection Checklist

- **Enforce real kernel isolation for untrusted code:** Prefer Firecracker microVMs (wrapped in `jailer` with `smt: false` and zero network interfaces) or gVisor `runsc` over bare `runc` whenever prompts can influence executed code.
- **Treat every execution as disposable:** Tear down the container or restore a fresh snapshot per turn, clear `/tmp` scratch disks, and enforce deterministic `finally:` cleanup so timed-out CLI calls never leave orphaned workers running.
- **Lock down cgroups v2 and read-only storage:** Set hard `--pids-limit`, `--memory-swap` equal to `--memory`, `--read-only` rootfs, and `noexec,nosuid,nodev` on bounded temporary mounts, with approved libraries pre-baked into the image.
- **Monitor seccomp traps and egress attempts:** Legitimate analytics code importing `numpy` or `pandas` does not call `unshare`, `userfaultfd`, or `connect("169.254.169.254")`; treat any seccomp `1326` audit record or dropped socket attempt from a sandbox host as a high-confidence prompt-injection alert.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
