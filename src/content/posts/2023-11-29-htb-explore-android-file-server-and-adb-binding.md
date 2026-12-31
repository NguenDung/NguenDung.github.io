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
readingTime: 4
---

Konmachi~! **SuiiKawaii** here! 💙✨ **HTB — Explore** takes us off standard x86 Linux and onto an Android target! It's a super illuminating beginner challenge because it models two classic mobile/IoT security gaps: an unauthenticated third-party file-sharing HTTP service bound to all interfaces, and an Android Debug Bridge (`adbd`) TCP listener reachable over local port forwarding.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Mobile-on-LAN Architecture & Exposure Model

Android devices frequently run companion apps—file managers, wireless casting tools, media servers—that spin up lightweight HTTP or WebSocket daemons for convenience on home Wi-Fi. On **Explore**, two services create a dangerous chain:

1. **ES File Explorer HTTP JSON API (`59777/tcp`):** Older versions of ES File Explorer (tracked as **CVE-2019-6447**) launch a background HTTP server listening on `0.0.0.0:59777` whenever the app runs, accepting unauthenticated JSON commands that enumerate directories and read arbitrary files from shared storage (`/sdcard/`).
2. **Loopback ADB (`127.0.0.1:5555`):** Android Debug Bridge is bound only to loopback rather than `0.0.0.0`, which looks safe at first glance. However, once credentials recovered from device storage allow an SSH session (or another local pivot), forwarding `127.0.0.1:5555` over SSH reaches `adbd` directly—granting shell access if ADB RSA authorization (`ro.adb.secure`) is disabled or pre-trusted.

---

## Auditing Exposed File-Manager HTTP Services

When inspecting a mobile or Android-based appliance in an authorized lab, checking unexpected high ports often reveals embedded HTTP APIs that were never meant to be exposed beyond a local companion client. A simple `POST` inspection against port `59777` shows how unauthenticated JSON command handlers leak filesystem structure:

```bash
# Safe lab verification of an exposed ES File Explorer JSON listener
curl -s -X POST "http://10.10.10.247:59777/" \
  -H "Content-Type: application/json" \
  -d '{"command":"listPics"}' | head -n 20
```

Typical JSON response from a vulnerable service:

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

Because `0.0.0.0:59777` enforces zero authentication, zero origin checks, and no user-consent prompt, any host on the same subnet (or VPN) can list and pull sensitive files from external storage.

---

## Inspecting ADB Configuration & Network Sockets

Android Debug Bridge (`adbd`) is designed for developer workstations over USB. Enabling TCP mode (`service.adb.tcp.port=5555`) or shipping builds with `ro.adb.secure=0` turns a debugging tool into a persistent administrative backdoor—even when bound to `127.0.0.1`.

Check device properties and listening sockets in your test environment:

```bash
# Inspect ADB security properties on an Android emulator or test device
adb shell getprop ro.debuggable
adb shell getprop ro.adb.secure
adb shell getprop service.adb.tcp.port
adb shell getprop persist.adb.notify

# Verify which sockets are bound to 0.0.0.0 vs 127.0.0.1
adb shell ss -tulpn
```

For any production Android device or hardened kiosk/IoT image, you want:
- `ro.debuggable=0` (user build, never `userdebug` or `eng`)
- `ro.adb.secure=1` (requires explicit RSA key fingerprint confirmation on-screen)
- `service.adb.tcp.port=-1` (network ADB completely disabled)

---

## Securing Local Android Companion Services

If you are building an Android app that genuinely needs a local IPC or companion transfer endpoint, never bind an unauthenticated raw HTTP server to `0.0.0.0`:

```kotlin
import java.net.InetAddress
import java.net.ServerSocket
import java.security.MessageDigest

// Bind strictly to loopback if only same-device IPC is required,
// or prefer Android ContentProvider / Binder IPC instead of TCP sockets.
fun createHardenedLocalSocket(port: Int, expectedToken: ByteArray): ServerSocket {
    val loopback = InetAddress.getLoopbackAddress()
    return ServerSocket(port, 8, loopback)
}

fun verifySessionToken(provided: ByteArray, expected: ByteArray): Boolean {
    // Constant-time comparison prevents timing side channels
    return MessageDigest.isEqual(provided, expected)
}
```

In addition, set `android:usesCleartextTraffic="false"` in `AndroidManifest.xml` (or enforce HTTPS/mTLS in `network_security_config.xml`), migrate shared files out of world-readable `/sdcard/` directories into app-private `Context.getFilesDir()`, and never persist plaintext credentials in screenshots or `DCIM/`.

---

## Hardening Checklist

- **Disable ADB over TCP in production (`service.adb.tcp.port=-1`):** Keep USB debugging disabled by default (`Settings > Developer Options`) and enforce `ro.adb.secure=1` on managed fleets via MDM.
- **Audit third-party Android packages for hidden listeners:** Run periodic `ss -tulpn` or Nmap checks against lab/corporate mobile builds to catch companion apps opening `0.0.0.0` HTTP/FTP servers.
- **Avoid storing secrets in shared storage:** Treat `/sdcard/` and `DCIM/` as untrusted, multi-app storage; use Android Keystore and `EncryptedSharedPreferences` for sensitive tokens and keys.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
