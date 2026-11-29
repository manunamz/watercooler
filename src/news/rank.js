// How the paper is put together, in two swappable steps:
//
//   1. a clusterer groups feed items that are the same story across outlets
//   2. a ranker scores each cluster, and the top `count` make the edition
//
// Both are registries, so a new strategy is one `registerClusterer` / `registerRanker` call
// away (an embedding clusterer, a personal-interest ranker, a server-side ranker…). A ranker
// gets the cluster's items and returns a number; the edition-building around it (lead story,
// "also covered by", sections) stays the same whatever ranks it.

/**
 * @typedef {object} FeedItem
 * @property {string} title
 * @property {string} url
 * @property {string} [summary]
 * @property {string} [image]
 * @property {number} [published]  ms since epoch, 0 if unknown
 * @property {number} [rank]       position in its own feed, 0 = top
 * @property {string} source       outlet name
 * @property {boolean} [signal]    from a ranking-signal source (Google News): votes, but never the lead
 * @property {number} [points]     Hacker News points
 *
 * @typedef {{ items: FeedItem[] }} Cluster
 *
 * @typedef {object} Clusterer
 * @property {string} id
 * @property {string} name
 * @property {(items: FeedItem[], opts?: object) => Cluster[] | Promise<Cluster[]>} cluster
 *
 * @typedef {object} Ranker
 * @property {string} id
 * @property {string} name
 * @property {string} blurb        one line for the settings panel
 * @property {(c: Cluster, ctx: { now: number }) => number} score
 */

/** @type {Map<string, Clusterer>} */
export const CLUSTERERS = new Map();
/** @type {Map<string, Ranker>} */
export const RANKERS = new Map();

export function registerClusterer(c) { CLUSTERERS.set(c.id, c); }
export function registerRanker(r) { RANKERS.set(r.id, r); }

// --- clustering ----------------------------------------------------------------------------------

const STOP = new Set('a an the and or but of to in on at for from by with as is are was were be been being it its this that these those has have had will would can could should may might says said say new news live update updates after over into about than more most up down out off not no yes how why what who when where which while amid during his her their our your my he she they we you i us than vs just get gets got report reports video watch photos'.split(' '));

export function tokens(title) {
  return [...new Set(title.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, '')))];
}

function overlap(a, b) {
  if (!a.length || !b.length) return 0;
  const set = new Set(a);
  let inter = 0;
  for (const w of b) if (set.has(w)) inter++;
  return inter / Math.min(a.length, b.length) * 0.6 + inter / new Set([...a, ...b]).size * 0.4;
}

/** Greedy headline-keyword overlap: cheap, no model, decent on wire-style headlines. */
registerClusterer({
  id: 'keywords',
  name: 'Headline keywords',
  cluster(items, { threshold = 0.42 } = {}) {
    const clusters = [];
    // real outlets first, newest first, so a signal item joins a story instead of starting one
    const sorted = [...items].sort((a, b) => (a.signal - b.signal) || ((b.published || 0) - (a.published || 0)));
    for (const it of sorted) {
      const tok = tokens(it.title);
      let best = null, bestS = 0;
      for (const c of clusters) {
        const s = overlap(tok, c.tok);
        if (s > bestS) { bestS = s; best = c; }
      }
      if (best && bestS >= threshold) { best.items.push(it); best.tok = [...new Set([...best.tok, ...tok])].slice(0, 40); }
      else clusters.push({ items: [it], tok });
    }
    return clusters;
  },
});

/** No grouping: every item is its own story (for single-source feeds). */
registerClusterer({ id: 'none', name: 'None', cluster: (items) => items.map((it) => ({ items: [it] })) });

// --- ranking -------------------------------------------------------------------------------------

const hoursOld = (c, now) => {
  const newest = Math.max(...c.items.map((i) => i.published || 0));
  return newest ? Math.max(0, (now - newest) / 3600_000) : 24;
};
const real = (c) => c.items.filter((i) => !i.signal);
const outlets = (c) => new Set(c.items.map((i) => i.source)).size;

registerRanker({
  id: 'consensus',
  name: 'Coverage',
  blurb: 'How many outlets are running it, then Google News’ order, freshness and placement.',
  score(c, { now }) {
    const g = c.items.find((i) => i.signal);
    const topRank = Math.min(...real(c).map((i) => i.rank ?? 30), 30);
    const hn = c.items.find((i) => i.points);
    let s = outlets(c) * 3 + (g ? Math.max(0, 40 - g.rank) / 8 : 0) + Math.max(0, 30 - hoursOld(c, now)) / 6 + Math.max(0, 15 - topRank) / 6;
    if (hn) s += Math.log10(1 + hn.points) * 3;
    // stories only Google lists go after every story a chosen outlet ran
    if (!real(c).length) s -= 100;
    return s;
  },
});

registerRanker({
  id: 'hot',
  name: 'Hot',
  blurb: 'Hacker News’ gravity formula: votes (points, or outlets) decaying with age.',
  score(c, { now }) {
    const hn = c.items.find((i) => i.points);
    const votes = hn ? hn.points : outlets(c) * 25;
    return (votes - 1) / Math.pow(hoursOld(c, now) + 2, 1.8);
  },
});

registerRanker({
  id: 'latest',
  name: 'Latest',
  blurb: 'Newest first, like a feed reader.',
  score: (c, { now }) => -hoursOld(c, now),
});

// --- the pipeline ----------------------------------------------------------------------------------

/** Turns a cluster into an article: the lead version, the others as "also covered by". */
export function toArticle(c, score) {
  const r = real(c);
  const pool = r.length ? r : c.items;
  const lead = [...pool].sort((a, b) => (!!b.image - !!a.image) || ((b.summary || '').length - (a.summary || '').length))[0];
  const hn = c.items.find((i) => i.points);
  return {
    id: hashId(lead.url),
    title: lead.title,
    url: lead.url,
    summary: lead.summary,
    image: lead.image || (pool.find((i) => i.image) || {}).image || '',
    source: lead.source,
    published: Math.max(...c.items.map((i) => i.published || 0)),
    coverage: [...new Set(c.items.map((i) => i.source))],
    also: pool.filter((i) => i !== lead).slice(0, 4).map((i) => ({ source: i.source, url: i.url, title: i.title })),
    comments: hn?.comments, points: hn?.points, commentCount: hn?.commentCount,
    cats: lead.cats,
    score,
  };
}

export async function rankItems(items, { count = 24, ranker = 'consensus', clusterer = 'keywords', now = Date.now() } = {}) {
  const C = CLUSTERERS.get(clusterer) || CLUSTERERS.get('keywords');
  const R = RANKERS.get(ranker) || RANKERS.get('consensus');
  const clusters = await C.cluster(items);
  return clusters
    .map((c) => toArticle(c, R.score(c, { now })))
    .sort((a, b) => b.score - a.score)
    .slice(0, count);
}

function hashId(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
