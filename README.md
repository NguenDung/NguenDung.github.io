# ✦ SuiiKawaii — Cybersecurity, CTF Write-ups & Starlight Archive

Personal cybersecurity blog, CTF write-up hub, and Hoshimachi Suisei fan shrine by **Nguyen Tien Dung (SuiiKawaii)** — built with **Astro 5** and deployed automatically to GitHub Pages (`https://nguendung.github.io`).

## Highlights

- **400 Published Articles (2023–2026)** across **18 Tracks (9 Platforms)**: OverTheWire (10 wargames), picoCTF, CryptoHack, PortSwigger Academy, pwn.college, TryHackMe, Hack The Box, CyberDefenders & SOC, CTF Field Labs, and Security Playbooks.
- **115 Standardized Technical Tags** organized into 6 security domains + instant search (`Ctrl + K`), multi-year & category filtering, and pagination.
- **Hoshimachi Suisei Prism Theme**: interactive concert stage & outfit selector, animated Suisei Shimeji desktop pet, SFX & ambient starfield, full 209-track Discography Music Deck, Suisei Shrine / Wiki, and live-synced Hololive & CTFtime / HTB schedules.
- **Social Community Layer**: Facebook-style 6-reaction hover bar, guest comments with infinite threaded `@mention` replies, live GIPHY search & photo attachments, in-page notification center, and email updates (runs locally via `localStorage` out-of-the-box, or globally via the optional Cloudflare Workers + D1 + Resend backend in `workers/community-api/`).

## Repository Structure

```text
├── .github/workflows/deploy.yml   # Automated feed refresh, Astro build & GitHub Pages deploy
├── .pages.yml                     # Pages CMS schema for browser-based post & track management
├── public/
│   ├── assets/                    # Audio SFX, icons, JS modules & article media
│   └── feeds.json                 # Auto-synced Hololive & CTF schedule snapshot
├── scripts/
│   ├── fetch-feeds.mjs            # Live scraper for Suisei / Hololive streams & CTF events
│   ├── manage-posts.mjs           # CLI status & draft manager
│   └── new-post.mjs               # Post scaffolding generator
├── src/
│   ├── components/                # Comments, ShareBar, SeriesNav, RightSidebar
│   ├── content/                   # 400 Markdown posts + About page
│   ├── data/                      # Site config, 18 series tracks, Suisei discography & wiki
│   ├── layouts/                   # BaseLayout (navigation, modals, player, notifications)
│   ├── lib/                       # Content & feed helpers
│   ├── pages/                     # Home, Posts, Playbooks, Series, Tags, Oshi, RSS, Search
│   └── styles/                    # Global Suisei Prism stylesheet
└── workers/community-api/         # Optional Cloudflare Workers + D1 + Resend API
```

## Local Development

Requires **Node.js 20+**.

```bash
npm install
npm run dev         # Start dev server at http://localhost:4321
npm run sync-feeds  # Refresh public/feeds.json (Hololive + CTFtime + HTB)
npm run build       # Build static site -> ./dist
npm run preview     # Preview built site locally
```

## Authoring & Managing Content

- **Browser CMS:** Open [Pages CMS](https://app.pagescms.org) and sign in with GitHub — `.pages.yml` exposes Posts, Tracks (`src/data/series.json`), and About editing with automatic Git commits.
- **CLI helpers:**
  ```bash
  npm run new-post -- "Challenge Title" --cat Web --series picoctf --diff Intermediate
  npm run posts
  ```
- **Frontmatter schema:**
  ```yaml
  ---
  title: "Challenge Name — Summary"
  description: "Concise technical summary."
  pubDate: "2026-12-30"
  slug: "challenge-name-slug"
  category: "Web" # Playbooks | Web | Pwn | Reverse Engineering | Crypto | Forensics | Linux
  series: "picoctf" # optional — matches an ID in src/data/series.json
  seriesOrder: 90
  difficulty: "Intermediate" # Beginner | Intermediate | Advanced
  tags: ["web", "picoctf", "xss", "burp-suite"]
  featured: false
  draft: false
  comments: true
  readingTime: 5
  ---
  ```

## Optional Global Comments & Email Backend

See [`workers/community-api/README.md`](workers/community-api/README.md) to deploy the included Cloudflare Worker + D1 + Resend service and connect its URL to `SITE.communityApiUrl` in `src/data/site.ts`.

## Deployment

Every push to `main` (and every 30-minute scheduled run) executes `.github/workflows/deploy.yml`, refreshing live feeds, building `./dist`, and publishing directly to **GitHub Pages**.
