---
title: "Markdown, End-to-End: Syntax, Extensions, Best Practices, Tooling, and Jekyll/GitHub Pages"
description: "A comprehensive Markdown guide: core syntax, useful extensions (GFM/kramdown), formatting/SEO best practices, editor/lint/tooling, and a production workflow for Jekyll/GitHub Pages."
pubDate: "2023-02-26"
slug: "markdown-complete-guide"
category: "Playbooks"
difficulty: "Beginner"
tags: ["playbook", "lab-setup", "meta", "cicd-security"]
comments: true
readingTime: 6
---

<!-- Open external links in a new tab (scoped to this post) -->
# Markdown, End-to-End

Markdown is a lightweight, plain-text markup that converts into HTML (and beyond) with minimal effort. It’s readable, portable, version-control friendly, and perfect for blogs, docs, notes, READMEs, and technical tutorials.


This post is a single, practical reference: we’ll start with the **core syntax**, layer on **useful extensions** (GFM/kramdown), then cover **formatting/SEO patterns**, **editor + lint + conversion tools**, and a clean **publishing workflow** for **Jekyll/GitHub Pages**.  
Oh, and I almost forgot to introduce myself—**Yahallo!** It’s me, **SuiiKawaii** ✨ Today we’ll see **what Markdown is, why it matters, and how to use it effectively** across this docs and blog.

![Suii](/assets/images/aboutme/suisei.gif)

---

## Table of Contents
- [1) Why Markdown (value proposition)](#sec-why)
- [2) Flavors & ecosystem (CommonMark, GFM, kramdown)](#sec-flavors)
- [3) Core syntax (mini cheat + examples)](#sec-core)
- [4) Extended syntax you’ll actually use](#sec-extended)
- [5) Best practices (structure, SEO, a11y, maintainability)](#sec-best)
- [6) Tooling (editor, lint/format, conversion, diagrams)](#sec-tooling)
- [7) Using Markdown in Jekyll/GitHub Pages](#sec-jekyll)
- [8) A production writing workflow](#sec-workflow)
- [9) Troubleshooting cheats](#sec-troubleshooting)
- [10) Obsidian quickstart for docs & notes](#sec-obsidian)
- [11) Choosing your editor (2025 comparison)](#sec-editor-2025)
- [FAQ](#faq)
- [Appendix A — Quick Markdown cheatsheet](#appendix-a)
- [Resource Library (Articles & Videos)](#resources)

---

<a id="sec-why"></a>
## 1) Why Markdown (value proposition)
- **Plain text longevity** — open/edit anywhere; Git diffs are meaningful.  
- **Fast to learn** — minimal syntax; beginners become productive in an hour.  
- **Portable** — one `.md` can become HTML, PDF, DOCX, or slides via **Pandoc**.  
- **Focus on content** — CSS/theme handles styling; you write ideas, not `<div>`s.  
- **Automation-friendly** — perfect for CI/CD, SSGs, and GitHub Pages.

<iframe src="https://www.youtube.com/embed/f49LJV1i-_w" title="What is Markdown?" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture;" allowfullscreen loading="lazy"></iframe>

---

<a id="sec-flavors"></a>
## 2) Flavors & ecosystem (CommonMark, GFM, kramdown)
<div class="md-table table-scroll">
<table>
  <thead><tr><th>Flavor</th><th>What it is</th><th>Signature features</th><th>Where</th></tr></thead>
  <tbody>
    <tr><td><strong>CommonMark</strong></td><td>Baseline spec</td><td>Strict, predictable parsing</td><td>Modern parsers</td></tr>
    <tr><td><strong>GFM</strong></td><td>GitHub’s flavor</td><td>Tables, Task lists, Strikethrough, Autolinks</td><td>GitHub README/issues</td></tr>
    <tr><td><strong>kramdown</strong></td><td>Jekyll’s default parser</td><td>Attribute Lists, Footnotes, Definition Lists</td><td>Jekyll/GitHub Pages</td></tr>
  </tbody>
</table>
</div>

**Further references:**  
- [CommonMark (spec)](https://spec.commonmark.org/)  
- [GitHub Flavored Markdown (GFM)](https://github.github.com/gfm/)  
- [kramdown syntax reference](https://kramdown.gettalong.org/syntax.html)

---

<a id="sec-core"></a>
## 3) Core syntax (mini cheat + examples)
### Headings, paragraphs, emphasis
```md
# H1
## H2
### H3

Normal paragraph with *italic* and **bold**.
````

### Lists

```md
- Bullet A
- Bullet B
  - Nested bullet

1. First
2. Second
```

### Links & images

```md
[OpenAI](https://openai.com)
![Alt text](/assets/images/markdown/example.png)
```

### Code & blockquotes

Inline `code`:

```bash
echo "Hello Markdown"
```

> Quote or note here

### Tables (GFM)

```md
| Column | Meaning |
|-------:|:--------|
|   123  | Right   |
|  text  | Left    |
```
You could try this video!!

<iframe src="https://www.youtube.com/embed/_PPWWRV6gbA" title="The Only Markdown Crash Course You Will Ever Need" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture;" allowfullscreen loading="lazy"></iframe>

**Further references:**

* [Writer 101 — Markdown Guide](https://www.youtube.com/watch?v=t9PiNRSQ_BU)

---

<a id="sec-extended"></a>

## 4) Extended syntax you’ll actually use

### Task lists (GFM)

```md
- [x] Outline
- [ ] Add screenshots
```

### Strikethrough & autolinks (GFM)

```md
~~deprecated~~ now updated
https://example.com
```

### Footnotes (kramdown)

```md
A sentence with a footnote.[^why]
[^why]: Footnote content here.
```

### Attribute Lists (kramdown)

```md
## Section with anchor {#my-section}
A paragraph {.note}
```

### Definition lists (kramdown)

```md
Term
: Definition line 1
```

### Syntax highlighting (Rouge)

```python
def greet(name: str) -> str:
    return f"Hello, {name}"
```
Refrences video:

<iframe src="https://www.youtube.com/embed/d8fXEhWy_rY" title="Every USEFUL Markdown Syntax That I Use in Obsidian" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture;" allowfullscreen loading="lazy"></iframe>

**Further references:**

* [Use Obsidian (BEST Markdown editor) for tech docs!](https://www.youtube.com/watch?v=cBzc5r-FNW0)

---

<a id="sec-best"></a>

## 5) Best practices (structure, SEO, a11y, maintainability)

* One **H1** per post, then H2/H3 hierarchy.
* Front matter: clear `description`, relevant `tags`, and `excerpt_separator: `.
* Stable anchors (use HTML ids like in this post if your parser ignores `{#id}`).
* Meaningful **alt text** for images.
* Language hints on code fences for highlighting.
* Link hygiene: prefer internal links for related posts.
* Keep it skimmable: lists, callouts.
* Prefer relative URLs + optimized assets (`.webp` when possible).

---

<a id="sec-tooling"></a>

## 6) Tooling (editor, lint/format, conversion, diagrams)

### Editors

* VS Code (+ *Markdown All in One*, *vscode-markdownlint*, *Paste Image*).
* Obsidian (excellent for notes and docs).
* Typora / MarkText (distraction-free).

<iframe src="https://www.youtube.com/embed/EYpc8QfHV-Y" title="BEST Markdown Editors For Linux" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture;" allowfullscreen loading="lazy"></iframe>

**Further references:**

* [OPEN SOURCE alternatives to popular productivity apps](https://www.youtube.com/watch?v=P8accXNcwjs)

### Lint & format

```bash
npm i -D markdownlint-cli2 markdownlint-rule-search-replace prettier
npx markdownlint-cli2 '**/*.md' '!node_modules'
```

`.markdownlint.jsonc`

```jsonc
{ "default": true, "MD013": false, "MD024": { "allow_different_nesting": true }, "MD033": false }
```

### Convert with Pandoc

```bash
pandoc post.md -o post.pdf --pdf-engine=wkhtmltopdf
pandoc post.md -o post.docx
```

### CI (optional) — GitHub Actions

```yaml
name: markdown-lint
on: [push, pull_request]
jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
      - run: npm i -D markdownlint-cli2
      - run: npx markdownlint-cli2 '**/*.md' '!node_modules'
```

---

<a id="sec-jekyll"></a>

## 7) Using Markdown in Jekyll/GitHub Pages

Key `_config.yml`:

```yml
markdown: kramdown
kramdown:
  input: GFM
  syntax_highlighter: rouge
  hard_wrap: false
  footnote_nr: 1
highlighter: rouge
```

Front matter pattern:

```yaml
---
layout: post-with-comments
title: "Your Post Title"
permalink: /posts/your-slug/
tags: [topic, keywords]
description: "One-sentence value proposition."
excerpt_separator: ---
```

Assets & links:

```md
![Alt](/assets/images/markdown/diagram.webp)
[Related post](/posts/another-article/)
```

**Further references:**

* [Jekyll docs — Markdown & kramdown](https://jekyllrb.com/docs/)
* [kramdown configuration](https://jekyllrb.com/docs/configuration/markdown/)

---

<a id="sec-workflow"></a>

## 8) A production writing workflow

1. Outline
2. Create `_drafts/your-slug.md`
3. Add front matter (title, description, tags, excerpt)
4. Write core content; add anchors you’ll link to
5. Add media under `/assets/images/your-slug/` with **alt** text
6. Lint & preview

   ```bash
   npx markdownlint-cli2 '**/*.md'
   bundle exec jekyll serve
   ```
7. Add internal links to related posts
8. Final pass: headings, consistent code fences
9. Publish (move to `_posts/`)
10. Post-publish: small typo fixes, update resources

<iframe src="https://www.youtube.com/embed/fVMlUd9orf4" title="How To Take Notes as a Programmer" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture;" allowfullscreen loading="lazy"></iframe>

---

<a id="sec-troubleshooting"></a>

## 9) Troubleshooting cheats

* ToC not jumping → if `{#id}` shows as text, use `<a id="..."></a>` anchors.
* Paragraphs “stick” → blank line between blocks.
* Lists break → consistent 2–4-space indent + blank lines around fenced code.
* Table fails → GFM table syntax; avoid tabs.
* Images 404 → check relative path/case + `relative_url`.
* Underscores render italic → escape `\_` or use backticks.
* Code not highlighted → add language + ensure Rouge.
* Mermaid not rendering → include Mermaid JS in layout.

---

<a id="sec-obsidian"></a>

## 10) Obsidian quickstart for docs & notes

* **Vault structure**: `content/` (notes), `assets/` (images), `snippets/` (reusable MD).
* **Core tips**: wikilinks `[[Page Title]]`, templates for skeletons, daily notes as scratchpad.
* **Plugins**: *Templater*, *Dataview*, *Advanced Tables*, *Paste URL into selection*, *Paste Image*.
* **Export**: copy final `.md` + assets to Jekyll; replace wikilinks with standard Markdown links if needed.

<iframe src="https://www.youtube.com/embed/hSTy_BInQs8" title="Obsidian: The King of Learning Tools (FULL GUIDE + SETUP)" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture;" allowfullscreen loading="lazy"></iframe>

**Further references:**

* [My Obsidian Setup: The King of Note Taking Apps](https://www.youtube.com/watch?v=xR5-0XDkwU0)
* [Use Obsidian (BEST Markdown editor) for tech docs!](https://www.youtube.com/watch?v=cBzc5r-FNW0)

---

<a id="sec-editor-2025"></a>

## 11) Choosing your editor (2025 comparison)

**TL;DR:**

* **Obsidian** — graph view, plugins, great for knowledge bases; needs a few tweaks for Jekyll export.
* **Typora** — beautiful WYSIWYG-like live preview; great for writers who want minimal UI.
* **MarkText** — open-source, lightweight; good if you want a simple GUI editor.

<iframe src="https://www.youtube.com/embed/H4OX4u8KMu0" title="Typora vs MarkText vs Obsidian (2025) – Best Markdown Editor?" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture;" allowfullscreen loading="lazy"></iframe>

---

<a id="faq"></a>

## FAQ

**Can I mix HTML with Markdown?** Yes; keep it minimal.
**Open links in new tab?** This post keeps links in the same tab.
**Line breaks?** Two spaces at EOL create `<br>`; prefer real paragraphs.
**Center an image?** Wrap with `<p style="text-align:center">…</p>`.
**Right width for images?** Prefer responsive; optimize assets.

---

<a id="appendix-a"></a>

## Appendix A — Quick Markdown cheatsheet

Embed the printable PNG (you could do it by put it under your repo path):

![Markdown Cheatsheet](/assets/images/markdown/cheatsheet.png)

````md
# H1 / ## H2 / ### H3
*italic* **bold** `code`
- Bullet / 1. Numbered
[Link](https://example.com)  ![Alt](/assets/img/pic.webp)
> Quote
```bash
echo Hello
```
| H | H |
|--:|:-:|
| 1 | 2 |
- [x] Done
- [ ] Todo
Footnote[^f]   ## Title {#id}
[^f]: Footnote text.
````

---

<a id="resources"></a>

## Resource Library (Articles & Videos)

**Videos:**

* [The Only Markdown Crash Course You Will Ever Need](https://www.youtube.com/watch?v=_PPWWRV6gbA)
* [BEST Markdown Editors For Linux](https://www.youtube.com/watch?v=EYpc8QfHV-Y)
* [What is Markdown?](https://www.youtube.com/watch?v=f49LJV1i-_w)
* [Writer 101 — Markdown Guide](https://www.youtube.com/watch?v=t9PiNRSQ_BU)
* [Every USEFUL Markdown Syntax That I Use in Obsidian](https://www.youtube.com/watch?v=d8fXEhWy_rY)
* [Use Obsidian (BEST Markdown editor) for tech docs!](https://www.youtube.com/watch?v=cBzc5r-FNW0)
* [How To Take Notes as a Programmer](https://www.youtube.com/watch?v=fVMlUd9orf4)
* [Typora vs MarkText vs Obsidian (2025)](https://www.youtube.com/watch?v=H4OX4u8KMu0)
* [Obsidian: The King of Learning Tools (FULL GUIDE + SETUP)](https://www.youtube.com/watch?v=hSTy_BInQs8)
* [My Obsidian Setup](https://www.youtube.com/watch?v=xR5-0XDkwU0)
* [OPEN SOURCE alternatives to popular productivity apps](https://www.youtube.com/watch?v=P8accXNcwjs)

**Articles / official docs:**

* [Markdown Guide](https://www.markdownguide.org/)
* [CommonMark Spec](https://spec.commonmark.org/)
* [GitHub Flavored Markdown (GFM)](https://github.github.com/gfm/)
* [kramdown Syntax](https://kramdown.gettalong.org/syntax.html)
* [Jekyll docs](https://jekyllrb.com/docs/)
* [Pandoc manual](https://pandoc.org/MANUAL.html)

---

## Final notes

Use Markdown as your content **source of truth**. Keep the writing clean and portable; let CSS/theme do the rest. With a small toolchain (editor + lint + preview), you’ll publish faster and safer.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
