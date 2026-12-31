export interface Env {
  DB: D1Database;
  SITE_URL: string;
  OWNER_NAME: string;
  OWNER_EMAIL?: string;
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
const VALID_GB_COLORS = new Set(['sapphire', 'gold', 'pink', 'violet', 'cyan', 'emerald']);
const VALID_GB_STICKERS = new Set(['☄️', '💙', '⭐', '🎤', '🪓', '💎', '🚩', '👑']);
const VALID_BADGE_IDS = new Set([
  'comet-visitor',
  'music-lover',
  'shimeji-buddy',
  'flag-hunter',
  'cyberchef-mage',
  'fortune-seeker',
  'super-hoshiyomi',
  'konami-comet',
  'tetris-star',
]);
const SYNC_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateSyncCode(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => SYNC_ALPHABET[b % SYNC_ALPHABET.length]).join('');
  return `SUI-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

function normalizeSyncCode(raw: unknown): string {
  const cleaned = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length < 12 || cleaned.length > 20) return '';
  return cleaned;
}

async function hashSyncCode(normCode: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`sync-v1:${normCode}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function sanitizeSolvedList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const s = cleanStr(item, 140);
    if (!s || !isValidSlug(s) || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= 1200) break;
  }
  return out;
}

function sanitizeSignatureDataUrl(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (/^data:image\/(webp|png);base64,[A-Za-z0-9+/=]+$/i.test(s) && s.length <= 135000) {
    return s;
  }
  return '';
}

function sanitizeBadgesMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_BADGE_IDS.has(k)) continue;
    const iso = cleanStr(v, 40);
    out[k] = iso || new Date().toISOString();
  }
  return out;
}

const REACTION_LABELS: Record<string, string> = {
  like: '👍 Like',
  love: '❤️ Love',
  stellar: '☄️ Stellar',
  fire: '🔥 Fire',
  haha: '😆 Haha',
  wow: '😮 Wow',
};

/* ==================== REAL-TIME LIVE FEEDS EDGE AGGREGATOR ==================== */
const LIVE_SUISEI_CHANNEL = 'UC5CwaMl1eIgY8h02uZw7u8A';
const LIVE_EN_NAMES = ['calli', 'calliope', 'kiara', 'ina', 'inanis', 'gura', 'ame', 'amelia', 'irys', 'kronii', 'mumei', 'bae', 'baelz', 'fauna', 'sana', 'shiori', 'bijou', 'biboo', 'nerissa', 'fuwamoco', 'fuwawa', 'mococo', 'elizabeth', 'erb', 'gigi', 'cecilia', 'cc', 'raora', 'holoen', 'hololive english'];
const LIVE_ID_NAMES = ['risu', 'moona', 'iofi', 'ollie', 'anya', 'reine', 'zeta', 'kaela', 'kobo', 'holoid', 'hololive indonesia'];
const LIVE_REGLOSS_RX = /regloss|火威青|音乃瀬奏|一条莉々華|儒烏風亭らでん|轟はじめ|hiodoshi|otonose|ichijou|juufuutei|todoroki/i;
const LIVE_FLOWGLOW_RX = /flow\s*glow|響咲リオナ|虎金妃笑虎|水宮枢|輪堂千速|綺々羅々ヴィヴィ|isaki|koganei|mizumiya|rindo|kikirara/i;
const LIVE_ASOBI_RX = /アソビ[★☆]?まわり隊|百灯キョーコ|熱千めら|鈴鳴つづり|宙科そぴあ|asobi|momoto|atsuchi|suzunari|sorashina/i;
const LIVE_MEMBER_RX = /メン限|メンバー限定|メンバーシップ限定|members?\s*-?\s*only|membership\s*(?:only|stream|exclusive)|member'?s?\s*stream/i;

function detectLiveBranch(talent: string): string {
  if (LIVE_ASOBI_RX.test(talent)) return 'Asobi';
  if (LIVE_FLOWGLOW_RX.test(talent)) return 'FLOW GLOW';
  if (LIVE_REGLOSS_RX.test(talent)) return 'ReGLOSS';
  const low = talent.trim().toLowerCase();
  if (LIVE_EN_NAMES.some((n) => low === n || low.includes(n))) return 'EN';
  if (LIVE_ID_NAMES.some((n) => low === n || low.includes(n))) return 'ID';
  return 'JP';
}

async function readTextBounded(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          chunks.push(value.slice(0, Math.max(0, value.byteLength - (total - maxBytes))));
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
    }
  } catch {}
  const out = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(out);
}

async function buildRealtimeFeedsPayload() {
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const futureSec = nowSec + 60 * 60 * 24 * 60;

  const [holoRes, suiLiveRes, ctftimeRes, htbRes, dhRes] = await Promise.all([
    fetch('https://schedule.hololive.tv/lives/hololive', {
      headers: { 'User-Agent': 'SuiiKawaiiEdge/2.4' },
      signal: AbortSignal.timeout(6500),
    }).catch(() => null),
    fetch(`https://www.youtube.com/channel/${LIVE_SUISEI_CHANNEL}/live`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', 'Accept-Language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(6500),
    }).catch(() => null),
    fetch(`https://ctftime.org/api/v1/events/?limit=20&start=${nowSec}&finish=${futureSec}`, {
      headers: { 'User-Agent': 'SuiiKawaiiEdge/2.4 (+https://nguendung.github.io)' },
      signal: AbortSignal.timeout(6500),
    }).catch(() => null),
    fetch('https://ctf.hackthebox.com/api/public/ctfs', {
      headers: { 'User-Agent': 'SuiiKawaiiEdge/2.4' },
      signal: AbortSignal.timeout(6500),
    }).catch(() => null),
    fetch('https://dreamhack.io/api/v1/ctf/ctfs/?limit=8&ordering=-start_date', {
      headers: { 'User-Agent': 'SuiiKawaiiEdge/2.4' },
      signal: AbortSignal.timeout(6500),
    }).catch(() => null),
  ]);

  interface LiveStreamItem {
    vid: string;
    talent?: string;
    title?: string;
    branch?: string;
    url: string;
    start: string;
    thumb: string;
    isLive: boolean;
    isMember?: boolean;
    status: 'live' | 'upcoming' | 'ended';
  }

  const suiseiStreams: LiveStreamItem[] = [];
  const hololiveStreams: LiveStreamItem[] = [];
  const seen = new Set<string>();

  if (holoRes?.ok) {
    const html = await readTextBounded(holoRes, 1_400_000);
    const blocks = html.split('class="col-6 col-sm-4 col-md-3 schedule-card"').slice(1);
    for (const block of blocks) {
      const linkMatch = block.match(/href="(https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11}))"/);
      if (!linkMatch) continue;
      const url = linkMatch[1];
      const vid = linkMatch[2];
      if (seen.has(vid)) continue;
      seen.add(vid);
      const talent =
        block.match(/event_category':'([^']+)'/)?.[1]?.trim() ||
        block.match(/class="col text-right name"[^>]*>([\s\S]*?)<\/div>/)?.[1]?.replace(/<[^>]+>/g, '').trim() ||
        'Hololive';
      const start = block.match(/data-start-time="([^"]+)"/)?.[1] || '';
      const startMs = start ? new Date(start).getTime() : nowMs;
      const isLive = /border:\s*3px\s+(?:solid\s+red|red\s+solid)/i.test(block);
      const status: 'live' | 'upcoming' | 'ended' = isLive ? 'live' : startMs > nowMs ? 'upcoming' : 'ended';
      if (/すいせい|suisei/i.test(talent)) {
        suiseiStreams.push({
          vid,
          title: '星街すいせい Stream / Live',
          url,
          start,
          thumb: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          isLive,
          status,
        });
      } else {
        hololiveStreams.push({
          vid,
          talent,
          branch: detectLiveBranch(talent),
          url,
          start,
          thumb: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
          isLive,
          status,
        });
      }
    }
  }

  if (suiLiveRes?.ok) {
    const html = await readTextBounded(suiLiveRes, 900_000);
    const vid = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})"/)?.[1];
    if (vid) {
      const title = (html.match(/<meta name="title" content="([^"]+)"/)?.[1] || 'Hoshimachi Suisei Live')
        .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
      const isLiveNow = /"isLiveNow":true/.test(html);
      const isUpcoming = /"isUpcoming":true/.test(html);
      const isFreeChat = /フリーチャット|free\s*chat/i.test(title);
      if ((isLiveNow || isUpcoming) && !(isFreeChat && !isLiveNow)) {
        const startTs = html.match(/"scheduledStartTime":"(\d+)"/)?.[1];
        const start = startTs ? new Date(Number(startTs) * 1000).toISOString() : new Date().toISOString();
        const hit = suiseiStreams.find((s) => s.vid === vid);
        if (hit) {
          hit.isLive = isLiveNow;
          hit.status = isLiveNow ? 'live' : 'upcoming';
          hit.title = title;
          hit.isMember = LIVE_MEMBER_RX.test(title);
        } else {
          suiseiStreams.unshift({
            vid,
            title,
            url: `https://www.youtube.com/watch?v=${vid}`,
            start,
            thumb: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            isLive: isLiveNow,
            isMember: LIVE_MEMBER_RX.test(title),
            status: isLiveNow ? 'live' : 'upcoming',
          });
        }
      }
    }
  }

  const ctfs: Array<Record<string, unknown>> = [];
  if (ctftimeRes?.ok) {
    try {
      const arr = JSON.parse(await readTextBounded(ctftimeRes, 250_000));
      if (Array.isArray(arr)) {
        for (const e of arr) {
          ctfs.push({
            id: `ctftime-${e.id}`,
            title: String(e.title ?? 'CTF Event'),
            url: String(e.ctftime_url || e.url || 'https://ctftime.org/event/list/upcoming'),
            start: String(e.start ?? ''),
            finish: String(e.finish ?? ''),
            format: String(e.format || 'Jeopardy'),
            weight: Number(e.weight || 0),
            source: 'CTFtime',
            status: new Date(String(e.start || 0)).getTime() <= nowMs ? 'Ongoing' : 'Upcoming',
          });
        }
      }
    } catch {}
  }

  if (htbRes?.ok) {
    try {
      const arr = JSON.parse(await readTextBounded(htbRes, 200_000));
      if (Array.isArray(arr)) {
        for (const e of arr.filter((x: Record<string, unknown>) => x.status === 'Upcoming' || x.status === 'Ongoing').slice(0, 8)) {
          ctfs.push({
            id: `htb-${e.id}`,
            title: String(e.name ?? 'HTB CTF'),
            url: `https://ctf.hackthebox.com/event/${e.id}`,
            start: String(e.starts_at ?? ''),
            finish: String(e.ends_at ?? ''),
            format: 'HTB CTF',
            weight: 0,
            source: 'HTB',
            status: e.status === 'Ongoing' ? 'Ongoing' : 'Upcoming',
          });
        }
      }
    } catch {}
  }

  if (dhRes?.ok) {
    try {
      const obj = JSON.parse(await readTextBounded(dhRes, 200_000)) as { results?: Array<Record<string, unknown>> };
      for (const e of (obj?.results || []).slice(0, 6)) {
        const st = String(e.start_date || e.created_at || '');
        const en = String(e.end_date || '');
        const stMs = st ? new Date(st).getTime() : 0;
        const enMs = en ? new Date(en).getTime() : 0;
        ctfs.push({
          id: `dreamhack-${e.id}`,
          title: String(e.title ?? 'Dreamhack CTF'),
          url: `https://dreamhack.io/ctf/${e.id}`,
          start: st,
          finish: en,
          format: 'Dreamhack CTF',
          weight: 0,
          source: 'Dreamhack',
          status: enMs && enMs < nowMs ? 'Ended' : stMs && stMs <= nowMs ? 'Ongoing' : 'Upcoming',
        });
      }
    } catch {}
  }

  const liveList = hololiveStreams.filter((s) => s.status === 'live').sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime());
  const upList = hololiveStreams.filter((s) => s.status === 'upcoming').sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
  const endList = hololiveStreams.filter((s) => s.status === 'ended').sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime());

  return {
    updatedAt: new Date().toISOString(),
    realtime: true,
    suiseiStreams,
    hololive: [...liveList, ...upList, ...endList],
    ctfs,
  };
}

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const allow = ALLOWED_ORIGINS.has(origin) ? origin : 'https://nguendung.github.io';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Key, X-Client-Id',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(req: Request, data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
      ...corsHeaders(req),
      ...extraHeaders,
    },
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

function isValidSlug(s: string): boolean {
  return /^[a-zA-Z0-9_-]{1,140}$/.test(s);
}

function isValidId(s: string): boolean {
  return /^[a-zA-Z0-9_-]{1,80}$/.test(s);
}

function isReservedOwnerName(name: string, env: Env): boolean {
  const norm = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  const ownerNorm = (env.OWNER_NAME || 'SuiiKawaii').toLowerCase().replace(/[^a-z0-9]/g, '');
  return norm === ownerNorm || norm === 'suiikawaii' || norm === 'nguyentiendung';
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160 && !/[\r\n]/.test(email);
}

function sanitizeSubject(s: string): string {
  return s.replace(/[\r\n\x00-\x1f\x7f]+/g, ' ').trim().slice(0, 180);
}

function sanitizeMediaUrl(raw: unknown): { url: string; kind: '' | 'gif' | 'image' } {
  const s = String(raw ?? '').trim();
  if (!s) return { url: '', kind: '' };
  if (s.startsWith('/assets/') && !s.includes('..') && !/[\s"'<>\\]/.test(s) && s.length < 300) {
    return { url: s, kind: /\.gif$/i.test(s) ? 'gif' : 'image' };
  }
  if (/^https:\/\/[^\s"'<>]+$/i.test(s) && s.length < 600) {
    return { url: s, kind: /\.gif(\?|$)/i.test(s) ? 'gif' : 'image' };
  }
  if (/^data:image\/(webp|jpeg|jpg|png|gif);base64,[A-Za-z0-9+/=]+$/i.test(s) && s.length <= 260000) {
    return { url: s, kind: s.startsWith('data:image/gif') ? 'gif' : 'image' };
  }
  return { url: '', kind: '' };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function readStreamCapped(body: ReadableStream<Uint8Array> | null, maxBytes: number): Promise<string> {
  if (!body) return '';
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new HttpError(413, 'Payload too large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(merged);
}

async function readJsonLimited(req: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const lenHeader = Number(req.headers.get('Content-Length') || '0');
  if (Number.isFinite(lenHeader) && lenHeader > maxBytes) {
    throw new HttpError(413, 'Payload too large');
  }
  const raw = await readStreamCapped(req.body, maxBytes);
  try {
    const parsed = JSON.parse(raw || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new HttpError(400, 'Invalid JSON body');
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, 'Malformed JSON body');
  }
}

async function readUpstreamTextCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const take = Math.min(value.byteLength, maxBytes - total);
      if (take <= 0) {
        await reader.cancel();
        break;
      }
      chunks.push(take === value.byteLength ? value : value.subarray(0, take));
      total += take;
      if (total >= maxBytes) {
        await reader.cancel();
        break;
      }
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(merged);
}

async function hashIpBucket(req: Request, bucket: string): Promise<string> {
  const ip = req.headers.get('CF-Connecting-IP') || req.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() || 'unknown';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${bucket}:${ip}`));
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${bucket}:${hex}`;
}

async function enforceRateLimit(
  env: Env,
  req: Request,
  ctx: ExecutionContext,
  bucket: string,
  maxRequests: number,
  windowSec: number
): Promise<Response | null> {
  try {
    const key = await hashIpBucket(req, bucket);
    const now = Math.floor(Date.now() / 1000);
    const row = await env.DB.prepare('SELECT count, reset_at FROM rate_limits WHERE bucket_key = ?')
      .bind(key)
      .first<{ count: number; reset_at: number }>();

    if (!row || row.reset_at <= now) {
      await env.DB.prepare(
        'INSERT INTO rate_limits (bucket_key, count, reset_at) VALUES (?, 1, ?) ON CONFLICT(bucket_key) DO UPDATE SET count = 1, reset_at = excluded.reset_at'
      )
        .bind(key, now + windowSec)
        .run();
      if (Math.random() < 0.05) {
        ctx.waitUntil(env.DB.prepare('DELETE FROM rate_limits WHERE reset_at <= ?').bind(now).run().catch(() => {}));
      }
      return null;
    }

    if (row.count >= maxRequests) {
      const retryAfter = Math.max(1, row.reset_at - now);
      return json(req, { error: 'Too many requests — please wait a moment.' }, 429, {
        'Retry-After': String(retryAfter),
      });
    }

    await env.DB.prepare('UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ?').bind(key).run();
    return null;
  } catch (err) {
    console.warn('Rate limit skipped (run schema.sql migration):', err);
    return null;
  }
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
        subject: sanitizeSubject(subject),
        html,
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    console.error('Resend email failed:', err);
  }
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...SECURITY_HEADERS, ...corsHeaders(req) } });
    }

    // Strict browser Origin enforcement on state-changing requests (blocks cross-site CSRF writes)
    if (req.method === 'POST' || req.method === 'DELETE') {
      const origin = req.headers.get('Origin') || '';
      if (origin && !ALLOWED_ORIGINS.has(origin)) {
        return json(req, { error: 'Forbidden origin' }, 403);
      }
    }

    const url = new URL(req.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    try {
      // 1. Health check
      if (req.method === 'GET' && pathname === '/api/health') {
        return json(req, { ok: true, service: 'suiikawaii-community-api' });
      }

      // 1a. GET /api/admin/verify (Rate-limited server-side Author key check)
      if (req.method === 'GET' && pathname === '/api/admin/verify') {
        if (!env.ADMIN_SECRET) {
          return json(req, { error: 'ADMIN_SECRET is not configured on the Worker yet.' }, 503);
        }
        if (!isAdminRequest(req, env)) {
          const limited = await enforceRateLimit(env, req, ctx, 'admin-fail', 5, 900);
          if (limited) return limited;
          return json(req, { error: 'Invalid Author key' }, 401);
        }
        return json(req, { ok: true, owner: env.OWNER_NAME || 'SuiiKawaii' });
      }

      // 1b. GET /api/gifs/search?q=... (Hardened, rate-limited & bounded Tenor GIF proxy)
      if (req.method === 'GET' && pathname === '/api/gifs/search') {
        const limited = await enforceRateLimit(env, req, ctx, 'gifs', 40, 300);
        if (limited) return limited;

        const safeQ = cleanStr(url.searchParams.get('q'), 48).replace(/[^a-zA-Z0-9\s-]/g, '').trim() || 'hoshimachi suisei';
        const slugQ = encodeURIComponent(safeQ.toLowerCase().replace(/\s+/g, '-'));
        const gifs: Array<{ url: string; label: string }> = [];
        try {
          const tenorRes = await fetch(`https://tenor.com/search/${slugQ}-gifs`, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
              'Accept-Language': 'en-US,en;q=0.9',
            },
            signal: AbortSignal.timeout(4000),
          });
          if (tenorRes.ok) {
            const html = await readUpstreamTextCapped(tenorRes, 256 * 1024);
            const seen = new Set<string>();
            for (const m of html.matchAll(/https:\/\/media\.tenor\.com\/[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+\.gif/g)) {
              const u = m[0];
              if (seen.has(u)) continue;
              seen.add(u);
              const name = u.split('/').pop()?.replace(/\.gif$/i, '').replace(/[-_]+/g, ' ').slice(0, 26) || safeQ;
              gifs.push({ url: u, label: name });
              if (gifs.length >= 24) break;
            }
          }
        } catch {}
        return json(req, { gifs }, 200, { 'Cache-Control': 'public, max-age=300' });
      }

      // 2. GET /api/posts/:slug/engagement
      const engMatch = pathname.match(/^\/api\/posts\/([^/]+)\/engagement$/);
      if (req.method === 'GET' && engMatch) {
        const slug = decodeURIComponent(engMatch[1]);
        if (!isValidSlug(slug)) return json(req, { error: 'Invalid post slug' }, 400);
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
            isMine: Boolean(clientId && c.client_id && String(c.client_id) === clientId),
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

      // 3. POST /api/posts/:slug/react (Facebook 1-reaction-per-user switch or toggle off)
      const reactMatch = pathname.match(/^\/api\/posts\/([^/]+)\/react$/);
      if (req.method === 'POST' && reactMatch) {
        const limited = await enforceRateLimit(env, req, ctx, 'react', 30, 300);
        if (limited) return limited;

        const slug = decodeURIComponent(reactMatch[1]);
        if (!isValidSlug(slug)) return json(req, { error: 'Invalid post slug' }, 400);

        const body = await readJsonLimited(req, 16 * 1024);
        const key = cleanStr(body.key, 24);
        const clientId = cleanStr(body.clientId, 64);
        const admin = isAdminRequest(req, env);
        const rawActor = cleanStr(body.actorName, 40) || 'A reader';
        const actorName = admin ? (env.OWNER_NAME || 'SuiiKawaii') : (isReservedOwnerName(rawActor, env) ? 'A reader' : rawActor);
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
          await env.DB.prepare('DELETE FROM post_reactions WHERE post_slug = ? AND client_id = ?')
            .bind(slug, clientId)
            .run();
          myReaction = null;
        } else if (existing) {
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

      // 4. POST /api/posts/:slug/comments (Rich Guest Comment / Reply with Emoji, GIF, or Image)
      const cmtMatch = pathname.match(/^\/api\/posts\/([^/]+)\/comments$/);
      if (req.method === 'POST' && cmtMatch) {
        const limited = await enforceRateLimit(env, req, ctx, 'comment', 8, 300);
        if (limited) return limited;

        const slug = decodeURIComponent(cmtMatch[1]);
        if (!isValidSlug(slug)) return json(req, { error: 'Invalid post slug' }, 400);

        const payload = await readJsonLimited(req, 320 * 1024);
        const admin = isAdminRequest(req, env);
        const authorName = admin ? env.OWNER_NAME || 'SuiiKawaii' : cleanStr(payload.authorName, 48);
        const authorEmail = cleanStr(payload.authorEmail, 160);
        const rawCid = cleanStr(payload.clientId, 64);
        const clientId = rawCid.length >= 16 && /^[a-zA-Z0-9_-]+$/.test(rawCid) ? rawCid : crypto.randomUUID();
        const postTitle = cleanStr(payload.postTitle, 140) || slug;
        const parentId = cleanStr(payload.parentId, 64) || null;
        const replyToId = cleanStr(payload.replyToId, 64) || parentId;
        let replyToName = cleanStr(payload.replyToName, 48);
        const text = cleanStr(payload.body, 2500);
        const media = sanitizeMediaUrl(payload.mediaUrl);

        if (!authorName || authorName.length < 1) {
          return json(req, { error: 'Please enter your name' }, 400);
        }
        if (!admin && isReservedOwnerName(authorName, env)) {
          return json(req, { error: 'That name is reserved for the blog author — unlock 🔑 Author or choose another name.' }, 403);
        }
        if (!text && !media.url) {
          return json(req, { error: 'Write a comment or attach a GIF/image' }, 400);
        }
        if (authorEmail && !isValidEmail(authorEmail)) {
          return json(req, { error: 'Invalid email address' }, 400);
        }
        if (parentId && !isValidId(parentId)) {
          return json(req, { error: 'Invalid parentId' }, 400);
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
          if (replyToId && replyToId !== parentId && isValidId(replyToId)) {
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

        const baseSite = (env.SITE_URL || 'https://nguendung.github.io').replace(/\/$/, '');
        const postUrl =
          slug === 'about'
            ? `${baseSite}/about/#comment-${id}`
            : `${baseSite}/posts/${encodeURIComponent(slug)}/#comment-${id}`;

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
                <a href="${escapeHtml(postUrl)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#38bdf8;color:#050b20;font-weight:700;text-decoration:none;">View &amp; Reply →</a>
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
                <a href="${escapeHtml(postUrl)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#fde047;color:#050b20;font-weight:700;text-decoration:none;">Open Thread →</a>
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
              isMine: true,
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
        const limited = await enforceRateLimit(env, req, ctx, 'like', 30, 300);
        if (limited) return limited;

        const commentId = decodeURIComponent(likeMatch[1]);
        if (!isValidId(commentId)) return json(req, { error: 'Invalid commentId' }, 400);

        const payload = await readJsonLimited(req, 16 * 1024);
        const clientId = cleanStr(payload.clientId, 64);
        const admin = isAdminRequest(req, env);
        const rawActor = cleanStr(payload.actorName, 40) || 'Someone';
        const actorName = admin ? (env.OWNER_NAME || 'SuiiKawaii') : (isReservedOwnerName(rawActor, env) ? 'Someone' : rawActor);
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

      // 6. DELETE /api/comments/:id (Admin Moderation OR Verified Self-Delete via secret client_id)
      const delMatch = pathname.match(/^\/api\/comments\/([^/]+)$/);
      if (req.method === 'DELETE' && delMatch) {
        const commentId = decodeURIComponent(delMatch[1]);
        if (!isValidId(commentId)) return json(req, { error: 'Invalid commentId' }, 400);

        const admin = isAdminRequest(req, env);
        if (!admin) {
          const headerClientId = cleanStr(req.headers.get('X-Client-Id'), 64);
          const target = await env.DB.prepare('SELECT client_id, is_admin FROM comments WHERE id = ?')
            .bind(commentId)
            .first<{ client_id: string; is_admin: number }>();
          const isOwnerSelf =
            Boolean(target && !target.is_admin && headerClientId.length >= 16) &&
            timingSafeMatch(headerClientId, String(target?.client_id || ''));
          if (!isOwnerSelf) {
            const limited = await enforceRateLimit(env, req, ctx, 'admin-fail', 5, 900);
            if (limited) return limited;
            return json(req, { error: 'Unauthorized' }, 401);
          }
        }
        // Clean up comment, its child replies, and any orphaned likes / notifications
        await env.DB.batch([
          env.DB.prepare('DELETE FROM comment_likes WHERE comment_id = ? OR comment_id IN (SELECT id FROM comments WHERE parent_id = ?)').bind(commentId, commentId),
          env.DB.prepare('DELETE FROM notifications WHERE comment_id = ? OR comment_id IN (SELECT id FROM comments WHERE parent_id = ?)').bind(commentId, commentId),
          env.DB.prepare('DELETE FROM comments WHERE id = ? OR parent_id = ?').bind(commentId, commentId),
        ]);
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

      // 8. POST /api/subscribe & POST /api/unsubscribe (Rate-limited + anti-email-bombing)
      if (req.method === 'POST' && pathname === '/api/subscribe') {
        const limited = await enforceRateLimit(env, req, ctx, 'subscribe', 5, 900);
        if (limited) return limited;

        const payload = await readJsonLimited(req, 16 * 1024);
        const email = cleanStr(payload.email, 160).toLowerCase();
        if (!isValidEmail(email)) return json(req, { error: 'Please enter a valid email address' }, 400);

        const existing = await env.DB.prepare('SELECT status FROM subscribers WHERE email = ?')
          .bind(email)
          .first<{ status: string }>();

        const nowIso = new Date().toISOString();
        const token = crypto.randomUUID();
        await env.DB.prepare(
          `INSERT INTO subscribers (email, status, token, created_at, updated_at)
           VALUES (?, 'active', ?, ?, ?)
           ON CONFLICT(email) DO UPDATE SET status = 'active', updated_at = excluded.updated_at`
        )
          .bind(email, token, nowIso, nowIso)
          .run();

        // Only send welcome email on first-time or re-activated signup (prevents inbox bombing!)
        if (existing?.status !== 'active') {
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
        }
        return json(req, { ok: true, status: 'active', email });
      }

      if (req.method === 'POST' && pathname === '/api/unsubscribe') {
        const limited = await enforceRateLimit(env, req, ctx, 'unsubscribe', 5, 900);
        if (limited) return limited;

        const payload = await readJsonLimited(req, 16 * 1024);
        const email = cleanStr(payload.email, 160).toLowerCase();
        if (!isValidEmail(email)) return json(req, { error: 'Please enter a valid email address' }, 400);

        const nowIso = new Date().toISOString();
        await env.DB.prepare("UPDATE subscribers SET status = 'unsubscribed', updated_at = ? WHERE email = ?")
          .bind(nowIso, email)
          .run();
        return json(req, { ok: true, status: 'unsubscribed', email });
      }

      // 9. Suisei Prism Tetris Global Leaderboard (GET top 10 & POST score)
      if (req.method === 'GET' && pathname === '/api/tetris/leaderboard') {
        const rows = await env.DB.prepare(
          'SELECT id, player_name, score, lines, level, created_at FROM tetris_scores ORDER BY score DESC, created_at ASC LIMIT 10'
        ).all<Record<string, unknown>>();
        const scores = (rows.results || []).map((r) => ({
          id: r.id,
          playerName: r.player_name,
          score: Number(r.score || 0),
          lines: Number(r.lines || 0),
          level: Number(r.level || 1),
          createdAt: r.created_at,
        }));
        return json(req, { scores });
      }

      if (req.method === 'POST' && pathname === '/api/tetris/score') {
        const limited = await enforceRateLimit(env, req, ctx, 'tetris', 10, 300);
        if (limited) return limited;

        const payload = await readJsonLimited(req, 8 * 1024);
        const admin = isAdminRequest(req, env);
        const rawName = cleanStr(payload.playerName, 24);
        const playerName = admin ? (env.OWNER_NAME || 'SuiiKawaii') : rawName;
        const rawCid = cleanStr(payload.clientId, 64);
        const clientId = rawCid.length >= 16 && /^[a-zA-Z0-9_-]+$/.test(rawCid) ? rawCid : crypto.randomUUID();
        const score = Math.floor(Number(payload.score || 0));
        const lines = Math.floor(Number(payload.lines || 0));
        const level = Math.floor(Number(payload.level || 1));

        if (!playerName) return json(req, { error: 'Enter your name for the leaderboard' }, 400);
        if (!admin && isReservedOwnerName(playerName, env)) {
          return json(req, { error: 'That name is reserved for the blog author' }, 403);
        }
        if (
          !Number.isFinite(score) ||
          score < 10 ||
          score > 2500000 ||
          !Number.isFinite(lines) ||
          lines < 0 ||
          lines > 2000 ||
          !Number.isFinite(level) ||
          level < 1 ||
          level > 30 ||
          score > (lines + 6) * 9000
        ) {
          return json(req, { error: 'Invalid score submission' }, 400);
        }

        const nowIso = new Date().toISOString();
        const existing = await env.DB.prepare(
          'SELECT id, score FROM tetris_scores WHERE client_id = ? ORDER BY score DESC LIMIT 1'
        )
          .bind(clientId)
          .first<{ id: string; score: number }>();

        if (existing) {
          if (score > existing.score) {
            await env.DB.prepare(
              'UPDATE tetris_scores SET player_name = ?, score = ?, lines = ?, level = ?, created_at = ? WHERE id = ?'
            )
              .bind(playerName, score, lines, level, nowIso, existing.id)
              .run();
          }
        } else {
          await env.DB.prepare(
            'INSERT INTO tetris_scores (id, player_name, client_id, score, lines, level, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
          )
            .bind(crypto.randomUUID(), playerName, clientId, score, lines, level, nowIso)
            .run();
        }

        const rows = await env.DB.prepare(
          'SELECT id, player_name, score, lines, level, created_at FROM tetris_scores ORDER BY score DESC, created_at ASC LIMIT 10'
        ).all<Record<string, unknown>>();
        const scores = (rows.results || []).map((r) => ({
          id: r.id,
          playerName: r.player_name,
          score: Number(r.score || 0),
          lines: Number(r.lines || 0),
          level: Number(r.level || 1),
          createdAt: r.created_at,
        }));
        return json(req, { ok: true, scores }, 201);
      }

      // 10. Hoshiyomi Guestbook Wall (GET / POST / DELETE — supports Text + Hand-Drawn Signature/Doodle!)
      if (req.method === 'GET' && pathname === '/api/guestbook') {
        const clientId = cleanStr(url.searchParams.get('clientId'), 64);
        const rows = await env.DB.prepare(
          'SELECT id, author_name, client_id, is_admin, message, signature_url, color, sticker, created_at FROM guestbook_notes ORDER BY created_at DESC LIMIT 48'
        ).all<Record<string, unknown>>();
        const notes = (rows.results || []).map((n) => ({
          id: String(n.id),
          authorName: String(n.author_name || 'Guest'),
          isAdmin: Boolean(n.is_admin),
          isMine: Boolean(clientId && n.client_id && String(n.client_id) === clientId),
          message: String(n.message || ''),
          signatureUrl: String(n.signature_url || ''),
          color: String(n.color || 'sapphire'),
          sticker: String(n.sticker || '☄️'),
          createdAt: String(n.created_at || ''),
        }));
        return json(req, { notes });
      }

      if (req.method === 'POST' && pathname === '/api/guestbook') {
        const limited = await enforceRateLimit(env, req, ctx, 'guestbook', 5, 900);
        if (limited) return limited;

        const payload = await readJsonLimited(req, 180 * 1024);
        const admin = isAdminRequest(req, env);
        const authorName = admin ? (env.OWNER_NAME || 'SuiiKawaii') : cleanStr(payload.authorName, 36);
        const rawCid = cleanStr(payload.clientId, 64);
        const clientId = rawCid.length >= 16 && /^[a-zA-Z0-9_-]+$/.test(rawCid) ? rawCid : crypto.randomUUID();
        const message = cleanStr(payload.message, 240);
        const signatureUrl = sanitizeSignatureDataUrl(payload.signatureUrl);
        const color = VALID_GB_COLORS.has(String(payload.color || '')) ? String(payload.color) : 'sapphire';
        const sticker = VALID_GB_STICKERS.has(String(payload.sticker || '')) ? String(payload.sticker) : '☄️';

        if (!authorName) return json(req, { error: 'Please enter your name' }, 400);
        if (!admin && isReservedOwnerName(authorName, env)) {
          return json(req, { error: 'That name is reserved for the blog author' }, 403);
        }
        if (message.length < 2 && !signatureUrl) {
          return json(req, { error: 'Write a short note or draw a signature!' }, 400);
        }

        const id = crypto.randomUUID();
        const nowIso = new Date().toISOString();
        await env.DB.prepare(
          'INSERT INTO guestbook_notes (id, author_name, client_id, is_admin, message, signature_url, color, sticker, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
          .bind(id, authorName, clientId, admin ? 1 : 0, message, signatureUrl, color, sticker, nowIso)
          .run();

        return json(
          req,
          {
            note: {
              id,
              authorName,
              isAdmin: admin,
              isMine: true,
              message,
              signatureUrl,
              color,
              sticker,
              createdAt: nowIso,
            },
          },
          201
        );
      }

      const gbDelMatch = pathname.match(/^\/api\/guestbook\/([^/]+)$/);
      if (req.method === 'DELETE' && gbDelMatch) {
        const noteId = decodeURIComponent(gbDelMatch[1]);
        if (!isValidId(noteId)) return json(req, { error: 'Invalid note ID' }, 400);

        const admin = isAdminRequest(req, env);
        if (!admin) {
          const headerClientId = cleanStr(req.headers.get('X-Client-Id'), 64);
          const target = await env.DB.prepare('SELECT client_id, is_admin FROM guestbook_notes WHERE id = ?')
            .bind(noteId)
            .first<{ client_id: string; is_admin: number }>();
          const isOwnerSelf =
            Boolean(target && !target.is_admin && headerClientId.length >= 16) &&
            timingSafeMatch(headerClientId, String(target?.client_id || ''));
          if (!isOwnerSelf) {
            const limited = await enforceRateLimit(env, req, ctx, 'admin-fail', 5, 900);
            if (limited) return limited;
            return json(req, { error: 'Unauthorized' }, 401);
          }
        }
        await env.DB.prepare('DELETE FROM guestbook_notes WHERE id = ?').bind(noteId).run();
        return json(req, { ok: true });
      }

      // 11. Zero-Knowledge Cloud Progress Sync (POST /api/sync/create | /push | /pull)
      if (req.method === 'POST' && pathname === '/api/sync/create') {
        const limited = await enforceRateLimit(env, req, ctx, 'sync-create', 5, 900);
        if (limited) return limited;

        const payload = await readJsonLimited(req, 128 * 1024);
        const solved = sanitizeSolvedList(payload.solved);
        const badges = sanitizeBadgesMap(payload.badges);
        const bookmarks = sanitizeSolvedList(payload.bookmarks);
        const code = generateSyncCode();
        const codeHash = await hashSyncCode(normalizeSyncCode(code));
        const nowIso = new Date().toISOString();

        await env.DB.prepare(
          'INSERT INTO progress_sync (code_hash, solved_json, badges_json, bookmarks_json, updated_at) VALUES (?, ?, ?, ?, ?)'
        )
          .bind(codeHash, JSON.stringify(solved), JSON.stringify(badges), JSON.stringify(bookmarks), nowIso)
          .run();

        return json(
          req,
          { code, solvedCount: solved.length, badgeCount: Object.keys(badges).length, bookmarkCount: bookmarks.length, updatedAt: nowIso },
          201
        );
      }

      if (req.method === 'POST' && pathname === '/api/sync/push') {
        const limited = await enforceRateLimit(env, req, ctx, 'sync-push', 20, 900);
        if (limited) return limited;

        const payload = await readJsonLimited(req, 128 * 1024);
        const norm = normalizeSyncCode(payload.code);
        if (!norm) return json(req, { error: 'Invalid Sync Code format' }, 400);
        const codeHash = await hashSyncCode(norm);
        const row = await env.DB.prepare('SELECT code_hash FROM progress_sync WHERE code_hash = ?')
          .bind(codeHash)
          .first<{ code_hash: string }>();
        if (!row) return json(req, { error: 'Sync Code not found — create one first' }, 404);

        const solved = sanitizeSolvedList(payload.solved);
        const badges = sanitizeBadgesMap(payload.badges);
        const bookmarks = sanitizeSolvedList(payload.bookmarks);
        const nowIso = new Date().toISOString();
        await env.DB.prepare(
          'UPDATE progress_sync SET solved_json = ?, badges_json = ?, bookmarks_json = ?, updated_at = ? WHERE code_hash = ?'
        )
          .bind(JSON.stringify(solved), JSON.stringify(badges), JSON.stringify(bookmarks), nowIso, codeHash)
          .run();

        return json(req, { ok: true, solvedCount: solved.length, badgeCount: Object.keys(badges).length, bookmarkCount: bookmarks.length, updatedAt: nowIso });
      }

      if (req.method === 'POST' && pathname === '/api/sync/pull') {
        const limited = await enforceRateLimit(env, req, ctx, 'sync-pull', 15, 900);
        if (limited) return limited;

        const payload = await readJsonLimited(req, 8 * 1024);
        const norm = normalizeSyncCode(payload.code);
        if (!norm) return json(req, { error: 'Invalid Sync Code format' }, 400);
        const codeHash = await hashSyncCode(norm);
        const row = await env.DB.prepare(
          'SELECT solved_json, badges_json, bookmarks_json, updated_at FROM progress_sync WHERE code_hash = ?'
        )
          .bind(codeHash)
          .first<{ solved_json: string; badges_json: string; bookmarks_json: string; updated_at: string }>();
        if (!row) return json(req, { error: 'Sync Code not found' }, 404);

        let solved: string[] = [];
        let badges: Record<string, string> = {};
        let bookmarks: string[] = [];
        try { solved = JSON.parse(row.solved_json || '[]'); } catch {}
        try { badges = JSON.parse(row.badges_json || '{}'); } catch {}
        try { bookmarks = JSON.parse(row.bookmarks_json || '[]'); } catch {}
        return json(req, { solved, badges, bookmarks, updatedAt: row.updated_at });
      }

      // 12. Edge-Cached Real-Time Live Feeds Proxy (GET /api/live-feeds — 2m Cloudflare Edge Cache!)
      if (req.method === 'GET' && pathname === '/api/live-feeds') {
        const forceFresh = url.searchParams.get('fresh') === '1';
        const cache = caches.default;
        const cacheKey = new Request('https://suiikawaii-edge-cache.internal/api/live-feeds/v1', { method: 'GET' });
        if (!forceFresh) {
          const hit = await cache.match(cacheKey);
          if (hit) {
            const body = await hit.text();
            return new Response(body, {
              status: 200,
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'public, max-age=60',
                'X-Edge-Cache': 'HIT',
                ...SECURITY_HEADERS,
                ...corsHeaders(req),
              },
            });
          }
        }

        const payload = await buildRealtimeFeedsPayload();
        const serialized = JSON.stringify(payload);
        ctx.waitUntil(
          cache.put(
            cacheKey,
            new Response(serialized, {
              status: 200,
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'public, max-age=120',
              },
            })
          )
        );
        return new Response(serialized, {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, max-age=60',
            'X-Edge-Cache': 'MISS',
            ...SECURITY_HEADERS,
            ...corsHeaders(req),
          },
        });
      }

      return json(req, { error: 'Not found' }, 404);
    } catch (err) {
      if (err instanceof HttpError) {
        return json(req, { error: err.message }, err.status);
      }
      console.error('Community API error:', err);
      return json(req, { error: 'Internal server error' }, 500);
    }
  },
};
