---
title: "TryHackMe — Kerberos Authentication Flow: TGT, TGS & Hardening Controls"
description: "Tracing AS-REQ, AS-REP, TGS-REQ, and AP-REQ ticket exchanges and hardening AD against weak encryption types and service-account risks."
pubDate: "2024-03-11"
slug: "thm-kerberos-authentication-and-hardening"
category: "Crypto"
series: "tryhackme"
seriesOrder: 7
difficulty: "Intermediate"
tags: ["tryhackme", "active-directory", "crypto", "blue-team", "windows-logs", "aes"]
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Kerberos is the cryptographic backbone of Active Directory authentication, yet many defenders treat TGTs and TGS tickets as opaque magic blobs. Understanding exactly which key encrypts each message in **RFC 4120** makes attacks like AS-REP Roasting and Kerberoasting completely transparent—and shows precisely which hardening controls shut them down.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Protocol Architecture: Players, Keys & Trust

Kerberos v5 relies on symmetric cryptography and a trusted third party—the **Key Distribution Center (KDC)**, running on every Domain Controller—split logically into the **Authentication Service (AS)** and **Ticket Granting Service (TGS)**:

- **Client long-term key:** Derived from the user's password (AES-256/128 salt + PBKDF2, or legacy NTLM hash for RC4-HMAC).
- **`krbtgt` key:** Secret owned exclusively by the KDC to seal **Ticket Granting Tickets (TGTs)**.
- **Service key:** Derived from the target service account's password (or gMSA rotating secret) to seal **Service Tickets (TGS)** for a specific Service Principal Name (SPN).

---

## Step-by-Step Ticket Exchange (`AS` → `TGS` → `AP`)

Because Kerberos never sends the user's plaintext password across the wire after initial key derivation, every logon follows a strict three-phase cryptographic handshake over UDP/TCP `88`:

```text
1. Client ──[AS-REQ]──▶ KDC (AS)
   Contains: Client Principal, Requested etypes, Timestamp encrypted with Client Key (PA-ENC-TIMESTAMP)

2. KDC (AS) ──[AS-REP]──▶ Client
   Contains:
   - Session Key (K_c,tgs) encrypted with Client Key
   - TGT = { Client ID, K_c,tgs, PAC, Lifetime } encrypted with KRBTGT Key

3. Client ──[TGS-REQ]──▶ KDC (TGS)
   Contains: TGT + Target SPN (e.g., MSSQLSvc/db01.corp.local:1433) + Authenticator encrypted with K_c,tgs

4. KDC (TGS) ──[TGS-REP]──▶ Client
   Contains:
   - Service Session Key (K_c,s) encrypted with K_c,tgs
   - Service Ticket = { Client ID, K_c,s, PAC } encrypted with Target Service Account Key

5. Client ──[AP-REQ]──▶ Target Application Server
   Contains: Service Ticket + Authenticator encrypted with K_c,s
```

Notice the critical trust property: the application server decrypts the **Service Ticket** locally using its own long-term key without calling the Domain Controller on every request (unless PAC validation via Netlogon is explicitly required).

---

## Cryptographic Weaknesses: RC4 Downgrades & Disabled Pre-Auth

Two configuration mistakes break Kerberos's offline resistance:

1. **Disabling Pre-Authentication (`DONT_REQ_PREAUTH`, UAC `0x400000`):** Normally, Step 1 requires the client to prove knowledge of its key via `PA-ENC-TIMESTAMP`. If an account disables pre-auth, **anyone** can send an `AS-REQ` for that username and receive an `AS-REP` containing material encrypted with the user's key—enabling offline password cracking (**AS-REP Roasting**) with zero authentication.
2. **Legacy RC4-HMAC (`etype 23` / `0x17`) on Service Accounts:** Any domain user can request a `TGS-REP` for any SPN in Step 4. If the service account accepts RC4, the KDC seals the Service Ticket using the unsalted MD4 NTLM hash—making GPU offline cracking orders of magnitude faster than **AES-256 (`etype 18` / `0x12`)**, which uses 4,096 rounds of PBKDF2-HMAC-SHA1 salted with the domain and principal name.

---

## Active Directory Auditing & Telemetry (`4768` / `4769`)

Defenders should audit Active Directory continuously for accounts missing pre-authentication, SPNs backed by human-managed user accounts, and weak `msDS-SupportedEncryptionTypes` bitmasks:

```powershell
# Audit accounts with Pre-Auth disabled or user-backed SPNs lacking AES enforcement
Import-Module ActiveDirectory

Get-ADUser -Filter { DoesNotRequirePreAuth -eq $true } -Properties DoesNotRequirePreAuth |
  Select-Object SamAccountName, Enabled, DoesNotRequirePreAuth

Get-ADUser -Filter { ServicePrincipalName -like "*" } `
  -Properties ServicePrincipalName, msDS-SupportedEncryptionTypes, PasswordLastSet |
  Where-Object { $_.SamAccountName -ne "krbtgt" } |
  Select-Object SamAccountName, msDS-SupportedEncryptionTypes, PasswordLastSet
```

On Domain Controllers, monitor Windows Security Event **4769** (*A Kerberos service ticket was requested*) specifically for `TicketEncryptionType == 0x17` (RC4-HMAC) targeting non-machine SPNs:

```powershell
# Query DC Security log for RC4 (0x17) TGS requests indicating Kerberoasting or legacy downgrade
Get-WinEvent -FilterHashtable @{ LogName = 'Security'; Id = 4769; StartTime = (Get-Date).AddHours(-24) } |
  ForEach-Object {
    $xml = [xml]$_.ToXml()
    $enc = ($xml.Event.EventData.Data | Where-Object Name -eq 'TicketEncryptionType').'#text'
    $svc = ($xml.Event.EventData.Data | Where-Object Name -eq 'ServiceName').'#text'
    if ($enc -eq '0x17' -and $svc -notmatch '\$$') {
      [PSCustomObject]@{ Time = $_.TimeCreated; Service = $svc; EncType = $enc }
    }
  }
```

---

## Hardening Blueprint

Enforce AES-128 and AES-256 (`msDS-SupportedEncryptionTypes = 24`, or `0x18`) via Group Policy (`Network security: Configure encryption types allowed for Kerberos`), remove `DoesNotRequirePreAuth` from every account, and migrate all SPN-bearing services to **Group Managed Service Accounts (gMSAs)** with automatic 120-character rotating secrets:

```powershell
# Require AES128 + AES256 only (0x08 | 0x10 = 24) on a service account
Set-ADUser -Identity "svc-sql-prod" -Replace @{ "msDS-SupportedEncryptionTypes" = 24 }
```

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
