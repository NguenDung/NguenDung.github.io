import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    slug: z.string(),
    category: z.enum([
      'Playbooks',
      'Web',
      'Pwn',
      'Reverse Engineering',
      'Crypto',
      'Forensics',
      'Linux',
    ]),
    series: z.string().optional(),
    seriesOrder: z.number().optional(),
    isSeriesIndex: z.boolean().default(false),
    difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Beginner'),
    tags: z.array(z.string()).default([]),
    featured: z.boolean().default(false),
    pinned: z.boolean().default(false),
    draft: z.boolean().default(false),
    officialUrl: z.string().optional(),
    comments: z.boolean().default(true),
    readingTime: z.number().default(3),
  }),
});

const pages = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/pages' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    comments: z.boolean().default(true),
  }),
});

export const collections = { posts, pages };
