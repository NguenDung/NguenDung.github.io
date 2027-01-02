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
readingTime: 5
---

During routine internal surface scans, seeing TCP `8080` answer with `WWW-Authenticate: Basic realm="Tomcat Manager Application"` is easy to misclassify as a low-severity administrative dashboard. In practice, Apache Tomcat's Manager interface is not a passive status UI—it is a remote Java bytecode deployment engine. If default credentials remain active and the service runs as `NT AUTHORITY\SYSTEM`, authenticating to `/manager/html` takes you straight from HTTP Basic Auth to a privileged Windows shell without exploiting a single memory bug.

**Hack The Box — Jerry** distills that exact operational pattern. Below, let's trace what Tomcat's Coyote connector and Jasper JSP compiler actually do under the hood, why IP valves alone fail behind reverse proxies, and how to lock down Tomcat deployments for production.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Fingerprinting the Exposed Management Surface

Apache Tomcat serves Java Servlets and JavaServer Pages (JSP). Default installations bundle several built-in webapps under `webapps/`: `ROOT`, `docs`, `examples`, `host-manager`, and `manager`. The Manager application exposes two distinct deployment interfaces depending on the role assigned in `conf/tomcat-users.xml`:

- `/manager/html` (`manager-gui`): HTML form console protected by `CsrfPreventionFilter` (requiring a valid `JSESSIONID` and anti-CSRF nonce) for multipart `.war` uploads.
- `/manager/text/*` (`manager-script`): Plaintext HTTP API accepting `PUT /manager/text/deploy?path=/app` for scripted deployments without CSRF nonces—meaning any script with valid Basic credentials can push code in one request.

On Jerry, Tomcat listens on port `8080` as a high-privilege Windows service, and `/manager/html` is reachable across the network. The root vulnerability is not a memory corruption bug or parser glitch—it is an **administrative trust boundary collapse**. Anyone who authenticates with `manager-gui` or `manager-script` is explicitly authorized by Tomcat to upload and deploy `.war` (Web Application Archive) files.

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

1. **HTTP Basic Auth over cleartext HTTP (`8080`)**: `Authorization: Basic ...` sends `Base64(username:password)` in every request, making credentials trivially recoverable anywhere on the wire if TLS isn't enforced.
2. **Default credential & brute-force risk**: Legacy Tomcat guides and lab images frequently leave sample credentials (`tomcat:s3cret` or `admin:admin`) active in `conf/tomcat-users.xml`, and `UserDatabaseRealm` (`MemoryUserDatabase`) enforces zero rate limiting unless wrapped in `LockOutRealm`. Also check whether Tomcat's AJP/1.3 connector (`8009`) is left bound to `0.0.0.0` without `secretRequired="true"`—legacy AJP configurations expose internal file reads/JSP inclusion alongside Manager abuse.

---

## From `.war` Upload to JVM Bytecode Execution

A `.war` file is simply a standard ZIP archive containing `WEB-INF/web.xml`, compiled `.class` servlets, and `.jsp` templates. When an authenticated operator uploads a `.war` archive via `/manager/html` or `PUT /manager/text/deploy?path=/app`, Tomcat's `HostConfig` unpacks the archive into `webapps/` and registers the new context.

```text
  Authenticated Client                  Tomcat Host (JVM)
  ────────────────────                  ─────────────────
  POST /manager/html/upload             1. ManagerServlet writes app.war -> webapps/
  (or PUT /manager/text/deploy)  ────▶  2. HostConfig unpacks ZIP & registers context
                                        3. Request to /app/cmd.jsp hits JspServlet (Jasper)
                                        4. Jasper compiles .jsp -> .java -> .class bytecode
                                        5. ProcessBuilder.start() inherits Tomcat service token
```

On the first HTTP request to a `.jsp` endpoint, Tomcat's Jasper compiler (`JspServlet`) translates the JSP scriptlet into Java source, compiles it to `.class` bytecode, and loads it inside the running JVM. Because JSP files execute arbitrary Java (`Runtime.getRuntime().exec(...)` or `ProcessBuilder`), **authenticated WAR upload is indistinguishable from OS command execution** under whatever service account runs `tomcat.exe` or `catalina.sh`. On misconfigured Windows hosts where the service runs as `NT AUTHORITY\SYSTEM`, a single weak password turns a web management panel into immediate full host compromise.

---

## Hardening Tomcat Against Unauthorized WAR Deployments

Securing Tomcat requires eliminating unnecessary attack surface rather than relying solely on a stronger password.

### 1. Restrict Manager Access by Source IP & Lockout Policy

If `/manager` must remain installed in a staging environment, lock it down in `webapps/manager/META-INF/context.xml` using `RemoteAddrValve` so only loopback SSH tunnels can reach it, and wrap the realm in `LockOutRealm` inside `conf/server.xml` with salted PBKDF2 hashing via `SecretKeyCredentialHandler`:

```xml
<!-- webapps/manager/META-INF/context.xml: allow loopback tunnels only -->
<Context antiResourceLocking="false" privileged="true">
  <Valve className="org.apache.catalina.valves.RemoteAddrValve"
         allow="127\.\d+\.\d+\.\d+|::1|0:0:0:0:0:0:0:1" />
</Context>
```

Watch out for a subtle reverse-proxy edge case: if Nginx or an ingress proxy runs on the same host (`127.0.0.1`) and forwards traffic to Tomcat on `8080`, `RemoteAddrValve` sees the TCP peer as `127.0.0.1` and **silently allows external visitors into `/manager`**. Either block `/manager` and `/host-manager` at the proxy layer or place `RemoteIpValve` before `RemoteAddrValve` so the real client IP is evaluated.

```xml
<!-- conf/server.xml: enforce failed-login lockout, salted hashes & disable hot auto-deploy -->
<Realm className="org.apache.catalina.realm.LockOutRealm"
       failureCount="5" lockOutTime="600" cacheSize="1000">
  <Realm className="org.apache.catalina.realm.UserDatabaseRealm"
         resourceName="UserDatabase">
    <CredentialHandler className="org.apache.catalina.realm.SecretKeyCredentialHandler"
                       algorithm="PBKDF2WithHmacSHA512"
                       iterations="100000" keyLength="256" saltLength="16" />
  </Realm>
</Realm>

<Host name="localhost" appBase="webapps"
      unpackWARs="false" autoDeploy="false" deployOnStartup="true" deployXML="false">
  <Valve className="org.apache.catalina.valves.ErrorReportValve"
         showReport="false" showServerInfo="false" />
</Host>
```

Setting `autoDeploy="false"`, `unpackWARs="false"`, and `deployXML="false"` stops Tomcat from hot-loading unexpected archives dropped into `webapps/` or parsing arbitrary `META-INF/context.xml` descriptors at runtime, while `ErrorReportValve` suppresses stack traces and Tomcat version banners. You can hash passwords for `tomcat-users.xml` using `$CATALINA_HOME/bin/digest.sh -a PBKDF2WithHmacSHA512 -h org.apache.catalina.realm.SecretKeyCredentialHandler`.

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

```powershell
# Windows host audit: confirm Tomcat service is NOT running as LocalSystem
Get-CimInstance Win32_Service -Filter "Name LIKE '%Tomcat%'" |
  Select-Object Name, StartName, State, PathName
```

---

## Defensive Verification & Runtime Detection

- **Remove unused apps:** Delete `manager`, `host-manager`, `docs`, and `examples` from `webapps/` in production environments.
- **Audit `tomcat-users.xml`:** Ensure no default passwords or `manager-gui`/`manager-script` roles remain active, and hash any local realm passwords with PBKDF2.
- **Enforce network isolation:** Bind management consoles to loopback (`127.0.0.1`) or an internal bastion VLAN behind TLS client certificates (`CLIENT-CERT`), and disable unused AJP (`8009`) connectors.
- **Drop OS privileges & monitor child processes:** Run Tomcat as a dedicated low-privilege service user (`tomcat` on Linux, restricted `NT SERVICE\Tomcat` account on Windows) and alert on `java.exe` / `tomcat*.exe` spawning `cmd.exe`, `powershell.exe`, or `/bin/sh` (Sysmon Event ID `1` or Linux `auditd` `execve`).

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
