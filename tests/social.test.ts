// The X source: the request it makes with your own bearer token, how posts come out, and the
// errors it explains (X needs a paid plan to read, and its rate limits are tight).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Http, CallInit } from '../src/shared/http';
import { loadSocial, xPosts, X_API } from '../src/shared/social';
import type { SocialSettings } from '../src/shared/types';

function fakeHttp(replies: Record<string, { status?: number; body: unknown }>) {
  const calls: { url: string; init: CallInit }[] = [];
  const http: Http = {
    get: async () => new Response('{}'),
    call: async (url, init) => {
      calls.push({ url, init });
      const key = Object.keys(replies).find((k) => url.includes(k));
      const r = key ? replies[key] : { status: 404, body: {} };
      return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } });
    },
  };
  return { http, calls };
}

const page = {
  data: [{ id: '111', text: 'Launch window opens tonight https://t.co/abc', author_id: 'u1', created_at: '2026-11-30T12:00:00Z', public_metrics: { like_count: 40, retweet_count: 5, reply_count: 2 }, attachments: { media_keys: ['m1'] } }],
  includes: { users: [{ id: 'u1', name: 'NASA', username: 'NASA', profile_image_url: 'https://pbs.twimg.com/a.jpg' }], media: [{ media_key: 'm1', type: 'photo', url: 'https://pbs.twimg.com/m.jpg' }] },
};
const xOnly = (src: Record<string, unknown>): SocialSettings => ({ show: true, refreshMins: 30, sources: [{ id: 'x1', type: 'x', enabled: true, bearer: 'TOKEN', ...src }] });

test('x: one account looks up the handle once, then reads its posts with the bearer token', async () => {
  const { http, calls } = fakeHttp({ '/users/by/username/nasa': { body: { data: { id: 'u1' } } }, '/users/u1/tweets': { body: page } });
  const feed = await loadSocial(xOnly({ mode: 'account', actor: '@NASA' }), http);
  assert.deepEqual(feed.errors, []);
  assert.equal(calls[0].url, `${X_API}/users/by/username/nasa`);
  assert.match(calls[1].url, /\/users\/u1\/tweets\?max_results=40&exclude=replies,retweets&tweet\.fields=/);
  for (const c of calls) { assert.equal(c.init.method, 'GET'); assert.equal(c.init.headers?.authorization, 'Bearer TOKEN'); }
  const [p] = feed.posts;
  assert.equal(p.network, 'x');
  assert.equal(p.text, 'Launch window opens tonight');
  assert.equal(p.url, 'https://x.com/NASA/status/111');
  assert.equal(p.author.handle, '@NASA');
  assert.equal(p.image, 'https://pbs.twimg.com/m.jpg');
  assert.deepEqual([p.likes, p.reposts, p.replies], [40, 5, 2]);
  // the handle's id is remembered: a second load skips the lookup
  calls.length = 0;
  await loadSocial(xOnly({ mode: 'account', actor: 'nasa' }), http);
  assert.ok(!calls.some((c) => c.url.includes('/users/by/username/')));
});

test('x: lists and searches', async () => {
  const { http, calls } = fakeHttp({ '/lists/123/tweets': { body: page }, '/tweets/search/recent': { body: page } });
  assert.equal((await loadSocial(xOnly({ mode: 'list', listId: '123' }), http)).posts.length, 1);
  assert.equal((await loadSocial(xOnly({ mode: 'search', query: '#news' }), http)).posts.length, 1);
  assert.match(calls[1].url, /query=%23news%20-is%3Aretweet%20-is%3Areply%20lang%3Aen/);
});

test('x: errors say what to do', async () => {
  for (const [status, want] of [[401, /token is invalid/], [403, /paid API plan/], [429, /rate limit/]] as const) {
    const { http } = fakeHttp({ '/lists/1/tweets': { status, body: { title: 'nope' } } });
    const feed = await loadSocial(xOnly({ mode: 'list', listId: '1' }), http);
    assert.equal(feed.posts.length, 0);
    assert.match(feed.errors[0], want);
  }
  const { http } = fakeHttp({});
  const feed = await loadSocial({ show: true, refreshMins: 30, sources: [{ id: 'x', type: 'x', enabled: true, mode: 'search', query: 'a' }] }, http);
  assert.match(feed.errors[0], /bearer token/);
});

test('x: a page with no posts is just empty', () => {
  assert.deepEqual(xPosts({}), []);
});

// --- breaking news ------------------------------------------------------------------------------------
import { BREAKING_OUTLETS, defaultSocial } from '../src/shared/social';
import { useXmlParser } from '../src/shared/feeds';
import { DOMParser } from 'linkedom';

useXmlParser((text) => new DOMParser().parseFromString(text, 'text/xml') as unknown as ReturnType<Parameters<typeof useXmlParser>[0]>);

const rssOf = (items: [string, string, number][]) => `<?xml version="1.0"?><rss><channel>${items.map(([title, link, ago]) => `<item><title>${title}</title><link>${link}</link><pubDate>${new Date(Date.now() - ago * 3600e3).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`;

function feedHttp(byOutlet: Record<string, string>): Http {
  return {
    get: async (url) => {
      const o = BREAKING_OUTLETS.find((x) => x.url === url);
      return o && byOutlet[o.id] ? new Response(byOutlet[o.id]) : new Response('', { status: 404 });
    },
    call: async () => new Response('{}'),
  };
}

test('breaking: is the only default, and one story from several outlets is one item', async () => {
  const d = defaultSocial();
  assert.deepEqual(d.sources.map((s) => s.type), ['breaking']);
  const http = feedHttp({
    fox: rssOf([['Senate passes stopgap spending bill hours before shutdown deadline', 'https://fox/1', 1]]),
    npr: rssOf([['Senate passes stopgap spending bill ahead of shutdown deadline', 'https://npr/1', 2], ['Old story from yesterday morning', 'https://npr/2', 30]]),
    bbc: rssOf([['Volcano erupts in Iceland, flights diverted', 'https://bbc/1', 0.5]]),
  });
  const feed = await loadSocial(d, http);
  assert.deepEqual(feed.errors, []);
  assert.equal(feed.posts.length, 2, 'the two Senate headlines merge; the 30-hour-old one is dropped');
  const senate = feed.posts.find((p) => /Senate/.test(p.text))!;
  assert.equal(senate.network, 'breaking');
  assert.equal(senate.author.name, 'NPR', 'credited to whoever had it first');
  assert.equal(senate.author.handle, '+1 more');
  assert.deepEqual(senate.outlets, ['NPR', 'Fox News']);
  assert.equal(feed.posts[0].text.startsWith('Volcano'), true, 'newest first');
});

test('breaking: only the outlets picked, and a clear error when nothing is fresh', async () => {
  const http = feedHttp({ fox: rssOf([['Only Fox has this one today', 'https://fox/9', 1]]), npr: rssOf([['Stale NPR story from last week', 'https://npr/9', 100]]) });
  const npr = await loadSocial({ show: true, refreshMins: 10, sources: [{ id: 'b', type: 'breaking', enabled: true, outlets: ['npr'] }] }, http);
  assert.equal(npr.posts.length, 0);
  assert.match(npr.errors[0], /nothing new in the last 12 hours/);
  const fox = await loadSocial({ show: true, refreshMins: 10, sources: [{ id: 'b', type: 'breaking', enabled: true, outlets: ['fox'] }] }, http);
  assert.equal(fox.posts[0].author.name, 'Fox News');
});

/** Answers GETs whose URL contains a key, and remembers what was asked for. */
function getHttp(replies: Record<string, unknown>) {
  const calls: { url: string }[] = [];
  const http: Http = {
    get: async (url) => { calls.push({ url }); const k = Object.keys(replies).find((x) => url.includes(x)); return k ? new Response(JSON.stringify(replies[k])) : new Response('', { status: 404 }); },
    call: async () => new Response('{}'),
  };
  return { http, calls };
}

test('hacker news: newest stories by default, the thread as the post and the article as its link', async () => {
  const { http, calls } = getHttp({ 'hn.algolia.com': { hits: [
    { objectID: '1', title: 'Show HN: a tiny database', url: 'https://www.example.com/db', author: 'ada', points: 12, num_comments: 3, created_at_i: 1_800_000_000 },
    { objectID: '2', author: 'nobody', created_at_i: 1_800_000_100 },
  ] } });
  const { posts } = await loadSocial({ show: true, sources: [{ id: 'hn', type: 'hn', enabled: true }] } as SocialSettings, http);
  assert.match(calls[0].url, /search_by_date\?tags=story/);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, 'https://news.ycombinator.com/item?id=1');
  assert.equal(posts[0].link, 'https://www.example.com/db');
  assert.equal(posts[0].author.handle, 'example.com');
  assert.equal(posts[0].likes, 12);
  await loadSocial({ show: true, sources: [{ id: 'hn', type: 'hn', mode: 'front', enabled: true }] } as SocialSettings, http);
  assert.match(calls[1].url, /search\?tags=front_page/);
});

test('lobsters: newest by default, tags as the handle', async () => {
  const { http, calls } = getHttp({ 'lobste.rs': [
    { short_id: 'ab', title: 'Rust 2.0 notes', url: 'https://example.org/r', comments_url: 'https://lobste.rs/s/ab', submitter_user: 'grace', score: 7, comment_count: 2, created_at: '2026-11-30T10:00:00-06:00', tags: ['rust', 'release'] },
  ] });
  const { posts } = await loadSocial({ show: true, sources: [{ id: 'l', type: 'lobsters', enabled: true }] } as SocialSettings, http);
  assert.match(calls[0].url, /lobste\.rs\/newest\.json/);
  assert.equal(posts[0].author.name, 'grace');
  assert.equal(posts[0].author.handle, '#rust #release');
  assert.equal(posts[0].url, 'https://lobste.rs/s/ab');
});
