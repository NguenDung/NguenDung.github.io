#!/usr/bin/env node
/**
 * SuiiKawaii Post Quality & Integrity Linter (`npm run audit-posts`)
 * Checks post count, unique slugs, valid tags, valid local images,
 * boilerplate leaks, minimum word count, and code block depth.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const POSTS_DIR = path.join(ROOT, 'src', 'content', 'posts');
const PUBLIC_DIR = path.join(ROOT, 'public');
const SITE_TS = path.join(ROOT, 'src', 'data', 'site.ts');

const OTW_SERIES = new Set([
  'bandit', 'natas', 'krypton', 'leviathan', 'behemoth',
  'narnia', 'utumno', 'maze', 'formulaone', 'manpage',
]);

const BOILERPLATE_PATTERNS = [
  'Security regressions in **',
  'fetch_user_document',
  'Map the trust boundary:',
  'Use the clean reference snippet below to verify',
];

function loadKnownTags() {
  const src = fs.readFileSync(SITE_TS, 'utf8');
  const m = src.match(/export const TAG_LABELS[\s\S]*?=\s*\{([\s\S]*?)\};/);
  const set = new Set();
  if (m) {
    for (const hit of m[1].matchAll(/['"]([a-z0-9-]+)['"]\s*:/g)) set.add(hit[1]);
    for (const hit of m[1].matchAll(/^\s*([a-z0-9-]+)\s*:/gm)) set.add(hit[1]);
  }
  return set;
}

function parseFrontmatter(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!m) return { fm: '', body: raw };
  return { fm: m[1], body: m[2] };
}

function getField(fm, key) {
  const m = fm.match(new RegExp(`^${key}:\\s*['"]?([^'"\\r\\n]+)['"]?`, 'm'));
  return m ? m[1].trim() : '';
}

function getTags(fm) {
  const m = fm.match(/^tags:\s*\[([^\]]*)\]/m);
  if (!m) return [];
  return m[1]
    .split(',')
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
}

const knownTags = loadKnownTags();
const files = fs.readdirSync(POSTS_DIR).filter((f) => f.endsWith('.md')).sort();

const slugs = new Set();
const dupSlugs = [];
const unknownTags = new Set();
const brokenImages = [];
const boilerplateFiles = [];
const shallowFiles = [];
const byYear = {};
const byCategory = {};
const bySeries = {};

let totalWords = 0;
let nonOtwWords = 0;
let nonOtwCount = 0;

for (const f of files) {
  const raw = fs.readFileSync(path.join(POSTS_DIR, f), 'utf8');
  const { fm, body } = parseFrontmatter(raw);
  const slug = getField(fm, 'slug');
  const pubDate = getField(fm, 'pubDate');
  const category = getField(fm, 'category');
  const series = getField(fm, 'series');
  const isIndex = /isSeriesIndex:\s*true/.test(fm);
  const pinned = /pinned:\s*true/.test(fm);
  const tags = getTags(fm);

  if (slugs.has(slug)) dupSlugs.push(slug);
  slugs.add(slug);

  const yr = pubDate.slice(0, 4) || 'unknown';
  byYear[yr] = (byYear[yr] || 0) + 1;
  byCategory[category || 'unknown'] = (byCategory[category || 'unknown'] || 0) + 1;
  if (series) bySeries[series] = (bySeries[series] || 0) + 1;

  for (const t of tags) {
    if (knownTags.size && !knownTags.has(t)) unknownTags.add(`${t} (${f})`);
  }

  const bodyNoFences = body.replace(/```[\s\S]*?```/g, '');
  for (const imgMatch of bodyNoFences.matchAll(/!\[[^\]]*\]\((\/assets\/[^)\s]+)\)/g)) {
    const rel = imgMatch[1].replace(/^\/+/, '');
    if (!fs.existsSync(path.join(PUBLIC_DIR, rel))) {
      brokenImages.push(`${f} -> ${imgMatch[1]}`);
    }
  }

  const words = body.trim().split(/\s+/).filter(Boolean).length;
  const codeBlocks = Math.floor((body.match(/^```/gm) || []).length / 2);
  totalWords += words;

  const hasBoiler = BOILERPLATE_PATTERNS.some((p) => body.includes(p));
  if (hasBoiler) boilerplateFiles.push(f);

  if (!pinned && !isIndex && !OTW_SERIES.has(series)) {
    nonOtwWords += words;
    nonOtwCount++;
    if (words < 450 || codeBlocks < 3) {
      shallowFiles.push({ file: f, series: series || category, words, codeBlocks });
    }
  }
}

const summary = {
  totalPosts: files.length,
  uniqueSlugs: slugs.size,
  duplicateSlugs: dupSlugs.length,
  avgWordsAll: Math.round(totalWords / Math.max(1, files.length)),
  avgWordsModern: Math.round(nonOtwWords / Math.max(1, nonOtwCount)),
  byYear,
  byCategory,
  seriesCount: Object.keys(bySeries).length,
  unknownTagsCount: unknownTags.size,
  brokenImagesCount: brokenImages.length,
  boilerplateCount: boilerplateFiles.length,
  shallowModernCount: shallowFiles.length,
};

console.log(JSON.stringify(summary, null, 2));
if (unknownTags.size) console.log('Unknown tags sample:', [...unknownTags].slice(0, 10));
if (brokenImages.length) console.log('Broken images sample:', brokenImages.slice(0, 10));
if (boilerplateFiles.length) console.log('Boilerplate sample:', boilerplateFiles.slice(0, 10));
if (shallowFiles.length) console.log('Shallow modern sample:', shallowFiles.slice(0, 15));

const hardFail = dupSlugs.length > 0 || brokenImages.length > 0 || unknownTags.size > 0;
if (hardFail) process.exit(1);
