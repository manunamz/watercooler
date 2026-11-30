// Today's paper, fetched in the page: every source through the local proxy when it's there (straight
// to the feed when it isn't), parsed and ranked by the shared code (src/shared/feeds.ts), with photos
// and summaries filled in from the articles' own pages. The demo site reads its prebuilt edition.

import { cleanText, parseFeed, rank, useHtmlDecoder, useXmlParser } from '../../../shared/feeds';
import type { Article, Edition, NewsSettings } from '../../../shared/types';
import { DEMO, demoData } from '../../demo';
import { api, hasApi, proxied } from '../../net';

// in the page, the browser reads feeds' XML and decodes their HTML entities
useXmlParser((text) => new DOMParser().parseFromString(text, 'text/xml'));
const decoder = document.createElement('textarea');
useHtmlDecoder((html) => { decoder.innerHTML = html; return decoder.value; });

async function fetchText(url: string) {
  if (await hasApi()) {
    const r = await fetch(api(`/api/feed?url=${encodeURIComponent(url)}`));
    if (!r.ok) throw new Error(`${r.status}`);
    return r.text();
  }
  const r = await fetch(url); // works for CORS-friendly feeds (HN Algolia, some RSS)
  if (!r.ok) throw new Error(`${r.status}`);
  return r.text();
}

async function enrich(articles: Article[], onProgress?: () => void) {
  if (!(await hasApi())) return;
  const queue = articles.filter((a) => !a.image || !a.summary || a.summary.length < 60);
  let i = 0;
  const worker = async () => {
    while (i < queue.length) {
      const a = queue[i++];
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 10_000);
        const r = await fetch(api(`/api/meta?url=${encodeURIComponent(a.url)}`), { signal: ctl.signal });
        clearTimeout(t);
        if (!r.ok) continue;
        const m = await r.json() as { image?: string; description?: string };
        if (!a.image && m.image) a.image = m.image;
        if ((!a.summary || a.summary.length < 60) && m.description) a.summary = cleanText(m.description);
      } catch { /* leave it */ }
      onProgress?.();
    }
  };
  await Promise.all([worker(), worker(), worker(), worker(), worker()]);
}

const CACHE = 'watercooler.edition.v1';

export async function loadEdition(news: NewsSettings, { force = false, onStatus }: { force?: boolean; onStatus?: (text: string) => void } = {}): Promise<Edition> {
  if (DEMO) { onStatus?.('Picking up the paper…'); return finalize(await demoData('edition')); }
  const sources = (news.sources || []).filter((s) => s.enabled);
  const sig = sources.map((s) => s.url).sort().join('|') + `#${news.count}#${news.ranker || 'consensus'}#${news.clusterer || 'keywords'}#${news.ranker === 'custom' ? news.customRanker || '' : ''}`;
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE) || 'null') as Edition | null;
      if (cached && cached.sig === sig && Date.now() - cached.fetchedAt < (news.refreshMins || 45) * 60_000 && cached.articles?.length) return finalize(cached);
    } catch { /* ignore */ }
  }
  onStatus?.(`Fetching ${sources.length} source${sources.length === 1 ? '' : 's'}…`);
  const errors: string[] = [];
  const results = await Promise.all(sources.map(async (s) => {
    try { return parseFeed(await fetchText(s.url), s); } catch (e) { errors.push(`${s.name}: ${(e as Error).message}`); return []; }
  }));
  const items = results.flat();
  if (!items.length) throw new Error(errors.length ? `Couldn't load any feeds (${errors.slice(0, 3).join('; ')})` : 'No stories found');
  const articles = await rank(items, { count: news.count || 24, ranker: news.ranker, clusterer: news.clusterer, affinity: news.affinity, custom: news.customRanker, onError: (e) => errors.push(`Your ranker: ${e.message} (used Coverage instead)`) });
  onStatus?.('Finding photos…');
  let done = 0;
  await enrich(articles.slice(0, Math.min(articles.length, 30)), () => onStatus?.(`Finding photos… ${++done}`));
  const edition: Edition = { sig, fetchedAt: Date.now(), articles, sources: sources.filter((s) => !s.signal).map((s) => s.name), errors };
  try { localStorage.setItem(CACHE, JSON.stringify(edition)); } catch { /* quota */ }
  return finalize(edition);
}

function finalize(edition: Edition) {
  for (const a of edition.articles) a.imageProxy = a.image ? proxied(a.image) : '';
  return edition;
}
