---
title: "Hack The Box — Defensive Lab Retrospective: Turning Findings into Baselines"
description: "How to systematically convert every retired lab lesson into automated CIS benchmarks, Ansible hardening roles, and CI security checks."
pubDate: "2025-07-04"
slug: "htb-lab-observability-and-baseline-hardening"
category: "Linux"
series: "hackthebox"
seriesOrder: 10
difficulty: "Intermediate"
tags: ["hackthebox", "blue-team", "linux", "automation", "cicd-security", "sysmon", "llm-redteam"]
featured: false
comments: true
readingTime: 6
---

Patching a misconfigured server by hand after finishing a lab box fixes the symptom for an afternoon—right up until a new VM spins up from an outdated image or an emergency hotfix overwrites `sshd_config`. Across this Hack The Box blue-team series, every individual root cause (exposed Tomcat managers, fragile crontabs, `SYSVOL` leaks, `cap_setuid` on Python) shares the same durable remedy: encode the fix as a declarative baseline, attach kernel-level telemetry to the boundary, and gate deployments in CI so regressions fail before reaching production.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Closed-Loop Engineering: From Lab Post-Mortem to Guardrail

Ad-hoc hardening drifts over time. Treating every lab takeaway as an **infrastructure regression test** connects three complementary layers:

```text
[Lab Finding] ──> [1. Preventive Baseline] (Ansible / Packer / sysctl)
                        │
                        ▼  Boot-time invariants enforced deterministically
                  [2. Runtime Telemetry]   (auditd / Sysmon for Linux -> SIEM)
                        │
                        ▼  Catches out-of-band drift & privilege transitions
                  [3. CI/CD Gate]          (OpenSCAP / getcap / lint checks)
```

Preventive controls shrink the attack surface at rest, runtime telemetry surfaces active probing when someone tests a boundary, and automated CI checks block misconfigured images before rollout. Together, these three stages replace fragile tribal knowledge—like remembering which SSH cipher to disable or which `sysctl` flag stops `/tmp` symlink races—with deterministic checks that run on every commit and every VM boot.

---

## Declarative Host Baselines with Ansible & Kernel `sysctl`

Manual edits to `/etc/ssh/sshd_config` rarely survive OS upgrades cleanly, and one-off emergency fixes during outages almost always leave behind stale permissions or forgotten `sudoers` entries. Putting SSH rules in a numbered drop-in under `/etc/ssh/sshd_config.d/` alongside hardened kernel `sysctl` parameters keeps baselines idempotent, self-documenting, and easy to review in Git before rollout:

```yaml
# roles/linux_baseline/tasks/main.yml
- name: Enforce hardened SSH daemon drop-in
  ansible.builtin.copy:
    dest: /etc/ssh/sshd_config.d/99-baseline.conf
    owner: root
    group: root
    mode: "0600"
    validate: /usr/sbin/sshd -t -f %s
    content: |
      PermitRootLogin no
      PasswordAuthentication no
      KbdInteractiveAuthentication no
      MaxAuthTries 3
      AllowAgentForwarding no
  notify: Reload sshd

- name: Apply kernel filesystem and process-isolation sysctls
  ansible.posix.sysctl:
    name: "{{ item.key }}"
    value: "{{ item.value }}"
    sysctl_file: /etc/sysctl.d/99-security-baseline.conf
    reload: true
  loop:
    - { key: "fs.protected_symlinks", value: "1" }
    - { key: "fs.protected_hardlinks", value: "1" }
    - { key: "fs.protected_regular", value: "2" }
    - { key: "fs.protected_fifos", value: "2" }
    - { key: "kernel.yama.ptrace_scope", value: "1" }
    - { key: "kernel.kptr_restrict", value: "2" }
    - { key: "kernel.dmesg_restrict", value: "1" }
```

Each kernel flag maps directly to real exploitation mechanics:
- `validate: /usr/sbin/sshd -t -f %s` runs a dry-run parser check before Ansible overwrites the drop-in, preventing a syntax typo from locking out SSH across an entire fleet, while placing settings inside `/etc/ssh/sshd_config.d/99-baseline.conf` ensures OS package upgrades to `/etc/ssh/sshd_config` never silently revert hardening.
- `fs.protected_symlinks=1` and `fs.protected_regular=2` block classic `/tmp` TOCTOU races: `protected_symlinks` prevents following symlinks inside world-writable sticky directories when the symlink owner differs from the directory owner and follower, while `protected_regular=2` rejects `O_CREAT` opens without `O_EXCL` on existing files owned by another user in world-writable sticky directories.
- `kernel.yama.ptrace_scope=1` restricts `ptrace` attachment strictly to direct child processes, stopping compromised sibling processes under the same UID from reading SSH agent keys or environment secrets directly out of another process's `/proc/<pid>/mem`.
- `kernel.kptr_restrict=2` and `kernel.dmesg_restrict=1` mask `/proc/kallsyms` kernel pointers and restrict `dmesg` ring-buffer crash logs so unprivileged users cannot leak KASLR offsets during local exploit development.

---

## Kernel Telemetry with `auditd` and Immutable `auid` Attribution

Even on a locked-down host, you need crisp audit trails whenever someone modifies `sudoers`, alters POSIX capabilities (`setxattr`), or transitions to `euid=0` from an interactive session. Linux `auditd` tracks the **audit UID (`auid` / `loginuid`)** set once by `pam_loginuid` at initial SSH or console login—a kernel attribute that stays pinned to the original human user even after `su`, `sudo`, or an SUID binary flips `uid` and `euid` to `0` (especially when `AUDIT_FEATURE_LOGINUID_IMMUTABLE` is enabled).

Filtering on `auid>=1000` and `auid!=4294967295` (`(uint32_t)-1`, which marks background daemons spawned before any PAM login session) keeps telemetry high-signal without flooding SIEM ingestion quotas:

```text
# /etc/audit/rules.d/99-hardening.rules
# 1. Watch privilege-delegation and authentication configuration files
-w /etc/sudoers -p wa -k sudoers_mod
-w /etc/sudoers.d/ -p wa -k sudoers_mod
-w /etc/ssh/sshd_config.d/ -p wa -k sshd_mod

# 2. Log file capability modifications (setcap / extended attribute writes)
-a always,exit -F arch=b64 -S setxattr,lsetxattr,fsetxattr -F auid>=1000 -F auid!=4294967295 -k cap_mod

# 3. Capture root executions spawned from non-system login sessions
-a always,exit -F arch=b64 -S execve -F euid=0 -F auid>=1000 -F auid!=4294967295 -k priv_exec
```

After loading rules with `augenrules --load`, verify attribution cleanly with `ausearch`:

```bash
$ sudo ausearch -k priv_exec -i --start recent
type=EXECVE msg=audit(07/04/2025 14:22:10.412:184): argc=2 a0="cat" a1="/etc/shadow"
type=SYSCALL msg=audit(07/04/2025 14:22:10.412:184): arch=x86_64 syscall=execve success=yes
  auid=suikawaii uid=root gid=root euid=root comm=cat exe=/usr/bin/cat key=priv_exec
```

Notice how `auid=suikawaii` preserves the original actor even though `uid=root` and `euid=root`. Shipping these records alongside Sysmon for Linux events (`Event ID 1` for process creation with parent-command lineage, `Event ID 11` for file drops in `/etc/cron.d/` or `/tmp`) lets detection engineers write deterministic Sigma rules for unexpected `/bin/sh` spawns under web service accounts (`www-data`, `tomcat`) or capability edits outside change windows.

---

## Automated Baseline Gates in CI/CD

Never rely solely on periodic production scans. Validate playbooks (`ansible-lint` and `--syntax-check`), container images, and built VM root filesystems inside pull-request pipelines before deployment so configuration drift is caught before an artifact ships:

```yaml
# .github/workflows/baseline-verify.yml
name: Host Baseline Compliance
on: [pull_request]

jobs:
  verify-hardening:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Verify Ansible syntax and POSIX capability invariants
        run: |
          ansible-playbook --syntax-check playbooks/site.yml
          # Fail build if any interpreter or standard binary carries dangerous capabilities
          if getcap -r /usr/bin /usr/local/bin 2>/dev/null | grep -qE 'cap_(setuid|dac_override|sys_admin)'; then
            echo "Unexpected dangerous POSIX capability detected" >&2
            exit 1
          fi
```

Pairing CI capability and unexpected SUID/SGID assertions (`find / -perm /6000`) with scheduled OpenSCAP (`oscap xccdf eval`) compliance runs against golden Packer images catches accidental permission drift before an image ever boots in staging. If an engineer temporarily adds a `setcap` debug flag or relaxes an SSH cipher inside a feature branch, the gate fails at pull-request time rather than surfacing months later in a penetration test. In container pipelines, running the same capability and non-root `USER` assertions inside the build stage ensures base-image updates never silently reintroduce privileged binaries.

---

## Retrospective Matrix: Turning Lab Findings into Permanent Controls

| Lab Weakness | Root Failure | Baseline & Detection Guardrail |
|---|---|---|
| Tomcat Manager RCE | Default `/manager/*` exposed on `0.0.0.0` | Strip admin webapps in `Dockerfile`, bind `127.0.0.1`, alert on `401`/`403` spikes |
| Cron Wildcard & Path Hijack | `root` cron + unquoted `*` + relative `PATH` | Migrate to sandboxed `systemd` timers (`ProtectSystem=strict`), audit `/etc/cron*` |
| GPP `cpassword` in `SYSVOL` | Static `[MS-GPPREF]` AES key in readable share | Purge XMLs, deploy encrypted Windows LAPS, alert on `Event ID 5145` / `4662` |
| PCAP IDOR + `cap_setuid` | Missing authz check + privileged Python binary | Enforce UUID + `owner_id` check, use `AmbientCapabilities` + `NoNewPrivileges=yes` |

Every retired Hack The Box machine leaves behind a clear blueprint: fix the immediate bug, encode the invariant in infrastructure-as-code, instrument the kernel boundary so tampering triggers an alert, and automate the check in CI so the same failure mode never ships twice. Over time, that feedback loop turns individual lab write-ups into a living defensive baseline that scales across every new host, container image, and team deployment without relying on manual memory.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/wah.gif)
