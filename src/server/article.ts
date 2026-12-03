// Reads a story's own page for its text, so the coworkers can talk about what it says and not just
// its headline. The article body from the page's structured data when it has one (most news sites
// do), or else the paragraphs of the part of the page that holds the most of them.

import { DOMParser } from 'linkedom';

/** Most of an article that's kept: enough for a long story, short of a whole page of comments. */
export const MAX_ARTICLE = 12_000;

/** The part of linkedom's HTML document this reads (the server has no DOM types). */
interface Node { textContent: string | null; querySelectorAll(sel: string): Iterable<Node>; remove(): void }
interface Doc extends Node { body: Node | null }

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The articleBody in the page's JSON-LD, if it has one worth reading. */
function ldBody(doc: Doc): string {
  let best = '';
  const walk = (x: unknown): void => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(walk); return; }
    const o = x as Record<string, unknown>;
    if (typeof o.articleBody === 'string' && o.articleBody.length > best.length) best = o.articleBody;
    Object.values(o).forEach(walk);
  };
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try { walk(JSON.parse(s.textContent || '')); } catch { /* not JSON after all */ }
  }
  return best.length > 300 ? clean(best) : '';
}

// the page's own furniture that turns up in paragraphs: photo captions, app and newsletter plugs, sign-offs
const JUNK = /\b(hide|toggle) caption\b|^click here\b|\bsign up for\b|\bnewsletter\b|\ball rights reserved\b|not an NPR employee/i;
const paragraphs = (el: Node) => [...el.querySelectorAll('p')].map((p) => clean(p.textContent || '')).filter((t) => t.length >= 40 && !JUNK.test(t));
const size = (ps: string[]) => ps.reduce((n, p) => n + p.length, 0);

/** The paragraphs of the part of the page that holds the story. */
function domBody(doc: Doc): string {
  for (const el of doc.querySelectorAll('script, style, noscript, svg, nav, header, footer, aside, form, iframe, figure, [role="navigation"], [aria-hidden="true"]')) el.remove();
  const body = doc.body;
  if (!body) return '';
  const most = size(paragraphs(body));
  // the narrowest container that holds most of the page's paragraphs (the story, not the sidebars)
  const candidates = ['[itemprop="articleBody"]', 'article', 'main', '[role="main"]'].flatMap((sel) => [...doc.querySelectorAll(sel)]);
  let ps = paragraphs(body);
  for (const el of candidates) {
    const mine = paragraphs(el);
    if (size(mine) >= most * 0.5 && size(mine) >= 300) { ps = mine; break; }
  }
  return [...new Set(ps)].join('\n\n');
}

/** The text of the article on a page: empty when there isn't one to find (a video, a paywall). */
export function articleText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html') as unknown as Doc;
  const text = ldBody(doc) || domBody(doc);
  return text.length > MAX_ARTICLE ? `${text.slice(0, MAX_ARTICLE).replace(/\s+\S*$/, '')}…` : text;
}
