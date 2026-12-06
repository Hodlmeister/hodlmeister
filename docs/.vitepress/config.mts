import { defineConfig } from 'vitepress';

const REPO = 'https://github.com/Hodlmeister/hodlmeister';
const SITE = 'https://hodlmeister.github.io/hodlmeister/';

// LEDGER_FORMAT.md, PROMPTS.md and DEPLOY.md keep their names, because the README, AGENTS.md and the AI
// prompts point to them and GitHub shows them as they are. On the site they get readable URLs.
const RENAMED: Record<string, string> = {
  'LEDGER_FORMAT.md': 'ledger-format.md',
  'PROMPTS.md': 'import-with-ai.md',
  'DEPLOY.md': 'deploy.md',
};

/** GitHub's heading anchors (`coins.json` -> `#coinsjson`), so the same links work on GitHub and on the site. */
function githubSlug(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

export default defineConfig({
  title: 'Hodlmeister',
  description: 'Self-hosted Bitcoin and altcoin portfolio dashboard from your own trade ledger. Runs on your PC or NAS; your data never leaves your machine.',
  lang: 'en-US',
  base: '/hodlmeister/',
  cleanUrls: true,
  lastUpdated: true,
  rewrites: RENAMED,
  // http://localhost:5173 etc. in the guides are meant for the reader's own machine
  ignoreDeadLinks: 'localhostLinks',
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/hodlmeister/favicon.svg' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:title', content: 'Hodlmeister: your Bitcoin portfolio, on your own machine' }],
    ['meta', { property: 'og:description', content: 'Self-hosted dashboard for Bitcoin and altcoins, computed from your own trade ledger. No account, no cloud, no tracking.' }],
    ['meta', { property: 'og:url', content: SITE }],
    // Also the repository's social preview on GitHub (Settings → Social preview). Shows the example data only.
    ['meta', { property: 'og:image', content: `${SITE}social-preview.png` }],
    ['meta', { property: 'og:image:width', content: '1280' }],
    ['meta', { property: 'og:image:height', content: '640' }],
    ['meta', { property: 'og:image:alt', content: 'Hodlmeister: your Bitcoin portfolio, on your own machine' }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
  ],
  markdown: {
    anchor: { slugify: githubSlug },
    config(md) {
      // Links between the renamed files (`[PROMPTS.md](PROMPTS.md)`) follow them to their new names.
      md.core.ruler.push('hodlmeister-renamed-links', (state) => {
        for (const token of state.tokens) {
          for (const t of token.children ?? []) {
            if (t.type !== 'link_open') continue;
            const href = t.attrGet('href') ?? '';
            const m = /^(?:\.\/)?([A-Z_]+\.md)(#.*)?$/.exec(href);
            if (m && RENAMED[m[1]]) t.attrSet('href', `./${RENAMED[m[1]]}${m[2] ?? ''}`);
          }
        }
      });
    },
  },
  themeConfig: {
    logo: '/favicon.svg',
    nav: [
      { text: 'Guide', link: '/introduction', activeMatch: '^/(introduction|how-it-works|quick-start|your-data|ledger-format|import-with-ai|faq)' },
      { text: 'Docker & NAS', link: '/deploy' },
      { text: 'Live demo', link: `${SITE}demo/`, target: '_self' },
    ],
    sidebar: [
      {
        text: 'Introduction',
        items: [
          { text: 'What is Hodlmeister?', link: '/introduction' },
          { text: 'How it works', link: '/how-it-works' },
        ],
      },
      {
        text: 'Setup',
        items: [
          { text: 'Quick start', link: '/quick-start' },
          { text: 'Your data', link: '/your-data' },
          { text: 'Ledger format', link: '/ledger-format' },
          { text: 'Import with AI', link: '/import-with-ai' },
          { text: 'Docker & NAS', link: '/deploy' },
        ],
      },
      {
        text: 'Help',
        items: [{ text: 'FAQ', link: '/faq' }],
      },
    ],
    socialLinks: [{ icon: 'github', link: REPO }],
    editLink: { pattern: `${REPO}/edit/main/docs/:path`, text: 'Edit this page on GitHub' },
    search: { provider: 'local' },
    outline: { level: [2, 3] },
    footer: {
      message: 'MIT licensed. Not financial or tax advice.',
      copyright: 'Hodlmeister contributors',
    },
  },
});
