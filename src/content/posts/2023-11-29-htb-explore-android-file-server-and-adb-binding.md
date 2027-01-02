---
title: "HTB — Explore: Securing Android Debug Bridge (ADB) & Local File Services"
description: "Disabling network ADB in production and auditing exposed Android HTTP services — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-01-09"
slug: "htb-explore-android-file-server-and-adb-binding"
category: "Reverse Engineering"
series: "hackthebox"
seriesOrder: 28
difficulty: "Beginner"
tags: ["hackthebox", "mobile-security", "networking", "recon"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 5
---

Android isolates every installed app inside its own Linux UID and SELinux domain, yet third-party utilities regularly punch straight through that boundary by opening raw sockets for "local Wi-Fi convenience." **HTB — Explore** illustrates how fast that design fails when an unauthenticated file-manager HTTP daemon binds to `0.0.0.0` while Android Debug Bridge (`adbd`) sits quietly on loopback waiting behind a single port forward.

![Suisei Intro](/assets/images/bandit/suipad.gif)

---

## Why Android App Sandboxing Fails at Exposed Companion Ports

On standard desktop Linux targets, network enumeration expects SSH, HTTP, or SMB. On an Android appliance or phone, the unexpected attack surface is often a background service launched by a companion app—media casters, file managers, or wireless transfer tools:

```text
LAN / VPN client ──▶ 0.0.0.0:59777 (ES File Explorer JSON API, no auth)
                           │
                           ├──▶ listPics / getFile ─▶ /sdcard/DCIM/creds.jpg
                           │
LAN / VPN client ──▶ SSH (:2222) with leaked creds
                           │
                           └──▶ ssh -L 5555:127.0.0.1:5555 ─▶ adbd ─▶ device shell
```

Two design flaws link together here:

1. **Wildcard HTTP file API (`59777/tcp`):** Legacy versions of ES File Explorer (**CVE-2019-6447**) automatically start a background HTTP server on `0.0.0.0:59777` whenever the app initializes. Because the app holds external storage permissions, any host reachable over Wi-Fi or VPN can query JSON commands and read files from `/sdcard/`.
2. **Loopback ADB (`127.0.0.1:5555`) behind a local pivot:** Binding `adbd` to `127.0.0.1` blocks direct remote connections, which gives a false sense of security. Once credentials recovered from device storage open an SSH session, local port forwarding (`ssh -L 5555:127.0.0.1:5555`) bridges the gap straight to `adbd`—granting a device shell whenever RSA host authorization (`ro.adb.secure`) is disabled or pre-trusted.

---

## Auditing Unauthenticated File-Manager APIs on Port 59777

Under Android's security model, each installed package runs under a dedicated Linux UID and SELinux domain (`untrusted_app`), isolating its private `/data/data/<package>` directory from every other app. However, external storage (`/sdcard/` or `/storage/emulated/0/`) is historically shared across any package granted `READ_EXTERNAL_STORAGE` or `MANAGE_EXTERNAL_STORAGE`. Once an app with broad storage access binds a `ServerSocket` to `0.0.0.0`, it exposes that shared storage to the entire local network.

During authorized lab testing of Android builds or IoT kiosks, high-numbered TCP listeners deserve immediate inspection. A single `POST` request against port `59777` shows how unauthenticated JSON command handlers leak shared storage metadata and file contents without any user prompt:

```bash
# Safe lab verification of an exposed ES File Explorer JSON listener
curl -s -X POST "http://10.10.10.247:59777/" \
  -H "Content-Type: application/json" \
  -d '{"command":"listPics"}' | head -n 20
```

Typical JSON response returned by the background daemon:

```json
[
  {
    "name": "creds.jpg",
    "time": "4/21/21 02:38:08 AM",
    "location": "/storage/emulated/0/DCIM/creds.jpg",
    "size": "40.23 KB (41,197 Bytes)"
  }
]
```

Notice the dual failure: `0.0.0.0:59777` exposes a control plane with zero authentication, zero TLS, and no pairing PIN, while `/storage/emulated/0/DCIM/` holds plaintext credentials saved as an image. Even on newer Android releases with Scoped Storage, apps granted broad media or all-files permissions can still expose user photos and documents if they run an unauthenticated local HTTP server.

---

## Loopback ADB Is Only One Port-Forward Away

Android Debug Bridge (`adbd`) is built for developer workstations over USB. When `service.adb.tcp.port` (or `persist.adb.tcp.port`) is set to `5555`, `adbd` switches from USB FunctionFS to listening on TCP. Even when bound strictly to `127.0.0.1`, loopback is **not** a strong boundary: any local transport—an SSH tunnel (`ssh -L`), a misconfigured local proxy, or another on-device app holding the `INTERNET` permission—can connect straight to `127.0.0.1:5555`. Once connected, `adbd` grants an interactive `shell` (`uid=2000`, with broad package-manager and log inspection rights), or full `root` if the image runs with `ro.debuggable=1` and `adbd` in root mode.

Verify ADB properties, trusted host keys, and active listeners on an emulator, kiosk image, or test device:

```bash
# Inspect ADB security properties on an Android emulator or test device
adb shell getprop ro.debuggable
adb shell getprop ro.adb.secure
adb shell getprop service.adb.tcp.port
adb shell getprop persist.adb.notify

# Check authorized RSA public keys cached on the device (if present)
adb shell ls -la /data/misc/adb/adb_keys

# Verify which sockets bind to wildcard 0.0.0.0/:: vs 127.0.0.1
adb shell ss -tulpn
```

For production Android fleets, kiosks, and embedded appliances, enforce:
- `ro.debuggable=0` (`user` build rather than `userdebug` or `eng`)
- `ro.adb.secure=1` (enforces RSA challenge-response verification against `/data/misc/adb/adb_keys` and on-screen confirmation)
- `service.adb.tcp.port=-1` (network ADB disabled completely)

---

## Hardening Local IPC, Cleartext Policy, and Storage

If an Android application genuinely needs to exchange data with another component or local client, avoid spinning up a raw HTTP server on `0.0.0.0`. Prefer Android's native `Binder` IPC or a `ContentProvider` gated by `signature`-level permissions. When a local socket is unavoidable, bind strictly to loopback, require an ephemeral per-session token verified in constant time, and enforce HTTPS/mTLS if crossing a LAN:

```kotlin
import java.net.InetAddress
import java.net.ServerSocket
import java.security.MessageDigest

// Bind strictly to loopback if same-device IPC is required;
// prefer ContentProvider / Binder IPC with signature permissions when possible.
fun createHardenedLocalSocket(port: Int): ServerSocket {
    val loopback = InetAddress.getLoopbackAddress()
    return ServerSocket(port, 8, loopback)
}

fun verifySessionToken(provided: ByteArray, expected: ByteArray): Boolean {
    // Constant-time comparison avoids timing side channels on bearer tokens
    return MessageDigest.isEqual(provided, expected)
}
```

Pair socket hardening with storage and manifest controls:
- Set `android:usesCleartextTraffic="false"` and `android:allowBackup="false"` in `AndroidManifest.xml` (preventing unencrypted LAN traffic and `adb backup` extraction on legacy builds), and lock down `network_security_config.xml`.
- Keep sensitive data out of `/sdcard/` and `DCIM/`; store tokens in `EncryptedSharedPreferences` backed by the hardware-protected **Android Keystore**, and store app-private files under `Context.getFilesDir()`.

---

## Fleet Auditing & Continuous Socket Hygiene

Even well-written Android applications inherit risk from surrounding fleet configuration and third-party utilities bundled on managed devices. Treat network exposure and debug interfaces as continuous posture checks rather than one-time build flags:

- **Lock down ADB via MDM (`DevicePolicyManager`):** Disable Developer Options, USB debugging, and wireless ADB (`ADB_ENABLED=0`) across managed tablets, POS terminals, and kiosks, and alert immediately if `service.adb.tcp.port` or `ro.adb.secure=0` appears in device inventory checks.
- **Scan third-party APKs in staging:** Run `ss -tulpn` or Nmap against lab builds while actively exercising background features of installed apps—many companion utilities only bind `0.0.0.0` listeners after a user opens a file-sharing or casting screen.
- **Audit APK manifests in CI:** Flag `android:usesCleartextTraffic="true"`, `android:allowBackup="true"`, `MANAGE_EXTERNAL_STORAGE`, and unauthenticated `ServerSocket` bindings before release.
- **Isolate management networks:** Never place Android IoT or kiosk endpoints on flat user Wi-Fi subnets without client isolation and ingress/egress ACLs blocking unexpected high ports such as `59777` or `5555`.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/utumno/sui.gif)
