import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { SITE } from '../data/site';
import { getPublishedPosts } from '../lib/posts';

export async function GET(context: APIContext) {
  const posts = (await getPublishedPosts()).filter((p) => !p.data.pinned);
  const siteUrl = (context.site?.toString() ?? SITE.url).replace(/\/$/, '');
  return rss({
    title: `${SITE.title} — Cybersecurity & CTF Write-ups`,
    description: SITE.tagline,
    site: context.site ?? SITE.url,
    xmlns: { atom: 'http://www.w3.org/2005/Atom' },
    customData: `<language>en-us</language><atom:link href="${siteUrl}/feed.xml" rel="self" type="application/rss+xml" />`,
    items: posts.slice(0, 40).map((post) => ({
      title: post.data.title,
      pubDate: post.data.pubDate,
      description: post.data.description,
      categories: [post.data.category, ...(post.data.tags || []).slice(0, 4)],
      link: `/posts/${post.data.slug}/`,
    })),
  });
}
