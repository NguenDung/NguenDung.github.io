---
title: "Hack The Box — Jerry: Securing Apache Tomcat Manager & WAR Deployments"
description: "Why default Tomcat Manager credentials lead directly to malicious WAR deployment and how to lock down management interfaces."
pubDate: "2025-06-10"
slug: "htb-jerry-apache-tomcat-manager-hardening"
category: "Web"
series: "hackthebox"
seriesOrder: 25
difficulty: "Beginner"
tags: ["hackthebox","web","auth-bypass","file-upload","blue-team"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Hack The Box — Jerry: Securing Apache Tomcat Manager & WAR Deployments**, focusing on **Tomcat Manager authentication, IP restriction valves, and immutable artifact deployment** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Overview & Security Context

Why default Tomcat Manager credentials lead directly to malicious WAR deployment and how to lock down management interfaces.

### Root Cause & Core Principle
Exposed `/manager/html` consoles using factory default credentials allow remote upload and execution of arbitrary Java WAR archives.

| Field | Detail |
|---|---|
| **Core Focus** | Tomcat Manager authentication, IP restriction valves, and immutable artifact deployment |
| **Difficulty** | Beginner |
| **Category** | Web |
| **Tags** | `#hackthebox` · `#web` · `#auth-bypass` · `#file-upload` · `#blue-team` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```xml
<!-- Restrict Tomcat Manager solely to localhost management tunnels -->
<Context antiResourceLocking="false" privileged="true">
  <Valve className="org.apache.catalina.valves.RemoteAddrValve" allow="127\.0\.0\.1|::1" />
</Context>
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Remove the Tomcat `manager` and `host-manager` webapps completely in production.
- **Action:** Deploy signed WAR artifacts exclusively through CI/CD pipelines, never ad-hoc HTTP uploads.
- **Action:** Run Tomcat as a dedicated non-SYSTEM / non-root service account.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
