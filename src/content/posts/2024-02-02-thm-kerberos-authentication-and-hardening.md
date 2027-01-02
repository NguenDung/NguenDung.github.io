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
readingTime: 6
---

Pulling Event ID `4769` out of a Domain Controller's Security log can be surprisingly humbling: even in environments where everyone assumes Active Directory is "modern and AES-only," you will often spot `TicketEncryptionType: 0x17` (RC4-HMAC) firing for SQL, web, or file services. Kerberos (RFC 4120) never sends plaintext passwords over the wire after key derivation, yet its backward-compatibility rules let weak cipher negotiation and disabled pre-authentication turn ticket traffic into offline password-cracking material.

![Suisei Intro](/assets/images/markdown/suii.gif)

---

## KDC Key Hierarchy and Encryption Cost

Active Directory's **Key Distribution Center (KDC)** runs on every Domain Controller and splits logically into two services: the **Authentication Service (AS)** and the **Ticket Granting Service (TGS)** on TCP/UDP `88`. Every ticket exchange rests on three long-term symmetric keys:

- **Client key (`K_u`):** Derived from the user's password.
- **`krbtgt` key (`K_krbtgt`):** Domain-wide secret owned exclusively by KDCs to seal and verify **Ticket Granting Tickets (TGTs)**.
- **Service key (`K_svc`):** Derived from the target account's secret (computer account, user service account, or gMSA) to seal **Service Tickets** for a registered Service Principal Name (SPN).

Why `etype` matters comes down to key derivation math. Legacy **RC4-HMAC (`etype 23` / `0x17`)** derives `K_u` or `K_svc` directly from the unsalted NT hash—literally a single pass of `MD4(UTF-16LE(password))`. By contrast, **AES-256 (`etype 18` / `0x12`, `aes256-cts-hmac-sha1-96`)** runs 4,096 iterations of `PBKDF2-HMAC-SHA1` salted with the concatenated uppercase realm and principal name (`EXAMPLE.COMalice`). That salt eliminates precomputed rainbow tables and slows GPU guessing by orders of magnitude. (As an operational side effect, renaming a principal's `sAMAccountName` changes its AES salt—so old cached keys or keytabs stop decrypting until re-keyed.)

---

## Tracing the Four-Message Handshake (`AS` -> `TGS` -> `AP`)

Instead of hitting the Domain Controller on every HTTP or SMB request, Kerberos separates initial authentication from per-service authorization through stateless encrypted tickets:

```text
Client                    KDC (AS / TGS :88)               Target Server (SPN)
  │                              │                                │
  │──[1. AS-REQ]────────────────▶│                                │
  │  Principal, requested etypes │                                │
  │  PA-ENC-TIMESTAMP (with K_u) │                                │
  │                              │                                │
  │◀─[2. AS-REP]─────────────────│                                │
  │  EncPart: K_c,tgs (with K_u) │                                │
  │  TGT: {Client, K_c,tgs, PAC} │                                │
  │       sealed with K_krbtgt   │                                │
  │                              │                                │
  │──[3. TGS-REQ]───────────────▶│                                │
  │  TGT + Target SPN            │                                │
  │  Authenticator (K_c,tgs)     │                                │
  │                              │                                │
  │◀─[4. TGS-REP]────────────────│                                │
  │  EncPart: K_c,s (K_c,tgs)    │                                │
  │  Service Ticket (ST):        │                                │
  │   {Client, K_c,s, PAC}       │                                │
  │   sealed with K_svc          │                                │
  │                              │                                │
  │──[5. AP-REQ]─────────────────┼───────────────────────────────▶│
  │  Service Ticket + Authenticator (with K_c,s)                  │
  │                              │   Decrypts ST locally w/ K_svc │
```

Notice why the target server trusts the ticket without calling the DC on every request: only the DC and the target service know `K_svc`, and the embedded **Privilege Attribute Certificate (PAC)** carries the user's SIDs and group memberships signed by both the KDC server checksum and the `krbtgt` privilege checksum. Meanwhile, the client never learns `K_krbtgt` or `K_svc`—it stores the encrypted TGT and Service Ticket as opaque blobs and proves live possession of the accompanying session key (`K_c,tgs` or `K_c,s`) by encrypting a fresh **Authenticator** containing a current timestamp. That timestamp prevents simple packet replay outside Active Directory's default five-minute clock-skew window.

That dual-key boundary also explains two classic post-exploitation risks defenders hear about in TryHackMe AD rooms: compromising a single service account's secret (`K_svc`) lets an attacker forge a **Silver Ticket** valid only for that service (and detectable if PAC validation against the DC is enforced), whereas compromising `K_krbtgt` lets an attacker mint **Golden Tickets** accepted across the entire domain until `krbtgt` is rotated twice.

---

## Where Pre-Auth and Etype Negotiation Break Down

Two configuration gaps break Kerberos's offline resistance without requiring elevated privileges:

1. **Disabled Pre-Authentication (`DONT_REQ_PREAUTH`, UAC `0x400000`):** Normally, step 1 proves the client possesses `K_u` via `PA-ENC-TIMESTAMP`. When `DoesNotRequirePreAuth` is set on an account, *any* unauthenticated caller can send an `AS-REQ` for that username and receive an `AS-REP` containing material encrypted under `K_u`. Attackers extract that blob (**AS-REP Roasting**) and crack it offline with zero failed-logon telemetry (`4771` never fires).
2. **RC4-HMAC Downgrades on Service Accounts (`Kerberoasting`):** Any authenticated domain user can send a `TGS-REQ` for any SPN in step 3. Inside `KDC-REQ-BODY`, the client proposes its supported `etypes`. If the target service account has `msDS-SupportedEncryptionTypes` left unset (`0` or `NULL`), Active Directory allows RC4-HMAC (`0x17`) by default—even on modern Domain Controllers. A client requesting only `etype 23` receives a Service Ticket sealed with the service account's unsalted NTLM hash instead of AES-256.

---

## Auditing Active Directory, DC Logs, and Wire Traffic

Defenders can audit both configuration posture and live ticket requests across AD PowerShell, Windows Event Logs, and packet captures:

```powershell
# 1. Audit accounts missing Pre-Auth and user-backed SPNs lacking AES enforcement
Import-Module ActiveDirectory

Get-ADUser -Filter { DoesNotRequirePreAuth -eq $true } -Properties DoesNotRequirePreAuth |
  Select-Object SamAccountName, Enabled, DoesNotRequirePreAuth

# Check msDS-SupportedEncryptionTypes bitmask:
#   0x04 (4) = RC4-HMAC | 0x08 (8) = AES128 | 0x10 (16) = AES256 | 0x18 (24) = AES128+AES256
Get-ADUser -Filter { ServicePrincipalName -like "*" } `
  -Properties ServicePrincipalName, msDS-SupportedEncryptionTypes, PasswordLastSet |
  Where-Object { $_.SamAccountName -ne "krbtgt" } |
  Select-Object SamAccountName, msDS-SupportedEncryptionTypes, PasswordLastSet
```

On Domain Controllers, alert on Security Event **4769** (*A Kerberos service ticket was requested*) whenever `TicketEncryptionType` equals `0x17` for non-machine SPNs (`ServiceName` not ending in `$`), and correlate spikes from a single source IP requesting multiple SPNs within seconds. For AS-REP Roasting, pair that rule with Event **4768** (*A Kerberos authentication ticket (TGT) was requested*): look specifically for `PreAuthType == 0` (meaning pre-authentication was skipped) combined with `TicketEncryptionType == 0x17` or unusual client source IPs outside normal workstation subnets. Unlike password spraying—which lights up Event `4771` pre-auth failures—AS-REP Roasting generates clean `4768` successes, making `PreAuthType == 0` an essential hunting filter.

```powershell
# 2. Query DC Security log for RC4 (0x17) TGS requests indicating downgrades or Kerberoasting
Get-WinEvent -FilterHashtable @{ LogName = 'Security'; Id = 4769; StartTime = (Get-Date).AddHours(-24) } |
  ForEach-Object {
    $xml = [xml]$_.ToXml()
    $data = $xml.Event.EventData.Data
    $enc = ($data | Where-Object Name -eq 'TicketEncryptionType').'#text'
    $svc = ($data | Where-Object Name -eq 'ServiceName').'#text'
    $src = ($data | Where-Object Name -eq 'IpAddress').'#text'
    if ($enc -eq '0x17' -and $svc -notmatch '\$$') {
      [PSCustomObject]@{ Time = $_.TimeCreated; SourceIP = $src; Service = $svc; EncType = $enc }
    }
  }
```

When verifying lab captures or Linux `sssd`/keytab integrations directly on the network, `tshark` exposes the exact `etype` negotiated inside `AS-REP` (`msg_type == 11`) and `TGS-REP` (`msg_type == 13`):

```bash
# 3. Inspect Kerberos ticket encryption types on the wire
tshark -r krb_lab.pcapng -Y "kerberos.msg_type == 11 || kerberos.msg_type == 13" \
  -T fields -e frame.time_relative -e ip.dst -e kerberos.CNameString -e kerberos.SNameString -e kerberos.etype
```

---

## Hardening Controls and Rollout Edge Cases

To shut down AS-REP Roasting and RC4 Kerberoasting cleanly:

- **Remove `DoesNotRequirePreAuth`** on every account (track down any legacy app claiming to need it—almost none actually do).
- **Migrate human-managed SPN accounts to Group Managed Service Accounts (gMSAs)**, which use 120-byte random binary secrets automatically rotated by AD every 30 days. Where an interactive service account must remain a standard user object, enforce 25+ character randomized secrets and restrict encryption types to AES (`24` = `0x08 | 0x10`):

```powershell
# Require AES128 + AES256 only (0x18 = 24) on a legacy service account
Set-ADUser -Identity "svc-sql-prod" -Replace @{ "msDS-SupportedEncryptionTypes" = 24 }
```

- **Enforce domain-wide AES via GPO** (`Computer Configuration -> Windows Settings -> Security Settings -> Local Policies -> Security Options -> Network security: Configure encryption types allowed for Kerberos`), enabling AES128, AES256, and future types while staging out RC4.

Two real-world traps catch teams during rollout. First, disabling RC4 domain-wide before auditing non-Windows appliances or Linux `/etc/krb5.keytab` files breaks services whose keytabs were generated with `arcfour-hmac` only; check `4768`/`4769` logs for `0x17` usage before flipping the GPO. Second, if a Domain Controller or `krbtgt` secret is ever suspected exposed (for instance, via Golden Ticket risk), `krbtgt` must be rotated **twice**, waiting longer than the maximum TGT lifetime (10 hours by default) between the first and second reset so valid sessions drain without breaking authentication across the domain.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
