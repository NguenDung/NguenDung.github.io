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
readingTime: 4
---

Yahallo — **SuiiKawaii** here! ✨ Whenever I spin up an Apache Tomcat lab on Hack The Box, one of the fastest ways an app server falls apart isn't an obscure deserialization chain — it's an exposed `/manager/html` console sitting on `0.0.0.0:8080` with predictable credentials. Let's walk through how Tomcat management consoles become instant remote code execution vectors and how to lock them down cleanly in production.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

## Architecture & Threat Model

Apache Tomcat ships with several administrative web applications inside `$CATALINA_BASE/webapps/`: `manager`, `host-manager`, `docs`, and `examples`. In local development, the Manager app is convenient because it lets engineers upload `.war` archives directly over HTTP Basic authentication. In production, however, a `.war` archive is executable Java bytecode plus JSP templates — meaning anyone who authenticates to `/manager/html` or `/manager/text` immediately gains arbitrary code execution as the OS user running the JVM.

Two architectural mistakes usually compound this risk:
1. Binding Tomcat's HTTP connector directly to a public interface instead of terminating TLS at a reverse proxy.
2. Running the Tomcat process as `root` (or a shared service account with broad filesystem permissions) while keeping default webapps bundled.

## Common Exposure & Failure Modes

During initial reconnaissance on a lab box, checking for exposed management endpoints and server banners takes seconds with `curl`:

```http
GET /manager/html HTTP/1.1
Host: 10.10.11.42:8080
User-Agent: Mozilla/5.0

HTTP/1.1 401 Unauthorized
WWW-Authenticate: Basic realm="Tomcat Manager Application"
Server: Apache-Coyote/1.1
Content-Type: text/html;charset=utf-8
```

Notice two signals in that response. First, the server returns `401 Unauthorized` with the `Tomcat Manager Application` Basic auth realm rather than `404 Not Found` or `403 Forbidden` — confirming the Manager webapp is deployed and reachable from external hosts. Second, the default error page and `Server` header often advertise the exact Tomcat minor version, making CVE triage trivial.

A subtle pitfall many admins miss is forgetting `/manager/text` and `/host-manager/html`. Even if an admin hides a link in the UI or locks down the HTML GUI, automated scripts target the text-based deployment API (`/manager/text/deploy?path=/app`) using the `manager-script` role defined in `conf/tomcat-users.xml`.

## Hardening Tomcat Configuration & Deployment

The strongest defense for production environments is **not having `manager` or `host-manager` present at all** — artifacts should be built and promoted through your CI/CD pipeline rather than uploaded through a live browser panel. If you must retain the Manager app in a staging or internal jump-host environment, isolate it at multiple layers:

```xml
<!-- $CATALINA_BASE/conf/server.xml -->
<Connector port="8080" protocol="HTTP/1.1"
           address="127.0.0.1"
           connectionTimeout="20000"
           maxHttpHeaderSize="8192"
           server="AppServer" />

<Host name="localhost" appBase="webapps" unpackWARs="false" autoDeploy="false">
    <Valve className="org.apache.catalina.valves.ErrorReportValve"
           showReport="false"
           showServerInfo="false" />
</Host>
```

Setting `address="127.0.0.1"` ensures Tomcat only accepts traffic forwarded by your local Nginx/Envoy reverse proxy, while `unpackWARs="false"` and `autoDeploy="false"` prevent runtime hot-deployment of dropped archives. Disabling `showReport` and `showServerInfo` suppresses Tomcat version strings and Java stack traces on 4xx/5xx responses.

If the Manager webapp remains installed for internal troubleshooting, lock its `context.xml` to loopback or a dedicated management CIDR using `RemoteAddrValve`, and never store plaintext passwords in `tomcat-users.xml`:

```xml
<!-- $CATALINA_BASE/webapps/manager/META-INF/context.xml -->
<Context antiResourceLocking="false" privileged="true">
  <Valve className="org.apache.catalina.valves.RemoteAddrValve"
         allow="127\.\d+\.\d+\.\d+|::1|10\.20\.0\.\d+" />
</Context>
```

For containerized deployments, enforce immutability at build time so administrative webapps never reach the final image and the JVM runs under an unprivileged UID with a read-only `webapps` tree:

```dockerfile
FROM eclipse-temurin:21-jre-alpine AS runtime
RUN addgroup -S tomcat && adduser -S -G tomcat -H tomcat
COPY --from=builder /opt/tomcat /opt/tomcat

# Strip all default administrative and sample webapps
RUN rm -rf /opt/tomcat/webapps/manager \
           /opt/tomcat/webapps/host-manager \
           /opt/tomcat/webapps/docs \
           /opt/tomcat/webapps/examples \
    && chown -R root:tomcat /opt/tomcat \
    && chmod -R 0550 /opt/tomcat/webapps \
    && chmod -R 0750 /opt/tomcat/logs /opt/tomcat/temp /opt/tomcat/work

USER tomcat
EXPOSE 8080
CMD ["/opt/tomcat/bin/catalina.sh", "run"]
```

## Verification & Access Telemetry

After applying configuration changes, verify both socket binding and HTTP responses from an external interface and localhost:

```bash
# Confirm Tomcat binds only to loopback
ss -tulnp | grep 8080
# Expected: tcp LISTEN 0 100 127.0.0.1:8080 0.0.0.0:* users:(("java",pid=4182,fd=54))

# Confirm manager endpoints return 404 (removed) or 403 (IP-blocked)
curl -sk -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8080/manager/html
# Expected: 404

# Hash any unavoidable local credentials with PBKDF2 instead of plaintext
/opt/tomcat/bin/digest.sh -a PBKDF2WithHmacSHA512 -i 100000 -s 16 'LongRandomAdminPassphrase!'
```

Monitor `$CATALINA_BASE/logs/localhost_access_log.*.txt` in your SIEM for repeated `401`/`403`/`404` probes targeting `/manager/*`, `/host-manager/*`, or `/jmx-console` — spikes on those URIs are high-confidence indicators of automated Tomcat credential stuffing.

## Production Hardening Checklist

- Remove `manager`, `host-manager`, `docs`, and `examples` from `webapps/` in all production images.
- Bind Tomcat connectors to `127.0.0.1` (or an internal service mesh interface) behind a TLS-terminating proxy.
- Disable `autoDeploy` and `unpackWARs` on `<Host>`, and turn off `showServerInfo` and `showReport` on `ErrorReportValve`.
- Run the JVM under a dedicated non-root `tomcat` account with read-only permissions on `conf/` and `webapps/`.
- Replace manual `.war` uploads with signed CI/CD artifact builds and automated container redeployment.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
