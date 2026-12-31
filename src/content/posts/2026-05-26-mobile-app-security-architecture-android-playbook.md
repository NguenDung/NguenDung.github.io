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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Securing an Android application starts with accepting an uncomfortable truth: **the client runs on hardware you do not control**. Anyone can pull your APK off a device, run `jadx-gui` or `apktool`, attach Frida at runtime, and replay API traffic straight through Burp Suite. Real mobile security therefore pairs strict on-device component hygiene with zero-trust backend APIs.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Threat Model & High-Impact Android Failure Modes

When auditing Android apps, the same four architectural flaws surface repeatedly:

1. **Unintended IPC exposure:** Activities, Services, BroadcastReceivers, or ContentProviders marked `android:exported="true"` (or carrying an `<intent-filter>` without explicit restrictions) allow any malicious app on the same phone to invoke internal screens, trigger privileged actions, or read private content URIs.
2. **Cleartext local persistence & backups:** Storing bearer tokens in standard `SharedPreferences`, SQLite, or `Log.d()` leaks credentials to rooted shells and ADB backups (`android:allowBackup="true"`).
3. **Permissive `WebView` bridges:** Combining `javaScriptEnabled = true` with `allowFileAccess = true` or `@JavascriptInterface` on untrusted URLs lets an attacker pivot an XSS or deep-link redirect into local file exfiltration or native method invocation.
4. **Client-enforced business logic:** Hiding "admin" screens or subscription checks inside Kotlin `if` statements collapses the moment someone patches Smali or calls the REST API directly.

---

## Hardening Manifest Boundaries & Network Policy

Start in `AndroidManifest.xml`: disable cloud/ADB backups for sensitive apps, explicitly set `android:exported="false"` on every internal component, and restrict any necessary cross-app entry points with `signature`-level custom permissions or strict URI validation.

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

Next, lock down transport policy in `res/xml/network_security_config.xml`. Disable cleartext HTTP globally, trust only system CAs in release builds (never user-installed certificates unless explicitly scoped to a debug build variant), and—if your threat model requires certificate pinning—always ship **at least two pins** (active leaf/intermediate + backup key) with an expiration date so a routine cert rotation never bricks installed clients:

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

---

## Keystore-Backed Storage & Safe WebView Configuration

Never write raw OAuth refresh tokens to plain `SharedPreferences`. Wrap storage with Android Keystore-backed encryption (`EncryptedSharedPreferences` or `DataStore` encrypted via Jetpack Security / Tink), and harden every `WebView` against file-scheme traversal and arbitrary origins:

```kotlin
import android.content.Context
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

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
    }
}
```

---

## Lab Verification & Backend API Defense

After building a release candidate, verify the compiled manifest in an authorized test emulator—don't guess based on source files, because third-party SDK AARs merge extra components into your final `AndroidManifest.xml` at build time:

```bash
# Inspect final merged manifest permissions and exported components
$ aapt2 dump xmltree app-release.apk --file AndroidManifest.xml | grep -E "activity|service|provider|exported"
# Attempt to launch an unexported activity from an external shell context (must fail with SecurityException)
$ adb shell am start -n com.example.app/.ui.VaultActivity
Security exception: Permission Denial: starting Intent ... not exported from uid 2000
```

Finally, assume an attacker bypasses TLS pinning and strips client checks anyway:

- **Enforce authorization on every API call:** Validate JWT/session scopes and object ownership (`user_id == resource.owner_id`) server-side—never trust client-sent role flags or `is_premium=true` parameters.
- **Keep OAuth secrets out of the APK:** Use **OAuth 2.0 Authorization Code Flow with PKCE**; never embed static `client_secret` values or cloud admin API keys in `BuildConfig` or `strings.xml`.
- **Treat Play Integrity as a risk signal:** Device attestation raises the cost of automated abuse, but sensitive transactions should still require step-up auth and server-side rate limiting.

---

## Production Checklist

- **Audit merged manifests in CI:** Fail builds if unexpected `android:exported="true"` components or `usesCleartextTraffic="true"` flags appear from transitive dependencies.
- **Strip debug logs via R8:** Configure ProGuard/R8 `-assumenosideeffects` for `android.util.Log` in release builds so sensitive fields never hit `logcat`.
- **Maintain pin rotation hygiene:** Always include an offline backup CA/SPKI pin alongside your active pin and monitor pin-failure telemetry before expiration.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/advice/suihi.gif)
