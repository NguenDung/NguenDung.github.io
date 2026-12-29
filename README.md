# ✦ SuiiKawaii — Cybersecurity & CTF Write-ups

Personal cybersecurity blog & CTF write-up hub by **Nguyen Tien Dung (SuiiKawaii)** — built with **Astro 5** and styled with a custom **Hoshimachi Suisei ("Stellar Starlight")** theme, deployed automatically to GitHub Pages.

## Local Development

Requires **Node.js 20+** (no Ruby/Jekyll needed).

```bash
npm install
npm run dev       # http://localhost:4321
npm run new-post  # interactive CLI to create a post + image folder
npm run posts     # show published/draft stats (or `npm run posts -- drafts` / `publish <slug>`)
npm run build     # production build -> ./dist
npm run preview   # preview built site locally
```

## Writing & Publishing Posts

All posts live in `src/content/posts/`. Create a new `.md` file with this frontmatter template:

```yaml
---
title: "Challenge Name — Vulnerability Summary"
description: "Short summary of the challenge and exploit technique."
pubDate: "2026-12-29"
slug: "challenge-name-slug"
category: "Web" # Playbooks | Web | Pwn | Reverse Engineering | Crypto | Linux
difficulty: "Intermediate" # Beginner | Intermediate | Advanced
tags: ["web", "sql-injection"]
featured: false
draft: false
comments: true
readingTime: 5
---
```

- **Drafts:** Unfinished placeholder posts are preserved in `src/content/posts/` with `draft: true` — remove `draft: true` once completed to publish them.
- **Series:** Add `series: "natas"` and `seriesOrder: 27` to automatically include the post in its Series Hub and generate Previous/Next level navigation.
- **Media:** Put images in `public/assets/images/...` and reference them as `/assets/images/...`.

## Deployment

Pushing to `main` triggers `.github/workflows/deploy.yml`, which builds `./dist` and deploys directly to GitHub Pages (`https://nguendung.github.io`).
