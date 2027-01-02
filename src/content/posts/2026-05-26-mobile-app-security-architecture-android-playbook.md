---
title: "Mobile App Security Playbook: Android APK Hardening & API Defense"
description: "Practical guide to securing Android applications: manifest component isolation, Keystore-backed storage, TLS pinning tradeoffs, WebView hygiene, and backend authorization."
pubDate: "2026-06-22"
slug: "mobile-app-security-architecture-android-playbook"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "mobile-security", "reverse-engineering", "api-security", "web"]
featured: false
comments: true
readingTime: 6
---

Pull a release APK off a test phone, run `jadx-gui`, and within five minutes you usually know whether a mobile team treated the Android client as a trusted boundary. Almost every serious mobile finding starts with the same assumption: someone hid an `is_premium` check in Kotlin, left an internal deep-link Activity exported by accident, or tucked an OAuth secret inside `BuildConfig`. Because the APK runs on hardware you do not own, Frida hooks and Burp proxies will strip client controls—so real Android defense separates **on-device data/IPC hygiene** from **zero-trust backend enforcement**.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## Trust Boundaries Between APK and Backend

Map out which security properties actually hold on a user-controlled handset versus what must live strictly on your API servers:

```text
  [ Untrusted Handset ]                           [ Trusted Backend ]
  ├─ IPC / Deep Links (Intent validation)         ├─ OAuth2 Auth Code + PKCE
  ├─ WebView (scheme/host allowlist, no file://)  ├─ JWT scope + BOLA/IDOR checks
  ├─ EncryptedSharedPrefs (Keystore AES-GCM)      ├─ Play Integrity risk scoring
  └─ NetworkSecurityConfig (SPKI pin + backup)    └─ Per-account rate limits
```

Four recurring weaknesses show up across Android audits:

1. **Transitive manifest leakage:** Gradle merges `AndroidManifest.xml` from every third-party AAR dependency at build time. Even when your `app/` manifest looks clean, an analytics or payment SDK can quietly merge an `android:exported="true"` Activity, Service, or ContentProvider—or flip `usesCleartextTraffic="true"`.
2. **Cleartext local state & ADB backups:** Writing OAuth refresh tokens to standard `SharedPreferences`, Room SQLite without SQLCipher, or `Log.d()` leaks credentials to rooted shells and backups (`android:allowBackup="true"`).
3. **WebView, ContentProvider & Intent redirection chains:** Mixing `javaScriptEnabled = true` with `allowFileAccess = true` or `@JavascriptInterface` lets a malicious redirect read local app files. Equally common: `ContentProvider` `openFile()` handlers that join `uri.lastPathSegment` into `File(baseDir, ...)` without checking `canonicalPath.startsWith(baseDir.canonicalPath)`, exposing `shared_prefs` or SQLite databases via `../` traversal, or passing an untrusted `getParcelableExtra("next_intent")` straight into `startActivity()` so a rogue app launches unexported internal Activities using *your* app's UID.
4. **Custom-scheme OAuth hijacking & client-gated authorization:** Any entitlement check, admin toggle, or static API key compiled into DEX bytecode can be bypassed in minutes with Smali patching or Frida. Likewise, OAuth callbacks using custom schemes (`myapp://callback`) can be hijacked by another app on the same phone registering the same scheme; use verified HTTPS **Android App Links** (`android:autoVerify="true"` paired with `/.well-known/assetlinks.json` pinning your Play signing SHA-256 certificate) instead.

---

## Manifest Hygiene & SPKI Pinning Tradeoffs

Lock down backup behavior and component boundaries in `AndroidManifest.xml`. Starting with `targetSdk >= 31` (Android 12), any component declaring an `<intent-filter>` must explicitly specify `android:exported`, and Android replaces legacy `fullBackupContent` rules with `android:dataExtractionRules` for cloud backup and device-to-device transfers. Set both `allowBackup="false"` and an explicit `dataExtractionRules` XML excluding `sharedpref` and `database` directories so OS-level migrations never copy session tokens off a lost phone:

```xml
<application
    android:allowBackup="false"
    android:fullBackupContent="false"
    android:networkSecurityConfig="@xml/network_security_config"
    android:usesCleartextTraffic="false">

    <!-- Internal screen: never reachable from third-party apps -->
    <activity
        android:name=".ui.VaultActivity"
        android:exported="false" />

    <!-- Deep-link entry point: must validate host/scheme & auth state on resume -->
    <activity
        android:name=".ui.DeepLinkRouterActivity"
        android:exported="true">
        <intent-filter android:autoVerify="true">
            <action android:name="android.intent.action.VIEW" />
            <category android:name="android.intent.category.DEFAULT" />
            <category android:name="android.intent.category.BROWSABLE" />
            <data android:scheme="https" android:host="app.example.com" android:pathPrefix="/open" />
        </intent-filter>
    </activity>
</application>
```

Also watch `PendingIntent` flags: always pass `PendingIntent.FLAG_IMMUTABLE` unless a system surface (like inline notification replies) explicitly requires mutability, and never leave implicit `Intent` targets inside mutable `PendingIntent` wrappers where a malicious receiver can fill in the component.

In `res/xml/network_security_config.xml`, disable cleartext HTTP globally and trust only system CAs in release builds. If your threat model calls for certificate pinning, pin the **SubjectPublicKeyInfo (SPKI) SHA-256 hash** of an intermediate or stable key pair rather than a 90-day leaf certificate—and **always include at least one offline backup pin** plus an `expiration` date. Without a backup pin, an emergency CA rotation bricks every installed app until users manually update from the Play Store:

```xml
<!-- res/xml/network_security_config.xml -->
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="system" />
    </trust-anchors>
  </base-config>
  <domain-config>
    <domain includeSubdomains="true">api.example.com</domain>
    <pin-set expiration="2027-06-01">
      <pin digest="SHA-256">7HIpactkIAq2Y49orFOOQKurWxmmSFZhBCoQYcRhJ3Y=</pin>
      <pin digest="SHA-256">fwza0LRMXouZHRC8Ei+4PyuldPDcf3UKgO/04cDM1oE=</pin>
    </pin-set>
  </domain-config>
</network-security-config>
```

Remember what pinning buys you: it stops casual proxy interception on non-rooted devices and corporate TLS inspection proxies, **not** a determined attacker with Frida hooking `TrustManagerImpl` at runtime.

---

## Keystore Encryption & WebView Guardrails

Back local token storage with the hardware-backed Android Keystore (TEE/StrongBox where available). `EncryptedSharedPreferences` encrypts preference keys deterministically with `AES256_SIV` and values with `AES256_GCM` under a Keystore master key. Note that Jetpack's `security-crypto` artifact was deprecated in favor of Tink + `DataStore`, so verify your wrapper uses Tink `AEAD` directly on newer greenfield projects. If you gate sensitive screens behind `BiometricPrompt`, always bind the prompt to a Keystore **`CryptoObject`** (`setUserAuthenticationRequired(true)`) so the hardware keystore releases the session decryption key only after a real biometric check—otherwise a one-line Frida hook on `onAuthenticationSucceeded()` skips the prompt completely.

Similarly, if you share files with external apps via `FileProvider`, scope `<paths>` tightly to a dedicated subdirectory (`<files-path name="exports" path="exports/" />`) rather than exposing the entire app root (`path="."` or `<root-path>`), which would leak private tokens whenever `FLAG_GRANT_READ_URI_PERMISSION` is attached to an outgoing `Intent`.

For embedded `WebView` surfaces, lock down file/content URI access and enforce origin checks on *both* navigation and subresource requests (`shouldInterceptRequest`), because `shouldOverrideUrlLoading` only fires for main-frame navigations—not `<img>`, `<script>`, or `fetch()` calls inside the page:

```kotlin
import android.content.Context
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import java.io.ByteArrayInputStream

fun createSecurePrefs(context: Context) = EncryptedSharedPreferences.create(
    context,
    "secure_session_prefs",
    MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
)

fun configureSafeWebView(webView: WebView, allowedHosts: Set<String>) {
    webView.settings.apply {
        javaScriptEnabled = true
        allowFileAccess = false
        allowContentAccess = false
        setSupportMultipleWindows(false)
    }
    webView.webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val uri = request.url
            return !(uri.scheme == "https" && uri.host in allowedHosts)
        }

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val uri = request.url
            if (uri.scheme != "https" || uri.host !in allowedHosts) {
                return WebResourceResponse("text/plain", "utf-8", ByteArrayInputStream(ByteArray(0)))
            }
            return super.shouldInterceptRequest(view, request)
        }
    }
}
```

---

## APK Verification Commands & Backend Defense

Audit the **compiled** release APK rather than guessing from Gradle source files. Every release build should run three fast checks: inspect the merged manifest via `aapt2`, verify unexported Activities reject external `adb shell am start` launches, test exposed `ContentProvider` URIs with `adb shell content query`, and compute your SPKI pins directly from the live TLS chain with `openssl`:

```bash
# 1. Inspect the final merged manifest from the compiled APK
aapt2 dump xmltree app-release.apk --file AndroidManifest.xml | grep -E "activity|service|provider|exported|allowBackup"

# 2. Verify unexported internal components reject external shell intents
adb shell am start -n com.example.app/.ui.VaultActivity
# Expected: SecurityException: Permission Denial: starting Intent ... not exported from uid 2000

# 3. Compute the exact Base64 SHA-256 SPKI pin for network_security_config.xml
openssl s_client -servername api.example.com -connect api.example.com:443 </dev/null 2>/dev/null \
  | openssl x509 -pubkey -noout \
  | openssl pkey -pubin -outform der \
  | openssl dgst -sha256 -binary | openssl base64
```

On the server side, build every mobile endpoint assuming the attacker already dumped your APK and bypassed pinning:

- **OAuth 2.0 Auth Code + PKCE only:** Never ship a static `client_secret`, Firebase admin credential, or third-party cloud key in `BuildConfig` or `strings.xml`.
- **Object-level authorization (BOLA/IDOR) on every route:** Validate JWT signature, `aud`/`azp`, and database ownership (`resource.owner_id == caller.sub`) server-side on every request.
- **Play Integrity as risk telemetry:** Treat device attestation verdicts (`MEETS_STRONG_INTEGRITY`, `MEETS_DEVICE_INTEGRITY`) as abuse-scoring signals paired with step-up auth and rate limits—never as a substitute for session authentication.

---

## CI Gates & Release Hardening

- **Fail builds on merged manifest drift:** Diff `merged_manifest/release/AndroidManifest.xml` in CI and reject unexpected `android:exported="true"`, `allowBackup="true"`, or `usesCleartextTraffic="true"` attributes introduced by SDK upgrades.
- **Strip debug logging via R8:** Add `-assumenosideeffects` rules for `android.util.Log` (`d`, `v`, `i`) in `proguard-rules.pro` so bearer tokens or user PII never leak to `logcat` on release builds.
- **Monitor pin-failure & replay telemetry:** Track TLS handshake drop rates before pin `expiration` dates, alert on bursts of `invalid_grant` PKCE errors or mismatched `device_id` token replays from single ASNs, and periodically grep decompiled release builds with `jadx` for stray staging URLs or debug flags.

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/binary/sui.gif)
