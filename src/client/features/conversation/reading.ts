// The story on the table, read in full: its text from the article's own page (through the local
// proxy, src/server/article.ts), so the coworkers talk about what it says and not just the headline.
// Without the proxy (the demo site, a plain static page) there's nothing to read, and they go by the
// headline and summary as before.

import { api, hasApi } from '../../net';
import type { Article } from '../../../shared/types';

/** How much of a story goes in a coworker's prompt. */
export const READ_CHARS = 6000;
/** How long the first reply waits for the story before going by its summary. */
const WAIT_MS = 6000;

const texts = new Map<string, Promise<string>>();

/** The page with the story: the article's own, or the one a post links to. */
const pageOf = (a: Article) => (a.post ? a.post.link : a.url);

/** Starts reading a story (once per story); resolves to its text, or '' when there's none to read. */
export function read(a: Article | null | undefined): Promise<string> {
  const url = a && pageOf(a);
  if (!url) return Promise.resolve('');
  let p = texts.get(url);
  if (!p) {
    p = (async () => {
      if (!(await hasApi())) return '';
      const r = await fetch(api(`/api/article?url=${encodeURIComponent(url)}`));
      return r.ok ? ((await r.json()) as { text?: string }).text || '' : '';
    })().catch(() => '');
    texts.set(url, p);
  }
  return p;
}

/** The story's text for a prompt: waits a little for it, then gives up on this turn. */
export async function readFor(a: Article | null | undefined): Promise<string> {
  const text = await Promise.race([read(a), new Promise<string>((r) => setTimeout(() => r(''), WAIT_MS))]);
  return text.length > READ_CHARS ? `${text.slice(0, READ_CHARS).replace(/\s+\S*$/, '')}…` : text;
}
