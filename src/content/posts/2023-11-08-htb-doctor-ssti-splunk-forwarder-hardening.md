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
readingTime: 4
---

Konmachi~! **SuiiKawaii** here! 💙✨ Today we are looking at **HTB — Doctor**, a great beginner machine that pairs a classic Flask Server-Side Template Injection (SSTI) flaw with over-privileged Splunk Universal Forwarder telemetry on the underlying host. Let's trace how both weaknesses happen in real deployments and how to lock them down cleanly.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Attack Surface & Telemetry Context

In **Doctor**, an internal clinic portal lets authenticated users publish announcements that are also archived as static or dynamically rendered summaries, while a Splunk Universal Forwarder monitors system and Apache/Gunicorn logs on the server. At first glance, both components seem routine: Flask renders HTML status pages, and Splunk ships logs off-box for blue-team visibility.

The problem emerges when two small shortcuts stack together:
1. **Dynamic template construction in Python** mixes user-supplied strings directly into Jinja2 source code before compilation.
2. **Overscoped agent privileges and exposed forwarder configs** turn local log collection into an escalation path once the web service user is compromised.

| Layer | Weakness | Defensive Control |
|---|---|---|
| **Flask / Jinja2** | Calling `render_template_string()` with formatted user input | Use static `.html` templates via `render_template()` with context variables |
| **Telemetry Agent** | Forwarder running with `adm` / broad read access and weak local config ACLs | Dedicated `splunkfwd` user, `0600` config permissions, `CAP_DAC_READ_SEARCH` or targeted ACLs |
| **Management Interface** | Splunkd management API (`8089/tcp`) reachable with default or reusable credentials | Bind `mgmtHostPort` to loopback or disable unused management listeners |

---

## Unsafe Jinja2 Template Rendering (SSTI)

Jinja2 automatically escapes HTML entities inside `{{ variable }}` expressions when variables are passed as template context. However, when a developer builds the template string itself using Python f-strings or `.format()`, Jinja2 treats the user's input as **template syntax**, not data. Anything inside `{{ ... }}` or `{% ... %}` gets compiled and executed inside Python's runtime scope.

Compare the broken pattern against the safe equivalent:

```python
from flask import Flask, render_template, render_template_string, request

app = Flask(__name__)

# VULNERABLE: User input is interpolated into the template source before Jinja2 parses it
@app.route("/post-unsafe", methods=["POST"])
def post_unsafe():
    title = request.form.get("title", "")
    # An input like "{{ 7 * 7 }}" is compiled as a Jinja expression, not text
    template_src = f"""
    <html>
      <body><h1>Announcement: {title}</h1></body>
    </html>
    """
    return render_template_string(template_src)

# SAFE: Template file is static; user input is passed strictly as a context variable
@app.route("/post-safe", methods=["POST"])
def post_safe():
    title = request.form.get("title", "")
    return render_template("announcement.html", title=title)
```

In `templates/announcement.html`, `<h1>Announcement: {{ title }}</h1>` renders `{{ 7 * 7 }}` as literal text and HTML-escapes `<script>` tags automatically because Flask enables `autoescape=True` for `.html` templates. Never disable autoescaping globally, and audit any occurrence of `render_template_string` or `jinja2.Template(` across your codebase.

---

## Verifying Template Isolation in the Lab

During a security review or post-patch regression check, you can verify template isolation non-destructively using a harmless arithmetic probe (`{{7*7}}`) against a staging instance. A patched route must echo the literal braces rather than evaluating `49`.

```bash
# Non-destructive SSTI regression check against a local Flask lab server
curl -s -X POST http://127.0.0.1:5000/post-safe \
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

Notice two wins in one check: the expression `{{7*7}}` remains unevaluated, and `<script>` is safely escaped to `&lt;script&gt;`.

---

## Splunk Universal Forwarder Credential & Privilege Hygiene

On the host side, telemetry agents frequently need access to `/var/log/apache2/`, `/var/log/auth.log`, or application logs. A common operational shortcut is adding the web or forwarder account to privileged groups (like `adm` or `sudo`), or leaving Splunk's `inputs.conf`, `outputs.conf`, and `authentication.conf` world-readable. If an attacker lands a low-privilege shell through the web app, reading `/opt/splunkforwarder/etc/` or querying `127.0.0.1:8089` can leak deployment server credentials or allow local configuration tampering.

Harden the Universal Forwarder configuration and systemd unit as follows:

```ini
# /opt/splunkforwarder/etc/system/local/server.conf
[general]
serverName = clinic-web-01
pass4SymmKey = $7$encrypted_unique_per_host_key

[httpServer]
# Restrict splunkd management interface to localhost or disable if unneeded
disableDefaultPort = false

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

Instead of granting the web user `adm` membership or running Splunk as `root`, grant `splunkfwd` read-only POSIX ACLs solely on the specific log directory it needs:

```bash
# Grant read-only log access via POSIX ACLs and lock down forwarder configs
sudo setfacl -Rm u:splunkfwd:rx /var/log/clinic-portal/
sudo setfacl -d -Rm u:splunkfwd:rx /var/log/clinic-portal/
sudo chown -R splunkfwd:splunkfwd /opt/splunkforwarder/etc
sudo chmod 0600 /opt/splunkforwarder/etc/system/local/*.conf

# Verify listeners and effective permissions
ss -tlnp | grep 8089
namei -l /opt/splunkforwarder/etc/system/local/outputs.conf
```

---

## Hardening & Key Takeaways

- **Ban runtime string interpolation into templates:** Treat `render_template_string()` and `jinja2.Template()` with dynamic strings as critical findings in code review and CI SAST rules (e.g., Semgrep `python.flask.security.audit.render-template-string`).
- **Isolate telemetry credentials:** Rotate any forwarder `pass4SymmKey` or deployment server tokens per host, restrict `.conf` files to `0600`, and use TLS client certificates for indexer authentication rather than shared static passwords.
- **Avoid broad log-group membership:** Keep `www-data` or application users out of `adm` and `splunk`, and rely on targeted `setfacl` rules plus systemd sandboxing (`NoNewPrivileges=yes`, `ProtectHome=yes`) to contain post-exploitation blast radius.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
