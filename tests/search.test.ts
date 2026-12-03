// Looking things up: spotting a "SEARCH:" reply as it streams in (prompts.ts), and each search
// engine's request and results (src/shared/search.ts), with the network stubbed out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lookupQuery } from '../src/client/features/conversation/prompts.js';
import { canSearch, resultsText, search } from '../src/shared/search.js';
import type { CallInit, Http } from '../src/shared/http.js';

test('a SEARCH line is spotted once it is whole, and anything else is a normal reply', () => {
  assert.deepEqual(lookupQuery('', false), { state: 'wait' });
  assert.deepEqual(lookupQuery('SEA', false), { state: 'wait' });
  assert.deepEqual(lookupQuery('SEARCH: Nidal Ha', false), { state: 'wait' });
  assert.deepEqual(lookupQuery('SEARCH: Nidal Hasan\n', false), { state: 'yes', q: 'Nidal Hasan' });
  assert.deepEqual(lookupQuery('SEARCH: "Nidal Hasan"', true), { state: 'yes', q: 'Nidal Hasan' });
  assert.deepEqual(lookupQuery('<think>maybe I should SEARCH</think>\n**SEARCH:** <Fort Hood>\n', false), { state: 'yes', q: 'Fort Hood' });
  assert.deepEqual(lookupQuery('<think>hmm', false), { state: 'wait' });
  assert.deepEqual(lookupQuery('FEEL: amused 0.5\n', false), { state: 'no' });
  assert.deepEqual(lookupQuery('Sure', false), { state: 'no' });
  assert.deepEqual(lookupQuery('SEARCH:\n', false), { state: 'no' });
});

test('searching needs an engine, and its key or address', () => {
  assert.equal(canSearch({ engine: 'off' }), false);
  assert.equal(canSearch({ engine: 'wikipedia' }), true);
  assert.equal(canSearch({ engine: 'brave' }), false);
  assert.equal(canSearch({ engine: 'brave', braveKey: 'k' }), true);
  assert.equal(canSearch({ engine: 'searxng', searxUrl: 'http://localhost:8888' }), true);
});

function stub(body: unknown) {
  const calls: { url: string; init: CallInit }[] = [];
  const http: Http = {
    get: () => { throw new Error('not used'); },
    call: async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify(body), { status: 200 }); },
  };
  return { http, calls };
}

test('Wikipedia: its articles in search order, with their introductions', async () => {
  const { http, calls } = stub({ query: { pages: { 2: { title: 'B', fullurl: 'https://w/B', extract: 'Bee.', index: 2 }, 1: { title: 'A', fullurl: 'https://w/A', extract: 'Ay.', index: 1 } } } });
  const r = await search({ engine: 'wikipedia' }, 'a b', http);
  assert.deepEqual(r.map((x) => x.title), ['A', 'B']);
  assert.match(calls[0].url, /^https:\/\/en\.wikipedia\.org\/w\/api\.php\?.*gsrsearch=a%20b/);
  assert.equal(calls[0].init.method, 'GET');
  assert.match(calls[0].init.headers!['api-user-agent'], /Watercooler/);
});

test('Brave Search sends the key, and SearXNG its own address', async () => {
  const brave = stub({ web: { results: [{ title: '<b>Hi</b>', url: 'https://x', description: 'one &amp; two', extra_snippets: ['three'] }] } });
  const r = await search({ engine: 'brave', braveKey: 'sekret' }, 'hi', brave.http);
  assert.deepEqual(r, [{ title: 'Hi', url: 'https://x', snippet: 'one & two three' }]);
  assert.equal(brave.calls[0].init.headers!['x-subscription-token'], 'sekret');
  await assert.rejects(search({ engine: 'brave' }, 'hi', brave.http), /API key/);

  const searx = stub({ results: [{ title: 'T', url: 'https://t', content: 'c' }] });
  assert.deepEqual(await search({ engine: 'searxng', searxUrl: 'http://localhost:8888/' }, 'q', searx.http), [{ title: 'T', url: 'https://t', snippet: 'c' }]);
  assert.match(searx.calls[0].url, /^http:\/\/localhost:8888\/search\?format=json&q=q$/);
});

test('results read as something they looked up, or as nothing found', () => {
  assert.match(resultsText('x', [{ title: 'T', url: 'u', snippet: 's' }]), /You looked up "x".*\n1\. T \(u\): s/);
  assert.match(resultsText('x', []), /found nothing useful/);
});
