// News: parse feeds and hand them to the clusterer and ranker (rank.ts). The page fetches them
// (src/client/features/news/edition.ts), and so does the server (src/server/pipeline.ts). The
// default ("what most Americans hear today") is a blend of big US outlets across the spectrum,
// ranked by how many of them are running the story plus Google News' US top-stories order as a
// tiebreak.

import { rankItems, toArticle, type Cluster, type RankOptions } from './rank.js';
import type { Article, FeedItem, FeedSource } from './types.js';

export const LIBRARY: FeedSource[] = [
  { id: 'npr', name: 'NPR', url: 'https://feeds.npr.org/1001/rss.xml', group: 'US mainstream' },
  { id: 'cbs', name: 'CBS News', url: 'https://www.cbsnews.com/latest/rss/main', group: 'US mainstream' },
  { id: 'nbc', name: 'NBC News', url: 'https://feeds.nbcnews.com/nbcnews/public/news', group: 'US mainstream' },
  { id: 'abc', name: 'ABC News', url: 'https://feeds.abcnews.com/abcnews/usheadlines', group: 'US mainstream' },
  { id: 'fox', name: 'Fox News', url: 'https://moxie.foxnews.com/google-publisher/latest.xml', group: 'US mainstream' },
  { id: 'nyt', name: 'The New York Times', url: 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml', group: 'US mainstream' },
  { id: 'gnews', name: 'Google News (US top stories)', url: 'https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en', group: 'US mainstream', signal: true },
  { id: 'bbcus', name: 'BBC (US & Canada)', url: 'https://feeds.bbci.co.uk/news/world/us_and_canada/rss.xml', group: 'World' },
  { id: 'bbcworld', name: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', group: 'World' },
  { id: 'hn', name: 'Hacker News', url: 'https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=40', group: 'Tech', type: 'hn' },
  { id: 'verge', name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml', group: 'Tech' },
  { id: 'ars', name: 'Ars Technica', url: 'https://feeds.arstechnica.com/arstechnica/index', group: 'Tech' },
  { id: 'tc', name: 'TechCrunch', url: 'https://techcrunch.com/feed/', group: 'Tech' },
  { id: 'lobsters', name: 'Lobsters', url: 'https://lobste.rs/rss', group: 'Tech' },
];

/** A preset paper: its sources, and the ranker it reads best with. */
export interface Preset {
  name: string;
  ids: string[];
  ranker?: string;
}

export const PRESETS: Record<string, Preset> = {
  us: { name: 'What most Americans hear today', ids: ['npr', 'cbs', 'nbc', 'abc', 'fox', 'nyt', 'gnews'] },
  hn: { name: 'Hacker News', ids: ['hn'], ranker: 'hot' },
  tech: { name: 'Tech mix', ids: ['hn', 'verge', 'ars', 'tc', 'lobsters'], ranker: 'hot' },
  world: { name: 'World news', ids: ['bbcworld', 'bbcus', 'npr', 'nyt', 'gnews'] },
};

export function presetSources(id: string): FeedSource[] {
  return PRESETS[id].ids.map((sid) => ({ ...LIBRARY.find((l) => l.id === sid)!, enabled: true }));
}

/** The part of an XML element the parser reads; a DOM Element is one, and so is linkedom's. */
export interface XmlElement {
  getElementsByTagName(name: string): ArrayLike<XmlElement>;
  getAttribute(name: string): string | null;
  readonly textContent: string | null;
}

/** Reads XML: the browser's DOMParser in the page, linkedom's on the server. */
export type XmlParser = (text: string) => { getElementsByTagName(name: string): ArrayLike<XmlElement> };

let parseXml: XmlParser | null = null;
let decoder: ((html: string) => string) | null = null;

/** How feeds are read as XML here (see XmlParser). */
export function useXmlParser(parse: XmlParser) { parseXml = parse; }

/** How HTML entities are decoded here: the page has the browser do it; a server goes by the list below. */
export function useHtmlDecoder(decode: (html: string) => string) { decoder = decode; }

export function cleanText(html: unknown, max = 420) {
  if (!html) return '';
  let s = String(html).replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
  if (decoder) s = decoder(s);
  // no DOM (on a server): the common entities by hand
  else s = s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|rsquo|lsquo|rdquo|ldquo|mdash|ndash|hellip);/gi, (m, e) => {
    const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', mdash: '—', ndash: '–', hellip: '…' };
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1));
    return named[e.toLowerCase()] ?? m;
  });
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length > max) s = `${s.slice(0, max).replace(/\s+\S*$/, '')}…`;
  return s;
}

function firstImg(html: unknown) {
  const m = String(html || '').match(/<img[^>]+src=["']([^"']+)["']/i);
  return m ? m[1] : '';
}

function txt(el: XmlElement, ...names: string[]) {
  for (const n of names) {
    const e = el.getElementsByTagName(n)[0];
    if (e && e.textContent!.trim()) return e.textContent!.trim();
  }
  return '';
}

function imageOf(el: XmlElement, desc: string) {
  for (const tag of ['media:content', 'media:thumbnail', 'enclosure', 'itunes:image', 'image']) {
    const all = Array.from(el.getElementsByTagName(tag));
    // prefer the largest media:content
    all.sort((a, b) => (Number(b.getAttribute('width')) || 0) - (Number(a.getAttribute('width')) || 0));
    for (const e of all) {
      const url = e.getAttribute('url') || e.getAttribute('href') || e.textContent!.trim();
      const type = e.getAttribute('type') || e.getAttribute('medium') || '';
      if (url && /^https?:/.test(url) && (!type || /image/.test(type))) return url;
    }
  }
  const group = el.getElementsByTagName('media:group')[0];
  if (group) { const c = group.getElementsByTagName('media:content')[0]; if (c?.getAttribute('url')) return c.getAttribute('url')!; }
  return firstImg(desc);
}

// --- curation sites: the headline should open the article, "Read at" the post on the site ------------

/** Sites whose feed items are posts about an article elsewhere. */
const CURATORS = /(^|\.)(reddit\.com|techmeme\.com|slashdot\.org|metafilter\.com|tildes\.net|news\.ycombinator\.com|lobste\.rs)$/;
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

/**
 * An item's article and where it's discussed. RSS's <comments> says so directly (Lobsters, Slashdot,
 * hnrss.org); a curation site's own item links to its post, with the article inside: Reddit's
 * "[link]", or the first link elsewhere (Techmeme and the like). Anything else is just the article.
 */
export function inContext(link: string, desc: string, comments = ''): { url: string; comments?: string } {
  const host = hostOf(link);
  // (an outlet's <comments> is its own article's comment section: that's not somewhere else)
  if (/^https?:\/\//.test(comments) && hostOf(comments) !== host) return { url: link, comments };
  if (!CURATORS.test(host)) return { url: link };
  const hrefs = [...desc.matchAll(/<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ href: m[1].replace(/&amp;/g, '&'), text: m[2] }));
  const reddit = /(^|\.)reddit\.com$/.test(host);
  const article = reddit
    ? hrefs.find((h) => /\[link\]/i.test(h.text))?.href
    : hrefs.find((h) => /^https?:\/\//.test(h.href) && !CURATORS.test(hostOf(h.href)) && hostOf(h.href) !== host)?.href;
  // a post with no article (a Reddit self post, an Ask HN) is its own story
  return article && hostOf(article) !== host && /^https?:\/\//.test(article) ? { url: article, comments: link } : { url: link };
}

// the JSON shapes read: Hacker News' Algolia API, and JSON Feed
interface HnHit { url?: string; objectID: string; title: string; story_text?: string; created_at_i?: number; points?: number; num_comments?: number }
interface JsonFeedItem { id: string; url?: string; external_url?: string; title?: string; summary?: string; content_text?: string; content_html?: string; image?: string; banner_image?: string; date_published?: string; date_modified?: string }

export function parseFeed(text: string, source: Pick<FeedSource, 'id' | 'name' | 'signal'>): FeedItem[] {
  const out: Omit<FeedItem, 'source'>[] = [];
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const j = JSON.parse(trimmed) as { hits?: HnHit[]; items?: JsonFeedItem[] };
    if (j.hits) {
      j.hits.forEach((h, rank) => {
        const url = h.url || `https://news.ycombinator.com/item?id=${h.objectID}`;
        out.push({
          title: h.title, url, summary: h.story_text ? cleanText(h.story_text) : '', image: '',
          published: (h.created_at_i || 0) * 1000, rank, points: h.points || 0,
          comments: `https://news.ycombinator.com/item?id=${h.objectID}`, commentCount: h.num_comments || 0,
        });
      });
    } else if (Array.isArray(j.items)) {
      j.items.forEach((it, rank) => out.push({
        title: it.title || cleanText(it.content_text || it.content_html, 90), url: it.url || it.external_url || it.id,
        summary: cleanText(it.summary || it.content_text || it.content_html), image: it.image || it.banner_image || firstImg(it.content_html),
        published: Date.parse(it.date_published || it.date_modified || '') || 0, rank,
      }));
    }
  } else {
    if (!parseXml) throw new Error('no XML parser (see useXmlParser)');
    const doc = parseXml(trimmed);
    if (doc.getElementsByTagName('parsererror').length) throw new Error('not a feed');
    const items = Array.from(doc.getElementsByTagName('item'));
    const entries = items.length ? items : Array.from(doc.getElementsByTagName('entry'));
    entries.forEach((el, rank) => {
      let link = txt(el, 'link');
      if (!link) {
        const links = Array.from(el.getElementsByTagName('link'));
        const alt = links.find((l) => (l.getAttribute('rel') || 'alternate') === 'alternate') || links[0];
        link = alt?.getAttribute('href') || '';
      }
      const desc = txt(el, 'content:encoded', 'description', 'summary', 'content');
      let title = cleanText(txt(el, 'title'), 220);
      let outlet = '';
      const srcEl = el.getElementsByTagName('source')[0];
      if (source.signal && srcEl) { outlet = srcEl.textContent!.trim(); title = title.replace(new RegExp(`\\s+-\\s+${outlet.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), ''); }
      const cats = Array.from(el.getElementsByTagName('category')).map((c) => c.textContent!.trim()).filter(Boolean);
      out.push({
        title, summary: source.signal ? '' : cleanText(desc), image: imageOf(el, desc),
        published: Date.parse(txt(el, 'pubDate', 'published', 'updated', 'dc:date')) || 0, rank, outlet, cats,
        ...inContext(link.trim(), desc, txt(el, 'comments').trim()),
      });
    });
  }
  return out.filter((i) => i.title && i.url).map((i) => ({ ...i, source: i.outlet || source.name, sourceId: source.id, signal: !!source.signal }));
}

const SECTIONS: [string, RegExp][] = [
  ['Politics', /\b(trump|biden|harris|vance|congress|senate|house|gop|democrat\w*|republican\w*|election|vote|voters|white house|supreme court|governor|campaign|lawmakers?|policy|bill|shutdown|tariff\w*)\b/i],
  ['World', /\b(ukraine|russia|israel|gaza|china|iran|europe\w*|un\b|nato|india|mexico|canada|africa\w*|korea|japan|syria|venezuela|world|global|international|pope|minister|kremlin|beijing)\b/i],
  ['Business', /\b(stocks?|market\w*|economy|inflation|fed\b|federal reserve|jobs report|earnings|layoffs?|prices?|retail|shopping|black friday|cyber monday|bank\w*|company|ceo|deal|billion|million|startup|ipo|merger)\b/i],
  ['Tech', /\b(ai|openai|anthropic|google|apple|microsoft|meta|amazon|nvidia|tesla|software|app|chip\w*|crypto|bitcoin|robot\w*|tech|cyber\w*|hack\w*|data|internet|linux|rust|javascript|python|github|llm|model|open source)\b/i],
  ['Science & Health', /\b(nasa|space|launch|climate|science|scientists?|study|research|health|covid|flu|vaccine\w*|cancer|fda|cdc|medical|hospital|disease|virus|species|earthquake|weather|storm|hurricane|wildfire|snow)\b/i],
  ['Sports', /\b(nfl|nba|mlb|nhl|ncaa|game|season|coach|playoff\w*|super bowl|world cup|olympic\w*|football|basketball|baseball|soccer|hockey|tennis|golf|quarterback|thanksgiving game|score[sd]?)\b/i],
  ['Culture', /\b(movie|film|music|album|tv|show|netflix|disney|celebrity|star|actor|actress|singer|book|art|fashion|holiday|thanksgiving|christmas|recipe|food|travel)\b/i],
];

/** Every section the paper can have, in page order after the front. */
export const SECTION_NAMES = [...SECTIONS.map(([name]) => name), 'U.S.'];

export function sectionFor(a: Pick<Article, 'title' | 'cats' | 'summary'>) {
  const text = `${a.title} ${(a.cats || []).join(' ')} ${a.summary || ''}`;
  for (const [name, re] of SECTIONS) if (re.test(a.title) || re.test((a.cats || []).join(' '))) return name;
  for (const [name, re] of SECTIONS) if (re.test(text)) return name;
  return 'U.S.';
}

/** Clusters and ranks feed items into the edition's articles (see rank.ts for the strategies). */
export async function rank(items: FeedItem[], { count = 24, ranker, clusterer, affinity, custom, onError }: Omit<RankOptions, 'now' | 'sectionOf'> = {}): Promise<Article[]> {
  const sectionOf = (c: Cluster) => sectionFor(toArticle(c, 0));
  const out = await rankItems(items, { count, ranker, clusterer, affinity, custom, onError, sectionOf });
  out.forEach((a) => { a.section = sectionFor(a); });
  return out;
}
