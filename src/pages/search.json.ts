import type { APIRoute } from 'astro';
import { getPublishedPosts, formatDate } from '../lib/posts';

export const GET: APIRoute = async () => {
  const posts = await getPublishedPosts();
  const payload = posts.map((p) => ({
    title: p.data.title,
    description: p.data.description,
    url: `/posts/${p.data.slug}/`,
    date: formatDate(p.data.pubDate),
    category: p.data.category,
    series: p.data.series ?? '',
    difficulty: p.data.difficulty,
    tags: p.data.tags,
    readingTime: p.data.readingTime,
  }));

  return new Response(JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
