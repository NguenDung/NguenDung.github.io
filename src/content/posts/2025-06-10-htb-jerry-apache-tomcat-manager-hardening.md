---
title: "Hack The Box — Jerry: Securing Apache Tomcat Manager & WAR Deployments"
description: "Why default Tomcat Manager credentials lead directly to malicious WAR deployment and how to lock down management interfaces."
pubDate: "2025-07-08"
slug: "htb-jerry-apache-tomcat-manager-hardening"
category: "Web"
series: "hackthebox"
seriesOrder: 12
difficulty: "Beginner"
tags: ["hackthebox","web","auth-bypass","file-upload","blue-team"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're revisiting **Hack The Box — Jerry**, a classic beginner box that cleanly illustrates why leaving Apache Tomcat's management console exposed with factory credentials is equivalent to handing out remote code execution. Let's trace the exposure mechanics, verify how Tomcat evaluates WAR archives, and walk through the exact configuration changes that close this attack path permanently.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Challenge Context & Attack Surface

Apache Tomcat serves Java Servlets and JavaServer Pages (JSP). In default installations, it ships with two administrative web applications under `/manager` (human-facing HTML console at `/manager/html` and scripted API at `/manager/text`) and `/host-manager`. On Jerry, Tomcat runs on port `8080` as a high-privilege Windows service, and the `/manager/html` endpoint is reachable across the network.

The root vulnerability isn't a memory corruption bug or parser glitch — it's an **administrative trust boundary collapse**. Anyone who authenticates with the `manager-gui` or `manager-script` role is explicitly authorized by Tomcat to upload and deploy `.war` (Web Application Archive) files.

---

## Initial Recon & Enumerating Tomcat Manager

During a lab assessment, service discovery identifies the servlet container version and checks whether `/manager/html` enforces authentication and rate limiting. Inspecting HTTP headers and response codes confirms whether an unhardened Tomcat Manager interface is exposed:

```bash
# Service fingerprint on the target lab host (port 8080)
nmap -sV -p 8080 -Pn 10.10.10.95

# Verify manager endpoint authentication challenge without sending guess loops
curl -i -s http://10.10.10.95:8080/manager/html | head -n 15
```

A standard response looks like this:

```http
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Basic realm="Tomcat Manager Application"
Content-Type: text/html;charset=utf-8
Server: Apache-Coyote/1.1
```

Notice two immediate smells:

1. **HTTP Basic Auth over cleartext HTTP (`8080`)**: Credentials travel base64-encoded on the wire if TLS isn't enforced.
2. **Default credential risk**: Older Tomcat guides and lab setups frequently leave sample credentials (such as `tomcat:s3cret` or `admin:admin`) uncommented in `conf/tomcat-users.xml`, or expose `/manager/html` without IP filtering or account lockout.

---

## Why Manager Access Means Full JVM Code Execution

A `.war` file is simply a standard ZIP archive containing `WEB-INF/web.xml`, compiled `.class` servlets, and `.jsp` templates. When an authenticated user uploads a `.war` archive via `/manager/html` or `PUT /manager/text/deploy?path=/app`, Tomcat unpacks the archive into `webapps/` and compiles any JSP files into Java bytecode inside the host JVM.

Because JSP files execute arbitrary Java (`Runtime.getRuntime().exec(...)` or `ProcessBuilder`), **authenticated WAR upload is indistinguishable from OS command execution** under whatever service account runs `tomcat.exe` or `catalina.sh`. On misconfigured Windows hosts where Tomcat runs as `NT AUTHORITY\SYSTEM`, a single default password turns a web management panel into full host compromise.

---

## Hardening Tomcat Against Unauthorized WAR Deployments

Securing Tomcat requires eliminating unnecessary attack surface rather than relying solely on a stronger password.

### 1. Restrict Manager Access by Source IP & Lockout Policy

If `/manager` must remain installed in a staging environment, lock it down in `webapps/manager/META-INF/context.xml` using `RemoteAddrValve` so only loopback SSH tunnels can reach it, and wrap the realm in `LockOutRealm` inside `conf/server.xml`:

```xml
<!-- webapps/manager/META-INF/context.xml: allow loopback tunnels only -->
<Context antiResourceLocking="false" privileged="true">
  <Valve className="org.apache.catalina.valves.RemoteAddrValve"
         allow="127\.\d+\.\d+\.\d+|::1|0:0:0:0:0:0:0:1" />
</Context>
```

```xml
<!-- conf/server.xml: enforce failed-login lockout & disable hot WAR auto-deploy -->
<Realm className="org.apache.catalina.realm.LockOutRealm"
       failureCount="5" lockOutTime="600" cacheSize="1000">
  <Realm className="org.apache.catalina.realm.UserDatabaseRealm"
         resourceName="UserDatabase" />
</Realm>

<Host name="localhost" appBase="webapps"
      unpackWARs="false" autoDeploy="false" deployOnStartup="true">
  <Valve className="org.apache.catalina.valves.ErrorReportValve"
         showReport="false" showServerInfo="false" />
</Host>
```

Setting `autoDeploy="false"` and `unpackWARs="false"` prevents Tomcat from hot-loading unexpected archives dropped into `webapps/` at runtime, while `ErrorReportValve` stops stack traces and Tomcat version strings from leaking to callers.

### 2. Strip Management Webapps & Enforce Least Privilege in Production

In production, `/manager`, `/host-manager`, `/docs`, and `/examples` should not exist on the filesystem at all. Deploy pre-built, signed artifacts via CI/CD pipelines (or immutable container images) and run Tomcat as a dedicated unprivileged account:

```bash
# Remove built-in administrative and sample webapps in production builds
rm -rf /opt/tomcat/webapps/{manager,host-manager,docs,examples,ROOT}

# Verify management endpoints return 404 and service runs non-root
ps -eo user,comm | grep java
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8080/manager/html
# Expected: 404 (and process user != root / SYSTEM)
```

---

## Defensive Verification Checklist

- **Remove unused apps:** Delete `manager`, `host-manager`, `docs`, and `examples` from `webapps/` in production environments.
- **Audit `tomcat-users.xml`:** Ensure no default passwords or `manager-gui`/`manager-script` roles remain uncommented, and store hashed credentials (`CredentialHandler` with PBKDF2/Argon2) if local realms are required.
- **Enforce network isolation:** Bind management consoles to loopback (`127.0.0.1`) or an internal bastion VLAN behind TLS client certificates (`CLIENT-CERT`).
- **Drop OS privileges:** Run Tomcat as a dedicated low-privilege service user (`tomcat` on Linux, restricted service account on Windows) with read-only permissions on `webapps/`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
