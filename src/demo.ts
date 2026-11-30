// The hosted demo (built with VITE_DEMO=1, deployed to Netlify): the paper and the social feed are
// put together on a schedule by the site (netlify/functions/refresh.ts) and read from /api/edition
// and /api/social. No proxy: coworkers run on scripted lines, and the note points to the project
// for hooking up your own models.

import type { Edition, SocialFeed } from './shared/types.js';

export const DEMO = import.meta.env?.VITE_DEMO === '1';
export const REPO_URL = import.meta.env?.VITE_REPO_URL || '';

/** The "run it yourself" note, as HTML. */
export function demoNote() {
  const link = REPO_URL ? `<a href="${REPO_URL}" target="_blank" rel="noopener noreferrer">run it yourself</a>` : 'run it yourself';
  return `This is the online demo: coworkers use scripted lines. To have them talk with real models (a hosted one or one on your own computer), ${link}.`;
}

/** Reads one of the site's prebuilt files: /api/edition or /api/social. */
export async function demoData(name: 'edition'): Promise<Edition>;
export async function demoData(name: 'social'): Promise<SocialFeed>;
export async function demoData(name: string): Promise<unknown> {
  const r = await fetch(`/api/${name}`, { cache: 'no-cache' });
  if (!r.ok) throw new Error(r.status === 503 ? 'the first edition is still being put together' : `${r.status}`);
  return r.json();
}
