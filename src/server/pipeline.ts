// The mechanical half of the news, run on a server: fetch the built-in feeds, cluster and rank
// them, fill in photos and summaries from the articles' own pages, and gather the social feed.
// It's the same code the game runs in the browser (src/shared), so the hosted demo's
// paper is the one you'd get locally. Used by the Netlify scheduled function and the local server.

import { DOMParser } from 'linkedom';
import { UA, fetchWithTimeout, parseMeta, readCapped } from './api.js';
import { cleanText, parseFeed, presetSources, rank, useXmlParser } from '../shared/feeds.js';
import { directHttp } from '../shared/http.js';
import { defaultSocial, loadSocial } from '../shared/social.js';
import type { Article, Edition, SocialFeed } from '../shared/types.js';

// on a server, linkedom reads the feeds' XML
useXmlParser((text) => new DOMParser().parseFromString(text, 'text/xml'));

async function getText(url: string, ms = 9000) {
  const r = await fetchWithTimeout(url, { headers: { 'user-agent': UA, accept: 'application/rss+xml, application/atom+xml, application/json, text/xml, */*' } }, ms);
  if (!r.ok) throw new Error(`${r.status}`);
  return r.text();
}

/** Photos and summaries for the stories missing them, from each article's og: tags. */
async function enrich(articles: Article[], deadline: number) {
  const queue = articles.filter((a) => !a.image || !a.summary || a.summary.length < 60);
  let i = 0;
  const worker = async () => {
    while (i < queue.length && Date.now() < deadline) {
      const a = queue[i++];
      try {
        const r = await fetchWithTimeout(a.url, { headers: { 'user-agent': UA, accept: 'text/html,*/*' } }, 6000);
        if (!r.ok) continue;
        const html = (await readCapped(r, 600_000)).toString('utf8');
        const m = parseMeta(html, r.url || a.url);
        if (!a.image && m.image) a.image = m.image;
        if ((!a.summary || a.summary.length < 60) && m.description) a.summary = cleanText(m.description);
      } catch { /* leave it as it is */ }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}

/** Today's paper from a preset's sources, ranked; stops filling in photos at `budgetMs`. */
export async function buildEdition({ preset = 'us', count = 24, budgetMs = 22_000 } = {}): Promise<Edition> {
  const started = Date.now();
  const sources = presetSources(preset);
  const errors: string[] = [];
  const lists = await Promise.all(sources.map(async (s) => {
    try { return parseFeed(await getText(s.url), s); } catch (e) { errors.push(`${s.name}: ${(e as Error).message}`); return []; }
  }));
  const items = lists.flat();
  if (!items.length) throw new Error(`no stories (${errors.join('; ')})`);
  const articles = await rank(items, { count });
  await enrich(articles, started + budgetMs);
  return { preset, fetchedAt: Date.now(), articles, sources: sources.filter((s) => !s.signal).map((s) => s.name), errors };
}

/** The default social feed (Bluesky Discover, Mastodon trends), adult and graphic posts filtered out. */
export async function buildSocial(): Promise<SocialFeed> {
  return loadSocial(defaultSocial(), directHttp);
}

/** Every image the current edition and feed show: the only ones the demo's image endpoint serves. */
export function imageAllowlist(edition: Edition | null | undefined, social: SocialFeed | null | undefined) {
  const out = new Set<string>();
  for (const a of edition?.articles || []) if (a.image) out.add(a.image);
  for (const p of social?.posts || []) { if (p.image) out.add(p.image); if (p.author?.avatar) out.add(p.author.avatar); }
  return out;
}
