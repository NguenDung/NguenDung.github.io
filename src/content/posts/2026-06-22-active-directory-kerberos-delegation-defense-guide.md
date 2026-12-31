---
title: "Kerberos Delegation Security: Unconstrained, Constrained & RBCD Hardening"
description: "Auditing Active Directory SPNs, Protected Users group membership, delegation flags, and Event ID 4769 anomalies to neutralize Kerberos ticket abuse."
pubDate: "2026-06-22"
slug: "active-directory-kerberos-delegation-defense-guide"
category: "Playbooks"
difficulty: "Advanced"
tags: ["playbook","active-directory","windows-logs","blue-team","threat-hunting"]
featured: false
comments: true
readingTime: 10
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Kerberos Delegation Security: Unconstrained, Constrained & RBCD Hardening**, focusing on **Auditing msDS-AllowedToDelegateTo, Unconstrained Delegation, and Kerberos ticket anomalies** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## 1. Overview & Security Context

Auditing Active Directory SPNs, Protected Users group membership, delegation flags, and Event ID 4769 anomalies to neutralize Kerberos ticket abuse.

### Root Cause & Core Principle
Legacy unconstrained delegation caches incoming TGTs in memory on non-DC hosts, while weak ACLs on computer objects permit unauthorized RBCD configuration.

| Field | Detail |
|---|---|
| **Core Focus** | Auditing msDS-AllowedToDelegateTo, Unconstrained Delegation, and Kerberos ticket anomalies |
| **Difficulty** | Advanced |
| **Category** | Playbooks |
| **Tags** | `#playbook` · `#active-directory` · `#windows-logs` · `#blue-team` · `#threat-hunting` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```powershell
# Audit non-DC hosts with Unconstrained Delegation or Constrained Delegation enabled
Get-ADComputer -Filter {TrustedForDelegation -eq $true -and PrimaryGroupID -ne 516} -Properties DNSHostName |
  Select-Object Name, DNSHostName
Get-ADObject -LDAPFilter "(msDS-AllowedToActOnBehalfOfOtherIdentity=*)" -Properties Name, ObjectClass
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Add all Tier-0 admin accounts to the Active Directory `Protected Users` group and mark them sensitive/non-delegatable.
- **Action:** Remove Unconstrained Delegation from all non-Domain Controller servers and restrict WriteDACL/GenericAll on computer objects.
- **Action:** Alert on Event ID 4769 RC4 (`0x17`) service ticket requests and unexpected modifications to `msDS-AllowedToActOnBehalfOfOtherIdentity`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
