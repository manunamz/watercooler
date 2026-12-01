// How the paper is put together, in two swappable steps:
//
//   1. a clusterer groups feed items that are the same story across outlets
//   2. a ranker scores each cluster, and the top `count` make the edition
//
// Both are registries, so a new strategy is one `registerClusterer` / `registerRanker` call
// away (an embedding clusterer, a personal-interest ranker, a server-side ranker…). A ranker
// gets the cluster's items and returns a number; the edition-building around it (lead story,
// "also covered by", sections) stays the same whatever ranks it.

import type { Article, FeedItem } from './types.js';

/** One story across outlets: every outlet's version of it. Keyword clusters keep their tokens too. */
export interface Cluster {
  items: FeedItem[];
  tok?: string[];
}

export interface Clusterer {
  id: string;
  name: string;
  cluster(items: FeedItem[], opts?: { threshold?: number }): Cluster[] | Promise<Cluster[]>;
}

/** What a ranker knows besides the cluster it's scoring. */
export interface RankContext {
  now: number;
  /** How many outlets (not counting ranking signals) the paper is drawn from. */
  sourceCount: number;
  affinity: Record<string, number>;
  sectionOf?: (c: Cluster) => string;
  /** The average placement across clusters, for the Bayesian average. */
  meanPlacement?: number;
}

export interface Ranker {
  id: string;
  name: string;
  /** One line for the settings panel. */
  blurb: string;
  score(c: Cluster, ctx: RankContext): number;
}

export interface RankOptions {
  count?: number;
  ranker?: string;
  clusterer?: string;
  now?: number;
  affinity?: Record<string, number>;
  sectionOf?: (c: Cluster) => string;
  /** The code of a ranker you wrote, used when `ranker` is 'custom'. */
  custom?: string;
  onError?: (e: Error) => void;
}

export const CLUSTERERS = new Map<string, Clusterer>();
export const RANKERS = new Map<string, Ranker>();

export function registerClusterer(c: Clusterer) { CLUSTERERS.set(c.id, c); }
export function registerRanker(r: Ranker) { RANKERS.set(r.id, r); }

// --- clustering ----------------------------------------------------------------------------------

const STOP = new Set('a an the and or but of to in on at for from by with as is are was were be been being it its this that these those has have had will would can could should may might says said say new news live update updates after over into about than more most up down out off not no yes how why what who when where which while amid during his her their our your my he she they we you i us than vs just get gets got report reports video watch photos'.split(' '));

export function tokens(title: string): string[] {
  return [...new Set(title.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, '')))];
}

function overlap(a: string[], b: string[]) {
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
    const clusters: (Cluster & { tok: string[] })[] = [];
    // real outlets first, newest first, so a signal item joins a story instead of starting one
    const sorted = [...items].sort((a, b) => (+!!a.signal - +!!b.signal) || ((b.published || 0) - (a.published || 0)));
    for (const it of sorted) {
      const tok = tokens(it.title);
      let best: (Cluster & { tok: string[] }) | null = null, bestS = 0;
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

const hoursOld = (c: Cluster, now: number) => {
  const newest = Math.max(...c.items.map((i) => i.published || 0));
  return newest ? Math.max(0, (now - newest) / 3600_000) : 24;
};
const real = (c: Cluster) => c.items.filter((i) => !i.signal);
const outlets = (c: Cluster) => new Set(c.items.map((i) => i.source)).size;

registerRanker({
  id: 'consensus',
  name: 'Coverage',
  blurb: 'How many outlets are running it, then Google News’ order, freshness and placement.',
  score(c, { now }) {
    const g = c.items.find((i) => i.signal);
    const topRank = Math.min(...real(c).map((i) => i.rank ?? 30), 30);
    const hn = c.items.find((i) => i.points);
    let s = outlets(c) * 3 + (g ? Math.max(0, 40 - g.rank) / 8 : 0) + Math.max(0, 30 - hoursOld(c, now)) / 6 + Math.max(0, 15 - topRank) / 6;
    if (hn) s += Math.log10(1 + hn.points!) * 3;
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
    const votes = hn ? hn.points! : outlets(c) * 25;
    return (votes - 1) / Math.pow(hoursOld(c, now) + 2, 1.8);
  },
});

registerRanker({
  id: 'latest',
  name: 'Latest',
  blurb: 'Newest first, like a feed reader.',
  score: (c, { now }) => -hoursOld(c, now),
});

// The well-known public formulas. "Votes" are Hacker News points where a story has them, else the
// number of outlets running it (each outlet's choice to run a story is a vote for it).
const votes = (c: Cluster) => { const hn = c.items.find((i) => i.points); return hn ? hn.points! : outlets(c) * 25; };
const comments = (c: Cluster) => c.items.reduce((n, i) => n + (i.commentCount || 0), 0);

registerRanker({
  id: 'reddit',
  name: 'Reddit hot',
  blurb: 'Reddit’s open-sourced “hot”: log of votes plus a freshness bonus; 10× the votes buys about 12.5 hours.',
  score: (c, { now }) => Math.log10(Math.max(votes(c), 1)) + (now - hoursOld(c, now) * 3600_000) / 1000 / 45000,
});

registerRanker({
  id: 'lobsters',
  name: 'Lobsters hotness',
  blurb: 'Lobsters’ formula: votes and half the comments, on a log scale, against a 22-hour window.',
  score: (c, { now }) => Math.log10(Math.max(votes(c) + comments(c) / 2, 1)) - hoursOld(c, now) / 22,
});

/** Lower bound of the Wilson score interval for `pos` of `n` (z = 1.96, 95%). */
export function wilson(pos: number, n: number, z = 1.96) {
  if (!n) return 0;
  const p = pos / n;
  return (p + (z * z) / (2 * n) - z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / (1 + (z * z) / n);
}

registerRanker({
  id: 'wilson',
  name: 'Wilson score',
  blurb: 'How sure we can be that most of your sources ran it (Evan Miller’s “How not to sort by average rating”).',
  score: (c, { sourceCount }) => wilson(new Set(real(c).map((i) => i.source)).size, Math.max(sourceCount, 1)),
});

registerRanker({
  id: 'bayesian',
  name: 'Bayesian average',
  blurb: 'IMDb-style: each story’s placement, pulled toward the average until enough outlets back it up.',
  score(c, { meanPlacement = 0.5 }) {
    const v = real(c).length, m = 2;
    const placement = real(c).reduce((n, i) => n + Math.max(0, 1 - (i.rank ?? 30) / 30), 0) / Math.max(v, 1);
    return (v / (v + m)) * placement + (m / (v + m)) * meanPlacement;
  },
});

registerRanker({
  id: 'trending',
  name: 'Trending (Mastodon)',
  blurb: 'Mastodon-style trends: how many different sources are on it, halving every six hours.',
  score: (c, { now }) => outlets(c) * Math.pow(0.5, hoursOld(c, now) / 6),
});

registerRanker({
  id: 'edgerank',
  name: 'EdgeRank (for you)',
  blurb: 'Facebook’s early EdgeRank: affinity × weight × time decay, where affinity is the sections you bring up and open.',
  score(c, { now, affinity = {}, sectionOf }) {
    const sec = sectionOf?.(c) || '';
    const total = Object.values(affinity).reduce((a, b) => a + b, 0);
    const aff = 1 + (total ? (affinity[sec] || 0) / total : 0) * 3;
    const weight = outlets(c) + (c.items.some((i) => i.image) ? 0.5 : 0);
    return aff * weight / (1 + hoursOld(c, now) / 12);
  },
});

// --- your own ---------------------------------------------------------------------------------------

/** What a hand-written ranker gets besides the cluster and context: the helpers the built-ins use. */
export const HELPERS = { outlets, hoursOld, votes, comments, wilson, real, log10: Math.log10, log: Math.log, exp: Math.exp, pow: Math.pow, sqrt: Math.sqrt, min: Math.min, max: Math.max };

export const CUSTOM_EXAMPLE = `// Score one story; higher goes first. You get:
//   c.items: every outlet's version of the story (title, source, published, rank, points, image…)
//   ctx.now, ctx.sourceCount, ctx.affinity (sections you bring up), ctx.sectionOf(c)
//   h: outlets(c), hoursOld(c, now), votes(c), comments(c), wilson(pos, n), real(c), log10, exp…
const fresh = Math.exp(-h.hoursOld(c, ctx.now) / 8);
return h.outlets(c) * 2 + fresh * 5;`;

/** Compiles a ranker you wrote (a function body of c, ctx and h); throws if it doesn't compile. */
export function customRanker(code: string): Ranker {
  // it's your code, in your browser, like a userscript
  const fn = new Function('c', 'ctx', 'h', code);
  return {
    id: 'custom', name: 'Your own', blurb: 'The ranker you write below.',
    score(c, ctx) { const v = fn(c, ctx, HELPERS); if (typeof v !== 'number' || Number.isNaN(v)) throw new Error('your ranker must return a number'); return v; },
  };
}

// --- the pipeline ----------------------------------------------------------------------------------

/** Turns a cluster into an article: the lead version, the others as "also covered by". */
export function toArticle(c: Cluster, score: number): Article & { score: number } {
  const r = real(c);
  const pool = r.length ? r : c.items;
  const lead = [...pool].sort((a, b) => (+!!b.image - +!!a.image) || ((b.summary || '').length - (a.summary || '').length))[0];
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
    // where the outlet it's credited to discusses it, for "Read at …" (only an aggregator has one)
    ...(lead.comments ? { discussion: lead.comments } : {}),
    cats: lead.cats,
    score,
  };
}

/**
 * Clusters and scores the items. `custom` is the code of a ranker you wrote (used when `ranker` is
 * 'custom'); if it fails, the paper falls back to Coverage and `onError` hears why.
 */
export async function rankItems(items: FeedItem[], { count = 24, ranker = 'consensus', clusterer = 'keywords', now = Date.now(), affinity = {}, sectionOf, custom, onError }: RankOptions = {}): Promise<Article[]> {
  const C = CLUSTERERS.get(clusterer) || CLUSTERERS.get('keywords')!;
  let R = RANKERS.get(ranker) || RANKERS.get('consensus')!;
  if (ranker === 'custom') {
    try { R = customRanker(custom || CUSTOM_EXAMPLE); } catch (e) { onError?.(e as Error); R = RANKERS.get('consensus')!; }
  }
  const clusters = await C.cluster(items);
  const ctx: RankContext = {
    now, affinity, sectionOf,
    sourceCount: new Set(items.filter((i) => !i.signal).map((i) => i.source)).size,
  };
  ctx.meanPlacement = clusters.reduce((n, c) => n + real(c).reduce((m, i) => m + Math.max(0, 1 - (i.rank ?? 30) / 30), 0) / Math.max(real(c).length, 1), 0) / Math.max(clusters.length, 1);
  const score = (c: Cluster) => {
    try { return R.score(c, ctx); } catch (e) { onError?.(e as Error); R = RANKERS.get('consensus')!; return R.score(c, ctx); }
  };
  return clusters
    .map((c) => toArticle(c, score(c)))
    .sort((a, b) => b.score - a.score)
    .slice(0, count);
}

function hashId(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
