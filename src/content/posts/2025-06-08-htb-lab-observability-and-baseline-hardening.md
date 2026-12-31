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
readingTime: 4
---

Halloo — **SuiiKawaii** here! 💙✨ Wrapping up this Hack The Box blue-team series, today we're looking at **Defensive Lab Retrospective: Turning Findings into Baselines**—how to transform every individual lab lesson (weak SMB dialects, leaked credentials, risky `sudoers`, over-privileged capabilities) into codified configuration management, kernel telemetry, and CI compliance gates.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Bridging Lab Exploits and Production Engineering

Running an ad-hoc fix after an incident or CTF box solves the symptom once, then slowly erodes through manual hotfixes, OS upgrades, and new VM deployments. Durable security teams treat every post-mortem or lab takeaway as a **regression test for infrastructure**:
1. **Preventive baseline:** Express the control declaratively in Ansible, Terraform, or a Packer golden image so every new node boots hardened.
2. **Runtime telemetry:** Emit structured logs via Linux `auditd` or Sysmon for Linux when privileged boundaries are crossed.
3. **Continuous verification:** Assert compliance in CI/CD before images or manifests ever reach production.

---

## Codifying Host Hardening with Ansible & Sysctl

Instead of manually editing `/etc/ssh/sshd_config` or remembering sysctl flags, encode SSH, kernel pointer/symlink protections, and `ptrace` restrictions in a reusable Ansible role:

```yaml
# roles/linux_baseline/tasks/main.yml
- name: Enforce hardened SSH daemon drop-in
  ansible.builtin.copy:
    dest: /etc/ssh/sshd_config.d/99-baseline.conf
    owner: root
    group: root
    mode: "0600"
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
    - { key: "kernel.yama.ptrace_scope", value: "1" }
    - { key: "kernel.kptr_restrict", value: "2" }
```

Notice how `fs.protected_*` directly mitigates `/tmp` TOCTOU races, while `kernel.yama.ptrace_scope=1` blocks unprivileged sibling processes from inspecting in-memory secrets of another user process.

---

## High-Signal Telemetry with Linux `auditd`

Even hardened baselines need observability when someone probes `sudoers`, installs capabilities (`setcap`), or executes commands as `euid=0` from an interactive login session (`auid >= 1000`). A concise `/etc/audit/rules.d/99-hardening.rules` file captures those exact transitions:

```text
# Watch privilege-delegation and authentication configuration files
-w /etc/sudoers -p wa -k sudoers_mod
-w /etc/sudoers.d/ -p wa -k sudoers_mod
-w /etc/ssh/sshd_config.d/ -p wa -k sshd_mod

# Log file capability modifications (setcap / setuid changes)
-a always,exit -F arch=b64 -S setxattr,lsetxattr,fsetxattr -F auid>=1000 -F auid!=4294967295 -k cap_mod

# Capture root executions spawned from non-system login sessions
-a always,exit -F arch=b64 -S execve -F euid=0 -F auid>=1000 -F auid!=4294967295 -k priv_exec
```

Testing the rule in a lab shows crisp attribution—even if a user switches to `root`, `auid` retains their original login UID:

```bash
$ sudo ausearch -k priv_exec -i --start recent
type=EXECVE msg=audit(07/04/2025 14:22:10.412:184): argc=2 a0="cat" a1="/etc/shadow"
type=SYSCALL msg=audit(07/04/2025 14:22:10.412:184): arch=x86_64 syscall=execve success=yes
  auid=suikawaii uid=root gid=root euid=root comm=cat exe=/usr/bin/cat key=priv_exec
```

---

## Automated Baseline Verification in CI/CD

Before promoting a golden VM or container image, run non-interactive baseline checks inside CI so regressions fail the pipeline automatically:

```yaml
# .github/workflows/baseline-verify.yml
name: Host Baseline Compliance
on: [pull_request]

jobs:
  verify-hardening:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Verify Ansible syntax and SSH/capability invariants
        run: |
          ansible-playbook --syntax-check playbooks/site.yml
          # Fail if any interpreter binary carries dangerous file capabilities
          if getcap -r /usr/bin /usr/local/bin 2>/dev/null | grep -qE 'cap_(setuid|dac_override|sys_admin)'; then
            echo "Unexpected dangerous POSIX capability detected" >&2
            exit 1
          fi
```

---

## Retrospective Mapping: Labs to Guardrails

| Lab Weakness | Root Failure | Automated Baseline Control |
|---|---|---|
| Legacy SMB / MS17-010 | Unpatched SMBv1 + disabled signing | Disable SMBv1, enforce signing, segment `445/TCP` |
| GPP `cpassword` | Static AES key in world-readable SYSVOL | Purge XMLs, deploy Windows LAPS, monitor `5145` |
| PCAP IDOR + `cap_setuid` | Missing ownership check + privileged interpreter | Enforce authz checks, use systemd `AmbientCapabilities` |
| `sudo vi` + DB superuser | Shell escape in editor + `COPY TO PROGRAM` | Replace with `sudoedit`, drop `rolsuper`, parameterize SQL |

Turning each finding into an idempotent rule, an `auditd` or Sysmon for Linux event alert, and an automated OpenSCAP/CIS verification step turns red-team lessons into permanent engineering muscle memory. Instead of re-discovering the same class of misconfiguration on the next host rollout, your pipeline blocks drift before deployment and surfaces anomalous privilege transitions within seconds of execution.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
