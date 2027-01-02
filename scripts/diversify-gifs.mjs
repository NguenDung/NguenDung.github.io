import fs from 'node:fs';
import path from 'node:path';

const POSTS_DIR = 'src/content/posts';

const INTRO_POOL = [
  '/assets/images/picoctf/suisei-1.gif',
  '/assets/images/picoctf/suisei-2.gif',
  '/assets/images/picoctf/suisei-3.gif',
  '/assets/images/picoctf/suisei-4.gif',
  '/assets/images/picoctf/suisei-5.gif',
  '/assets/images/picoctf/suisei-6.gif',
  '/assets/images/picoctf/suisei-7.gif',
  '/assets/images/picoctf/suisei-8.gif',
  '/assets/images/picoctf/suisei-9.gif',
  '/assets/images/advice/suihi.gif',
  '/assets/images/bandit/suipad.gif',
  '/assets/images/natas/suipad.gif',
  '/assets/images/maze/suipad.gif',
  '/assets/images/formulaone/suipad.gif',
  '/assets/images/manpage/suipad.gif',
  '/assets/images/wsl/hi.gif',
  '/assets/images/homelab/Suiw.gif',
  '/assets/images/markdown/suii.gif',
  '/assets/images/aboutme/suisei.gif',
];

const OUTRO_POOL = [
  '/assets/images/advice/cinema.gif',
  '/assets/wah.gif',
  '/assets/wink.gif',
  '/assets/ringo.gif',
  '/assets/images/suisei/chibi.gif',
  '/assets/images/linux/suimaid.gif',
  '/assets/images/krypton/sui.gif',
  '/assets/images/leviathan/sui.gif',
  '/assets/images/narnia/sui.gif',
  '/assets/images/behemoth/sui.gif',
  '/assets/images/utumno/sui.gif',
  '/assets/images/crypto/sui.gif',
  '/assets/images/binary/sui.gif',
  '/assets/images/protections/sui.gif',
  '/assets/images/automation/sui.gif',
  '/assets/images/re/sui.gif',
  '/assets/images/ai/ai.gif',
  '/assets/images/aboutme/imin.gif',
];

// Verify every single pool GIF exists on disk before modifying any post
for (const g of [...INTRO_POOL, ...OUTRO_POOL]) {
  const disk = path.join('public', g.replace(/^\//, ''));
  if (!fs.existsSync(disk)) throw new Error(`Missing GIF asset on disk: ${disk}`);
}

const posts = fs.readdirSync(POSTS_DIR)
  .filter((f) => f.endsWith('.md'))
  .map((file) => {
    const fp = path.join(POSTS_DIR, file);
    const raw = fs.readFileSync(fp, 'utf8').replace(/\r\n/g, '\n');
    const m = raw.match(/^---\n([\s\S]*?)\n---/);
    const fm = m ? m[1] : '';
    const get = (k) => ((fm.match(new RegExp(`^${k}:\\s*(.+)$`, 'm')) || [])[1] || '').replace(/^['"]|['"]$/g, '').trim();
    return {
      file,
      fp,
      raw,
      pubDate: get('pubDate'),
      series: get('series'),
      seriesOrder: Number(get('seriesOrder') || 999),
      pinned: /pinned:\s*true/.test(fm),
    };
  })
  // Sort newest-first (exact Home feed order!)
  .sort((a, b) => b.pubDate.localeCompare(a.pubDate) || a.file.localeCompare(b.file));

const usage = new Map();
const recentIntro = [];
const recentOutro = [];
const seriesLastIntro = new Map();
const seriesLastOutro = new Map();

function pickFrom(pool, recentList, seriesKey, seriesMap, avoidGif = '') {
  const lastInSeries = seriesKey ? seriesMap.get(seriesKey) : null;
  const candidates = pool.filter((g) => g !== avoidGif && !recentList.includes(g) && g !== lastInSeries);
  const effective = candidates.length ? candidates : pool.filter((g) => g !== avoidGif && g !== lastInSeries);
  effective.sort((a, b) => (usage.get(a) || 0) - (usage.get(b) || 0));
  const chosen = effective[0];
  usage.set(chosen, (usage.get(chosen) || 0) + 1);
  recentList.push(chosen);
  if (recentList.length > 8) recentList.shift();
  if (seriesKey) seriesMap.set(seriesKey, chosen);
  return chosen;
}

const GIF_IMG_RE = /(!\[[^\]]*\]\()([^)]+\.gif)(\))/gi;
let modified = 0;

for (const post of posts) {
  if (post.pinned) continue;
  const matches = [...post.raw.matchAll(GIF_IMG_RE)];
  if (!matches.length) continue;

  let newRaw = post.raw;
  if (matches.length === 1) {
    // Only 1 GIF in post (e.g. OTW posts with closing Otsumachi GIF) -> pick from OUTRO_POOL
    const outro = pickFrom(OUTRO_POOL, recentOutro, post.series, seriesLastOutro);
    newRaw = newRaw.replace(GIF_IMG_RE, (_, pre, _old, suf) => `${pre}${outro}${suf}`);
  } else {
    // 2+ GIFs: first = INTRO_POOL, last = OUTRO_POOL, any middle GIFs = distinct from both
    const intro = pickFrom(INTRO_POOL, recentIntro, post.series, seriesLastIntro);
    const outro = pickFrom(OUTRO_POOL, recentOutro, post.series, seriesLastOutro, intro);
    let idx = 0;
    const lastIdx = matches.length - 1;
    newRaw = newRaw.replace(GIF_IMG_RE, (_, pre, oldUrl, suf) => {
      const cur = idx++;
      if (cur === 0) return `${pre}${intro}${suf}`;
      if (cur === lastIdx) return `${pre}${outro}${suf}`;
      return `${pre}${oldUrl}${suf}`;
    });
  }

  if (newRaw !== post.raw) {
    fs.writeFileSync(post.fp, newRaw, 'utf8');
    modified++;
  }
}

const dist = [...usage.entries()].sort((a, b) => b[1] - a[1]);
const maxUse = dist[0]?.[1] || 0;
const minUse = dist[dist.length - 1]?.[1] || 0;
console.log(`Diversified GIFs across ${modified} posts using ${dist.length} distinct local GIFs (min=${minUse}, max=${maxUse})`);
dist.slice(0, 10).forEach(([k, v]) => console.log(`  ${String(v).padStart(3)}x  ${k}`));
console.log('  ...');
dist.slice(-5).forEach(([k, v]) => console.log(`  ${String(v).padStart(3)}x  ${k}`));
