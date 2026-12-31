import type { APIRoute } from 'astro';
import { getPublishedPosts, getSeriesStats, getTagStats } from '../lib/posts';
import { TAG_LABELS } from '../data/site';

export const GET: APIRoute = async () => {
  const posts = await getPublishedPosts();
  const series = getSeriesStats(posts).map((s) => ({
    id: s.id,
    name: s.name,
    platform: s.platform,
    category: s.category,
    difficulty: s.difficulty,
    count: s.levelCount,
    url: `/series/${s.id}/`,
  }));
  const tags = getTagStats(posts).map(({ tag, count }) => ({
    slug: tag,
    label: TAG_LABELS[tag] ?? tag,
    count,
    url: `/tag/${tag}/`,
  }));

  return new Response(JSON.stringify({ series, tags }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
