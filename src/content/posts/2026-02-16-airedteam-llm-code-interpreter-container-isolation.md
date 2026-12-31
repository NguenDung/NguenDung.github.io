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
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ Today we're examining **AI CTF — Hardening AI Code-Execution Sandboxes (gVisor, Firecracker & Seccomp)**. Letting an LLM write and run Python or Bash inside a standard Docker container gives untrusted, prompt-injectable code direct access to your shared Linux kernel syscall table.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## Why Plain Docker Fails for LLM-Generated Code

A default `runc` container is **not** a security sandbox for arbitrary hostile code — it is an isolation wrapper built from namespaces and cgroups that still shares one host kernel across every container. In an AI code-interpreter CTF, if a prompt injection convinces the model to execute a kernel exploit, probe `/proc` or `/sys`, or exhaust PIDs/memory, a shared kernel turns a Python sandbox into a host breakout vector.

Even without a zero-day kernel vulnerability, misconfigured interpreters frequently expose three high-impact paths: outbound network egress to cloud metadata or internal services, persistent container reuse across different users' sessions, and noisy-neighbor fork bombs.

---

## Threat Model: Kernel Surface, Procfs & Side-Channels

When auditing an AI code-execution runner, probe what the interpreter sees inside its execution environment before trusting it with untrusted prompts:

```bash
# Probing sandbox boundaries from inside an unhardened code-interpreter session
$ uname -r && id
6.8.0-45-generic
uid=0(root) gid=0(root) groups=0(root)

$ ls -ld /proc/sys/kernel /sys/fs/cgroup
dr-xr-xr-x 1 root root 0 Apr  1 08:12 /proc/sys/kernel
drwxr-xr-x 1 root root 0 Apr  1 08:12 /sys/fs/cgroup

$ curl -s --max-time 2 http://169.254.169.254/latest/meta-data/iam/
sandbox-worker-role
```

Seeing `uid=0`, raw host kernel version, and live `169.254.169.254` metadata reachability tells you immediately that a single container escape or SSRF primitive compromises the worker node.

---

## Comparing runc + Seccomp, gVisor (runsc), and Firecracker

Picking the right isolation tier depends on your threat model and latency budget:

| Runtime | Kernel Boundary | Cold-Start Latency | Best Use Case |
|---|---|---|---|
| **runc + Seccomp-BPF** | Shared host kernel (~40+ allowed syscalls) | ~15–40 ms | Trusted code + defense-in-depth |
| **gVisor (`runsc`)** | User-space Go Sentry kernel intercepts syscalls | ~50–150 ms | Multi-tenant containers on shared VMs |
| **Firecracker MicroVM** | KVM hardware virtualization + dedicated guest kernel | ~125 ms (or <10 ms snapshots) | Untrusted LLM-generated code execution |

For arbitrary LLM-generated code, **Firecracker microVMs** (or **Kata Containers** / **gVisor `runsc`** when nested virtualization isn't available) provide a real hardware or user-space kernel boundary instead of trusting the host kernel alone.

---

## Ephemeral Sandbox Configuration & Resource Ceilings

If you run **Firecracker**, configure each microVM with a minimal read-only rootfs, a small ephemeral workspace drive, strict vCPU/RAM caps, and **no `network-interfaces` block** when the code interpreter only needs offline computation:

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

When deploying in Kubernetes or Docker without KVM access, run ephemeral per-execution containers under **gVisor (`--runtime=runsc`)** with zero network (`--network=none`), strict PID/CPU/memory ceilings, and a hard timeout:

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

Pair this with a custom **seccomp** filter that explicitly blocks dangerous kernel interfaces like `io_uring_setup`, `userfaultfd`, `bpf`, `ptrace`, `kexec_load`, and `unshare` if any container layer runs on `runc`:

```json
{
  "defaultAction": "SCMP_ACT_ALLOW",
  "syscalls": [
    {
      "names": ["bpf", "io_uring_setup", "kexec_load", "ptrace", "unshare", "userfaultfd"],
      "action": "SCMP_ACT_ERRNO",
      "errnoRet": 1
    }
  ]
}
```

---

## Escape Probe Tests & Runtime Validation

- **Single-use ephemeral lifetimes:** Destroy the microVM or `runsc` container after every execution turn; never pool warm sandboxes across different users without resetting memory and disk state.
- **Zero network by default:** Pass `--network=none` (or omit TAP devices in Firecracker); stage approved packages inside the read-only image instead of allowing runtime `pip install` egress.
- **Test failure modes actively:** Verify in CI that fork bombs hit `--pids-limit`, `socket()` calls fail with `ENETUNREACH`/`EPERM`, and wall-clock timeouts kill runaway loops cleanly.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
