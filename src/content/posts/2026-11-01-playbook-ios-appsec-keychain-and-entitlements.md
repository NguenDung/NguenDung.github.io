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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Mobile clients operate inside an environment you do not control: users back up phones to cloud accounts, enterprises inspect traffic, and security researchers attach Frida or dump decrypted `.ipa` bundles on jailbroken devices. On iOS, resilient client security starts with getting three fundamentals right: **Keychain accessibility classes & Secure Enclave binding**, **strict App Transport Security (ATS)**, and **clean release entitlements**.

![Suisei Mobile Security](/assets/images/advice/book.gif)

---

## Mobile Threat Model: Storage, Transport & Binary Metadata

Apple provides hardware-backed Data Protection and the Secure Enclave (`SEP`), yet iOS apps regularly weaken those guarantees through misconfigured defaults:

- **Storage boundary:** `UserDefaults` and plain SQLite databases reside in the app sandbox container (`NSFileProtectionCompleteUntilFirstUserAuthentication` by default) and are easily read via unencrypted backups or jailbreak file access. Sensitive OAuth refresh tokens and cryptographic keys belong exclusively in the **Keychain** with explicit accessibility and `ThisDeviceOnly` constraints.
- **Transport boundary:** Disabling App Transport Security globally re-exposes the app to plaintext HTTP downgrade attacks or weak TLS 1.0/1.1 ciphers on untrusted Wi-Fi networks.
- **Entitlement boundary:** Code-signed entitlements control debuggability, Keychain access groups, and sandbox privileges; shipping debug flags into TestFlight or App Store binaries undermines runtime integrity.

---

## Common Misconfigurations Across Keychain, ATS & Entitlements

1. **Storing tokens with `kSecAttrAccessibleAlways` (deprecated) or missing `ThisDeviceOnly`:** Without `ThisDeviceOnly`, Keychain items can migrate across iCloud Keychain or unencrypted device backups. Furthermore, `Always` allows decryption even while the device sits locked before first unlock.
2. **Global ATS opt-out (`NSAllowsArbitraryLoads = true`):** Developers often add a blanket ATS bypass during staging to reach `http://localhost` or legacy QA servers and forget to strip it before release.
3. **Over-broad `keychain-access-groups` or `get-task-allow = true`:** Leaving `get-task-allow` enabled in a distributed binary permits debugger attachment (`lldb`), while wildcard or shared Keychain groups expose secrets to unrelated companion apps if one sibling has a vulnerability.

---

## Reference Implementation: Keychain Access Control & Scoped ATS

When storing high-value credentials (like refresh tokens or session keys), require `kSecAttrAccessibleWhenUnlockedThisDeviceOnly` (or `AfterFirstUnlockThisDeviceOnly` solely for background push-sync daemons) and gate signing operations behind `SecAccessControl` + Secure Enclave where supported:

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

    SecItemDelete(query as CFDictionary)
    let status = SecItemAdd(query as CFDictionary, nil)
    guard status == errSecSuccess else {
        throw KeychainError.unexpectedStatus(status)
    }
}
```

Using `.biometryCurrentSet` automatically invalidates access if a new Face ID or Touch ID enrollment is added on the device, raising the bar against physical attacker coercion.

For network transport, keep `NSAllowsArbitraryLoads` set to `false` (or omitted completely, since strict ATS is the default) and scope any unavoidable legacy endpoint inside `NSExceptionDomains`:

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

Likewise, keep release `.entitlements` minimal and explicit:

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

---

## Static Binary & Entitlement Verification Workflow

Before signing off on a release `.ipa`, run deterministic checks against the unpacked app bundle in CI on macOS:

```bash
$ unzip -q MyApp-Release.ipa -d /tmp/ipa_audit
$ codesign -d --entitlements - --xml /tmp/ipa_audit/Payload/MyApp.app | plutil -p -
{
  "application-identifier" => "TEAMID1234.com.corp.mobile"
  "aps-environment" => "production"
  "com.apple.developer.team-identifier" => "TEAMID1234"
  "keychain-access-groups" => [
    0 => "TEAMID1234.com.corp.mobile"
  ]
}

$ plutil -extract NSAppTransportSecurity xml1 -o - /tmp/ipa_audit/Payload/MyApp.app/Info.plist
<key>NSAllowsArbitraryLoads</key>
<false/>
```

Verify three invariants automatically in the pipeline: `get-task-allow` is absent or `false`, `NSAllowsArbitraryLoads` is never `true`, and `otool -l` confirms Position-Independent Executable (`PIE`) and stack protector symbols are present in the Mach-O binary.

---

## AppSec Release Checklist

- **Never put secrets in `UserDefaults` or `Info.plist`:** Use Keychain with `*ThisDeviceOnly` accessibility and `kSecUseDataProtectionKeychain`.
- **Bind high-privilege keys to `.biometryCurrentSet` / Secure Enclave:** Prevent non-exportable signing keys from leaving hardware.
- **Keep ATS strict in release builds:** Fail CI if `NSAllowsArbitraryLoads` or `NSExceptionAllowsInsecureHTTPLoads` appears in `Info.plist`.
- **Audit entitlements on the compiled `.app`:** Verify `codesign -d --entitlements` output rather than trusting `.xcodeproj` build settings alone.

---

## Thanks for reading!

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
