// Talks to the local API (server/api.ts) when it's there; the game still runs
// as a static page without it, with fewer feeds and only CORS-friendly models.

import { DEMO } from './demo.js';

let apiOk: boolean | null = null;

export function api(path: string) { return path; }

export async function hasApi(): Promise<boolean> {
  if (DEMO) return false; // the demo site has no proxy
  if (apiOk !== null) return apiOk;
  try {
    const r = await fetch('/api/health', { cache: 'no-store' });
    apiOk = r.ok && (await r.json()).ok === true;
  } catch { apiOk = false; }
  return apiOk;
}

/** A request to a model or an API that needs auth headers. */
export interface LlmRequest {
  headers?: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
  method?: string;
}

// POST through the proxy (streams back), or straight to the provider.
export async function llmFetch(url: string, { headers = {}, body, signal, method = 'POST' }: LlmRequest): Promise<Response> {
  if (await hasApi()) {
    return fetch('/api/llm', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, headers, body, method }), signal });
  }
  return fetch(url, { method, headers: { 'content-type': 'application/json', ...headers }, body: method === 'GET' ? undefined : JSON.stringify(body), signal });
}
