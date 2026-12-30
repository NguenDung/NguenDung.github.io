export interface Env {
  DB: D1Database;
  SITE_URL: string;
  OWNER_NAME: string;
  OWNER_EMAIL: string;
  FROM_EMAIL: string;
  RESEND_API_KEY?: string;
  ADMIN_SECRET?: string;
}

const ALLOWED_ORIGINS = new Set([
  'https://nguendung.github.io',
  'http://127.0.0.1:4321',
  'http://localhost:4321',
]);

const VALID_POST_REACTIONS = new Set(['like', 'love', 'stellar', 'fire', 'haha', 'wow']);
const VALID_CMT_REACTIONS = new Set(['like', 'love', 'stellar', 'haha', 'wow']);

const REACTION_LABELS: Record<string, string> = {
  like: '👍 Like',
  love: '❤️ Love',
  stellar: '☄️ Stellar',
  fire: '🔥 Fire',
  haha: '😆 Haha',
  wow: '😮 Wow',
};

function corsHeaders(req: Request): HeadersInit {
  const origin = req.headers.get('Origin') || '';
  const allow = ALLOWED_ORIGINS.has(origin) ? origin : 'https://nguendung.github.io';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(req: Request, data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(req) },
  });
}

function timingSafeMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.byteLength !== bb.byteLength) return false;
  return crypto.subtle.timingSafeEqual(ab, bb);
}

function isAdminRequest(req: Request, env: Env): boolean {
  const secret = env.ADMIN_SECRET || '';
  const header = req.headers.get('X-Admin-Key') || '';
  return Boolean(secret && header && timingSafeMatch(header, secret));
}

function cleanStr(v: unknown, max: number): string {
  return String(v ?? '').trim().slice(0, max);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
}

function sanitizeMediaUrl(raw: unknown): { url: string; kind: '' | 'gif' | 'image' } {
  const s = String(raw ?? '').trim();
  if (!s) return { url: '', kind: '' };
  if (s.startsWith('/assets/') && !s.includes('..') && s.length < 300) {
    return { url: s, kind: /\.gif$/i.test(s) ? 'gif' : 'image' };
  }
  if (/^https:\/\/[^\s"'<>]+$/i.test(s) && s.length < 600) {
    return { url: s, kind: /\.gif(\?|$)/i.test(s) ? 'gif' : 'image' };
  }
  if (/^data:image\/(webp|jpeg|jpg|png|gif);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length <= 260000) {
    return { url: s, kind: s.startsWith('data:image/gif') ? 'gif' : 'image' };
  }
  return { url: '', kind: '' };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function sendEmail(env: Env, to: string, subject: string, html: string): Promise<void> {
  if (!env.RESEND_API_KEY || !isValidEmail(to)) return;
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.FROM_EMAIL || 'SuiiKawaii Blog <onboarding@resend.dev>',
        to: [to],
        subject,
        html,
      }),
    });
  } catch (err) {
    console.error('Resend email failed:', err);
  }
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(req) });
    }

    const url = new URL(req.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    try {
      // 1. Health check
      if (req.method === 'GET' && pathname === '/api/health') {
        return json(req, { ok: true, service: 'suiikawaii-community-api' });
      }

      // 1b. GET /api/gifs/search?q=... (Live Tenor GIF search proxy for Facebook-style GIF picker!)
      if (req.method === 'GET' && pathname === '/api/gifs/search') {
        const q = cleanStr(url.searchParams.get('q'), 64) || 'hoshimachi suisei';
        const slugQ = encodeURIComponent(q.toLowerCase().replace(/\s+/g, '-'));
        const gifs: Array<{ url: string; label: string }> = [];
        try {
          const tenorRes = await fetch(`https://tenor.com/search/${slugQ}-gifs`, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
              'Accept-Language': 'en-US,en;q=0.9',
            },
          });
          if (tenorRes.ok) {
            const html = await tenorRes.text();
            const seen = new Set<string>();
            for (const m of html.matchAll(/https:\/\/media\.tenor\.com\/[A-Za-z0-9_-]+\/[^"'\s<>\\]+\.gif/g)) {
              const u = m[0];
              if (seen.has(u)) continue;
              seen.add(u);
              const name = u.split('/').pop()?.replace(/\.gif$/i, '').replace(/[-_]+/g, ' ').slice(0, 26) || q;
              gifs.push({ url: u, label: name });
              if (gifs.length >= 24) break;
            }
          }
        } catch {}
        return new Response(JSON.stringify({ gifs }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
            ...corsHeaders(req),
          },
        });
      }

      // 2. GET /api/posts/:slug/engagement
      const engMatch = pathname.match(/^\/api\/posts\/([^/]+)\/engagement$/);
      if (req.method === 'GET' && engMatch) {
        const slug = decodeURIComponent(engMatch[1]);
        const clientId = cleanStr(url.searchParams.get('clientId'), 64);

        const [reactRows, myReactRow, commentRows, allCmtReactRows] = await Promise.all([
          env.DB.prepare(
            'SELECT reaction_key, COUNT(*) as cnt FROM post_reactions WHERE post_slug = ? GROUP BY reaction_key'
          )
            .bind(slug)
            .all<{ reaction_key: string; cnt: number }>(),
          clientId
            ? env.DB.prepare('SELECT reaction_key FROM post_reactions WHERE post_slug = ? AND client_id = ?')
                .bind(slug, clientId)
                .first<{ reaction_key: string }>()
            : Promise.resolve(null),
          env.DB.prepare(
            'SELECT id, post_slug, post_title, parent_id, reply_to_name, author_name, client_id, is_admin, body, media_url, media_kind, likes, created_at FROM comments WHERE post_slug = ? ORDER BY created_at ASC LIMIT 250'
          )
            .bind(slug)
            .all<Record<string, unknown>>(),
          env.DB.prepare(
            'SELECT cl.comment_id, cl.reaction_key, cl.client_id FROM comment_likes cl INNER JOIN comments c ON c.id = cl.comment_id WHERE c.post_slug = ?'
          )
            .bind(slug)
            .all<{ comment_id: string; reaction_key: string; client_id: string }>(),
        ]);

        const reactions: Record<string, number> = { like: 0, love: 0, stellar: 0, fire: 0, haha: 0, wow: 0 };
        for (const r of reactRows.results || []) {
          if (r.reaction_key in reactions) reactions[r.reaction_key] = Number(r.cnt || 0);
        }
        const myReaction = myReactRow?.reaction_key || null;

        const cmtReactMap = new Map<string, { counts: Record<string, number>; mine: string | null }>();
        for (const row of allCmtReactRows.results || []) {
          let entry = cmtReactMap.get(row.comment_id);
          if (!entry) {
            entry = { counts: {}, mine: null };
            cmtReactMap.set(row.comment_id, entry);
          }
          const rk = row.reaction_key || 'like';
          entry.counts[rk] = (entry.counts[rk] || 0) + 1;
          if (clientId && row.client_id === clientId) entry.mine = rk;
        }

        const comments = (commentRows.results || []).map((c) => {
          const cid = String(c.id);
          const meta = cmtReactMap.get(cid);
          return {
            id: cid,
            postSlug: c.post_slug,
            postTitle: c.post_title,
            parentId: c.parent_id || null,
            replyToName: c.reply_to_name || '',
            authorName: c.author_name,
            isAdmin: Boolean(c.is_admin),
            body: c.body || '',
            mediaUrl: c.media_url || '',
            mediaKind: c.media_kind || '',
            likes: Number(c.likes || 0),
            reactions: meta?.counts || {},
            myReaction: meta?.mine || null,
            createdAt: c.created_at,
          };
        });

        return json(req, { reactions, myReaction, comments });
      }

      // 3. POST /api/posts/:slug/react (Facebook 1-reaction-per-user switch or toggle off!)
      const reactMatch = pathname.match(/^\/api\/posts\/([^/]+)\/react$/);
      if (req.method === 'POST' && reactMatch) {
        const slug = decodeURIComponent(reactMatch[1]);
        const body = (await req.json()) as Record<string, unknown>;
        const key = cleanStr(body.key, 24);
        const clientId = cleanStr(body.clientId, 64);
        const actorName = cleanStr(body.actorName, 40) || 'A reader';
        const postTitle = cleanStr(body.postTitle, 140) || slug;

        if (!VALID_POST_REACTIONS.has(key) || !clientId) {
          return json(req, { error: 'Invalid reaction or clientId' }, 400);
        }

        const existing = await env.DB.prepare(
          'SELECT reaction_key FROM post_reactions WHERE post_slug = ? AND client_id = ?'
        )
          .bind(slug, clientId)
          .first<{ reaction_key: string }>();

        let myReaction: string | null = key;
        const nowIso = new Date().toISOString();

        if (existing && existing.reaction_key === key) {
          // Clicking the same reaction takes it back cleanly
          await env.DB.prepare('DELETE FROM post_reactions WHERE post_slug = ? AND client_id = ?')
            .bind(slug, clientId)
            .run();
          myReaction = null;
        } else if (existing) {
          // Switching from one Facebook reaction to another
          await env.DB.prepare(
            'UPDATE post_reactions SET reaction_key = ?, created_at = ? WHERE post_slug = ? AND client_id = ?'
          )
            .bind(key, nowIso, slug, clientId)
            .run();
        } else {
          await env.DB.prepare(
            'INSERT INTO post_reactions (post_slug, reaction_key, client_id, created_at) VALUES (?, ?, ?, ?)'
          )
            .bind(slug, key, clientId, nowIso)
            .run();
        }

        if (myReaction) {
          await env.DB.prepare(
            'INSERT INTO notifications (id, type, actor_name, target_client_id, post_slug, post_title, comment_id, preview, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          )
            .bind(
              crypto.randomUUID(),
              'reaction',
              actorName,
              '',
              slug,
              postTitle,
              '',
              `reacted ${REACTION_LABELS[myReaction] || myReaction}`,
              nowIso
            )
            .run();
        }

        const reactRows = await env.DB.prepare(
          'SELECT reaction_key, COUNT(*) as cnt FROM post_reactions WHERE post_slug = ? GROUP BY reaction_key'
        )
          .bind(slug)
          .all<{ reaction_key: string; cnt: number }>();

        const reactions: Record<string, number> = { like: 0, love: 0, stellar: 0, fire: 0, haha: 0, wow: 0 };
        for (const r of reactRows.results || []) {
          if (r.reaction_key in reactions) reactions[r.reaction_key] = Number(r.cnt || 0);
        }

        return json(req, { reactions, myReaction });
      }

      // 4. POST /api/posts/:slug/comments (Rich Guest Comment / Reply with Emoji, GIF, or Image!)
      const cmtMatch = pathname.match(/^\/api\/posts\/([^/]+)\/comments$/);
      if (req.method === 'POST' && cmtMatch) {
        const slug = decodeURIComponent(cmtMatch[1]);
        const payload = (await req.json()) as Record<string, unknown>;
        const admin = isAdminRequest(req, env);
        const authorName = admin ? env.OWNER_NAME || 'SuiiKawaii' : cleanStr(payload.authorName, 48);
        const authorEmail = cleanStr(payload.authorEmail, 160);
        const clientId = cleanStr(payload.clientId, 64) || crypto.randomUUID();
        const postTitle = cleanStr(payload.postTitle, 140) || slug;
        const parentId = cleanStr(payload.parentId, 64) || null;
        const replyToId = cleanStr(payload.replyToId, 64) || parentId;
        let replyToName = cleanStr(payload.replyToName, 48);
        const text = cleanStr(payload.body, 2500);
        const media = sanitizeMediaUrl(payload.mediaUrl);

        if (!authorName || authorName.length < 1) {
          return json(req, { error: 'Please enter your name' }, 400);
        }
        if (!text && !media.url) {
          return json(req, { error: 'Write a comment or attach a GIF/image' }, 400);
        }
        if (authorEmail && !isValidEmail(authorEmail)) {
          return json(req, { error: 'Invalid email address' }, 400);
        }

        let parentRow: Record<string, unknown> | null = null;
        let targetRow: Record<string, unknown> | null = null;
        if (parentId) {
          parentRow = await env.DB.prepare(
            'SELECT id, parent_id, author_name, author_email, client_id FROM comments WHERE id = ? AND post_slug = ?'
          )
            .bind(parentId, slug)
            .first();
          if (!parentRow) return json(req, { error: 'Parent comment not found' }, 404);
          targetRow = parentRow;
          if (replyToId && replyToId !== parentId) {
            const sub = await env.DB.prepare(
              'SELECT id, author_name, author_email, client_id FROM comments WHERE id = ? AND post_slug = ?'
            )
              .bind(replyToId, slug)
              .first();
            if (sub) targetRow = sub;
          }
          if (!replyToName && targetRow) replyToName = String(targetRow.author_name || '');
        }

        const rootParentId = parentRow ? String(parentRow.parent_id || parentRow.id) : null;
        const id = crypto.randomUUID();
        const nowIso = new Date().toISOString();
        await env.DB.prepare(
          'INSERT INTO comments (id, post_slug, post_title, parent_id, reply_to_name, author_name, author_email, client_id, is_admin, body, media_url, media_kind, likes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)'
        )
          .bind(
            id,
            slug,
            postTitle,
            rootParentId,
            replyToName,
            authorName,
            authorEmail,
            clientId,
            admin ? 1 : 0,
            text,
            media.url,
            media.kind,
            nowIso
          )
          .run();

        const notifType = targetRow ? 'reply' : 'comment';
        const targetClientId = targetRow ? String(targetRow.client_id || '') : '';
        const preview = text
          ? text.length > 100
            ? text.slice(0, 97) + '…'
            : text
          : media.kind === 'gif'
            ? 'sent a GIF 🎞️'
            : 'shared an image 🖼️';

        await env.DB.prepare(
          'INSERT INTO notifications (id, type, actor_name, target_client_id, post_slug, post_title, comment_id, preview, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
          .bind(crypto.randomUUID(), notifType, authorName, targetClientId, slug, postTitle, id, preview, nowIso)
          .run();

        const postUrl = `${(env.SITE_URL || 'https://nguendung.github.io').replace(/\/$/, '')}/posts/${encodeURIComponent(slug)}/#comment-${id}`;

        if (!admin && env.OWNER_EMAIL) {
          ctx.waitUntil(
            sendEmail(
              env,
              env.OWNER_EMAIL,
              `☄️ New ${notifType} from ${authorName} on "${postTitle}"`,
              `<div style="font-family:sans-serif;max-width:560px;padding:18px;background:#071028;color:#e8f1ff;border-radius:12px;">
                <h2 style="margin:0 0 8px;color:#fde047;">☄️ New ${notifType === 'reply' ? 'Reply' : 'Comment'} on SuiiKawaii</h2>
                <p><strong>${escapeHtml(authorName)}</strong> ${targetRow ? `replied to ${escapeHtml(String(targetRow.author_name))}` : 'commented'} on <strong>${escapeHtml(postTitle)}</strong>:</p>
                <blockquote style="margin:12px 0;padding:10px 14px;border-left:3px solid #38bdf8;background:#0d1c42;color:#fff;">${escapeHtml(text || preview)}</blockquote>
                <a href="${postUrl}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#38bdf8;color:#050b20;font-weight:700;text-decoration:none;">View &amp; Reply →</a>
              </div>`
            )
          );
        }

        const targetEmail = targetRow ? String(targetRow.author_email || '') : '';
        if (targetRow && targetEmail && targetEmail.toLowerCase() !== authorEmail.toLowerCase()) {
          ctx.waitUntil(
            sendEmail(
              env,
              targetEmail,
              `💬 ${authorName} replied to your comment on "${postTitle}"`,
              `<div style="font-family:sans-serif;max-width:560px;padding:18px;background:#071028;color:#e8f1ff;border-radius:12px;">
                <h2 style="margin:0 0 8px;color:#38bdf8;">💬 New Reply on SuiiKawaii</h2>
                <p>Hi <strong>${escapeHtml(String(targetRow.author_name))}</strong>, <strong>${escapeHtml(authorName)}</strong>${admin ? ' (Author ✦)' : ''} replied to your comment on <strong>${escapeHtml(postTitle)}</strong>:</p>
                <blockquote style="margin:12px 0;padding:10px 14px;border-left:3px solid #fde047;background:#0d1c42;color:#fff;">${escapeHtml(text || preview)}</blockquote>
                <a href="${postUrl}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#fde047;color:#050b20;font-weight:700;text-decoration:none;">Open Thread →</a>
              </div>`
            )
          );
        }

        return json(
          req,
          {
            comment: {
              id,
              postSlug: slug,
              postTitle,
              parentId: rootParentId,
              replyToName,
              authorName,
              isAdmin: admin,
              body: text,
              mediaUrl: media.url,
              mediaKind: media.kind,
              likes: 0,
              reactions: {},
              myReaction: null,
              createdAt: nowIso,
            },
          },
          201
        );
      }

      // 5. POST /api/comments/:id/like (Facebook-Style Comment Reaction: 👍 ❤️ ☄️ 😆 😮)
      const likeMatch = pathname.match(/^\/api\/comments\/([^/]+)\/like$/);
      if (req.method === 'POST' && likeMatch) {
        const commentId = decodeURIComponent(likeMatch[1]);
        const payload = (await req.json()) as Record<string, unknown>;
        const clientId = cleanStr(payload.clientId, 64);
        const actorName = cleanStr(payload.actorName, 40) || 'Someone';
        const reqKey = cleanStr(payload.reactionKey, 16) || 'like';
        const key = VALID_CMT_REACTIONS.has(reqKey) ? reqKey : 'like';
        if (!clientId) return json(req, { error: 'Missing clientId' }, 400);

        const cmt = await env.DB.prepare(
          'SELECT id, post_slug, post_title, author_name, client_id, body FROM comments WHERE id = ?'
        )
          .bind(commentId)
          .first<Record<string, unknown>>();
        if (!cmt) return json(req, { error: 'Comment not found' }, 404);

        const existing = await env.DB.prepare(
          'SELECT reaction_key FROM comment_likes WHERE comment_id = ? AND client_id = ?'
        )
          .bind(commentId, clientId)
          .first<{ reaction_key: string }>();

        let myReaction: string | null = key;
        const nowIso = new Date().toISOString();

        if (existing && existing.reaction_key === key) {
          await env.DB.prepare('DELETE FROM comment_likes WHERE comment_id = ? AND client_id = ?')
            .bind(commentId, clientId)
            .run();
          await env.DB.prepare('UPDATE comments SET likes = MAX(0, likes - 1) WHERE id = ?').bind(commentId).run();
          myReaction = null;
        } else if (existing) {
          await env.DB.prepare(
            'UPDATE comment_likes SET reaction_key = ?, created_at = ? WHERE comment_id = ? AND client_id = ?'
          )
            .bind(key, nowIso, commentId, clientId)
            .run();
        } else {
          await env.DB.prepare(
            'INSERT INTO comment_likes (comment_id, client_id, reaction_key, created_at) VALUES (?, ?, ?, ?)'
          )
            .bind(commentId, clientId, key, nowIso)
            .run();
          await env.DB.prepare('UPDATE comments SET likes = likes + 1 WHERE id = ?').bind(commentId).run();
        }

        if (myReaction && String(cmt.client_id || '') !== clientId) {
          await env.DB.prepare(
            'INSERT INTO notifications (id, type, actor_name, target_client_id, post_slug, post_title, comment_id, preview, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          )
            .bind(
              crypto.randomUUID(),
              'like',
              actorName,
              String(cmt.client_id || ''),
              String(cmt.post_slug),
              String(cmt.post_title),
              commentId,
              `${REACTION_LABELS[myReaction] || '👍'} · ${String(cmt.body || 'your comment').slice(0, 68)}`,
              nowIso
            )
            .run();
        }

        const [cntRows, updated] = await Promise.all([
          env.DB.prepare('SELECT reaction_key, COUNT(*) as cnt FROM comment_likes WHERE comment_id = ? GROUP BY reaction_key')
            .bind(commentId)
            .all<{ reaction_key: string; cnt: number }>(),
          env.DB.prepare('SELECT likes FROM comments WHERE id = ?').bind(commentId).first<{ likes: number }>(),
        ]);

        const reactions: Record<string, number> = {};
        for (const r of cntRows.results || []) reactions[r.reaction_key] = Number(r.cnt || 0);

        return json(req, { myReaction, likes: Number(updated?.likes || 0), reactions });
      }

      // 6. DELETE /api/comments/:id (Admin Moderation)
      const delMatch = pathname.match(/^\/api\/comments\/([^/]+)$/);
      if (req.method === 'DELETE' && delMatch) {
        if (!isAdminRequest(req, env)) return json(req, { error: 'Unauthorized' }, 401);
        const commentId = decodeURIComponent(delMatch[1]);
        await env.DB.prepare('DELETE FROM comments WHERE id = ? OR parent_id = ?').bind(commentId, commentId).run();
        return json(req, { ok: true });
      }

      // 7. GET /api/notifications
      if (req.method === 'GET' && pathname === '/api/notifications') {
        const clientId = cleanStr(url.searchParams.get('clientId'), 64);
        const rows = await env.DB.prepare(
          `SELECT id, type, actor_name, target_client_id, post_slug, post_title, comment_id, preview, created_at
           FROM notifications
           ORDER BY created_at DESC
           LIMIT 35`
        ).all<Record<string, unknown>>();

        const items = (rows.results || []).map((n) => ({
          id: n.id,
          type: n.type,
          actorName: n.actor_name,
          isForMe: Boolean(clientId && n.target_client_id && n.target_client_id === clientId),
          postSlug: n.post_slug,
          postTitle: n.post_title,
          commentId: n.comment_id || '',
          preview: n.preview || '',
          createdAt: n.created_at,
        }));
        return json(req, { notifications: items });
      }

      // 8. POST /api/subscribe & POST /api/unsubscribe
      if (req.method === 'POST' && pathname === '/api/subscribe') {
        const payload = (await req.json()) as Record<string, unknown>;
        const email = cleanStr(payload.email, 160).toLowerCase();
        if (!isValidEmail(email)) return json(req, { error: 'Please enter a valid email address' }, 400);

        const nowIso = new Date().toISOString();
        const token = crypto.randomUUID();
        await env.DB.prepare(
          `INSERT INTO subscribers (email, status, token, created_at, updated_at)
           VALUES (?, 'active', ?, ?, ?)
           ON CONFLICT(email) DO UPDATE SET status = 'active', updated_at = excluded.updated_at`
        )
          .bind(email, token, nowIso, nowIso)
          .run();

        ctx.waitUntil(
          sendEmail(
            env,
            email,
            '☄️ Welcome to SuiiKawaii Starlight Updates!',
            `<div style="font-family:sans-serif;max-width:560px;padding:20px;background:#071028;color:#e8f1ff;border-radius:12px;">
              <h2 style="margin:0 0 8px;color:#fde047;">☄️ You’re subscribed to SuiiKawaii!!</h2>
              <p>Thanks for joining! You’ll get notified whenever new CTF write-ups, security playbooks, and Hoshimachi Suisei shrine updates drop.</p>
              <p style="color:#94a3b8;font-size:13px;">Until next time — Otsumachi!! 💙✨</p>
            </div>`
          )
        );
        return json(req, { ok: true, status: 'active', email });
      }

      if (req.method === 'POST' && pathname === '/api/unsubscribe') {
        const payload = (await req.json()) as Record<string, unknown>;
        const email = cleanStr(payload.email, 160).toLowerCase();
        if (!isValidEmail(email)) return json(req, { error: 'Please enter a valid email address' }, 400);

        const nowIso = new Date().toISOString();
        await env.DB.prepare("UPDATE subscribers SET status = 'unsubscribed', updated_at = ? WHERE email = ?")
          .bind(nowIso, email)
          .run();
        return json(req, { ok: true, status: 'unsubscribed', email });
      }

      return json(req, { error: 'Not found' }, 404);
    } catch (err) {
      console.error('Community API error:', err);
      return json(req, { error: 'Internal server error' }, 500);
    }
  },
};
