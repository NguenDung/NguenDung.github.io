import { getCollection, type CollectionEntry } from 'astro:content';
import { SERIES_MAP } from '../data/site';

export type PostEntry = CollectionEntry<'posts'>;

export async function getPublishedPosts(): Promise<PostEntry[]> {
  const posts = await getCollection('posts', ({ data }) => !data.draft);
  return posts.sort((a, b) => {
    if (a.data.pinned !== b.data.pinned) return a.data.pinned ? -1 : 1;
    const diff = b.data.pubDate.getTime() - a.data.pubDate.getTime();
    if (diff !== 0) return diff;
    return (b.data.seriesOrder ?? 0) - (a.data.seriesOrder ?? 0);
  });
}

export function getYearStats(posts: PostEntry[]) {
  const counts = new Map<string, number>();
  for (const p of posts) {
    if (p.data.pinned) continue;
    const y = String(p.data.pubDate.getFullYear());
    counts.set(y, (counts.get(y) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([year, count]) => ({ year, count }))
    .sort((a, b) => b.year.localeCompare(a.year));
}

export function getSeriesPosts(posts: PostEntry[], seriesId: string): PostEntry[] {
  return posts
    .filter((p) => p.data.series === seriesId)
    .sort((a, b) => {
      // Full index first (-1), then ascending levels 0, 1, 2...
      const ao = a.data.seriesOrder ?? 999;
      const bo = b.data.seriesOrder ?? 999;
      return ao - bo;
    });
}

export function getSeriesStats(posts: PostEntry[]) {
  return Object.values(SERIES_MAP)
    .sort((a, b) => a.order - b.order)
    .map((meta) => {
      const items = getSeriesPosts(posts, meta.id);
      const levelPosts = items.filter((p) => !p.data.isSeriesIndex);
      const levelCount = levelPosts.length;
      const firstPost = levelPosts[0] ?? items[0];
      return {
        ...meta,
        totalCount: items.length,
        levelCount,
        levelSlugs: levelPosts.map((p) => p.data.slug),
        firstSlug: firstPost?.data.slug,
      };
    })
    .filter((s) => s.totalCount > 0);
}

export function getTagStats(posts: PostEntry[]) {
  const counts = new Map<string, number>();
  for (const post of posts) {
    for (const tag of post.data.tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getCategoryColor(category: string): string {
  const map: Record<string, string> = {
    Playbooks: '#38bdf8',
    Web: '#a78bfa',
    Pwn: '#f472b6',
    'Reverse Engineering': '#818cf8',
    Crypto: '#fbbf24',
    Forensics: '#34d399',
    Linux: '#22d3ee',
  };
  return map[category] ?? '#38bdf8';
}
