---
title: "iOS Security Engineering: Keychain Accessibility, ATS & Entitlement Audits"
description: "Protecting mobile tokens with Secure Enclave and strict App Transport Security — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-10-09"
slug: "playbook-ios-appsec-keychain-and-entitlements"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "mobile-security", "reverse-engineering", "crypto"]
featured: false
comments: true
readingTime: 7
---

Unpack a release `.ipa` with `unzip`, run `codesign -d --entitlements - --xml`, and inspect `Info.plist` on almost any fast-moving mobile team's staging build—you will be surprised how often a temporary `NSAllowsArbitraryLoads = true` flag or an overly generous Keychain group quietly survives into production candidates. Mobile apps run on hardware owned by the end user, exposed to cloud backups, corporate TLS proxies, and runtime instrumentation like Frida.

Apple gives iOS engineers strong hardware primitives out of the box, yet those protections only hold when three layers align: **Data Protection Keychain attributes & Secure Enclave binding**, **narrow App Transport Security (`ATS`) exceptions**, and **clean release entitlements**.

![Suisei Mobile Security](/assets/images/bandit/suipad.gif)

---

## How iOS Data Protection and the Secure Enclave Actually Enforce Boundaries

Every file inside an iOS app sandbox sits under APFS per-file encryption whose per-file keys are wrapped by hardware UID and user-passcode-derived class keys managed inside the **Secure Enclave (`SEP`)**. The subtle trap is iOS's default file protection class: `NSFileProtectionCompleteUntilFirstUserAuthentication`. Once a user unlocks their phone once after boot, `UserDefaults` property lists, caches, and SQLite databases stay decryptable even when the screen locks again—and are copied into unencrypted backups unless explicitly excluded. If your app stores sensitive offline caches on disk, mark those specific files with `FileProtectionType.complete` (which drops the class key from memory roughly 10 seconds after screen lock, meaning background tasks must handle `EPERM` gracefully) and `isExcludedFromBackup = true`.

The **iOS Keychain** (`securityd`) stores credentials in an encrypted SQLite database protected by per-item class keys. Choosing the right `kSecAttrAccessible` attribute decides *when* those keys can be unwrapped, *whether* a passcode is required, and *where* items can migrate:

```text
  App Process ──▶ Keychain API (kSecUseDataProtectionKeychain)
                      │
                      ├──▶ kSecAttrAccessibleWhenUnlockedThisDeviceOnly
                      │       (requires unlocked device; blocks iCloud/backup migration)
                      │
                      └──▶ SecAccessControl (.biometryCurrentSet)
                              └──▶ Secure Enclave (SEP) evaluates Face ID / Touch ID
                                   before releasing key / signing ECDSA P-256
```

Three details trip up mobile teams in practice. First, omitting the `ThisDeviceOnly` suffix allows sensitive refresh tokens to migrate across iCloud Keychain or restore onto another device via encrypted Finder/iTunes backups. Second, using the deprecated `kSecAttrAccessibleAlways` (or relying on `AfterFirstUnlock` for high-privilege auth tokens) leaves credentials readable while a stolen device sits locked. Third, `WhenPasscodeSetThisDeviceOnly` is even stricter: it refuses to store the item unless a device passcode is configured, and automatically wipes the item if the user disables their passcode later.

---

## Keychain Access Control, Biometry Binding, and Atomicity

For OAuth refresh tokens or session secrets, pair `kSecAttrAccessibleWhenUnlockedThisDeviceOnly` with `SecAccessControlCreateWithFlags` and `.biometryCurrentSet`. Unlike `.userPresence`—which silently falls back to the device passcode if biometry fails—`.biometryCurrentSet` binds the item to the current enrolled Face ID or Touch ID state in the Secure Enclave. If someone adds an extra face or fingerprint later, the SEP invalidates access to that item automatically.

Note also that `SecItemAdd` returns `errSecDuplicateItem` (`-25299`) if an entry with the same `(service, account)` primary keys already exists, and on iOS/macOS unified builds `kSecUseDataProtectionKeychain: true` ensures the modern Data Protection Keychain is used consistently:

```swift
import Foundation
import Security

enum KeychainError: Error {
    case unexpectedStatus(OSStatus)
}

func storeRefreshToken(_ tokenData: Data, account: String) throws {
    var error: Unmanaged<CFError>?
    guard let accessControl = SecAccessControlCreateWithFlags(
        nil,
        kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
        .biometryCurrentSet,
        &error
    ) else {
        throw error!.takeRetainedValue() as Error
    }

    let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "com.corp.mobile.auth",
        kSecAttrAccount as String: account,
        kSecAttrAccessControl as String: accessControl,
        kSecValueData as String: tokenData,
        kSecUseDataProtectionKeychain as String: true
    ]

    let deleteStatus = SecItemDelete(query as CFDictionary)
    guard deleteStatus == errSecSuccess || deleteStatus == errSecItemNotFound else {
        throw KeychainError.unexpectedStatus(deleteStatus)
    }

    let addStatus = SecItemAdd(query as CFDictionary, nil)
    guard addStatus == errSecSuccess else {
        throw KeychainError.unexpectedStatus(addStatus)
    }
}
```

When the threat model calls for **non-exportable device-bound proof-of-possession** (such as mTLS client auth or FIDO-style transaction signing), don't store a raw private key in the Keychain at all. Generate an ECDSA P-256 key directly inside the Secure Enclave using `SecKeyCreateRandomKey` with `kSecAttrTokenIDSecureEnclave`: the Keychain holds only an opaque encrypted key blob wrapped by the SEP's hardware UID, and `SecKeyCreateSignature` executes the elliptic-curve signature inside the Secure Enclave itself so raw private key bytes never enter application RAM—even when an analyst hooks Keychain APIs with Frida or attaches `lldb` on a jailbroken device.

Also watch out for `SecItemAdd` inside background/foreground race paths: calling `SecItemDelete` followed by `SecItemAdd` is safe for single-writer flows, or you can update existing attributes atomically with `SecItemUpdate` when rotating tokens without changing `SecAccessControl`.

---

## Scoped App Transport Security Without Silent Downgrades

By default, iOS ATS enforces HTTPS with TLS 1.2+, forward-secret ECDHE cipher suites, and SHA-256+ certificates signed by trusted CAs. Problems sneak in through three common shortcuts in `Info.plist`:

- **`NSAllowsArbitraryLoads = true`:** Added for local staging and forgotten before release, disabling ATS globally across `URLSession`.
- **`NSAllowsArbitraryLoadsInWebContent = true`:** Meant for general web browsers, it silently disables ATS protections inside `WKWebView` instances—where hybrid apps often handle OAuth redirects or session cookies.
- **`NSAllowsLocalNetworking = true`:** Allows cleartext HTTP to `.local` domains and RFC 1918 addresses, which widens exposure if an attacker tricks the app into connecting over a hostile captive portal or local Wi-Fi network.

Keep `NSAllowsArbitraryLoads` explicitly `false` (or omit `NSAppTransportSecurity` entirely if you have zero legacy hosts). When an old partner API genuinely requires a scoped relaxation, constrain it to one exact hostname with `NSIncludesSubdomains = false` and avoid `NSExceptionAllowsInsecureHTTPLoads`:

```xml
<!-- Info.plist: Strict ATS with minimal scoped exception -->
<key>NSAppTransportSecurity</key>
<dict>
    <key>NSAllowsArbitraryLoads</key>
    <false/>
    <key>NSExceptionDomains</key>
    <dict>
        <key>legacy-partner.example.com</key>
        <dict>
            <key>NSIncludesSubdomains</key>
            <false/>
            <key>NSExceptionRequiresForwardSecrecy</key>
            <true/>
            <key>NSExceptionMinimumTLSVersion</key>
            <string>TLSv1.2</string>
        </dict>
    </dict>
</dict>
```

---

## Auditing Compiled Entitlements and Mach-O Flags

Never trust `.xcodeproj` settings alone when signing off on a release—Xcode build schemes, `.xcconfig` overrides, and provisioning profiles interact at archive time. At launch, Apple Mobile File Integrity (`AMFI`) validates that every entitlement embedded in the Mach-O code signature (`codesign`) falls within the allowlist signed into `embedded.mobileprovision`. Shipping `get-task-allow = true` outside development builds lets anyone attach a debugger (`lldb`) to inspect memory or bypass runtime checks, while wildcard or shared `keychain-access-groups` let a compromise in a companion app read your main app's tokens. Always inspect the compiled `.app` bundle inside the exported `.ipa`:

```xml
<!-- Release.entitlements -->
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>application-identifier</key>
    <string>TEAMID1234.com.corp.mobile</string>
    <key>aps-environment</key>
    <string>production</string>
    <key>keychain-access-groups</key>
    <array>
        <string>TEAMID1234.com.corp.mobile</string>
    </array>
</dict>
</plist>
```

Run deterministic verification commands in your macOS CI release job to catch debug entitlements (`get-task-allow`), broad Keychain sharing, ATS bypasses, or missing Mach-O exploit mitigations (`PIE` and stack canaries). Notice how `codesign` inspects what actually shipped inside the signed binary rather than trusting Xcode target checkboxes, while `security cms` decodes the provisioning profile ceiling that AMFI enforces at launch. For App Store builds, `otool -l` also confirms FairPlay encryption load commands (`LC_ENCRYPTION_INFO_64`) are present as expected in the final store-processed binary:

```bash
# 1. Unpack the release IPA and dump embedded entitlements
unzip -q MyApp-Release.ipa -d /tmp/ipa_audit
codesign -d --entitlements - --xml /tmp/ipa_audit/Payload/MyApp.app | plutil -p -
# Confirm get-task-allow is absent (or false) and keychain-access-groups is minimal

# 2. Inspect provisioning profile entitlement ceiling
security cms -D -i /tmp/ipa_audit/Payload/MyApp.app/embedded.mobileprovision | plutil -p -

# 3. Verify ATS configuration in Info.plist
plutil -extract NSAppTransportSecurity xml1 -o - /tmp/ipa_audit/Payload/MyApp.app/Info.plist

# 4. Check Mach-O PIE header flag and stack protector symbols
otool -hv /tmp/ipa_audit/Payload/MyApp.app/MyApp
nm -u /tmp/ipa_audit/Payload/MyApp.app/MyApp | grep stack_chk_fail
```

---

## Release Gate Checklist

- **Enforce `*ThisDeviceOnly` on all auth secrets:** Never store tokens in `UserDefaults`, `Info.plist`, or unencrypted SQLite files, and exclude sensitive offline caches from iCloud/Finder backups with `isExcludedFromBackup = true`.
- **Keep `keychain-access-groups` tight:** Only share a group across sibling apps that genuinely share the same trust boundary; one vulnerable companion app or third-party extension inside the same group can read shared entries.
- **Bind high-privilege signing keys inside the SEP:** Prefer hardware-backed ECDSA P-256 keys via `kSecAttrTokenIDSecureEnclave` with `.biometryCurrentSet` so private key material never hits user-space memory.
- **Fail CI on `get-task-allow = true` or `NSAllowsArbitraryLoads = true`:** Always parse the signed `.app` bundle inside the `.ipa` rather than source templates, including checking `NSAllowsArbitraryLoadsInWebContent` and `NSAllowsLocalNetworking`.
- **Disable UI snapshot leakage:** Clear sensitive views or overlay a privacy screen during `applicationWillResignActive` so iOS app-switcher snapshots don't cache account balances or OTP codes on disk.

---

## Thanks for reading!

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/crypto/sui.gif)
