// Finds where something someone said is about a story on today's paper, so the words can link to
// it: a quoted headline, or a run of a few words that are distinctive to one story's headline.

import type { Article } from '../shared/types.js';
import { tokens } from './rank.js';

/** A stretch of text that names a story; `weak` when it's a run of its words rather than a quoted headline. */
export interface Mention {
  start: number;
  end: number;
  article: Pick<Article, 'id' | 'title'>;
  weak?: boolean;
}

// words too common in headlines to point at any one story on their own
const BLAND = new Set('year years week day today time people world state states city country government president officials report new first last says help plan deal'.split(' '));

const stem = (w: string) => w.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '').replace(/(ing|ed|es|s)$/, '');

/** Where `text` mentions a story in `articles`: non-overlapping, in order. */
export function findMentions(text: string, articles: Pick<Article, 'id' | 'title'>[]): Mention[] {
  if (!text || !articles?.length) return [];
  const keys = articles.map((a) => {
    // names in the headline (capitalized, past its first word) are what pin a mention to it
    const proper = new Set([...a.title.matchAll(/[\p{L}\p{N}’'-]+/gu)].filter((m, i) => i > 0 && /^\p{Lu}/u.test(m[0])).map((m) => stem(m[0])));
    return { a, proper, tok: new Set(tokens(a.title).filter((t) => t.length > 2 && !BLAND.has(t))) };
  });
  const out: Mention[] = [];

  // 1. quoted headlines: “…” or "…" that match a story's title closely
  for (const m of text.matchAll(/[“"]([^”"]{8,})[”"]/g)) {
    const q = new Set(tokens(m[1]));
    let best: Mention['article'] | null = null, bestS = 0;
    for (const k of keys) {
      const hit = [...k.tok].filter((t) => q.has(t)).length;
      const s = hit / Math.max(1, Math.min(k.tok.size, q.size));
      if (s > bestS) { bestS = s; best = k.a; }
    }
    if (best && bestS >= 0.6) out.push({ start: m.index!, end: m.index! + m[0].length, article: best });
  }

  // 2. a run of two or more of one story's distinctive words, close together
  const words = [...text.matchAll(/[\p{L}\p{N}’'-]+/gu)].map((m) => ({ s: m.index!, e: m.index! + m[0].length, t: stem(m[0]), cap: /^\p{Lu}/u.test(m[0]) }));
  for (const k of keys) {
    if (k.tok.size < 2) continue;
    let run: (typeof words[number] & { i: number })[] = [];
    const flush = () => {
      // two or more of its words, at least one of them telling: a name said as a name, or a long word
      const strong = run.some((w) => (w.cap && k.proper.has(w.t)) || w.t.length >= 6);
      if (strong && new Set(run.map((w) => w.t)).size >= 2) out.push({ start: run[0].s, end: run[run.length - 1].e, article: k.a, weak: true });
      run = [];
    };
    words.forEach((w, i) => {
      if (!k.tok.has(w.t)) return;
      // a gap of more than three words ends the run
      if (run.length && i - run[run.length - 1].i > 4) flush();
      run.push({ ...w, i });
    });
    flush();
  }

  // keep the strongest, earliest, non-overlapping
  out.sort((x, y) => (+!!x.weak - +!!y.weak) || ((y.end - y.start) - (x.end - x.start)));
  const kept: Mention[] = [];
  for (const m of out) if (!kept.some((k) => m.start < k.end && k.start < m.end)) kept.push(m);
  return kept.sort((x, y) => x.start - y.start);
}

const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);

/** HTML for `text` with each mention wrapped in a link that opens the story in the paper. */
export function linkMentions(text: string, articles: Pick<Article, 'id' | 'title'>[]) {
  const ms = findMentions(text, articles);
  let html = '', at = 0;
  for (const m of ms) {
    html += esc(text.slice(at, m.start));
    html += `<a class="mention" href="#" data-story="${esc(m.article.id)}" title="Read it in the paper: ${esc(m.article.title)}">${esc(text.slice(m.start, m.end))}</a>`;
    at = m.end;
  }
  return html + esc(text.slice(at));
}
