#!/usr/bin/env node
/**
 * Auto OG-Image Card Generator (1200x630 Retina PNG)
 * Runs right after `astro build` to generate bespoke Suisei Prism social preview cards
 * into `dist/og/` for all 1,000 posts + 7 landing pages without bloating Git history.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import sharp from 'sharp';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const OG_DIR = path.join(DIST, 'og');
const OG_POSTS_DIR = path.join(OG_DIR, 'posts');
const SEARCH_JSON = path.join(DIST, 'search.json');
const CHIBI_PATH = path.join(ROOT, 'public', 'assets', 'images', 'shimeji', 'cheer.png');

const CATEGORY_THEMES = {
  Web:                   { a: '#a78bfa', b: '#38bdf8', bg2: '#14153d', label: 'WEB & APPSEC' },
  Linux:                 { a: '#22d3ee', b: '#3b82f6', bg2: '#0b223d', label: 'LINUX & CLOUD' },
  Pwn:                   { a: '#f472b6', b: '#a78bfa', bg2: '#271036', label: 'BINARY / PWN' },
  Forensics:             { a: '#34d399', b: '#38bdf8', bg2: '#092434', label: 'FORENSICS / DFIR' },
  Crypto:                { a: '#fbbf24', b: '#f97316', bg2: '#241a2e', label: 'CRYPTOGRAPHY' },
  'Reverse Engineering': { a: '#818cf8', b: '#38bdf8', bg2: '#141740', label: 'REVERSE ENGINEERING' },
  Playbooks:             { a: '#38bdf8', b: '#fde047', bg2: '#0d1f44', label: 'SECURITY PLAYBOOK' },
  Shrine:                { a: '#fde047', b: '#38bdf8', bg2: '#121c46', label: 'HOSHIYOMI SHRINE' },
  Stats:                 { a: '#38bdf8', b: '#f472b6', bg2: '#101840', label: 'SKILL TELEMETRY' },
};

const DIFF_COLORS = {
  Beginner:     '#34d399',
  Intermediate: '#fde047',
  Advanced:     '#f472b6',
};

function stripEmoji(s) {
  return String(s ?? '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function escXml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapLines(text, maxChars = 34, maxLines = 3) {
  const clean = stripEmoji(text);
  const words = clean.split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';

  for (const w of words) {
    if (!cur) {
      cur = w.length > maxChars ? w.slice(0, maxChars - 1) + '…' : w;
    } else if (cur.length + 1 + w.length <= maxChars) {
      cur += ' ' + w;
    } else {
      lines.push(cur);
      if (lines.length === maxLines) {
        const last = lines[maxLines - 1];
        lines[maxLines - 1] = last.length >= maxChars ? last.slice(0, maxChars - 1) + '…' : last + '…';
        return lines;
      }
      cur = w.length > maxChars ? w.slice(0, maxChars - 1) + '…' : w;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines.length ? lines : ['SuiiKawaii Security Archive'];
}

function buildOgSvg({ title, subtitle, category, series, difficulty, date, readingTime, tags }) {
  const th = CATEGORY_THEMES[category] || CATEGORY_THEMES.Playbooks;
  const diffColor = DIFF_COLORS[difficulty] || '#38bdf8';
  const lines = wrapLines(title, 31, 3);
  const titleFontSize = lines.length >= 3 ? 44 : 50;
  const lineStep = lines.length >= 3 ? 56 : 64;
  const titleStartY = lines.length >= 3 ? 210 : 226;

  const titleSvg = lines
    .map(
      (ln, idx) =>
        `<text x="68" y="${titleStartY + idx * lineStep}" fill="#ffffff" font-family="DejaVu Sans, Segoe UI, Arial, sans-serif" font-size="${titleFontSize}" font-weight="700">${escXml(ln)}</text>`
    )
    .join('');

  const subClean = stripEmoji(subtitle || '').slice(0, 88);
  const subY = titleStartY + lines.length * lineStep + 18;

  const cleanTags = (tags || [])
    .slice(0, 4)
    .map((t) => `#${stripEmoji(t)}`)
    .filter((t) => t.length > 1);

  let tagX = 68;
  const tagY = 472;
  const tagPills = cleanTags
    .map((t) => {
      const w = Math.min(185, Math.max(76, t.length * 10.5 + 26));
      const el = `<g><rect x="${tagX}" y="${tagY}" width="${w}" height="34" rx="17" fill="rgba(15, 29, 68, 0.88)" stroke="${th.a}" stroke-opacity="0.45" stroke-width="1.3"/><text x="${tagX + 14}" y="${tagY + 22}" fill="#bae6fd" font-family="DejaVu Sans Mono, Consolas, monospace" font-size="15" font-weight="600">${escXml(t)}</text></g>`;
      tagX += w + 10;
      return el;
    })
    .join('');

  const catText = th.label;
  const catW = Math.max(150, catText.length * 11 + 34);
  const diffText = stripEmoji(difficulty || 'Intermediate').toUpperCase();
  const diffW = Math.max(118, diffText.length * 10.5 + 30);
  const seriesText = series ? stripEmoji(series).toUpperCase() : '';
  const seriesW = seriesText ? Math.max(110, seriesText.length * 10.5 + 28) : 0;

  const metaLine = [
    date ? stripEmoji(date) : '',
    readingTime ? `${readingTime} min read` : '',
    'nguendung.github.io',
  ]
    .filter(Boolean)
    .join('  ·  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#050b20"/>
      <stop offset="55%" stop-color="${th.bg2}"/>
      <stop offset="100%" stop-color="#040819"/>
    </linearGradient>
    <radialGradient id="g1" cx="0.18" cy="0.18" r="0.52">
      <stop offset="0%" stop-color="${th.a}" stop-opacity="0.30"/>
      <stop offset="100%" stop-color="${th.a}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="g2" cx="0.86" cy="0.52" r="0.36">
      <stop offset="0%" stop-color="${th.b}" stop-opacity="0.30"/>
      <stop offset="100%" stop-color="${th.b}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${th.a}"/>
      <stop offset="55%" stop-color="${th.b}"/>
      <stop offset="100%" stop-color="#fde047"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#g1)"/>
  <rect width="1200" height="630" fill="url(#g2)"/>

  <!-- Subtle Starlight Field -->
  <g fill="#e0f2fe" opacity="0.55">
    <circle cx="115" cy="74" r="1.8"/><circle cx="340" cy="58" r="1.3"/><circle cx="620" cy="84" r="2.0"/>
    <circle cx="885" cy="90" r="1.6"/><circle cx="1090" cy="112" r="2.2"/><circle cx="930" cy="495" r="1.7"/>
    <circle cx="1125" cy="445" r="1.5"/><circle cx="790" cy="530" r="1.4"/><circle cx="480" cy="560" r="1.6"/>
  </g>
  <g fill="#fde047" opacity="0.85">
    <path d="M980 96 L985 110 L999 115 L985 120 L980 134 L975 120 L961 115 L975 110 Z"/>
    <path d="M1110 218 L1113 226 L1121 229 L1113 232 L1110 240 L1107 232 L1099 229 L1107 226 Z"/>
    <path d="M845 412 L848 420 L856 423 L848 426 L845 434 L842 426 L834 423 L842 420 Z"/>
  </g>

  <!-- Outer Prism Frame -->
  <rect x="26" y="26" width="1148" height="578" rx="26" fill="none" stroke="${th.a}" stroke-opacity="0.45" stroke-width="2"/>
  <rect x="68" y="26" width="260" height="5" rx="2.5" fill="url(#bar)"/>

  <!-- Right Halo Orbit Ring for Chibi Mascot -->
  <circle cx="1012" cy="306" r="126" fill="rgba(7, 16, 40, 0.52)" stroke="${th.a}" stroke-opacity="0.45" stroke-width="2" stroke-dasharray="8 8"/>
  <circle cx="1012" cy="306" r="98" fill="none" stroke="#fde047" stroke-opacity="0.35" stroke-width="1.5"/>

  <!-- Top Brand Kicker -->
  <text x="68" y="84" fill="#fde047" font-family="DejaVu Sans Mono, Consolas, monospace" font-size="18" font-weight="700" letter-spacing="1.6">SUIIKAWAII  ·  STILL STILL STELLAR</text>

  <!-- Category / Difficulty / Series Pills -->
  <rect x="68" y="108" width="${catW}" height="36" rx="18" fill="${th.a}" fill-opacity="0.22" stroke="${th.a}" stroke-width="1.5"/>
  <text x="86" y="132" fill="#ffffff" font-family="DejaVu Sans Mono, Consolas, monospace" font-size="15" font-weight="700">${escXml(catText)}</text>

  <rect x="${68 + catW + 12}" y="108" width="${diffW}" height="36" rx="18" fill="rgba(8, 17, 42, 0.85)" stroke="${diffColor}" stroke-width="1.5"/>
  <text x="${68 + catW + 28}" y="132" fill="${diffColor}" font-family="DejaVu Sans Mono, Consolas, monospace" font-size="15" font-weight="700">${escXml(diffText)}</text>

  ${seriesText ? `<rect x="${68 + catW + diffW + 24}" y="108" width="${seriesW}" height="36" rx="18" fill="rgba(56, 189, 248, 0.16)" stroke="#38bdf8" stroke-opacity="0.6" stroke-width="1.3"/><text x="${68 + catW + diffW + 39}" y="132" fill="#7dd3fc" font-family="DejaVu Sans Mono, Consolas, monospace" font-size="15" font-weight="700">${escXml(seriesText)}</text>` : ''}

  <!-- Wrapped Post Title -->
  ${titleSvg}

  <!-- Subtitle -->
  ${subClean ? `<text x="68" y="${Math.min(442, subY)}" fill="#94a3b8" font-family="DejaVu Sans, Segoe UI, Arial, sans-serif" font-size="20" font-weight="400">${escXml(subClean)}</text>` : ''}

  <!-- Tags Row -->
  ${tagPills}

  <!-- Footer Line & Meta -->
  <line x1="68" y1="532" x2="1132" y2="532" stroke="rgba(148, 197, 255, 0.22)" stroke-width="1.2"/>
  <text x="68" y="568" fill="#cbd5e1" font-family="DejaVu Sans Mono, Consolas, monospace" font-size="16" font-weight="600">${escXml(metaLine)}</text>
  <text x="1132" y="568" text-anchor="end" fill="${th.a}" font-family="DejaVu Sans Mono, Consolas, monospace" font-size="16" font-weight="700">CTF &amp; SECURITY ARCHIVE</text>
</svg>`;
}

async function runPool(items, concurrency, worker) {
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const i = idx++;
      await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, next));
}

async function main() {
  const t0 = Date.now();
  await fs.mkdir(OG_POSTS_DIR, { recursive: true });

  const postsRaw = await fs.readFile(SEARCH_JSON, 'utf8');
  const posts = JSON.parse(postsRaw);
  const playbooksCount = posts.filter((p) => p.category === 'Playbooks').length;

  // Pre-resize local chibi mascot once in memory for fast compositing across all 1,007 cards!
  let chibiComposite = null;
  try {
    const chibiBuf = await sharp(CHIBI_PATH)
      .resize({ height: 224, fit: 'inside' })
      .png()
      .toBuffer();
    const meta = await sharp(chibiBuf).metadata();
    chibiComposite = {
      input: chibiBuf,
      left: Math.round(1012 - (meta.width || 150) / 2),
      top: Math.round(306 - (meta.height || 224) / 2),
    };
  } catch {
    chibiComposite = null;
  }

  const landingJobs = [
    {
      out: path.join(OG_DIR, 'home.png'),
      data: {
        title: 'SuiiKawaii — Security Archive & Hoshiyomi Hub',
        subtitle: `${posts.length} CTF Write-ups, Security Playbooks, Live Hololive Schedule & Suisei Shrine`,
        category: 'Playbooks',
        difficulty: 'Intermediate',
        series: '24 TRACKS',
        date: '2023–2026',
        tags: ['ctf', 'security', 'playbooks', 'suisei'],
      },
    },
    {
      out: path.join(OG_DIR, 'playbooks.png'),
      data: {
        title: 'Playbooks & 1-Click Security Cheatsheet Hub',
        subtitle: `${playbooksCount} Field Manuals across AI Security, Web/API, Cloud/K8s, Binary/RE, DFIR & Crypto`,
        category: 'Playbooks',
        difficulty: 'Intermediate',
        series: 'FIELD MANUAL',
        date: `${playbooksCount} GUIDES`,
        tags: ['ai-security', 'kubernetes', 'dfir', 'cheatsheets'],
      },
    },
    {
      out: path.join(OG_DIR, 'oshi.png'),
      data: {
        title: 'Hoshiyomi Shrine & Suisei-pedia Archive',
        subtitle: '4-Tab Encyclopedia, Full Album Vault, TETR.IO Tetris, 3D Omikuji & Paint Guestbook',
        category: 'Shrine',
        difficulty: 'Beginner',
        series: 'GEN 0',
        date: '2018.03.22',
        tags: ['hoshimachi-suisei', 'hoshiyomi', 'budokan', 'tetris'],
      },
    },
    {
      out: path.join(OG_DIR, 'stats.png'),
      data: {
        title: 'Cybersec Telemetry, Skill Radar & Profile Card',
        subtitle: '2023–2026 Contribution Heatmap, Live 6-Domain Mastery Radar & PNG Card Studio',
        category: 'Stats',
        difficulty: 'Intermediate',
        series: `${posts.length} POSTS`,
        date: 'LIVE D1 SYNC',
        tags: ['heatmap', 'radar', 'ctf-stats', 'profile-card'],
      },
    },
    {
      out: path.join(OG_DIR, 'series.png'),
      data: {
        title: '24 CTF Series Tracks & Guided Learning Roadmaps',
        subtitle: 'picoCTF, TryHackMe, HTB, PortSwigger, Root-Me, pwnable, Dreamhack, Cloud & AI CTF',
        category: 'Web',
        difficulty: 'Intermediate',
        series: '24 SERIES',
        date: '4 ROADMAPS',
        tags: ['picoctf', 'hackthebox', 'tryhackme', 'rootme'],
      },
    },
    {
      out: path.join(OG_DIR, 'tags.png'),
      data: {
        title: 'Standardized Security & CTF Tag Directory',
        subtitle: `Browse ${posts.length} deep technical write-ups and playbooks by vulnerability class & tooling`,
        category: 'Linux',
        difficulty: 'Beginner',
        series: 'TAXONOMY',
        date: `${posts.length} POSTS`,
        tags: ['web', 'pwn', 'crypto', 'forensics'],
      },
    },
    {
      out: path.join(OG_DIR, 'about.png'),
      data: {
        title: 'About SuiiKawaii — Security Engineer & CTF Player',
        subtitle: 'TryHackMe @LiliaKawaii · Hack The Box · GitHub @NguenDung · Hoshimachi Suisei Oshi',
        category: 'Reverse Engineering',
        difficulty: 'Intermediate',
        series: 'PORTFOLIO',
        date: 'NGUENDUNG',
        tags: ['tryhackme', 'hackthebox', 'github', 'cybersec'],
      },
    },
  ];

  const postJobs = posts.map((p) => {
    const m = String(p.url || '').match(/^\/posts\/([^/]+)\/?$/);
    const slug = m ? m[1] : 'post';
    return {
      out: path.join(OG_POSTS_DIR, `${slug}.png`),
      data: {
        title: p.title,
        subtitle: p.description,
        category: p.category,
        series: p.series,
        difficulty: p.difficulty,
        date: p.date,
        readingTime: p.readingTime,
        tags: p.tags,
      },
    };
  });

  const allJobs = [...landingJobs, ...postJobs];
  const concurrency = Math.max(4, Math.min(12, os.cpus().length));

  await runPool(allJobs, concurrency, async (job) => {
    const svgBuf = Buffer.from(buildOgSvg(job.data));
    let pipeline = sharp(svgBuf);
    if (chibiComposite) {
      pipeline = pipeline.composite([chibiComposite]);
    }
    await pipeline.png({ compressionLevel: 6, adaptiveFiltering: false }).toFile(job.out);
  });

  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(`[generate-og] Generated ${allJobs.length} PNG OG cards (${landingJobs.length} landing + ${postJobs.length} posts) in ${elapsed}s`);
}

main().catch((err) => {
  console.error('[generate-og] Failed:', err);
  process.exit(1);
});
