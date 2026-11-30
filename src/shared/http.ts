/**
 * How shared code reaches the network. In the page that's through the local proxy when it's
 * running (src/client/net.ts); on a server, or a page without one, it's straight to the URL.
 */

/** A request that carries a login or a body (a model, a Bluesky session): see llmFetch. */
export interface CallInit {
  headers?: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
  method?: string;
}

export interface Http {
  /** A public URL (a feed, a public API). */
  get(url: string): Promise<Response>;
  /** A call with headers or a JSON body; POST unless `method` says otherwise. */
  call(url: string, init: CallInit): Promise<Response>;
}

/** A call made straight to its URL, with its body as JSON. */
export function directCall(url: string, { headers = {}, body, signal, method = 'POST' }: CallInit): Promise<Response> {
  return fetch(url, { method, headers: { 'content-type': 'application/json', ...headers }, body: method === 'GET' ? undefined : JSON.stringify(body), signal });
}

/** Everything straight to its URL: a server, which has no cross-origin rules to get around. */
export const directHttp: Http = { get: (url) => fetch(url), call: directCall };
