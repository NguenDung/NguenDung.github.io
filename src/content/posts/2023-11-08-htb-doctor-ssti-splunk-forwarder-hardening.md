---
title: "HTB — Doctor: Securing Flask Templates & Splunk Universal Forwarder Creds"
description: "Avoiding unsafe template rendering and running telemetry agents with least privilege — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-12-02"
slug: "htb-doctor-ssti-splunk-forwarder-hardening"
category: "Web"
series: "hackthebox"
seriesOrder: 25
difficulty: "Beginner"
tags: ["hackthebox", "web", "ssti", "blue-team"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 5
---

Flask enables Jinja2 `autoescape=True` for `.html` files by default, which lulls plenty of developers into assuming template output is safe automatically. That protection only applies when user data enters as a **context variable**—the instant you interpolate input directly into the template string before Jinja2 parses it, autoescaping cannot save you.

**HTB — Doctor** pairs that exact Flask Server-Side Template Injection (SSTI) flaw with an equally common host mistake: running a **Splunk Universal Forwarder** with broad log-group permissions and exposed local configuration files. Let's look at what happens inside Jinja2's compiler and how to isolate both the web tier and telemetry agent properly.

![Suisei Intro](/assets/images/markdown/suii.gif)

---

## How the Web Flaw & Telemetry Agent Stack Together

In **Doctor**, an internal clinic portal renders user-submitted announcements, while a Splunk Universal Forwarder ships Apache/Gunicorn and system logs off the host.

```text
+--------------------+     f-string into      +---------------------------+
|  POST /post        | ---------------------> |  Jinja2 Lexer -> AST      |
|  title="{{...}}"   |   compiled as code     |  RCE inside web worker    |
+--------------------+                        +-------------+-------------+
                                                            |
                                               adm group /  | readable .conf
                                               splunk.secret| & local 8089
                                                            v
+--------------------+     scripted inputs /  +---------------------------+
|  Elevated Host     | <--------------------- |  Splunk Universal         |
|  Log & Auth Scope  |     overscoped unit    |  Forwarder (splunkfwd)    |
+--------------------+                        +---------------------------+
```

| Layer | Weakness | Defensive Control |
|---|---|---|
| **Flask / Jinja2** | Passing f-strings to `render_template_string()` | Static `.html` templates via `render_template()` + context kwargs |
| **Telemetry Agent** | Web user sharing `adm` log access or reading `splunk.secret` + `.conf` | Dedicated `splunkfwd` user, `0600` ACLs, targeted `setfacl` |
| **Management Port** | `splunkd` management API (`8089/tcp`) exposed with weak/reused creds | Bind `mgmtHostPort = 127.0.0.1:8089` or disable unused listener |

---

## Inside Jinja2 Compilation: Why `render_template_string()` Breaks Autoescaping

Jinja2 processes a template in two separate phases:
1. **Compile phase:** The lexer and parser turn template syntax (`{{ ... }}`, `{% ... %}`) into an Abstract Syntax Tree (AST) and compile it to Python bytecode.
2. **Render phase:** Variables passed in the context dictionary are evaluated, HTML-escaped if `autoescape=True`, and inserted into the output buffer.

When you call `render_template("announcement.html", title=title)`, `title` never touches the compile phase—it only enters at render time as inert string data. When you build the template source with an f-string and pass it to `render_template_string()`, user-controlled braces become **AST expression nodes** compiled straight into Python bytecode:

```python
from flask import Flask, render_template, render_template_string, request

app = Flask(__name__)

# VULNERABLE: User input enters Jinja2's compile phase as template syntax
@app.route("/post-unsafe", methods=["POST"])
def post_unsafe():
    title = request.form.get("title", "")
    # Input like "{{ 7 * 7 }}" becomes a Jinja AST BinaryOp node
    template_src = f"""
    <html>
      <body><h1>Announcement: {title}</h1></body>
    </html>
    """
    return render_template_string(template_src)

# SAFE: Static .html template compiled once; user input stays strictly in context
@app.route("/post-safe", methods=["POST"])
def post_safe():
    title = request.form.get("title", "")
    return render_template("announcement.html", title=title)
```

Two subtle pitfalls catch Python teams in code review:
- **`jinja2.Template(...)` defaults to `autoescape=False`:** Even when you pass variables via context (`Template(src).render(title=title)`), raw `jinja2.Template` does not escape HTML unless you explicitly configure `Environment(autoescape=select_autoescape())`. Flask's `render_template()` enables autoescaping for `.html`, `.htm`, `.xml`, and `.xhtml` extensions automatically, whereas custom extensions (like `.txt` or `.md` rendered into web views) bypass it unless configured explicitly.
- **`SandboxedEnvironment` is defense-in-depth, not a license for untrusted templates:** Jinja2's sandbox blocks obviously dangerous dunder attributes (`__class__`, `__subclasses__`) by default, yet still exposes application-specific Python objects placed into the template context (`config`, `request`, `url_for`, or database helpers) unless every context object is audited. If an application genuinely needs user-customizable layouts, use a logic-less template format (such as Mustache) or a constrained JSON schema rather than exposing Jinja2 syntax at all.

---

## Non-Destructive SSTI Verification

During a security review or post-patch regression test in staging, a harmless arithmetic marker (`{{7*7}}`) paired with an HTML tag immediately confirms whether template syntax and HTML escaping are both enforced:

```bash
# Non-destructive regression check against a local Flask lab instance
$ curl -s -X POST http://127.0.0.1:5000/post-safe \
  --data-urlencode "title={{7*7}} <script>alert(1)</script>"
```

Expected output from the hardened route:

```html
<!doctype html>
<html lang="en">
  <body>
    <h1>Announcement: {{7*7}} &lt;script&gt;alert(1)&lt;/script&gt;</h1>
  </body>
</html>
```

The literal `{{7*7}}` proves Jinja2 did not compile the input as an expression, and `&lt;script&gt;` proves HTML autoescaping remained active.

---

## Splunk Universal Forwarder Credential & Privilege Hygiene

Telemetry agents need read access to `/var/log/apache2/`, `/var/log/auth.log`, or application logs. Two operational shortcuts routinely turn that visibility layer into an escalation risk once a web worker (`www-data`) is compromised:
1. **Shared `adm` / privileged group memberships:** Adding the web user or running the forwarder with broad OS privileges lets a compromised web shell read system/auth logs (including rotated backups or diagnostic dumps containing session tokens or password-reset URLs) or tamper with forwarder configs.
2. **Readable `splunk.secret` and `.conf` files:** Splunk encrypts local secrets (`pass4SymmKey`, deployment passwords) with `$7$` ciphertext tied to `/opt/splunkforwarder/etc/auth/splunk.secret`. If both `splunk.secret` and `outputs.conf`/`authentication.conf` are world-readable, any local shell can decrypt those credentials offline—and anyone able to push scripted inputs (`inputs.conf`) to a high-privilege forwarder inherits its OS permissions. Furthermore, leaving `splunkd`'s management port (`8089/tcp`) open on loopback or external interfaces with default (`admin:changeme`) or reusable credentials lets local processes query REST endpoints (`/services/data/inputs/script`) to inspect or alter telemetry behavior.

Harden both the Splunk configuration and its `systemd` unit explicitly:

```ini
# /opt/splunkforwarder/etc/system/local/server.conf
[general]
serverName = clinic-web-01
pass4SymmKey = $7$encrypted_unique_per_host_key

[httpServer]
# Bind management interface to loopback only or disable if unused
disableDefaultPort = true

# /etc/systemd/system/SplunkForwarder.service.d/hardening.conf
[Service]
User=splunkfwd
Group=splunkfwd
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ReadWritePaths=/opt/splunkforwarder/var /opt/splunkforwarder/etc/system/local
ProtectHome=yes
```

Instead of running the forwarder as `root` or sharing `adm` across services, grant `splunkfwd` read-only POSIX ACLs strictly on the log directories it ships, and lock down `/opt/splunkforwarder/etc/`:

```bash
# Grant targeted read-only log access and lock down forwarder secrets
$ sudo setfacl -Rm u:splunkfwd:rx /var/log/clinic-portal/
$ sudo setfacl -d -Rm u:splunkfwd:rx /var/log/clinic-portal/
$ sudo chown -R splunkfwd:splunkfwd /opt/splunkforwarder/etc
$ sudo chmod 0600 /opt/splunkforwarder/etc/auth/splunk.secret /opt/splunkforwarder/etc/system/local/*.conf

# Verify no unexpected management listener or weak permissions remain
$ ss -tlnp | grep 8089
$ namei -l /opt/splunkforwarder/etc/system/local/outputs.conf
```

---

## Hardening & CI/CD Takeaways

- **Ban template string construction in Python:** Flag `render_template_string()` and `jinja2.Template(` in CI with Semgrep (`python.flask.security.audit.render-template-string`) and keep `autoescape=True` enabled.
- **Lock down `splunk.secret` and forwarder ports:** Rotate per-host `pass4SymmKey` values, enforce `0600` ownership on `.conf` and `splunk.secret`, and disable `8089/tcp` on forwarders unless remote management is strictly required over mTLS.
- **Isolate log-reading privileges:** Keep `www-data` out of `adm` and `splunkfwd`, and rely on targeted `setfacl` rules plus `systemd` sandboxing (`NoNewPrivileges=yes`, `ProtectHome=yes`) to contain any web-tier breach.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
