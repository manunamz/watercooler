// Local API used by both the Vite dev server and `yarn start`.
// It exists because browsers can't read most RSS feeds, article pages or LLM
// endpoints cross-origin. It is meant to run on localhost only.

import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';

export const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Watercooler/0.1';
const MAX_HTML = 700_000;
const MAX_IMG = 8_000_000;

/** A small cache that drops the least recently used entry, and anything past its time. */
class Lru<V> {
  max: number;
  map: Map<string, { value: V; expires: number }>;

  constructor(max: number) { this.max = max; this.map = new Map(); }
  get(k: string): V | undefined {
    const hit = this.map.get(k);
    if (!hit) return undefined;
    if (hit.expires < Date.now()) { this.map.delete(k); return undefined; }
    this.map.delete(k); this.map.set(k, hit);
    return hit.value;
  }
  set(k: string, value: V, ttlMs: number) {
    this.map.set(k, { value, expires: Date.now() + ttlMs });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value!);
  }
}

/** What a page's meta tags say about it. */
export interface PageMeta {
  image: string;
  description: string;
  title: string;
  site: string;
}

const feedCache = new Lru<string>(120);
const metaCache = new Lru<PageMeta>(2000);
const imgCache = new Lru<{ type: string; body: Buffer }>(300);

function httpUrl(raw: unknown) {
  try {
    const u = new URL(String(raw));
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
  } catch { return null; }
}

export async function fetchWithTimeout(url: string | URL, opts: RequestInit = {}, ms = 12_000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { redirect: 'follow', ...opts, signal: ctl.signal });
  } finally { clearTimeout(t); }
}

export async function readCapped(res: Response, cap: number) {
  const reader = res.body!.getReader();
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); size += value.length;
    if (size >= cap) { reader.cancel().catch(() => {}); break; }
  }
  return Buffer.concat(chunks);
}

function send(res: ServerResponse, status: number, body: unknown, type = 'application/json', extra: Record<string, string> = {}) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function decodeEntities(s: string) {
  return s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|#39);/gi, (m, e: string) => {
    const l = e.toLowerCase();
    if (l === 'amp') return '&'; if (l === 'lt') return '<'; if (l === 'gt') return '>';
    if (l === 'quot') return '"'; if (l === 'apos' || l === '#39') return "'";
    if (l.startsWith('#x')) return String.fromCodePoint(parseInt(l.slice(2), 16));
    if (l.startsWith('#')) return String.fromCodePoint(parseInt(l.slice(1), 10));
    return m;
  });
}

function metaTag(html: string, names: string[]) {
  for (const name of names) {
    const re1 = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${name}["'][^>]*?content=["']([^"']+)["']`, 'i');
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*?(?:property|name|itemprop)=["']${name}["']`, 'i');
    const m = html.match(re1) || html.match(re2);
    if (m) return decodeEntities(m[1].trim());
  }
  return '';
}

export function parseMeta(html: string, base: string): PageMeta {
  const abs = (u: string) => { try { return u ? new URL(u, base).href : ''; } catch { return ''; } };
  let image = metaTag(html, ['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src', 'image']);
  if (!image) {
    const link = html.match(/<link[^>]+rel=["']image_src["'][^>]*href=["']([^"']+)["']/i);
    if (link) image = link[1];
  }
  const titleTag = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  return {
    image: abs(image),
    description: metaTag(html, ['og:description', 'twitter:description', 'description']),
    title: metaTag(html, ['og:title', 'twitter:title']) || (titleTag ? decodeEntities(titleTag[1].trim()) : ''),
    site: metaTag(html, ['og:site_name', 'application-name']),
  };
}

async function handleFeed(u: URL, res: ServerResponse) {
  const key = u.href;
  let text = feedCache.get(key);
  if (text === undefined) {
    const r = await fetchWithTimeout(u, { headers: { 'user-agent': UA, accept: 'application/rss+xml, application/atom+xml, application/feed+json, application/json, text/xml, */*' } });
    if (!r.ok) return send(res, 502, { error: `upstream ${r.status}` });
    text = (await readCapped(r, 4_000_000)).toString('utf8');
    feedCache.set(key, text, 5 * 60_000);
  }
  send(res, 200, text, 'text/plain; charset=utf-8');
}

async function handleMeta(u: URL, res: ServerResponse) {
  const key = u.href;
  let meta = metaCache.get(key);
  if (meta === undefined) {
    try {
      const r = await fetchWithTimeout(u, { headers: { 'user-agent': UA, accept: 'text/html,*/*' } }, 9_000);
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !/html|xml/.test(type)) meta = { image: '', description: '', title: '', site: '' };
      else meta = parseMeta((await readCapped(r, MAX_HTML)).toString('utf8'), r.url || u.href);
    } catch { meta = { image: '', description: '', title: '', site: '' }; }
    metaCache.set(key, meta, 6 * 3600_000);
  }
  send(res, 200, meta);
}

async function handleImg(u: URL, res: ServerResponse) {
  const key = u.href;
  let hit = imgCache.get(key);
  if (hit === undefined) {
    const r = await fetchWithTimeout(u, { headers: { 'user-agent': UA, accept: 'image/avif,image/webp,image/*,*/*;q=0.8', referer: u.origin + '/' } });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !type.startsWith('image/')) return send(res, 502, { error: `upstream ${r.status} ${type}` });
    hit = { type, body: await readCapped(r, MAX_IMG) };
    imgCache.set(key, hit, 24 * 3600_000);
  }
  res.writeHead(200, { 'content-type': hit.type, 'cache-control': 'public, max-age=86400' });
  res.end(hit.body);
}

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c: Buffer) => { data += c; if (data.length > 2_000_000) reject(new Error('body too large')); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

// Forwards an LLM request and streams the response straight back.
async function handleLlm(req: IncomingMessage, res: ServerResponse) {
  const { url, headers = {}, body, method = 'POST' } = await readJson(req) as { url?: unknown; headers?: Record<string, string>; body?: unknown; method?: string };
  const u = httpUrl(url);
  if (!u) return send(res, 400, { error: 'bad url' });
  const ctl = new AbortController();
  res.on('close', () => ctl.abort());
  let r: Response;
  try {
    r = await fetch(u, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      signal: ctl.signal,
    });
  } catch (e) {
    const err = e as Error & { cause?: { code?: string } };
    return send(res, 502, { error: `could not reach ${u.host}: ${err.cause?.code || err.message}` });
  }
  res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/octet-stream', 'cache-control': 'no-store' });
  if (!r.body) return res.end();
  Readable.fromWeb(r.body as WebReadableStream<Uint8Array>).on('error', () => res.end()).pipe(res);
}

const demoCache: Record<string, { at: number; body: string }> = {};
async function handleDemoData(name: string, res: ServerResponse) {
  const hit = demoCache[name];
  if (!hit || Date.now() - hit.at > 30 * 60_000) {
    const { buildEdition, buildSocial } = await import('./pipeline.js');
    demoCache[name] = { at: Date.now(), body: JSON.stringify(name === 'edition' ? await buildEdition() : await buildSocial()) };
  }
  send(res, 200, demoCache[name].body);
}

export function apiMiddleware() {
  return async (req: IncomingMessage, res: ServerResponse, next?: () => void) => {
    if (!req.url!.startsWith('/api/')) return next?.();
    const url = new URL(req.url!, 'http://local');
    try {
      if (url.pathname === '/api/health') return send(res, 200, { ok: true });
      if (url.pathname === '/api/llm' && req.method === 'POST') return await handleLlm(req, res);
      // the hosted demo's prebuilt paper and feed, made here on demand so the demo build runs locally
      if (url.pathname === '/api/edition' || url.pathname === '/api/social') return await handleDemoData(url.pathname.slice(5), res);
      const target = httpUrl(url.searchParams.get('url') || '');
      if (!target) return send(res, 400, { error: 'missing or bad url' });
      if (url.pathname === '/api/feed') return await handleFeed(target, res);
      if (url.pathname === '/api/meta') return await handleMeta(target, res);
      if (url.pathname === '/api/img') return await handleImg(target, res);
      send(res, 404, { error: 'not found' });
    } catch (e) {
      const err = e as Error;
      if (!res.headersSent) send(res, 502, { error: err.name === 'AbortError' ? 'timeout' : err.message });
      else res.end();
    }
  };
}
