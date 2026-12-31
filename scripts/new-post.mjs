#!/usr/bin/env node
/**
 * SuiiKawaii Interactive Post & Playbook Generator (`npm run new-post`)
 *
 * Interactive Wizard (zero args):
 *   npm run new-post
 *
 * Quick Flag Mode:
 *   npm run new-post -- "picoCTF 2026 — My Challenge" --cat Web --series picoctf --diff Intermediate --tags jwt,sqli [--playbook] [--draft] [--dry-run]
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const POSTS_DIR = path.join('src', 'content', 'posts');

const CATEGORIES = [
  'Web',
  'Pwn',
  'Crypto',
  'Reverse Engineering',
  'Forensics',
  'Linux',
  'Playbooks',
];

const DIFFICULTIES = ['Beginner', 'Intermediate', 'Advanced'];

const SERIES_LIST = [
  'picoctf',
  'cryptohack',
  'tryhackme',
  'hackthebox',
  'portswigger',
  'pwncollege',
  'blueteam',
  'ctf-labs',
  'rootme',
  'pwnable',
  'dreamhack',
  'crackmes',
  'cloudctf',
  'airedteam',
  'bandit',
  'natas',
  'leviathan',
  'krypton',
  'narnia',
  'behemoth',
  'utumno',
  'maze',
  'formulaone',
];

const INTRO_GIFS = [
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
  '/assets/images/ai/ai.gif',
  '/assets/images/aboutme/hecker.gif',
];

const OUTRO_GIF = '/assets/images/advice/cinema.gif';

const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(`--${name}`);
const getFlag = (name, fallback = '') => {
  const idx = args.indexOf(`--${name}`);
  return idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith('--') ? args[idx + 1] : fallback;
};

if (hasFlag('help') || hasFlag('h')) {
  console.log(`
☄️  SuiiKawaii Quick Post Generator

  Interactive mode:
    npm run new-post

  Fast flag mode:
    npm run new-post -- "Post Title" [options]

  Options:
    --cat <Category>      ${CATEGORIES.join(' | ')}
    --series <SeriesId>   ${SERIES_LIST.join(', ')}
    --diff <Difficulty>   ${DIFFICULTIES.join(' | ')}
    --tags <a,b,c>        Comma-separated tags (auto-suggested if omitted)
    --desc "<summary>"    Short description
    --playbook            Use Playbook template instead of CTF Write-up
    --draft               Mark as draft: true (publish later via npm run posts)
    --dry-run             Preview generated Markdown without writing file
`);
  process.exit(0);
}

function slugify(str) {
  return String(str || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 78);
}

function scanExistingPosts() {
  const slugs = new Set();
  const maxOrderBySeries = new Map();
  if (!fs.existsSync(POSTS_DIR)) return { slugs, maxOrderBySeries };

  for (const file of fs.readdirSync(POSTS_DIR)) {
    if (!file.endsWith('.md')) continue;
    const raw = fs.readFileSync(path.join(POSTS_DIR, file), 'utf8').slice(0, 1200);
    const s = raw.match(/^slug:\s*["']?([^"'\r\n]+)["']?/m)?.[1]?.trim();
    if (s) slugs.add(s);
    const ser = raw.match(/^series:\s*["']?([^"'\r\n]+)["']?/m)?.[1]?.trim();
    const ord = Number(raw.match(/^seriesOrder:\s*(\d+)/m)?.[1] || 0);
    if (ser && ord > (maxOrderBySeries.get(ser) || 0)) {
      maxOrderBySeries.set(ser, ord);
    }
  }
  return { slugs, maxOrderBySeries };
}

function matchCaseInsensitive(val, list, fallback) {
  if (!val) return fallback;
  const hit = list.find((x) => x.toLowerCase() === val.trim().toLowerCase());
  return hit || fallback;
}

function buildDefaultTags(category, series, isPlaybook) {
  const set = new Set();
  if (series) set.add(series);
  if (isPlaybook) set.add('playbook');
  else if (!series) set.add('ctf');
  const catTag = category.toLowerCase().replace(/\s+/g, '-');
  if (catTag !== 'playbooks') set.add(catTag);
  else set.add('security');
  return [...set];
}

function buildMarkdown({
  title,
  description,
  today,
  slug,
  category,
  series,
  seriesOrder,
  difficulty,
  tags,
  isPlaybook,
  isDraft,
  introGif,
}) {
  const fmLines = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `description: ${JSON.stringify(description)}`,
    `pubDate: "${today}"`,
    `slug: "${slug}"`,
    `category: "${category}"`,
    ...(series ? [`series: "${series}"`] : []),
    ...(series && seriesOrder ? [`seriesOrder: ${seriesOrder}`] : []),
    `difficulty: "${difficulty}"`,
    `tags: [${tags.map((t) => JSON.stringify(t)).join(', ')}]`,
    ...(isDraft ? ['draft: true'] : []),
    'comments: true',
    `readingTime: ${isPlaybook ? 6 : 4}`,
    '---',
    '',
  ];

  if (isPlaybook) {
    return [
      ...fmLines,
      `Halloo **SuiiKawaii** dessu!! Today’s playbook covers **${title}**.`,
      '',
      `![Suisei](${introGif})`,
      '',
      '## 1. Threat Model & Core Concept',
      '',
      '- What problem or attack surface this playbook addresses.',
      '- Trust boundaries, assumptions, and real-world impact.',
      '',
      '---',
      '',
      '## 2. Practical Reference & Verification',
      '',
      '```bash',
      '# Verification / auditing commands here',
      '```',
      '',
      '---',
      '',
      '## 3. Hardening & Detection Checklist',
      '',
      '- [ ] Eliminate root cause at the architecture boundary.',
      '- [ ] Add automated regression check or SIEM / Sigma alert.',
      '- [ ] Document recovery and rollback procedure.',
      '',
      '---',
      '',
      '## Thanks for reading!',
      '',
      'Until next time — **Otsumachi!!** 💖☄️✨',
      '',
      `![Otsumachi](${OUTRO_GIF})`,
      '',
    ].join('\n');
  }

  return [
    ...fmLines,
    `Halloo **SuiiKawaii** dessu!! Today we’re solving **${title}**!`,
    '',
    `![Suisei](${introGif})`,
    '',
    '## Challenge Overview',
    '',
    'Describe the target prompt, artifacts, and initial recon observations here.',
    '',
    '---',
    '',
    '## Vulnerability Analysis & Theory',
    '',
    '- Root cause & key insight 1',
    '- Edge case / protection bypass note 2',
    '',
    '---',
    '',
    '## Exploit / Solution',
    '',
    '```python',
    '#!/usr/bin/env python3',
    '# Exploit / solver script here',
    '```',
    '',
    '---',
    '',
    '## Defense & Takeaways',
    '',
    '- How to patch this bug cleanly in production.',
    '',
    '---',
    '',
    '## Thanks for reading!',
    '',
    'Until next time — **Otsumachi!!** 💖☄️✨',
    '',
    `![Otsumachi](${OUTRO_GIF})`,
    '',
  ].join('\n');
}

async function main() {
  const { slugs, maxOrderBySeries } = scanExistingPosts();
  const positionalTitle = args.find((a) => !a.startsWith('--'));
  const dryRun = hasFlag('dry-run');

  let title = positionalTitle || '';
  let isPlaybook = hasFlag('playbook');
  let category = getFlag('cat', '');
  let series = getFlag('series', '');
  let difficulty = getFlag('diff', '');
  let description = getFlag('desc', '');
  let rawTags = getFlag('tags', '');
  let isDraft = hasFlag('draft');
  let introGif = INTRO_GIFS[Math.floor(Math.random() * 9)];

  if (!title) {
    const rl = readline.createInterface({ input, output });
    console.log('\n☄️  SuiiKawaii Quick Post Studio — Interactive Generator\n');
    try {
      while (!title) {
        title = (await rl.question('📝 Post title: ')).trim();
      }

      const tplAns = (await rl.question('📂 Template [1=CTF Write-up, 2=Playbook] (default 1): ')).trim();
      isPlaybook = tplAns === '2' || tplAns.toLowerCase().startsWith('p');

      const defCat = isPlaybook ? 'Playbooks' : 'Web';
      const catAns = (
        await rl.question(`🏷️  Category (${CATEGORIES.join(' / ')}) [default ${defCat}]: `)
      ).trim();
      category = matchCaseInsensitive(catAns, CATEGORIES, defCat);

      if (!isPlaybook) {
        const serAns = (
          await rl.question(`📚 Series (${SERIES_LIST.slice(0, 8).join(', ')}, … or blank): `)
        ).trim();
        series = serAns ? matchCaseInsensitive(serAns, SERIES_LIST, serAns.toLowerCase()) : '';
      }

      const diffAns = (
        await rl.question(`🎯 Difficulty (${DIFFICULTIES.join(' / ')}) [default Intermediate]: `)
      ).trim();
      difficulty = matchCaseInsensitive(diffAns, DIFFICULTIES, 'Intermediate');

      const defTags = buildDefaultTags(category, series, isPlaybook);
      const tagsAns = (
        await rl.question(`🔖 Extra tags (comma-separated) [default: ${defTags.join(', ')}]: `)
      ).trim();
      rawTags = tagsAns || defTags.join(',');

      const descAns = (await rl.question('💬 Short description (Enter for auto): ')).trim();
      description = descAns;

      const gifAns = (
        await rl.question('✨ Intro GIF [1-9=Suisei, 10=SuiHi, 11=AI, 12=Hecker] (Enter=random): ')
      ).trim();
      const gifNum = Number(gifAns);
      if (gifNum >= 1 && gifNum <= INTRO_GIFS.length) introGif = INTRO_GIFS[gifNum - 1];
      else if (isPlaybook && category === 'Playbooks') introGif = '/assets/images/ai/ai.gif';

      const draftAns = (await rl.question('📌 Save as draft first? [y/N]: ')).trim().toLowerCase();
      isDraft = draftAns === 'y' || draftAns === 'yes';
    } finally {
      rl.close();
    }
  } else {
    category = matchCaseInsensitive(category, CATEGORIES, isPlaybook ? 'Playbooks' : 'Web');
    difficulty = matchCaseInsensitive(difficulty, DIFFICULTIES, 'Intermediate');
    if (series) series = matchCaseInsensitive(series, SERIES_LIST, series.toLowerCase());
    if (isPlaybook && category === 'Playbooks') introGif = '/assets/images/ai/ai.gif';
  }

  const today = new Date().toISOString().slice(0, 10);
  const slug = slugify(title);
  if (!slug) {
    console.error('❌ Could not build a valid slug from title.');
    process.exit(1);
  }
  if (slugs.has(slug)) {
    console.error(`❌ A post with slug "${slug}" already exists in ${POSTS_DIR}!`);
    process.exit(1);
  }

  const tags = [
    ...new Set(
      (rawTags ? rawTags.split(',') : buildDefaultTags(category, series, isPlaybook))
        .map((t) => slugify(t))
        .filter(Boolean)
    ),
  ];

  const seriesOrder = series ? (maxOrderBySeries.get(series) || 0) + 1 : 0;
  if (!description) {
    description = isPlaybook
      ? `Practical security engineering playbook and defensive guide for ${title}.`
      : `Step-by-step CTF write-up, root-cause analysis, and defense notes for ${title}.`;
  }

  const md = buildMarkdown({
    title,
    description,
    today,
    slug,
    category,
    series,
    seriesOrder,
    difficulty,
    tags,
    isPlaybook,
    isDraft,
    introGif,
  });

  const outPath = path.join(POSTS_DIR, `${today}-${slug}.md`);

  if (dryRun) {
    console.log(`\n🧪 [DRY RUN] Would create: ${outPath}\n`);
    console.log(md);
    return;
  }

  if (fs.existsSync(outPath)) {
    console.error(`❌ File already exists: ${outPath}`);
    process.exit(1);
  }

  fs.writeFileSync(outPath, md, 'utf8');
  console.log(`\n✅ Created: ${outPath}`);
  console.log(`   URL      : /posts/${slug}/`);
  if (series) console.log(`   Series   : ${series} (#${seriesOrder})`);
  console.log(`   Tags     : ${tags.map((t) => '#' + t).join(' ')}`);
  console.log(`   Next     : Edit the file, then run "npm run dev" or "npm run build"!\n`);
}

main().catch((err) => {
  console.error('❌ new-post failed:', err?.message || err);
  process.exit(1);
});
