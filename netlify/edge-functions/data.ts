// Serves the demo's prebuilt paper and social feed (made by netlify/functions/refresh.ts) from the
// CDN. Images aren't served from here: the page links to the publishers' own.

import { getStore } from '@netlify/blobs';

const json = (body: unknown, status = 200, cache = 'public, max-age=60') => new Response(typeof body === 'string' ? body : JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache, 'netlify-cdn-cache-control': status === 200 ? 'public, s-maxage=300, stale-while-revalidate=600' : 'no-store' },
});

export default async (req: Request) => {
  const url = new URL(req.url);
  const store = getStore('watercooler');
  if (url.pathname === '/api/health') return json({ ok: false, demo: true }, 200, 'no-store');
  if (url.pathname === '/api/edition' || url.pathname === '/api/social') {
    const body = await store.get(url.pathname.slice(5), { type: 'text' });
    return body ? json(body) : json({ pending: true }, 503, 'no-store');
  }
  return new Response('Not found', { status: 404 });
};

export const config = { path: ['/api/health', '/api/edition', '/api/social'] };
