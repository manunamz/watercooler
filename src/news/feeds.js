// News: fetch feeds, parse them, cluster the same story across outlets, rank,
// and fill in images. The default ("what most Americans hear today") is a
// blend of big US outlets across the spectrum, ranked by how many of them are
// running the story plus Google News' US top-stories order as a tiebreak.

import { api, hasApi } from '../net.js';

export const LIBRARY = [
  { id: 'npr', name: 'NPR', url: 'https://feeds.npr.org/1001/rss.xml', group: 'US mainstream' },
  { id: 'cbs', name: 'CBS News', url: 'https://www.cbsnews.com/latest/rss/main', group: 'US mainstream' },
  { id: 'nbc', name: 'NBC News', url: 'https://feeds.nbcnews.com/nbcnews/public/news', group: 'US mainstream' },
  { id: 'abc', name: 'ABC News', url: 'https://feeds.abcnews.com/abcnews/topstories', group: 'US mainstream' },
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

export const PRESETS = {
  us: { name: 'What most Americans hear today', ids: ['npr', 'cbs', 'nbc', 'abc', 'fox', 'nyt', 'gnews'] },
  hn: { name: 'Hacker News', ids: ['hn'] },
  tech: { name: 'Tech mix', ids: ['hn', 'verge', 'ars', 'tc', 'lobsters'] },
  world: { name: 'World news', ids: ['bbcworld', 'bbcus', 'npr', 'nyt', 'gnews'] },
};

export function presetSources(id) {
  return PRESETS[id].ids.map((sid) => ({ ...LIBRARY.find((l) => l.id === sid), enabled: true }));
}

const STOP = new Set('a an the and or but of to in on at for from by with as is are was were be been being it its this that these those has have had will would can could should may might says said say new news live update updates after over into about than more most up down out off not no yes how why what who when where which while amid during his her their our your my he she they we you i us than vs just get gets got report reports video watch photos'.split(' '));

function tokens(title) {
  return [...new Set(title.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, '')))];
}

function similarity(a, b) {
  if (!a.length || !b.length) return 0;
  const set = new Set(a);
  let inter = 0;
  for (const w of b) if (set.has(w)) inter++;
  return inter / Math.min(a.length, b.length) * 0.6 + inter / new Set([...a, ...b]).size * 0.4;
}

const decoder = typeof document !== 'undefined' ? document.createElement('textarea') : null;
export function cleanText(html, max = 420) {
  if (!html) return '';
  let s = String(html).replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
  if (decoder) { decoder.innerHTML = s; s = decoder.value; }
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length > max) s = `${s.slice(0, max).replace(/\s+\S*$/, '')}…`;
  return s;
}

function firstImg(html) {
  const m = String(html || '').match(/<img[^>]+src=["']([^"']+)["']/i);
  return m ? m[1] : '';
}

function txt(el, ...names) {
  for (const n of names) {
    const e = el.getElementsByTagName(n)[0];
    if (e && e.textContent.trim()) return e.textContent.trim();
  }
  return '';
}

function imageOf(el, desc) {
  for (const tag of ['media:content', 'media:thumbnail', 'enclosure', 'itunes:image', 'image']) {
    const all = [...el.getElementsByTagName(tag)];
    // prefer the largest media:content
    all.sort((a, b) => (+b.getAttribute('width') || 0) - (+a.getAttribute('width') || 0));
    for (const e of all) {
      const url = e.getAttribute('url') || e.getAttribute('href') || e.textContent.trim();
      const type = e.getAttribute('type') || e.getAttribute('medium') || '';
      if (url && /^https?:/.test(url) && (!type || /image/.test(type))) return url;
    }
  }
  const group = el.getElementsByTagName('media:group')[0];
  if (group) { const c = group.getElementsByTagName('media:content')[0]; if (c?.getAttribute('url')) return c.getAttribute('url'); }
  return firstImg(desc);
}

export function parseFeed(text, source) {
  const out = [];
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const j = JSON.parse(trimmed);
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
    const doc = new DOMParser().parseFromString(trimmed, 'text/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('not a feed');
    const items = [...doc.getElementsByTagName('item')];
    const entries = items.length ? items : [...doc.getElementsByTagName('entry')];
    entries.forEach((el, rank) => {
      let link = txt(el, 'link');
      if (!link) {
        const links = [...el.getElementsByTagName('link')];
        const alt = links.find((l) => (l.getAttribute('rel') || 'alternate') === 'alternate') || links[0];
        link = alt?.getAttribute('href') || '';
      }
      const desc = txt(el, 'content:encoded', 'description', 'summary', 'content');
      let title = cleanText(txt(el, 'title'), 220);
      let outlet = '';
      const srcEl = el.getElementsByTagName('source')[0];
      if (source.signal && srcEl) { outlet = srcEl.textContent.trim(); title = title.replace(new RegExp(`\\s+-\\s+${outlet.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), ''); }
      const cats = [...el.getElementsByTagName('category')].map((c) => c.textContent.trim()).filter(Boolean);
      out.push({
        title, url: link.trim(), summary: source.signal ? '' : cleanText(desc), image: imageOf(el, desc),
        published: Date.parse(txt(el, 'pubDate', 'published', 'updated', 'dc:date')) || 0, rank, outlet, cats,
      });
    });
  }
  return out.filter((i) => i.title && i.url).map((i) => ({ ...i, source: i.outlet || source.name, sourceId: source.id, signal: !!source.signal }));
}

async function fetchText(url) {
  if (await hasApi()) {
    const r = await fetch(api(`/api/feed?url=${encodeURIComponent(url)}`));
    if (!r.ok) throw new Error(`${r.status}`);
    return r.text();
  }
  const r = await fetch(url); // works for CORS-friendly feeds (HN Algolia, some RSS)
  if (!r.ok) throw new Error(`${r.status}`);
  return r.text();
}

const SECTIONS = [
  ['Politics', /\b(trump|biden|harris|vance|congress|senate|house|gop|democrat\w*|republican\w*|election|vote|voters|white house|supreme court|governor|campaign|lawmakers?|policy|bill|shutdown|tariff\w*)\b/i],
  ['World', /\b(ukraine|russia|israel|gaza|china|iran|europe\w*|un\b|nato|india|mexico|canada|africa\w*|korea|japan|syria|venezuela|world|global|international|pope|minister|kremlin|beijing)\b/i],
  ['Business', /\b(stocks?|market\w*|economy|inflation|fed\b|federal reserve|jobs report|earnings|layoffs?|prices?|retail|shopping|black friday|cyber monday|bank\w*|company|ceo|deal|billion|million|startup|ipo|merger)\b/i],
  ['Tech', /\b(ai|openai|anthropic|google|apple|microsoft|meta|amazon|nvidia|tesla|software|app|chip\w*|crypto|bitcoin|robot\w*|tech|cyber\w*|hack\w*|data|internet|linux|rust|javascript|python|github|llm|model|open source)\b/i],
  ['Science & Health', /\b(nasa|space|launch|climate|science|scientists?|study|research|health|covid|flu|vaccine\w*|cancer|fda|cdc|medical|hospital|disease|virus|species|earthquake|weather|storm|hurricane|wildfire|snow)\b/i],
  ['Sports', /\b(nfl|nba|mlb|nhl|ncaa|game|season|coach|playoff\w*|super bowl|world cup|olympic\w*|football|basketball|baseball|soccer|hockey|tennis|golf|quarterback|thanksgiving game|score[sd]?)\b/i],
  ['Culture', /\b(movie|film|music|album|tv|show|netflix|disney|celebrity|star|actor|actress|singer|book|art|fashion|holiday|thanksgiving|christmas|recipe|food|travel)\b/i],
];

export function sectionFor(a) {
  const text = `${a.title} ${(a.cats || []).join(' ')} ${a.summary || ''}`;
  for (const [name, re] of SECTIONS) if (re.test(a.title) || re.test((a.cats || []).join(' '))) return name;
  for (const [name, re] of SECTIONS) if (re.test(text)) return name;
  return 'U.S.';
}

export function rank(items, { count = 24 } = {}) {
  const now = Date.now();
  const clusters = [];
  const sorted = [...items].sort((a, b) => (a.signal - b.signal) || (b.published - a.published));
  for (const it of sorted) {
    it.tok = tokens(it.title);
    let best = null, bestS = 0;
    for (const c of clusters) {
      const s = similarity(it.tok, c.tok);
      if (s > bestS) { bestS = s; best = c; }
    }
    if (best && bestS >= 0.42) { best.items.push(it); best.tok = [...new Set([...best.tok, ...it.tok])].slice(0, 40); }
    else clusters.push({ items: [it], tok: it.tok });
  }
  const scored = clusters.map((c) => {
    const real = c.items.filter((i) => !i.signal);
    const outlets = new Set(c.items.map((i) => i.source));
    const g = c.items.find((i) => i.signal);
    const newest = Math.max(...c.items.map((i) => i.published || 0));
    const hours = newest ? (now - newest) / 3600_000 : 24;
    const hn = c.items.find((i) => i.points);
    const topRank = Math.min(...real.map((i) => i.rank ?? 30), 30);
    let score = outlets.size * 3 + (g ? Math.max(0, 40 - g.rank) / 8 : 0) + Math.max(0, 30 - hours) / 6 + Math.max(0, 15 - topRank) / 6;
    if (hn) score += Math.log10(1 + hn.points) * 3;
    const pool = real.length ? real : c.items;
    const lead = [...pool].sort((a, b) => (!!b.image - !!a.image) || ((b.summary || '').length - (a.summary || '').length))[0];
    return {
      id: hashId(lead.url),
      title: lead.title,
      url: lead.url,
      summary: lead.summary,
      image: lead.image || (pool.find((i) => i.image) || {}).image || '',
      source: lead.source,
      published: newest,
      coverage: [...outlets],
      also: pool.filter((i) => i !== lead).slice(0, 4).map((i) => ({ source: i.source, url: i.url, title: i.title })),
      comments: hn?.comments, points: hn?.points, commentCount: hn?.commentCount,
      cats: lead.cats,
      score,
    };
  });
  scored.sort((a, b) => b.score - a.score);
  // Google-only stories make the paper only if there's room
  const out = scored.slice(0, count);
  out.forEach((a) => { a.section = sectionFor(a); });
  return out;
}

function hashId(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export function proxied(url) { return url ? api(`/api/img?url=${encodeURIComponent(url)}`) : ''; }

async function enrich(articles, onProgress) {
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
        const m = await r.json();
        if (!a.image && m.image) a.image = m.image;
        if ((!a.summary || a.summary.length < 60) && m.description) a.summary = cleanText(m.description);
      } catch { /* leave it */ }
      onProgress?.();
    }
  };
  await Promise.all([worker(), worker(), worker(), worker(), worker()]);
}

const CACHE = 'watercooler.edition.v1';

export async function loadEdition(news, { force = false, onStatus } = {}) {
  const sources = (news.sources || []).filter((s) => s.enabled);
  const sig = sources.map((s) => s.url).sort().join('|') + `#${news.count}`;
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE) || 'null');
      if (cached && cached.sig === sig && Date.now() - cached.fetchedAt < (news.refreshMins || 45) * 60_000 && cached.articles?.length) return finalize(cached);
    } catch { /* ignore */ }
  }
  onStatus?.(`Fetching ${sources.length} source${sources.length === 1 ? '' : 's'}…`);
  const errors = [];
  const results = await Promise.all(sources.map(async (s) => {
    try { return parseFeed(await fetchText(s.url), s); } catch (e) { errors.push(`${s.name}: ${e.message}`); return []; }
  }));
  const items = results.flat();
  if (!items.length) throw new Error(errors.length ? `Couldn't load any feeds (${errors.slice(0, 3).join('; ')})` : 'No stories found');
  const articles = rank(items, { count: news.count || 24 });
  onStatus?.('Finding photos…');
  let done = 0;
  await enrich(articles.slice(0, Math.min(articles.length, 30)), () => onStatus?.(`Finding photos… ${++done}`));
  const edition = { sig, fetchedAt: Date.now(), articles, sources: sources.filter((s) => !s.signal).map((s) => s.name), errors };
  try { localStorage.setItem(CACHE, JSON.stringify(edition)); } catch { /* quota */ }
  return finalize(edition);
}

function finalize(edition) {
  for (const a of edition.articles) a.imageProxy = a.image ? proxied(a.image) : '';
  return edition;
}
