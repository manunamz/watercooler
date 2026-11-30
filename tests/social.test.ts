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
