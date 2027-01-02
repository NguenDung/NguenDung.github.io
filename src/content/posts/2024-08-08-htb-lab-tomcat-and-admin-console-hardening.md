---
title: "Hack The Box — Hardening Apache Tomcat & Management Consoles"
description: "Securing Java application servers by removing default manager apps, restricting management interfaces to loopback/VPN, and running under unprivileged accounts."
pubDate: "2024-10-01"
slug: "htb-lab-tomcat-and-admin-console-hardening"
category: "Web"
series: "hackthebox"
seriesOrder: 6
difficulty: "Beginner"
tags: ["hackthebox", "web", "auth-bypass", "http", "blue-team", "cicd-security"]
featured: false
comments: true
readingTime: 5
---

Most Apache Tomcat compromises in lab environments do not start with an exotic Java deserialization gadget. They start with a `401 Unauthorized` response on port `8080` carrying `WWW-Authenticate: Basic realm="Tomcat Manager Application"`. Once someone guesses or reuses credentials against that endpoint, uploading a `.war` archive is not a "misconfiguration"—it is a documented feature for shipping arbitrary bytecode and JSPs straight onto the application server's runtime classpath.

![Suisei Intro](/assets/images/maze/suipad.gif)

## How Tomcat Processes Requests and `.war` Deployments

By default, Tomcat bundles four built-in directories inside `$CATALINA_BASE/webapps/`: `manager`, `host-manager`, `docs`, and `examples`. Under the hood, the Coyote HTTP/1.1 connector parses incoming requests and dispatches them to a `<Host>` engine (usually `localhost`), which maps URI prefixes to exploded directories or `.war` archives in `appBase`.

```text
Internet / LAN
   │
   ▼  (Direct exposure if bound to 0.0.0.0:8080 or 8009/AJP)
+-------------------------------------------------------------------+
| Coyote Connector (:8080 HTTP / :8009 AJP)                         |
|   ├── /manager/html  --> CSRF-nonce protected GUI (manager-gui)   |
|   ├── /manager/text  --> Stateless script API     (manager-script)|
|   └── /host-manager  --> Virtual host admin       (admin-gui)     |
+-------------------------------------------------------------------+
   │  .war upload (ZIP with WEB-INF/web.xml + compiled .class / .jsp)
   ▼
Jasper JSP Compiler + WebappClassLoader --> OS execution as JVM user
```

Because a `.war` archive is just a ZIP file containing compiled servlets and JSP templates, Tomcat's `Jasper` engine compiles any uploaded `.jsp` on first request and executes it inside the JVM process. Two architectural habits turn that convenience into a full host breach: binding the Coyote connector directly to `0.0.0.0` (or leaving the legacy AJP connector open on port `8009`) and running `catalina.sh` as `root` or an over-privileged service account. On top of that, Tomcat's `Host` defaults (`unpackWARs="true"` and `autoDeploy="true"`) watch `appBase` on a background thread so even a single file write inside `webapps/` triggers immediate deployment.

## Subtle Pitfalls: `/manager/text`, `RemoteAddrValve`, and Proxy Headers

Initial triage from a workstation or scanner usually checks HTTP status codes and response headers:

```http
GET /manager/html HTTP/1.1
Host: 10.10.11.42:8080

HTTP/1.1 401 Unauthorized
WWW-Authenticate: Basic realm="Tomcat Manager Application"
Server: Apache-Coyote/1.1
```

Returning `401` rather than `404` or `403` immediately confirms the Manager application is mounted and reachable. Default error pages also print the exact Tomcat minor version unless suppressed, which speeds up targeted vulnerability matching.

Three subtler failure modes catch even cautious administrators off guard:

1. **Securing `/manager/html` while forgetting `/manager/text`:** The HTML GUI (`manager-gui` role) wraps deployment forms with Tomcat's `CsrfPreventionFilter` nonce, whereas the text API (`/manager/text/deploy?path=/app`, `manager-script` role) accepts single stateless HTTP Basic requests—making it the preferred target for automated `curl` or scripted deployers. Locking down one URI in a reverse proxy while leaving `/manager/text/*` routed leaves the deployment door wide open.
2. **Leaving the AJP/1.3 connector open on port `8009`:** Older `server.xml` templates enable Coyote's binary AJP connector by default for `mod_jk` proxying. When port `8009` is reachable from untrusted subnets without a shared secret (`secretRequired="true"`), callers can forge internal `javax.servlet.include.*` request attributes to read arbitrary files inside `WEB-INF`—including `web.xml` and local configuration secrets.
3. **Regex typos in `RemoteAddrValve` and proxy header spoofing:** `RemoteAddrValve` evaluates client IPs using Java regular expressions rather than subnet math. Writing `allow="10.20.0.*"` instead of `10\.20\.0\.\d+` treats `.` as a wildcard character. Tomcat 8.5+ ships `RemoteCIDRValve`, which parses real CIDR notation (`allow="127.0.0.1/32, ::1/128, 10.20.0.0/24"`) and eliminates regex mistakes. Similarly, if you enable `RemoteIpValve` behind Nginx or Envoy so Tomcat logs real client IPs, leaving `internalProxies` overly permissive lets an attacker hitting port `8080` directly spoof `X-Forwarded-For: 127.0.0.1` and bypass IP allowlists.

## Locking Down `server.xml`, Contexts, and Container Builds

In production, application artifacts belong in CI/CD pipelines—never uploaded through a live HTTP form. Delete `manager`, `host-manager`, `docs`, and `examples` outright. Then bind Coyote to loopback, disable hot-unpacked deployments, and strip server banners in `$CATALINA_BASE/conf/server.xml`:

```xml
<Connector port="8080" protocol="HTTP/1.1"
           address="127.0.0.1"
           connectionTimeout="20000"
           maxHttpHeaderSize="8192"
           server="AppServer" />

<!-- Remove or comment out the AJP/1.3 connector on 8009 unless explicitly required with secretRequired="true" -->

<Host name="localhost" appBase="webapps" unpackWARs="false" autoDeploy="false">
    <Valve className="org.apache.catalina.valves.ErrorReportValve"
           showReport="false"
           showServerInfo="false" />
</Host>
```

Setting `unpackWARs="false"` and `autoDeploy="false"` stops Tomcat from polling `webapps/` at runtime and executing newly dropped archives without a service restart. Notice what `autoDeploy="false"` actually protects against: even if a developer or compromised sidecar writes a new `.war` or directory into `webapps/` while Tomcat is running, the container will refuse to hot-mount it without an explicit restart. If an internal staging node genuinely needs the Manager webapp, restrict its `META-INF/context.xml` with `RemoteCIDRValve`, wrap `UserDatabaseRealm` inside a `LockOutRealm` in `server.xml` so repeated bad logins trigger temporary account lockouts, and configure a `SecretKeyCredentialHandler` (`PBKDF2WithHmacSHA512`) so `conf/tomcat-users.xml` never holds plaintext passwords. Without declaring that credential handler inside `<Realm>`, hashes produced by `digest.sh` will fail authentication because Tomcat expects plaintext comparison by default:

```xml
<!-- $CATALINA_BASE/webapps/manager/META-INF/context.xml -->
<Context antiResourceLocking="false" privileged="true">
  <Valve className="org.apache.catalina.valves.RemoteCIDRValve"
         allow="127.0.0.1/32, ::1/128, 10.20.0.0/24" />
</Context>
```

For containerized workloads, bake immutability directly into the image build so administrative apps never ship and the JVM runs under a dedicated non-login UID with read-only application directories:

```dockerfile
FROM eclipse-temurin:21-jre-alpine AS runtime
RUN addgroup -S tomcat && adduser -S -G tomcat -H tomcat
COPY --from=builder /opt/tomcat /opt/tomcat

RUN rm -rf /opt/tomcat/webapps/manager \
           /opt/tomcat/webapps/host-manager \
           /opt/tomcat/webapps/docs \
           /opt/tomcat/webapps/examples \
    && chown -R root:tomcat /opt/tomcat \
    && chmod -R 0550 /opt/tomcat/conf /opt/tomcat/webapps \
    && chmod -R 0750 /opt/tomcat/logs /opt/tomcat/temp /opt/tomcat/work

USER tomcat
EXPOSE 8080
CMD ["/opt/tomcat/bin/catalina.sh", "run"]
```

## Verifying Socket Bindings and Detecting Probes

After restarting Tomcat, validate both network socket exposure and HTTP status behavior locally and from an adjacent host, and generate salted PBKDF2 digests for any unavoidable local console accounts:

```bash
# 1. Confirm Java listens exclusively on loopback (no 0.0.0.0:8080 or :::8009)
ss -tulnp | grep -E '8080|8009'
# Expected: tcp LISTEN 0 100 127.0.0.1:8080 0.0.0.0:* users:(("java",pid=4182,fd=54))

# 2. Confirm both HTML and text manager routes return 404 (removed) or 403 (blocked)
for path in /manager/html /manager/text/list /host-manager/html; do
  printf "%s -> " "$path"
  curl -sk -o /dev/null -w "%{http_code}\n" "http://127.0.0.1:8080${path}"
done

# 3. Generate a PBKDF2 digest instead of storing plaintext in tomcat-users.xml
/opt/tomcat/bin/digest.sh -a PBKDF2WithHmacSHA512 -i 100000 -s 16 'LongRandomAdminPassphrase!'
```

On the detection side, ship `$CATALINA_BASE/logs/localhost_access_log.*.txt` to your SIEM and alert on clusters of `401`, `403`, or `404` responses hitting `/manager/html`, `/manager/text/*`, or `/host-manager/*` from a single source IP, as well as any unexpected `PUT` or `POST` requests carrying `.war` payloads. Also monitor Tomcat's `catalina.out` for `LockOutRealm` lockout warnings and unexpected `Jasper` JSP compilation events in production, since legitimate immutable deployments precompile or ship fixed artifacts at build time. Coupled with read-only `webapps/` permissions, removed sample apps, and loopback-only binding, both automated credential stuffers and accidental management exposure lose their blast radius.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
