---
title: "Dreamhack — SSTI: Auditing Flask render_template_string() Usage"
description: "Auditing Flask codebases with Semgrep to eliminate dynamic template compilation — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-03-06"
slug: "dreamhack-ssti-flask-jinja2-template-hygiene"
category: "Web"
series: "dreamhack"
seriesOrder: 4
difficulty: "Intermediate"
tags: ["dreamhack", "web", "ssti", "python-flask"]
officialUrl: "https://dreamhack.io/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ In this walkthrough we examine **Dreamhack — SSTI**, focusing on why passing user-controlled strings into Flask's `render_template_string()` turns an innocent error page or greeting banner into full Jinja2 expression evaluation—and how to audit large Flask repositories automatically with Semgrep.

![Suisei Intro](/assets/images/aboutme/suisei.gif)

---

## Anatomy of a Flask `render_template_string()` Bug

In Dreamhack's `ssti` challenge, a custom `404` error handler builds an HTML string dynamically using Python formatting and hands the result to `flask.render_template_string()`:

```python
from flask import Flask, render_template_string, request

app = Flask(__name__)

@app.errorhandler(404)
def page_not_found(error):
    # BUG: request.path is interpolated BEFORE Jinja2 compiles the template
    template = """
    <div class="center">
        <h1>Oops! That page doesn't exist.</h1>
        <h3>%s</h3>
    </div>
    """ % request.path
    return render_template_string(template), 404
```

When a client requests `/{{7*7}}`, Python interpolates `request.path` into `template` *first*, producing `<h3>/{{7*7}}</h3>`. Immediately afterward, `render_template_string()` compiles that string as a Jinja2 Abstract Syntax Tree (AST), parses `{{7*7}}` as an expression node, and evaluates it inside Flask's template context—which exposes `config`, `request`, `session`, and Python object attributes (`__class__`, `__mro__`, `__globals__`).

### Why `autoescape=True` Does Not Prevent SSTI

A frequent misconception in Flask audits is assuming Jinja2's autoescaping protects `render_template_string()`. Autoescaping only HTML-encodes the **evaluated output** of `{{ ... }}` expressions to prevent reflected XSS. By the time autoescaping runs, the server has already parsed and executed the injected Jinja2 expression.

Similarly, dropping in `jinja2.sandbox.SandboxedEnvironment` without stripping Flask's global context (`url_for`, `get_flashed_messages`, `config`) still leaves sensitive secrets (`SECRET_KEY`, database URIs) readable via `{{ config.items() }}`.

---

## Safe Refactoring: Static Templates & Context Binding

The only durable architectural fix is never compiling untrusted strings as template source. Move the markup into a static file under `templates/errors/404.html` and pass `request.path` strictly as a **template context variable** via `render_template()`:

```python
from flask import Flask, render_template, request

app = Flask(__name__)

@app.errorhandler(404)
def page_not_found(error):
    # SAFE: Jinja2 compiles the static file once; missing_path is pure data
    return render_template("errors/404.html", missing_path=request.path), 404
```

Inside `templates/errors/404.html`, `{{ missing_path }}` treats the value as an inert string (automatically HTML-escaped by Jinja2), so `{{7*7}}` renders literally on screen without ever entering the Jinja2 lexer as template syntax.

### Common Sinks Beyond `render_template_string()`

When auditing a Flask codebase, `render_template_string()` is rarely the only place dynamic template compilation hides. Check for these related patterns as well:

| Sink Pattern | Risk | Safe Replacement |
|---|---|---|
| `flask.render_template_string(f"...{x}...")` | Full SSTI inside Flask global context | `render_template("file.html", var=x)` |
| `jinja2.Template(user_str).render()` | SSTI inside standalone Jinja2 environment | `env.get_template("file.html").render(var=x)` |
| `env.from_string(user_str).render()` | Dynamic compilation of raw template source | Precompiled named templates via `FileSystemLoader` |
| `markupsafe.Markup(f"...{x}...")` | Bypasses HTML escaping (XSS), though not SSTI | `Markup("<p>{}</p>").format(x)` (`Markup.escape`) |

Notice the distinction in the last row: `Markup` trusts the format template itself, whereas calling `Markup.format(x)` automatically escapes `x` before interpolation. Never build an HTML or Jinja string with Python `+`, `%`, or `f""` and wrap it in `Markup()` or `render_template_string()`.

---

## Auditing Flask Codebases with Semgrep

Manual code review catches obvious `render_template_string(f"...")` calls, but misses multi-line helper functions where a template string is assembled several lines above the sink. Writing a targeted Semgrep rule flags every dynamic `render_template_string()` or `jinja2.Template()` call in CI:

```yaml
# semgrep-flask-ssti.yml
rules:
  - id: flask-render-template-string-dynamic
    languages: [python]
    severity: ERROR
    message: >
      Dynamic input passed to render_template_string() or jinja2.Template().
      Use flask.render_template() with static template files and context variables.
    patterns:
      - pattern-either:
          - pattern: flask.render_template_string($TPL, ...)
          - pattern: render_template_string($TPL, ...)
          - pattern: jinja2.Template($TPL, ...)
      - pattern-not: flask.render_template_string("...", ...)
      - pattern-not: render_template_string("...", ...)
      - pattern-not: jinja2.Template("...", ...)
    metadata:
      cwe: "CWE-1336: Improper Neutralization of Special Elements Used in a Template Engine"
      category: security
```

Running this rule across an application repository immediately surfaces dynamic formatting, helper variables, and `%`-interpolated error pages:

```bash
semgrep --config semgrep-flask-ssti.yml app/ --error
# Findings:
# app/routes/errors.py
#   flask-render-template-string-dynamic
#   8|    return render_template_string(template), 404
```

---

## Regression Testing with `pytest`

Pair static analysis with a lightweight unit test ensuring template delimiters in route parameters, query strings, and error paths are never evaluated:

```python
def test_404_does_not_evaluate_jinja_expressions(client):
    resp = client.get("/{{7*7}}")
    assert resp.status_code == 404
    body = resp.get_data(as_text=True)
    assert "{{7*7}}" in body
    assert "49" not in body
```

---

## Template Hygiene Checklist

- **Ban `render_template_string()` in production routes:** Require `render_template()` backed by version-controlled `.html` files.
- **Never concatenate strings into template helpers:** Even when rendering Markdown or email notifications, pass user-supplied strings as template context variables rather than building template source dynamically.
- **Gate merges with Semgrep:** Add `flask-render-template-string-dynamic` to pre-commit hooks or CI so dynamic template compilation cannot quietly re-enter the codebase.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
