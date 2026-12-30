---
title: "PortSwigger Academy — Preventing Server-Side Template Injection (SSTI)"
description: "Why interpolating user input into Jinja2, Twig, or Handlebars template strings is critical and how logic-less templates and data binding keep rendering safe."
pubDate: "2023-11-16"
slug: "portswigger-ssti-template-safety-and-sandboxing"
category: "Web"
series: "portswigger"
seriesOrder: 14
difficulty: "Intermediate"
tags: ["portswigger", "web", "ssti", "python-flask", "burp-suite", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — Preventing Server-Side Template Injection (SSTI)**, focusing on **Template compilation vs context variable binding** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. Core Concept & Architecture

Why interpolating user input into Jinja2, Twig, or Handlebars template strings is critical and how logic-less templates and data binding keep rendering safe.

### Why This Matters in Practice
Concatenating user strings into template source before compilation causes the template engine to evaluate attacker-controlled expressions in the server runtime.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Template compilation vs context variable binding |
| **Difficulty** | Intermediate |
| **Key Tags** | `#portswigger` · `#web` · `#ssti` · `#python-flask` · `#burp-suite` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```python
from flask import render_template

# Safe: pass user input strictly as a template context variable, never as template source
@app.get('/welcome')
def welcome():
    name = request.args.get('name', 'Guest')
    return render_template('welcome.html', display_name=name)
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Never call render_template_string() with untrusted input.
- **Check:** If user-editable templates are required, use logic-less engines like Mustache in a sandboxed worker.
- **Check:** Audit email, PDF, and notification renderers for dynamic template string assembly.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
