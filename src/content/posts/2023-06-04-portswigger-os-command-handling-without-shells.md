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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're covering **PortSwigger Academy — Avoiding OS Command Injection in Backend Services**. Anytime a web backend shells out to utilities like `ping`, `dig`, `curl`, or `convert`, a single careless string interpolation turns a normal form field into remote code execution. Let's look at why shells break trust boundaries and how to design process invocation safely.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## Architecture & Threat Model

Backend services frequently need low-level system capabilities—checking stock availability via a legacy helper, inspecting DNS records, rendering PDFs, or generating thumbnails. The vulnerability arises when application code builds a single string containing user input and hands it to a shell interpreter (`/bin/sh -c` on POSIX or `cmd.exe /c` on Windows).

When an interpreter parses that string, it doesn't know which characters came from your static template and which came from an HTTP request. Characters such as `;`, `&&`, `||`, `|`, `` ` ``, `$(...)`, `\n`, and redirections (`>`, `<`) alter the command AST directly inside the service's OS user context.

---

## Why Shell Evaluators & Flag Parsers Break Boundaries

Two misconceptions repeatedly show up in PortSwigger's OS command injection labs and real codebases:

1. **Relying on metacharacter denylists:** Blocking `;` and `&` fails immediately because shells also expand `$(cmd)`, newline separators (`%0a`), backticks, and `IFS` tricks. Even worse, blind command injection requires zero HTTP output—attackers verify execution via `sleep` timing delays or DNS lookups (`nslookup`) to an out-of-band collaborator.
2. **Assuming `shell=False` stops all abuse:** Switching from `sh -c` to `execve` eliminates shell syntax injection, **but** if user input starts with `-` or `--`, the target binary's CLI flag parser can still treat it as an option (argument injection—for instance, passing `--checkpoint-action=exec=...` to `tar` or `-o /var/www/shell` to `curl`).

---

## Concrete Reference Implementations

The strongest defense is **not spawning a subprocess at all**: use native standard-library APIs (`socket.getaddrinfo`, `ipaddress`, `Pillow`, `sharp`) instead of calling `dig`, `ping`, or ImageMagick. When an external binary is genuinely unavoidable, combine strict input allowlisting, `shell=False` / `execFile` argument arrays, an explicit `--` end-of-options separator, and timeouts.

```python
import ipaddress
import re
import subprocess

HOSTNAME_RE = re.compile(r"^(?=.{1,253}$)[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)*$")

def lookup_dns_a_record(target: str) -> str:
    # Reject leading dashes, whitespace, and shell metacharacters upfront
    if not HOSTNAME_RE.fullmatch(target):
        raise ValueError("Invalid hostname format")

    # Prefer direct execve (shell=False) + explicit '--' option terminator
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

In Node.js / TypeScript backends, avoid `child_process.exec` entirely—it always invokes `/bin/sh` under the hood. Use `execFile` with a tight allowlist, clean environment variables, and bounded output buffers:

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

## Verification, Syscall Auditing & CI Guardrails

You can verify at the kernel boundary that no shell process is ever spawned using `strace` in your local lab container:

```bash
# Confirm execve calls /usr/bin/dig directly with a single literal argv element, never /bin/sh
strace -f -e trace=execve python3 -c '
import subprocess
subprocess.run(["/usr/bin/dig", "+short", "--", "example.com;id"], shell=False)
'
# Expected: execve("/usr/bin/dig", ["/usr/bin/dig", "+short", "--", "example.com;id"], ...)
```

To prevent regressions across a large codebase, enforce static analysis in CI so dangerous shell sinks (`shell=True`, `os.system`, `child_process.exec`) fail pull requests automatically:

```yaml
# .semgrep/no-shell-exec.yml
rules:
  - id: python-subprocess-shell-true
    pattern: subprocess.$FUNC(..., shell=True, ...)
    message: "Avoid shell=True; pass an argument list with shell=False and '--'."
    languages: [python]
    severity: ERROR
```

---

## Production Checklist

- Replace CLI helpers with native language libraries whenever an equivalent exists (`ipaddress`, `dns.promises`, `Pillow`, `sharp`).
- Never pass user-derived strings to `os.system`, `subprocess(..., shell=True)`, `child_process.exec`, or `sh -c`.
- Always insert `--` before user-controlled positional arguments and validate inputs with anchored `^...$` allowlist regexes.
- Run external helper binaries with minimal `env`, strict `timeout` caps, and an unprivileged OS user or read-only container filesystem.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
