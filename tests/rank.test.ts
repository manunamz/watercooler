// The news rankers: every one scores, orders a sample sensibly, and a ranker you write that
// breaks falls back to Coverage instead of breaking the paper.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RANKERS, rankItems, wilson, customRanker, CUSTOM_EXAMPLE } from '../src/shared/rank.js';
import type { Article, FeedItem } from '../src/shared/types.js';
import type { Cluster } from '../src/shared/rank.js';

const now = Date.parse('2026-11-29T18:00:00Z'), h = 3600e3;
const items = [
  // one story, three outlets, fresh
  { title: 'Senate passes budget bill after late-night vote', url: 'a', source: 'NPR', published: now - 2 * h, rank: 0 },
  { title: 'Budget bill passes Senate in late vote', url: 'b', source: 'Fox News', published: now - 3 * h, rank: 2, image: 'x.jpg' },
  { title: 'Senate budget bill passes late at night', url: 'c', source: 'CBS News', published: now - 1 * h, rank: 1 },
  // one outlet, old
  { title: 'Local bakery wins regional award', url: 'd', source: 'NBC News', published: now - 30 * h, rank: 9 },
  // one outlet, fresh
  { title: 'New museum opens downtown this weekend', url: 'e', source: 'NPR', published: now - 1 * h, rank: 5 },
] as FeedItem[];

for (const r of RANKERS.values()) {
  test(`${r.id}: scores are numbers, and the big fresh story beats the old small one`, async () => {
    const out = await rankItems(items, { ranker: r.id, now });
    for (const a of out) assert.ok(Number.isFinite(a.score), `${r.id} gave ${a.score}`);
    const pos = (url: string) => out.findIndex((a) => a.url === url || a.also!.some((x) => x.url === url));
    if (r.id !== 'latest') assert.ok(pos('a') < pos('d'), `${r.id}: 3-outlet story should beat the old 1-outlet one`);
    assert.ok(r.name && r.blurb, 'every ranker explains itself in Settings');
  });
}

test('latest: newest first', async () => {
  const out = await rankItems(items, { ranker: 'latest', now });
  assert.ok(out.findIndex((a) => a.url === 'd') === out.length - 1);
});

test('wilson: the textbook values', () => {
  assert.equal(wilson(0, 0), 0);
  assert.ok(wilson(1, 1) < wilson(90, 100), '1 of 1 is less certain than 90 of 100');
  assert.ok(Math.abs(wilson(90, 100) - 0.8256) < 0.001);
});

test('edgerank: sections you bring up rise', async () => {
  const sectionOf = (c: Cluster) => (/museum/i.test(c.items[0].title) ? 'Culture' : 'Politics');
  const plain = await rankItems(items, { ranker: 'edgerank', now, sectionOf });
  const keen = await rankItems(items, { ranker: 'edgerank', now, sectionOf, affinity: { Culture: 20 } });
  const where = (out: Article[]) => out.findIndex((a) => a.url === 'e');
  assert.ok(where(keen) <= where(plain));
});

test('your own ranker: the example compiles and runs', async () => {
  const out = await rankItems(items, { ranker: 'custom', custom: CUSTOM_EXAMPLE, now });
  assert.ok(out.every((a) => Number.isFinite(a.score)));
});

test('your own ranker: a syntax error falls back to Coverage and says why', async () => {
  const errors: Error[] = [];
  assert.throws(() => customRanker('return (('));
  const out = await rankItems(items, { ranker: 'custom', custom: 'return ((', now, onError: (e) => errors.push(e) });
  assert.equal(errors.length, 1);
  assert.equal(out.length, 3);
});

test('your own ranker: throwing or returning junk falls back too', async () => {
  for (const code of ['throw new Error("nope")', 'return "ten"']) {
    const errors: Error[] = [];
    const out = await rankItems(items, { ranker: 'custom', custom: code, now, onError: (e) => errors.push(e) });
    assert.ok(errors.length >= 1, code);
    assert.ok(out.every((a) => Number.isFinite(a.score)), code);
  }
});
