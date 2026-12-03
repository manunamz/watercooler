// Looking something up, for a coworker who doesn't recognize what you brought up: Wikipedia (no key),
// Brave Search (your API key) or your own SearXNG. Each answers with a few results, title, link and
// a snippet; the page reads them, and the coworker answers with them in mind.

import type { Http } from './http.js';
import type { SearchSettings } from './types.js';

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export const SEARCH_ENGINES: { id: SearchSettings['engine']; name: string; blurb: string }[] = [
  { id: 'off', name: 'Off', blurb: 'Coworkers go by the paper and what they know.' },
  { id: 'wikipedia', name: 'Wikipedia', blurb: 'No key needed. Good for people, places and things; not for this morning’s news.' },
  { id: 'brave', name: 'Brave Search', blurb: 'The whole web, with your own API key (brave.com/search/api has a free plan).' },
  { id: 'searxng', name: 'SearXNG', blurb: 'Your own SearXNG instance, with JSON output turned on in its settings.' },
];

// Wikipedia asks API callers to say who they are
const WIKI_UA = 'Watercooler/0.1 (https://github.com/manunamz/watercooler)';
const stripTags = (s: string) => s.replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

async function json(r: Response, what: string) {
  if (!r.ok) throw new Error(`${what} answered ${r.status}`);
  return r.json();
}

/** Whether `s` is set up enough to search with. */
export function canSearch(s: SearchSettings | undefined): boolean {
  if (!s || s.engine === 'off') return false;
  if (s.engine === 'brave') return !!s.braveKey;
  if (s.engine === 'searxng') return !!s.searxUrl;
  return true;
}

/** Up to `n` results for `q`. Throws when the engine can't be reached or isn't set up. */
export async function search(s: SearchSettings, q: string, http: Http, n = 4): Promise<SearchResult[]> {
  const call = (url: string, headers: Record<string, string> = {}) => http.call(url, { method: 'GET', headers });
  if (s.engine === 'wikipedia') {
    // the best few articles, each with the start of its introduction
    const u = `https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=${n}&gsrsearch=${encodeURIComponent(q)}&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exchars=900`;
    const d = await json(await call(u, { 'api-user-agent': WIKI_UA, 'user-agent': WIKI_UA }), 'Wikipedia') as { query?: { pages?: Record<string, { title: string; fullurl: string; extract?: string; index: number }> } };
    return Object.values(d.query?.pages || {}).sort((a, b) => a.index - b.index).map((p) => ({ title: p.title, url: p.fullurl, snippet: (p.extract || '').trim() }));
  }
  if (s.engine === 'brave') {
    if (!s.braveKey) throw new Error('add your Brave Search API key in Settings → Models');
    const u = `https://api.search.brave.com/res/v1/web/search?count=${n}&q=${encodeURIComponent(q)}`;
    const d = await json(await call(u, { accept: 'application/json', 'x-subscription-token': s.braveKey }), 'Brave Search') as { web?: { results?: { title: string; url: string; description?: string; extra_snippets?: string[] }[] } };
    return (d.web?.results || []).slice(0, n).map((r) => ({ title: stripTags(r.title), url: r.url, snippet: stripTags([r.description || '', ...(r.extra_snippets || [])].join(' ')) }));
  }
  if (s.engine === 'searxng') {
    if (!s.searxUrl) throw new Error('add your SearXNG address in Settings → Models');
    const u = `${s.searxUrl.replace(/\/+$/, '')}/search?format=json&q=${encodeURIComponent(q)}`;
    const d = await json(await call(u, { accept: 'application/json' }), 'SearXNG') as { results?: { title: string; url: string; content?: string }[] };
    return (d.results || []).slice(0, n).map((r) => ({ title: stripTags(r.title), url: r.url, snippet: stripTags(r.content || '') }));
  }
  return [];
}

/** Results as a coworker reads them in a prompt. */
export function resultsText(q: string, results: SearchResult[]): string {
  if (!results.length) return `You looked up "${q}" and found nothing useful.`;
  return `You looked up "${q}" on your phone and found:\n${results.map((r, i) => `${i + 1}. ${r.title} (${r.url}): ${r.snippet.slice(0, 600)}`).join('\n')}`;
}
