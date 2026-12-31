---
title: "HTB — Omni: Hardening Windows IoT Core Device Portals & CredXML Hygiene"
description: "Securing embedded device management APIs and disabling default IoT admin accounts — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-11-21"
slug: "htb-omni-iot-device-portal-and-powershell-creds"
category: "Linux"
series: "hackthebox"
seriesOrder: 24
difficulty: "Beginner"
tags: ["hackthebox", "linux", "firmware", "auth-bypass"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 4
---

Halloo, **SuiiKawaii** here! ✨ **HTB — Omni** is a beginner-friendly IoT security lab running **Windows 10 IoT Core**, and it shines a bright spotlight on two recurring embedded-device mistakes: leaving developer/test protocols exposed on production network interfaces, and storing PowerShell `Export-Clixml` credential files on disk thinking DPAPI encryption keeps them safe from compromised service accounts.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

## Embedded Device Surface: Windows IoT Core & WDP

Embedded operating systems frequently ship with convenience tooling aimed at hardware bring-up and field debugging. On Windows 10 IoT Core, two interfaces deserve immediate scrutiny during an architecture review:

1. **Windows Device Portal (WDP):** A lightweight HTTPS/HTTP REST management web server (`Microsoft-HTTPAPI/2.0`) typically listening on `8080` or `8443` for deploying packages, viewing processes, and running diagnostic commands.
2. **Sirep / WPCon Test Service:** A legacy Windows IoT Core developer test protocol listening on ports `29817–29820` (`SirepSvc`) designed for Visual Studio / lab device provisioning—not untrusted networks.

---

## Auditing Exposed Sirep & Device Portal Endpoints

During network inspection of an IoT lab target, probing management ports immediately reveals whether developer test services or unauthenticated device-portal routes were left enabled:

```bash
# Inspect exposed IoT Device Portal headers & legacy Sirep test ports in a lab
$ nmap -Pn -sV -p 135,8080,29817-29820 10.10.10.204
PORT      STATE SERVICE  VERSION
135/tcp   open  msrpc    Microsoft Windows RPC
8080/tcp  open  http     Microsoft-HTTPAPI/2.0
29817/tcp open  unknown
29818/tcp open  unknown

$ curl -skI https://10.10.10.204:8080/api/os/info
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Basic realm="Windows Device Portal"
```

When `SirepSvc` (`29817/tcp`) is reachable over the network, it exposes unauthenticated file-transfer and process-execution primitives intended strictly for tethered lab testing. Production or staging IoT images must strip `SirepSvc` completely and bind WDP exclusively to localhost or an out-of-band management VLAN.

---

## Root Cause of CredXML (`Export-Clixml`) Credential Exposure

In PowerShell automation scripts, administrators often serialize `PSCredential` objects to XML via `Export-Clixml` because the resulting `<Objs>` file contains a long hexadecimal `<SS>` (`SecureString`) blob rather than plaintext:

```xml
<Obj RefId="0">
  <TN RefId="0">
    <T>System.Management.Automation.PSCredential</T>
  </TN>
  <Props>
    <S N="UserName">administrator</S>
    <SS N="Password">01000000d08c9ddf0115d1118c7a00c04fc297eb...</SS>
  </Props>
</Obj>
```

That `<SS>` field is encrypted with Windows **DPAPI (`CryptProtectData`)** tied to the **user SID and machine key** of whichever account exported it. That design protects the XML file from being decrypted on *another* machine or by a *different* local user—but **any process running under the same user context on that IoT host can transparently unwrap it in one line**:

```powershell
# Same-user context transparently decrypts DPAPI-wrapped SecureStrings
$cred = Import-Clixml -Path "C:\ProgramData\iot-automation\admin.xml"
$plain = $cred.GetNetworkCredential().Password
```

If a batch script or scheduled task runs under the `app` or `administrator` account and leaves `CredXML` files on disk, compromising *any* service running as that user immediately exposes the stored password.

---

## Hardening Device Portals & Replacing Stored `PSCredential`s

Locking down a Windows IoT Core deployment requires stripping development test listeners, enforcing network isolation on WDP, and rotating default credentials (`p@ssw0rd` / factory `Administrator` accounts):

```powershell
# 1. Stop and disable the legacy Sirep test service if present
Get-Service -Name "SirepSvc" -ErrorAction SilentlyContinue | ForEach-Object {
    Stop-Service $_.Name -Force
    Set-Service $_.Name -StartupType Disabled
}

# 2. Restrict Windows Device Portal (port 8080) to loopback or dedicated mgmt subnet
New-NetFirewallRule -DisplayName "WDP Mgmt Allowlist" `
    -Direction Inbound -Protocol TCP -LocalPort 8080 `
    -RemoteAddress "10.10.250.0/24" -Action Allow

# 3. Disable built-in default IoT admin or force unique per-device credential rotation
Disable-LocalUser -Name "DefaultAccount" -ErrorAction SilentlyContinue
```

To eliminate `CredXML` files on disk, replace static `PSCredential` XML automation with **short-lived mTLS client certificates**, **Group Managed Service Accounts (gMSAs)** in domain-joined environments, or OS-level **Credential Guard / Azure IoT Device Provisioning Service (DPS)** TPM-backed attestation:

```json
{
  "devicePortal": {
    "tlsRequired": true,
    "csrfProtection": true,
    "allowedManagementCidrs": ["10.10.250.0/24"],
    "sirepTestInterface": "disabled"
  },
  "automationIdentity": {
    "credentialStorage": "tpm-client-cert",
    "exportClixmlProhibited": true
  }
}
```

---

## Embedded Management Checklist

- **Strip debug/test services before shipping:** Audit listening ports (`netstat -ano` / `Get-NetTCPConnection`) on golden IoT images and remove `SirepSvc` and unauthenticated diagnostic listeners.
- **Isolate Device Portals:** Enforce HTTPS with trusted certificates, enable CSRF validation, and restrict WDP access to an isolated management interface.
- **Treat DPAPI `CredXML` as same-user plaintext:** Never store `Export-Clixml` credentials for high-privilege accounts on disk; migrate to TPM-bound certificates or managed identities.

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/advice/cinema.gif)
