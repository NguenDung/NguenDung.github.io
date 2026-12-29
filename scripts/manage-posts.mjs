#!/usr/bin/env node
/**
 * Quick Post & Draft Manager
 * Usage:
 *   npm run posts                 -> summary of published & drafts
 *   npm run posts -- drafts       -> list all draft posts
 *   npm run posts -- publish slug -> remove draft: true and publish post
 */
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.join('src', 'content', 'posts');
const [cmd, target] = process.argv.slice(2);

const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.md')).sort();
const posts = files.map((file) => {
  const full = path.join(DIR, file);
  const text = fs.readFileSync(full, 'utf8');
  const title = text.match(/^title:\s*"(.*)"$/m)?.[1] || file;
  const slug = text.match(/^slug:\s*"(.*)"$/m)?.[1] || file;
  const category = text.match(/^category:\s*"(.*)"$/m)?.[1] || 'Other';
  const draft = /^draft:\s*true$/m.test(text);
  return { file, full, title, slug, category, draft };
});

if (cmd === 'drafts') {
  const drafts = posts.filter((p) => p.draft);
  console.log(`\n📝 Drafts (${drafts.length}):\n`);
  for (const d of drafts) console.log(`  - ${d.slug}  (${d.file})`);
  console.log(`\nPublish one with: npm run posts -- publish <slug>\n`);
} else if (cmd === 'publish' && target) {
  const found = posts.find((p) => p.slug === target || p.file.includes(target));
  if (!found) {
    console.error(`❌ Post not found: ${target}`);
    process.exit(1);
  }
  const updated = fs.readFileSync(found.full, 'utf8').replace(/^draft:\s*true\r?\n/m, '');
  fs.writeFileSync(found.full, updated, 'utf8');
  console.log(`✅ Published: ${found.title} (/posts/${found.slug}/)`);
} else {
  const pub = posts.filter((p) => !p.draft);
  const drafts = posts.filter((p) => p.draft);
  const byCat = {};
  for (const p of pub) byCat[p.category] = (byCat[p.category] || 0) + 1;
  console.log(`\n☄️  SuiiKawaii Blog Content Status`);
  console.log(`   Published : ${pub.length}`);
  console.log(`   Drafts    : ${drafts.length}`);
  console.log(`   By category:`, byCat);
  console.log(`\nCommands:`);
  console.log(`   npm run new-post              Create a new CTF write-up / playbook`);
  console.log(`   npm run posts -- drafts       List all ${drafts.length} saved drafts`);
  console.log(`   npm run posts -- publish <s>  Publish a draft by slug\n`);
}
