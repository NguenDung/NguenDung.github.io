#!/usr/bin/env node
/**
 * Quick SuiiKawaii post generator!
 * Usage:
 *   npm run new-post -- "picoCTF 2025 — My Challenge" --cat Web --series picoctf --diff Intermediate
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const title = args.find((a) => !a.startsWith('--'));
if (!title) {
  console.log('Usage: npm run new-post -- "Post Title" [--cat Web] [--series picoctf] [--diff Beginner]');
  process.exit(1);
}

const getFlag = (name, fallback = '') => {
  const idx = args.indexOf(`--${name}`);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

const today = new Date().toISOString().slice(0, 10);
const slug = title
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '');
const category = getFlag('cat', 'Web');
const series = getFlag('series', '');
const difficulty = getFlag('diff', 'Beginner');
const gifIdx = (Math.floor(Math.random() * 9) % 9) + 1;

const fm = [
  '---',
  `title: ${JSON.stringify(title)}`,
  `description: ${JSON.stringify(`Step-by-step walkthrough for ${title}.`)}`,
  `pubDate: "${today}"`,
  `slug: "${slug}"`,
  `category: "${category}"`,
  ...(series ? [`series: "${series}"`] : []),
  `difficulty: "${difficulty}"`,
  `tags: [${[series || 'ctf', category.toLowerCase().replace(/\s+/g, '-')].map((t) => JSON.stringify(t)).join(', ')}]`,
  'comments: true',
  'readingTime: 3',
  '---',
  '',
  `# ${title}`,
  '',
  `Halloo **SuiiKawaii** dessu!! Today we're tackling **${title}**!`,
  '',
  `![Suisei](/assets/images/picoctf/suisei-${gifIdx}.gif)`,
  '',
  '## Task',
  '',
  'Describe the challenge prompt and artifacts here.',
  '',
  '---',
  '',
  '## A little bit of Theory',
  '',
  '- Key concept 1',
  '- Key concept 2',
  '',
  '---',
  '',
  '## Solution',
  '',
  '```bash',
  '# Commands / script here',
  '```',
  '',
  '---',
  '',
  '## Troubleshooting & Defense',
  '',
  '- Common pitfall or remediation tip.',
  '',
  '---',
  '',
  '## Thanks for reading!',
  '',
  'Until next time — **Otsumachi!!** 💖☄️✨',
  '',
  '![Cinema](/assets/images/advice/cinema.gif)',
  '',
].join('\n');

const outPath = path.join('src', 'content', 'posts', `${today}-${slug}.md`);
if (fs.existsSync(outPath)) {
  console.error(`File already exists: ${outPath}`);
  process.exit(1);
}
fs.writeFileSync(outPath, fm, 'utf8');
console.log(`Created new post template: ${outPath}`);
