// Talks to the local API (src/server/api.ts) when it's there; the game still runs
// as a static page without it, with fewer feeds and only CORS-friendly models.

import { directCall, type CallInit, type Http } from '../shared/http';
import { DEMO } from './demo';

let apiOk: boolean | null = null;

export function api(path: string) { return path; }

// locally, images come through the server (so the cooler's screen can draw them); the demo site
// links straight to the publishers' images instead of serving copies
export function proxied(url: string) { return url && !DEMO ? api(`/api/img?url=${encodeURIComponent(url)}`) : ''; }

export async function hasApi(): Promise<boolean> {
  if (DEMO) return false; // the demo site has no proxy
  if (apiOk !== null) return apiOk;
  try {
    const r = await fetch('/api/health', { cache: 'no-store' });
    apiOk = r.ok && (await r.json()).ok === true;
  } catch { apiOk = false; }
  return apiOk;
}

// POST through the proxy (streams back), or straight to the provider.
export async function llmFetch(url: string, init: CallInit): Promise<Response> {
  if (await hasApi()) {
    const { headers = {}, body, signal, method = 'POST' } = init;
    return fetch('/api/llm', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, headers, body, method }), signal });
  }
  return directCall(url, init);
}

/** How shared code reaches the network from the page (see Http): public URLs through the feed fetcher. */
export const pageHttp: Http = {
  get: async (url) => fetch((await hasApi()) ? api(`/api/feed?url=${encodeURIComponent(url)}`) : url),
  call: llmFetch,
};
