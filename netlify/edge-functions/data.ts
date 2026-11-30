// Serves the demo's prebuilt paper and social feed (made by netlify/functions/refresh.ts) from the
// CDN, and the images in them. The image endpoint is not a proxy: it serves only an image the
// current edition or feed shows, so it can't be pointed anywhere else.

import { getStore } from '@netlify/blobs';
import type { Edition, SocialFeed } from '../../src/shared/types.js';

const json = (body: unknown, status = 200, cache = 'public, max-age=60') => new Response(typeof body === 'string' ? body : JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache, 'netlify-cdn-cache-control': status === 200 ? 'public, s-maxage=300, stale-while-revalidate=600' : 'no-store' },
});

let allowed = { at: 0, set: new Set<string>() };
async function allowlist(store: ReturnType<typeof getStore>) {
  if (Date.now() - allowed.at < 120_000) return allowed.set;
  const [edition, social]: [Edition | null, SocialFeed | null] = await Promise.all([store.get('edition', { type: 'json' }), store.get('social', { type: 'json' })]);
  const set = new Set<string>();
  for (const a of edition?.articles || []) if (a.image) set.add(a.image);
  for (const p of social?.posts || []) { if (p.image) set.add(p.image); if (p.author?.avatar) set.add(p.author.avatar); }
  allowed = { at: Date.now(), set };
  return set;
}

export default async (req: Request) => {
  const url = new URL(req.url);
  const store = getStore('watercooler');
  if (url.pathname === '/api/health') return json({ ok: false, demo: true }, 200, 'no-store');
  if (url.pathname === '/api/edition' || url.pathname === '/api/social') {
    const body = await store.get(url.pathname.slice(5), { type: 'text' });
    return body ? json(body) : json({ pending: true }, 503, 'no-store');
  }
  if (url.pathname === '/api/img') {
    const target = url.searchParams.get('url') || '';
    if (!(await allowlist(store)).has(target)) return new Response('Not an image on today’s paper', { status: 403 });
    const r = await fetch(target, { headers: { 'user-agent': 'Mozilla/5.0 Watercooler-demo/0.1', accept: 'image/*' } });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !type.startsWith('image/')) return new Response('No image', { status: 502 });
    return new Response(r.body, { headers: { 'content-type': type, 'cache-control': 'public, max-age=86400', 'netlify-cdn-cache-control': 'public, s-maxage=86400' } });
  }
  return new Response('Not found', { status: 404 });
};

export const config = { path: ['/api/health', '/api/edition', '/api/social', '/api/img'] };
