import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import rehypeSlug from 'rehype-slug';

export default defineConfig({
  site: 'https://nguendung.github.io',
  base: '/',
  trailingSlash: 'ignore',
  integrations: [sitemap()],
  markdown: {
    rehypePlugins: [rehypeSlug],
    shikiConfig: {
      theme: 'tokyo-night',
      langAlias: {
        gdb: 'shellsession',
      },
      wrap: false,
    },
  },
  redirects: {
    '/posts/linux-privilege-escalation-Leviathan/': '/posts/linux-privilege-escalation-leviathan/',
    '/posts/linux-priv-esc-end-to-end/': '/posts/linux-privilege-escalation-leviathan/',
    '/posts/reverse-engineering-playbook/': '/posts/otw-reverse-engineering-playbook-utumno-maze/',
    '/posts/otw-re-utumno-maze/': '/posts/otw-reverse-engineering-playbook-utumno-maze/',
    '/posts/binary-exploitation-fundamentals/': '/posts/otw-binary-exploitation-playbook-narnia-behemoth/',
    '/posts/otw-binary-exploitation-narnia-behemoth/': '/posts/otw-binary-exploitation-playbook-narnia-behemoth/',
    '/posts/otw-protections-bypass/': '/posts/otw-protections-and-bypass-101/',
    '/posts/protection-mitigations-otw/': '/posts/otw-protections-and-bypass-101/',
    '/posts/wargame-service-clients-automation/': '/posts/otw-service-clients-automation-formulaone-maze/',
    '/posts/otw-formulaone-maze-clients/': '/posts/otw-service-clients-automation-formulaone-maze/',
    '/posts/overthewire/bandit-overview/': '/series/bandit/',
    '/posts/overthewire/krypton-overview/': '/series/krypton/',
  },
});
