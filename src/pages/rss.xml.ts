import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { SITE } from '../data/site';
import { getPublishedPosts } from '../lib/posts';

export async function GET(context: APIContext) {
  const posts = (await getPublishedPosts()).filter((p) => !p.data.pinned);
  return rss({
    title: `${SITE.title} — Cybersecurity & CTF Write-ups`,
    description: SITE.tagline,
    site: context.site ?? SITE.url,
    items: posts.slice(0, 40).map((post) => ({
      title: post.data.title,
      pubDate: post.data.pubDate,
      description: post.data.description,
      link: `/posts/${post.data.slug}/`,
    })),
  });
}
