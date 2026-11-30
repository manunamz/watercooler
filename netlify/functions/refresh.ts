// Puts together the demo's paper and social feed every half hour and keeps them in Netlify Blobs
// for the edge function (netlify/edge-functions/data.ts) to serve. Nothing here takes a URL from a
// visitor: it fetches only the built-in feed list and the articles those feeds link to.

import { getStore } from '@netlify/blobs';
import { buildEdition, buildSocial } from '../../src/server/pipeline.js';

export async function refresh() {
  const store = getStore('watercooler');
  const [edition, social] = await Promise.allSettled([buildEdition({ budgetMs: 20_000 }), buildSocial()]);
  const done: Record<string, number | string> = {};
  if (edition.status === 'fulfilled') { await store.setJSON('edition', edition.value); done.edition = edition.value.articles.length; }
  else done.editionError = String(edition.reason?.message || edition.reason);
  if (social.status === 'fulfilled' && social.value.posts.length) { await store.setJSON('social', social.value); done.social = social.value.posts.length; }
  else done.socialError = social.status === 'rejected' ? String(social.reason?.message || social.reason) : 'no posts';
  return done;
}

export default async () => {
  const done = await refresh();
  console.log('watercooler refresh', done);
  return new Response(JSON.stringify(done), { headers: { 'content-type': 'application/json' } });
};

export const config = { schedule: '*/30 * * * *' };
