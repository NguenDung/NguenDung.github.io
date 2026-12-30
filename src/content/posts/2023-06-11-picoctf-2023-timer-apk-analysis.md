---
title: "picoCTF — Timer: Android APK Unpacking, Manifest & Resource Triage"
description: "Analyzing an Android APK using apktool and jadx to inspect AndroidManifest.xml, versionName metadata, and compiled Dalvik DEX classes safely."
pubDate: "2023-06-11"
slug: "picoctf-2023-timer-apk-analysis"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 85
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "mobile-security", "forensics", "ctf", "threat-hunting"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **picoCTF — Timer: Android APK Unpacking, Manifest & Resource Triage**, breaking down **APK archive structure, AndroidManifest.xml decoding, and DEX decompilation** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/suisei/chibi.gif)

---

## 1. Overview & Technical Context

Analyzing an Android APK using apktool and jadx to inspect AndroidManifest.xml, versionName metadata, and compiled Dalvik DEX classes safely.

### Root Cause & Security Principle
Android APKs are standard ZIP archives containing decoded manifest metadata, string resources, and reversible DEX bytecode.

| Field | Detail |
|---|---|
| **Core Focus** | APK archive structure, AndroidManifest.xml decoding, and DEX decompilation |
| **Difficulty** | Beginner |
| **Tags** | `#picoctf` · `#reverse-engineering` · `#mobile-security` · `#forensics` · `#ctf` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```bash
# Unpack resources and inspect manifest metadata without executing the APK
apktool d app.apk -o unpacked_apk
grep -iE 'versionName|package=' unpacked_apk/AndroidManifest.xml
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Check AndroidManifest.xml, res/values/strings.xml, and build metadata first.
- **Action:** Verify exported activities, content providers, and deep-link filters during mobile audits.
- **Action:** Keep secrets out of APK strings and BuildConfig constants.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/markdown/suii.gif)
