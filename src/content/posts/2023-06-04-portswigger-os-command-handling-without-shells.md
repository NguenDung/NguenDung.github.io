---
title: "PortSwigger Academy — Avoiding OS Command Injection in Backend Services"
description: "Why invoking a shell interpreter with user arguments is dangerous and how argument-array APIs and native language libraries eliminate command injection."
pubDate: "2023-06-19"
slug: "portswigger-os-command-handling-without-shells"
category: "Web"
series: "portswigger"
seriesOrder: 5
difficulty: "Beginner"
tags: ["portswigger", "web", "command-injection", "linux", "bash-cli", "sql-injection"]
featured: false
comments: true
readingTime: 5
---

Calling a system utility from a web backend feels harmless until you inspect what Python's `shell=True` or Node's `child_process.exec` actually hands to the Linux kernel: not your target binary and its arguments, but `/bin/sh -c` followed by one concatenated command string. At that moment, a single form field can rewrite the shell syntax tree inside your server's OS context.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## Across the Kernel `execve` Boundary

When an application spawns a process, there are two fundamentally different syscall paths:

```text
[Shell String Invocation — DANGEROUS]
  execve("/bin/sh", ["/bin/sh", "-c", "dig +short " + user_input], env)
    └── /bin/sh tokenizes ; && || | `...` $(...) \n > < * ${IFS}
        and executes arbitrary pipelines!

[Direct Argument Array — SAFE BOUNDARY]
  execve("/usr/bin/dig", ["/usr/bin/dig", "+short", "--", user_input], env)
    └── Linux kernel passes user_input as a single opaque argv[3] pointer;
        no shell ever parses the string.
```

In the direct `execve` path, the Linux kernel invokes the binary directly and copies `argv` pointers into the new process's memory—meaning `example.com;id` stays inside `argv[3]` as one literal hostname string with zero word splitting, glob expansion, or variable substitution. Notice also the explicit absolute path `/usr/bin/dig`: resolving bare binary names through `PATH` invites `PATH`-hijacking if any writable directory precedes system directories.

Two cross-platform and environment caveats are worth calling out explicitly:

- **Windows `CreateProcessW` behaves differently from POSIX `execve`:** Windows has no kernel-level `argv[]` array—`CreateProcessW` accepts one flat `lpCommandLine` string and leaves argument splitting to the child process's C runtime. Calling `cmd.exe` or `.bat`/`.cmd` shims still exposes `%VAR%` expansion and `^` escaping quirks even with `shell=False`, making native APIs and strict allowlists mandatory on Windows hosts.
- **Environment variable injection bypasses `argv` completely:** Never populate subprocess `env` dictionaries with user-derived keys or values. Variables like `LD_PRELOAD`, `LD_LIBRARY_PATH`, `PYTHONPATH`, `PERL5OPT`, or `NODE_OPTIONS` achieve arbitrary code execution inside the child process before `main()` even reads your sanitized arguments.

---

## Why Denylists and Naive `execve` Still Break

Two traps surface repeatedly in PortSwigger's OS command injection labs and real backend audits:

1. **Shell metacharacter filters miss half the grammar:** Blocking `;`, `&&`, and spaces fails immediately because POSIX shells also execute command substitution (`$(id)`), backticks, URL-encoded newlines (`%0a`), `${IFS}` field-separator bypasses (`cat${IFS}/etc/passwd`), and brace expansion (`{ls,-la}`). Nor does hiding command stdout protect you—blind command injection is trivially confirmed via `sleep 10` timing deltas or out-of-band DNS lookups (`nslookup token.oast.example`).
2. **Argument (flag) injection survives `shell=False`:** Eliminating `/bin/sh` stops shell syntax injection, **not** CLI flag parsing inside the target binary. If `user_input` begins with `-` or `--`, utilities interpret it as an option: `tar` accepts `--checkpoint-action=exec=sh`, `git` accepts `--upload-pack=...`, `find` accepts `-exec`, and `curl` accepts `-o /tmp/payload`. Without an allowlist and `--` end-of-options marker, `shell=False` can still yield file writes or code execution.

---

## Native APIs First, Argument Arrays Second

Before spawning *any* external process, check whether your language standard library or an audited in-process package already handles the task (`socket.getaddrinfo`, `ipaddress`, `dns.promises`, `Pillow`, `sharp`). Eliminating subprocesses removes both command injection and binary-runtime CVEs in one stroke.

Note also why `shlex.quote()` is never an adequate primary defense: `shlex.quote()` escapes tokens strictly for POSIX `/bin/sh` using single quotes, which breaks completely on Windows `cmd.exe` (where single quotes are ordinary characters, not quoting delimiters) and still does nothing to prevent `-o` or `--exec` flag injection against the target binary. When an external binary is genuinely required, combine four controls: an anchored `^...$` allowlist regex, `shell=False` / `execFile`, an explicit `--` option terminator, and strict timeouts:

```python
import re
import subprocess

HOSTNAME_RE = re.compile(r"^(?=.{1,253}$)[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)*$")

def lookup_dns_a_record(target: str) -> str:
    # Reject leading dashes, whitespace, and shell metacharacters upfront
    if not HOSTNAME_RE.fullmatch(target):
        raise ValueError("Invalid hostname format")

    # Direct execve (shell=False) + explicit '--' end-of-options marker
    proc = subprocess.run(
        ["/usr/bin/dig", "+short", "+time=2", "+tries=1", "A", "--", target],
        shell=False,
        capture_output=True,
        text=True,
        timeout=4,
        check=False,
    )
    return proc.stdout.strip()
```

In Node.js and TypeScript services, ban `child_process.exec` and `execSync` completely—both invoke `/bin/sh -c` under the hood. Use `execFile` with a tight allowlist, minimal `env`, and bounded `maxBuffer`:

```typescript
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const SAFE_TAG = /^[a-z0-9._-]{1,64}$/i;

export async function inspectContainerTag(tag: string): Promise<string> {
  if (!SAFE_TAG.test(tag)) {
    throw new Error("Rejected invalid tag identifier");
  }

  const { stdout } = await execFileAsync(
    "/usr/bin/skopeo",
    ["inspect", "--raw", "--", `docker://registry.internal/app:${tag}`],
    {
      timeout: 5000,
      maxBuffer: 256 * 1024,
      env: { PATH: "/usr/bin:/bin" },
    }
  );
  return stdout;
}
```

---

## Path Hygiene & Syscall Auditing

Even with `shell=False` and `--`, passing a user-supplied filename into tools like `convert`, `ffmpeg`, or `tar` introduces path traversal (`../../etc/cron.d/job`) or symlink overwrite bugs unless you canonicalize paths first. Always resolve the target path against a dedicated staging directory (`resolved = (BASE_DIR / filename).resolve()`) and verify `resolved.is_relative_to(BASE_DIR)` before adding it to `argv`. In multi-tenant upload directories, check `not resolved.is_symlink()` and enforce strict `maxBuffer` / stdout byte limits so neither symlink escapes nor runaway binary output can crash the worker process.

In a local test container, `strace` proves at the kernel boundary that `/bin/sh` is never invoked and injected characters remain trapped inside one `argv` slot:

```bash
strace -f -e trace=execve python3 -c '
import subprocess
subprocess.run(["/usr/bin/dig", "+short", "--", "example.com;id"], shell=False)
'
# Output shows direct binary execution, never /bin/sh:
# execve("/usr/bin/dig", ["/usr/bin/dig", "+short", "--", "example.com;id"], ...)
```

Catch regressions automatically in pull requests with a Semgrep rule banning shell-invoking sinks (`shell=True`, `os.system`, `os.popen`, `child_process.exec`):

```yaml
# .semgrep/no-shell-exec.yml
rules:
  - id: python-subprocess-shell-true
    pattern: subprocess.$FUNC(..., shell=True, ...)
    message: "Avoid shell=True; pass an argument array with shell=False and '--'."
    languages: [python]
    severity: ERROR
```

In production telemetry (via `auditd`, eBPF, or Falco), alert immediately whenever a web runtime process (`python3`, `node`, `java`, `php-fpm`) spawns `/bin/sh`, `/bin/bash`, or `/bin/dash`—in a hardened service, legitimate requests should almost never fork an interactive shell. For example, an `auditd` rule watching `execve` syscalls (`-a always,exit -F arch=b64 -S execve -F exe=/bin/sh -k web_shell_spawn`) gives blue teams high-signal alerts with almost zero noise.

Finally, pair syscall monitoring with container-level sandboxing and negative unit tests: run unavoidable helper binaries under an unprivileged UID, strip `env` down to `{"PATH": "/usr/bin:/bin", "LC_ALL": "C"}`, enforce tight execution timeouts, mount the container root filesystem read-only (`readOnlyRootFilesystem: true`), and write `pytest` regression cases confirming that both shell metacharacters (`example.com;id`) and flag-prefixed payloads (`--help`, `-o/tmp/x`) fail validation before any subprocess ever launches.

---

Keep your subprocesses shell-free — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
