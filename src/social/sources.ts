// Social posts for the feed rail: Bluesky and Mastodon (open APIs; public feeds need no login,
// your own home timeline takes an app password or token), and any RSS / Atom feed read as posts.
// Every network's posts come out in one shape:
//   { id, network, author: { name, handle, avatar }, text, url, image, createdAt, likes, reposts, replies }
// X, Facebook and Instagram have no API for reading a personal feed (X's is paid), so they're not here.

import { api, hasApi, llmFetch } from '../net.js';
import { cleanText, parseFeed } from '../news/feeds.js';
import { DEMO, demoData } from '../demo.js';

export const NETWORKS = {
  bluesky: { name: 'Bluesky', icon: '🦋' },
  mastodon: { name: 'Mastodon', icon: '🐘' },
  rss: { name: 'Feed', icon: '📡' },
};

const BSKY_PUBLIC = 'https://public.api.bsky.app/xrpc';
/** Bluesky's own "Discover" feed: popular posts, no login needed. */
export const BSKY_DISCOVER = 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot';

export function defaultSocial() {
  return {
    show: true,
    refreshMins: 10,
    sources: [
      { id: 'bsky-discover', type: 'bluesky', mode: 'feed', feed: BSKY_DISCOVER, name: 'Bluesky Discover', enabled: true },
      { id: 'masto-trends', type: 'mastodon', mode: 'trends', instance: 'mastodon.social', name: 'Trending on mastodon.social', enabled: true },
    ],
  };
}

async function getJson(url, headers?) {
  // authenticated calls go through the proxy's passthrough; public ones through the feed fetcher
  if (headers) {
    const r = await llmFetch(url, { method: 'GET', headers });
    if (!r.ok) throw new Error(`${r.status}`);
    return r.json();
  }
  const r = await fetch((await hasApi()) ? api(`/api/feed?url=${encodeURIComponent(url)}`) : url);
  if (!r.ok) throw new Error(`${r.status}`);
  return JSON.parse(await r.text());
}

// --- Bluesky ---------------------------------------------------------------------------------------

const sessions = new Map();
async function bskySession(src) {
  const key = `${src.handle}|${src.appPassword}`;
  if (sessions.has(key)) return sessions.get(key);
  const r = await llmFetch('https://bsky.social/xrpc/com.atproto.server.createSession', { body: { identifier: src.handle, password: src.appPassword } });
  if (!r.ok) throw new Error(r.status === 401 ? 'Bluesky login failed (use an app password)' : `${r.status}`);
  const s = await r.json();
  sessions.set(key, s);
  return s;
}

// Bluesky's moderation labels for adult or graphic posts: those never reach the feed
const BSKY_HIDE = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore', 'sexual-figurative', 'nsfl', '!hide', '!warn']);
const bskyHidden = (item) => [...(item.post.labels || []), ...(item.post.author?.labels || [])].some((l) => BSKY_HIDE.has(l.val));

function bskyPost(item) {
  const p = item.post;
  const e = p.embed || {};
  const media = e.media || e;
  const image = media.images?.[0]?.thumb || media.external?.thumb || e.external?.thumb || '';
  const rkey = p.uri.split('/').pop();
  const author = p.author || {};
  return {
    id: `bsky:${p.uri}`,
    network: 'bluesky',
    author: { name: author.displayName || author.handle, handle: `@${author.handle}`, avatar: author.avatar || '' },
    text: p.record?.text || '',
    url: `https://bsky.app/profile/${author.handle}/post/${rkey}`,
    link: media.external?.uri || e.external?.uri || '',
    image,
    createdAt: Date.parse(p.record?.createdAt || p.indexedAt) || 0,
    likes: p.likeCount || 0, reposts: p.repostCount || 0, replies: p.replyCount || 0,
    repostedBy: item.reason?.by?.displayName || item.reason?.by?.handle || '',
  };
}

async function bluesky(src) {
  if (src.mode === 'timeline') {
    const s = await bskySession(src);
    const j = await getJson(`${s.didDoc?.service?.[0]?.serviceEndpoint || 'https://bsky.social'}/xrpc/app.bsky.feed.getTimeline?limit=40`, { authorization: `Bearer ${s.accessJwt}` });
    return j.feed.filter((x) => !bskyHidden(x)).map(bskyPost);
  }
  if (src.mode === 'author') {
    const j = await getJson(`${BSKY_PUBLIC}/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(src.actor.replace(/^@/, ''))}&limit=30&filter=posts_no_replies`);
    return j.feed.filter((x) => !bskyHidden(x)).map(bskyPost);
  }
  const j = await getJson(`${BSKY_PUBLIC}/app.bsky.feed.getFeed?feed=${encodeURIComponent(src.feed || BSKY_DISCOVER)}&limit=40`);
  return j.feed.filter((x) => !bskyHidden(x)).map(bskyPost);
}

// --- Mastodon --------------------------------------------------------------------------------------

function mastoPost(st, instance) {
  const s = st.reblog || st;
  const a = s.account || {};
  const media = s.media_attachments?.find((m) => m.type === 'image' || m.type === 'gifv');
  return {
    id: `masto:${s.uri || s.id}`,
    network: 'mastodon',
    author: { name: a.display_name || a.username, handle: `@${a.acct?.includes('@') ? a.acct : `${a.acct}@${instance}`}`, avatar: a.avatar_static || a.avatar || '' },
    // inline tags (hashtag and mention links) go without leaving a gap; paragraphs and breaks become spaces
    text: cleanText(String(s.content || '').replace(/<\/?(span|a)\b[^>]*>/gi, '').replace(/<br\s*\/?>|<\/p>/gi, ' '), 600),
    url: s.url || s.uri,
    link: s.card?.url || '',
    image: media?.preview_url || s.card?.image || '',
    createdAt: Date.parse(s.created_at) || 0,
    likes: s.favourites_count || 0, reposts: s.reblogs_count || 0, replies: s.replies_count || 0,
    repostedBy: st.reblog ? (st.account?.display_name || st.account?.username) : '',
  };
}

async function mastodon(src) {
  const inst = (src.instance || 'mastodon.social').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const base = `https://${inst}/api/v1`;
  let list;
  if (src.mode === 'home') list = await getJson(`${base}/timelines/home?limit=40`, { authorization: `Bearer ${src.token}` });
  else if (src.mode === 'tag') list = await getJson(`${base}/timelines/tag/${encodeURIComponent((src.tag || 'news').replace(/^#/, ''))}?limit=40`);
  else if (src.mode === 'local') list = await getJson(`${base}/timelines/public?local=true&limit=40`);
  else list = await getJson(`${base}/trends/statuses?limit=40`);
  return list.filter((s) => !s.sensitive && !(s.reblog?.sensitive)).map((s) => mastoPost(s, inst));
}

// --- any feed, read as posts (YouTube channels, a blog, Reddit when it lets us) ----------------------

async function rss(src) {
  const r = await fetch((await hasApi()) ? api(`/api/feed?url=${encodeURIComponent(src.url)}`) : src.url);
  if (!r.ok) throw new Error(`${r.status}`);
  return parseFeed(await r.text(), { id: src.id, name: src.name || new URL(src.url).hostname }).map((it) => ({
    id: `rss:${it.url}`,
    network: 'rss',
    author: { name: it.source, handle: new URL(src.url).hostname.replace(/^www\./, ''), avatar: '' },
    text: it.summary ? `${it.title} — ${it.summary}` : it.title,
    url: it.url, link: '', image: it.image || '',
    createdAt: it.published || 0, likes: 0, reposts: 0, replies: 0,
  }));
}

const FETCHERS = { bluesky, mastodon, rss };

/** Posts from every enabled source, newest first, de-duplicated; errors come back by source name. */
export async function loadSocial(social) {
  if (DEMO && typeof window !== 'undefined') return demoData('social');
  const errors = [];
  const lists = await Promise.all((social.sources || []).filter((s) => s.enabled).map(async (s) => {
    try { return await FETCHERS[s.type](s); } catch (e) { errors.push(`${s.name || s.type}: ${e.message}`); return []; }
  }));
  const seen = new Set();
  const posts = lists.flat().filter((p) => p.text && !seen.has(p.id) && seen.add(p.id)).sort((a, b) => b.createdAt - a.createdAt).slice(0, 80);
  return { posts, errors, fetchedAt: Date.now() };
}

/** A post as a topic the coworkers can bring up, shaped like a newspaper article. */
export function postTopic(p) {
  const net = NETWORKS[p.network]?.name || 'social media';
  const snippet = p.text.length > 160 ? `${p.text.slice(0, 160).replace(/\s+\S*$/, '')}…` : p.text;
  return {
    id: p.id, title: snippet, url: p.url, summary: p.text, image: p.image,
    source: `${p.author.name} (${p.author.handle}) on ${net}`, section: 'Social', coverage: [], post: p,
  };
}
