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
readingTime: 5
---

Embedded operating systems rarely fail because of exotic zero-days; they fail because lab bring-up services stay turned on in production images and credential files on disk rely on misunderstandings of Windows DPAPI.

**HTB — Omni** is a compact **Windows 10 IoT Core** assessment that puts both mistakes right next to each other: an exposed developer test daemon alongside **Windows Device Portal (WDP)**, followed by PowerShell `Export-Clixml` credential files that any process running under the same account can unwrap transparently. Let's look at why those boundaries fail and how to harden IoT Core deployments properly.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

## Embedded Trust Boundaries on Windows 10 IoT Core

IoT images are typically built for hardware engineers first and network security second. On Windows 10 IoT Core, two management listeners routinely survive from bring-up into staging:

```text
+--------------------+   29817/tcp (SirepSvc)   +---------------------------+
|  Untrusted LAN /   | -----------------------> |  Windows 10 IoT Core Host |
|  Lab Network       |   8080/tcp (WDP REST)    |  app / rpiri context      |
+--------------------+                          +-------------+-------------+
                                                              |
                                                 same-SID     | CryptUnprotectData
                                                 DPAPI key    v
+--------------------+     admin password       +---------------------------+
|  Device Admin /    | <----------------------- |  C:\ProgramData\...\*.xml |
|  WDP PackageMgmt   |                          |  Export-Clixml <SS> blob  |
+--------------------+                          +---------------------------+
```

1. **Windows Device Portal (WDP):** A lightweight `Microsoft-HTTPAPI/2.0` management web server listening on `8080` (HTTP) or `8443` (HTTPS) for package deployment, service inspection, and live diagnostics.
2. **Sirep / WPCon Test Service (`SirepSvc`):** A legacy Windows IoT Core developer provisioning protocol listening on `29817–29820/tcp` for Visual Studio test harnesses—never meant for untrusted networks.

---

## Auditing Exposed Sirep & Windows Device Portal Listeners

A quick port and header inspection against an embedded target immediately tells you whether engineering debug listeners were left open and whether WDP enforces TLS and CSRF protection:

```bash
# Inspect listening IoT management and developer test ports
$ nmap -Pn -sV -p 135,8080,29817-29820 10.10.10.204
PORT      STATE SERVICE  VERSION
135/tcp   open  msrpc    Microsoft Windows RPC
8080/tcp  open  http     Microsoft-HTTPAPI/2.0
29817/tcp open  unknown
29818/tcp open  unknown

# Check WDP authentication scheme, TLS status, and CSRF cookies
$ curl -skI https://10.10.10.204:8080/api/os/info
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Basic realm="Windows Device Portal"
```

When `SirepSvc` (`29817/tcp`) is reachable across a network segment, it exposes unauthenticated file-transfer and process-launch primitives designed purely for tethered lab testing. Because `SirepSvc` runs as an OS-level test daemon rather than an authenticated management endpoint, any host on the same VLAN can query device properties, stage binaries into writable paths, or spawn processes without presenting credentials. Worse, WDP itself introduces a secondary risk if left on plain HTTP (`8080/tcp`) with weak factory accounts (`DefaultAccount` or shared `Administrator` credentials): Basic Authentication headers cross the wire in base64, and misconfigured Cross-Origin / CSRF protections let a browser-pivot reach local WDP endpoints from an admin workstation. Production IoT builds should strip `SirepSvc` at image creation time, disable plaintext `8080` HTTP listeners, and bind WDP exclusively to loopback or a dedicated out-of-band management VLAN.

---

## How DPAPI Works—and Why `Export-Clixml` Fails Against Same-User Compromise

Automation scripts on Windows frequently serialize `PSCredential` objects with `Export-Clixml` because the resulting XML hides the password inside a long hexadecimal `<SS>` (`SecureString`) element instead of plain text:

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

Under the hood, PowerShell passes that `SecureString` to Windows **DPAPI (`CryptProtectData`)** without an explicit `-Key` parameter. DPAPI encrypts the blob using a Master Key derived from the **current user's SID and machine key** (stored under `%APPDATA%\Microsoft\Protect\<SID>`).

That protects the XML file from two narrow threats:
- Copying the `.xml` file to a *different* device fails because the machine/master key differs.
- Reading the `.xml` file from a *different* non-admin local user fails because they cannot unlock that SID's DPAPI Master Key.

However, **any process running under the exact same user account on that IoT device can call `CryptUnprotectData` transparently**—no extra key or prompt required:

```powershell
# Any script or shell running under the exporting user's SID decrypts it directly
$cred = Import-Clixml -Path "C:\ProgramData\iot-automation\admin.xml"
$plain = $cred.GetNetworkCredential().Password
```

If an automation task runs under `app` or `administrator` and leaves `CredXML` files on disk, compromising *any* web or background listener under that account immediately exposes the stored credential. Even passing a static `-Key` array to `ConvertFrom-SecureString` merely shifts the secret to wherever the decryption key lives in the script.

There is another subtle trap when reviewing embedded Windows scripts: **file permissions (`icacls`) cannot protect a credential from the service account that has to read it**. Setting `icacls admin.xml /inheritance:r /grant:r administrator:R` prevents *other* unprivileged users from reading the XML blob, yet does nothing to stop code running inside an `administrator`-owned web worker or scheduled job from calling `Import-Clixml`. Likewise, if a device shares one `app` service identity across both the Device Portal web handler and background maintenance scripts, the entire DPAPI boundary collapses into a single-user trust domain—one command-execution bug in the portal instantly unlocks every scheduled-task credential on disk.

---

## Hardening IoT Core Images & Replacing `CredXML`

Securing a Windows IoT Core fleet starts with disabling developer test services, locking WDP down to an isolated management subnet, and retiring factory/default accounts:

```powershell
# 1. Stop and disable legacy Sirep test services if present
Get-Service -Name "SirepSvc" -ErrorAction SilentlyContinue | ForEach-Object {
    Stop-Service $_.Name -Force
    Set-Service $_.Name -StartupType Disabled
}

# 2. Restrict Windows Device Portal to a dedicated management subnet
New-NetFirewallRule -DisplayName "WDP Mgmt Allowlist" `
    -Direction Inbound -Protocol TCP -LocalPort 8080 `
    -RemoteAddress "10.10.250.0/24" -Action Allow

# 3. Disable built-in default IoT accounts and audit listening sockets
Disable-LocalUser -Name "DefaultAccount" -ErrorAction SilentlyContinue
Get-NetTCPConnection -State Listen | Select-Object LocalAddress, LocalPort, OwningProcess
```

To remove `CredXML` files from disk permanently, replace static `PSCredential` XML automation with **TPM-backed device certificates** (e.g., Azure IoT Device Provisioning Service X.509 attestation), **short-lived mTLS client certs** stored in the Windows Certificate Store (`Cert:\LocalMachine\My` with non-exportable private keys), or **Group Managed Service Accounts (gMSAs)** on domain-joined gateways. Unlike DPAPI `CredXML` blobs, a TPM-bound private key cannot be extracted as a portable string even if an attacker gains read access to the script directory, and rotating or revoking a compromised certificate happens centrally at the issuing CA rather than by re-encrypting XML files across hundreds of field devices:

```json
{
  "devicePortal": {
    "tlsRequired": true,
    "csrfProtection": true,
    "allowedManagementCidrs": ["10.10.250.0/24"],
    "sirepTestInterface": "disabled"
  },
  "automationIdentity": {
    "credentialStorage": "tpm-nonexportable-cert",
    "exportClixmlProhibited": true
  }
}
```

---

## Embedded Hardening Checklist

- **Strip lab services before golden-image freeze:** Audit `Get-NetTCPConnection -State Listen` and remove `SirepSvc` (`29817–29820/tcp`) from production IoT builds.
- **Isolate Windows Device Portal:** Enforce HTTPS with trusted internal CA certificates, keep CSRF token validation enabled, and firewall WDP to management VLANs only.
- **Treat DPAPI `CredXML` as same-user plaintext:** Never store `Export-Clixml` credentials for high-privilege accounts on disk; migrate to non-exportable TPM certificates or managed identities.

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/behemoth/sui.gif)
