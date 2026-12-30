# SuiiKawaii Community API (Cloudflare Workers + D1 + Resend)

Powers global **Guest Comments, Threaded Replies, Comment Likes, Shared Post Reactions, Facebook-style Activity Notifications, and Direct Email Subscribe/Unsubscribe** for `https://nguendung.github.io` on Cloudflare's Free Tier.

## 3-Minute Deploy Guide

```bash
cd workers/community-api
npm install
npx wrangler login

# 1. Create the free D1 SQLite database & copy its database_id into wrangler.jsonc
npx wrangler d1 create suiikawaii-community

# 2. Initialize tables
npm run db:init:remote

# 3. Set your secrets (Admin PIN for Author badge/delete + free Resend API key for reply emails)
npx wrangler secret put ADMIN_SECRET
npx wrangler secret put RESEND_API_KEY

# 4. Deploy!
npm run deploy
```

Then paste your deployed Worker URL (e.g. `https://suiikawaii-community-api.<your-subdomain>.workers.dev`) into `communityApiUrl` inside `src/data/site.ts` and push to GitHub!
