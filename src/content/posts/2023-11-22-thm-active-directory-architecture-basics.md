---
title: "TryHackMe — Active Directory Basics: Domains, Trees, GPOs & Trust Boundaries"
description: "Mapping Active Directory forests, Domain Controllers, Organizational Units, Group Policy Objects, and Kerberos/LDAP roles from a defender perspective."
pubDate: "2023-11-22"
slug: "thm-active-directory-architecture-basics"
category: "Linux"
series: "tryhackme"
seriesOrder: 13
difficulty: "Beginner"
tags: ["tryhackme", "active-directory", "windows-logs", "networking", "blue-team", "linux"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **TryHackMe — Active Directory Basics: Domains, Trees, GPOs & Trust Boundaries**, breaking down **Active Directory logical hierarchy, LDAP/Kerberos services, and GPO scope** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## 1. Overview & Technical Context

Mapping Active Directory forests, Domain Controllers, Organizational Units, Group Policy Objects, and Kerberos/LDAP roles from a defender perspective.

### Root Cause & Security Principle
Poorly scoped Organizational Units and excessive nested group memberships silently grant broad privileges across an entire Windows domain.

| Field | Detail |
|---|---|
| **Core Focus** | Active Directory logical hierarchy, LDAP/Kerberos services, and GPO scope |
| **Difficulty** | Beginner |
| **Tags** | `#tryhackme` · `#active-directory` · `#windows-logs` · `#networking` · `#blue-team` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```powershell
# Read-only AD structure audit: domain info, OUs, and privileged groups
Get-ADDomain | Select-Object DNSRoot, Forest, DomainMode
Get-ADGroupMember "Domain Admins" | Select-Object Name, SamAccountName, ObjectClass
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Keep Domain Admins and Enterprise Admins tightly minimized and separated from daily user accounts.
- **Action:** Audit GPO delegation permissions so non-admins cannot edit policies linked to Tier 0 OUs.
- **Action:** Document trust directions across multi-domain forests regularly.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
