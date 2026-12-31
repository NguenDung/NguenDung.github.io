# SuiiKawaii Community API (Cloudflare Workers + D1 + Resend)

Powers global **Guest Comments, Threaded Replies, Comment Reactions, Shared Post Reactions, Facebook-style Activity Notifications, and Direct Email Subscribe/Unsubscribe** for `https://nguendung.github.io` on Cloudflare's Free Tier.

## Built-in Security Hardening

- Strict `Origin` validation on mutating `POST` / `DELETE` routes & strict CORS allowlist
- D1-backed SHA-256 hashed-IP sliding-window rate limiting (no raw IP PII stored) + admin brute-force throttling
- Bounded JSON request body reader (`320 KB` max for comments/images, `16 KB` for standard JSON) & bounded streaming GIF proxy (`256 KB` cap + `4s` timeout)
- Timing-safe `crypto.subtle.timingSafeEqual` admin secret verification
- Parameterized D1 SQL queries, strict slug/ID/media URL validation, CRLF-safe email subjects, and zero-PII public responses
- HTTP security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Content-Security-Policy: default-src 'none'`)

## 3-Minute Deploy Guide

```bash
cd workers/community-api
npm install
npx wrangler login

# 1. Create the free D1 SQLite database & copy its database_id into wrangler.jsonc
npx wrangler d1 create suiikawaii-community

# 2. Initialize tables (including rate_limits)
npm run db:init:remote

# 3. Set your secrets (never commit personal emails or API keys into wrangler.jsonc!)
# Interactive Windows PowerShell helper (reads secrets masked in memory -> wrangler secret bulk):
.\setup-secrets.ps1
# Or set individually:
npx wrangler secret put ADMIN_SECRET
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put OWNER_EMAIL

# 4. Deploy!
npm run deploy
```

Then paste your deployed Worker URL (e.g. `https://suiikawaii-community-api.<your-subdomain>.workers.dev`) into `communityApiUrl` inside `src/data/site.ts` and push to GitHub!
