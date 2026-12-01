// Social posts for the feed rail: Bluesky and Mastodon (open APIs; public feeds need no login,
// your own home timeline takes an app password or token), and any RSS / Atom feed read as posts.
// Every network's posts come out in one shape:
//   { id, network, author: { name, handle, avatar }, text, url, image, createdAt, likes, reposts, replies }
// X, Facebook and Instagram have no API for reading a personal feed (X's is paid), so they're not here.

import { cleanText, parseFeed } from './feeds.js';
import { CLUSTERERS } from './rank.js';
import type { Http } from './http.js';
import type { Article, Network, Post, SocialFeed, SocialSettings, SocialSource } from './types.js';

export const NETWORKS: Record<Network, { name: string; icon: string }> = {
  breaking: { name: 'Breaking news', icon: '🚨' },
  bluesky: { name: 'Bluesky', icon: '🦋' },
  mastodon: { name: 'Mastodon', icon: '🐘' },
  x: { name: 'X', icon: '𝕏' },
  hn: { name: 'Hacker News', icon: '🟧' },
  lobsters: { name: 'Lobsters', icon: '🦞' },
  rss: { name: 'Feed', icon: '📡' },
};

const BSKY_PUBLIC = 'https://public.api.bsky.app/xrpc';
/** Bluesky's own "Discover" feed: popular posts, no login needed. */
export const BSKY_DISCOVER = 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot';

export function defaultSocial(): SocialSettings {
  return {
    show: true,
    breakingAdded: true, oldDefaultsCleared: true,
    refreshMins: 10,
    sources: [
      // the news as it breaks, from the big outlets; social networks are yours to add
      { id: 'breaking', type: 'breaking', name: 'Breaking news', enabled: true },
    ],
  };
}

async function getJson(http: Http, url: string, headers?: Record<string, string>): Promise<unknown> {
  // authenticated calls go through the proxy's passthrough; public ones through the feed fetcher
  if (headers) {
    const r = await http.call(url, { method: 'GET', headers });
    if (!r.ok) throw new Error(`${r.status}`);
    return r.json();
  }
  const r = await http.get(url);
  if (!r.ok) throw new Error(`${r.status}`);
  return JSON.parse(await r.text());
}

// --- Bluesky ---------------------------------------------------------------------------------------

// the parts of Bluesky's API responses that are read
interface BskySession { accessJwt: string; didDoc?: { service?: { serviceEndpoint?: string }[] } }
interface BskyLabel { val: string }
interface BskyAuthor { handle: string; displayName?: string; avatar?: string; labels?: BskyLabel[] }
interface BskyEmbed { media?: BskyEmbed; images?: { thumb?: string }[]; external?: { uri?: string; thumb?: string } }
interface BskyFeedItem {
  post: { uri: string; author?: BskyAuthor; embed?: BskyEmbed; labels?: BskyLabel[]; record?: { text?: string; createdAt?: string }; indexedAt: string; likeCount?: number; repostCount?: number; replyCount?: number };
  reason?: { by?: { displayName?: string; handle?: string } };
}
interface BskyFeed { feed: BskyFeedItem[] }

const sessions = new Map<string, BskySession>();
async function bskySession(http: Http, src: SocialSource): Promise<BskySession> {
  const key = `${src.handle}|${src.appPassword}`;
  if (sessions.has(key)) return sessions.get(key)!;
  const r = await http.call('https://bsky.social/xrpc/com.atproto.server.createSession', { body: { identifier: src.handle, password: src.appPassword } });
  if (!r.ok) throw new Error(r.status === 401 ? 'Bluesky login failed (use an app password)' : `${r.status}`);
  const s = await r.json() as BskySession;
  sessions.set(key, s);
  return s;
}

// Bluesky's moderation labels for adult or graphic posts: those never reach the feed
const BSKY_HIDE = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore', 'sexual-figurative', 'nsfl', '!hide', '!warn']);
const bskyHidden = (item: BskyFeedItem) => [...(item.post.labels || []), ...(item.post.author?.labels || [])].some((l) => BSKY_HIDE.has(l.val));

function bskyPost(item: BskyFeedItem): Post {
  const p = item.post;
  const e: BskyEmbed = p.embed || {};
  const media = e.media || e;
  const image = media.images?.[0]?.thumb || media.external?.thumb || e.external?.thumb || '';
  const rkey = p.uri.split('/').pop();
  const author = (p.author || {}) as BskyAuthor;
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

async function bluesky(http: Http, src: SocialSource): Promise<Post[]> {
  if (src.mode === 'timeline') {
    const s = await bskySession(http, src);
    const j = await getJson(http, `${s.didDoc?.service?.[0]?.serviceEndpoint || 'https://bsky.social'}/xrpc/app.bsky.feed.getTimeline?limit=40`, { authorization: `Bearer ${s.accessJwt}` }) as BskyFeed;
    return j.feed.filter((x) => !bskyHidden(x)).map(bskyPost);
  }
  if (src.mode === 'author') {
    const j = await getJson(http, `${BSKY_PUBLIC}/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(src.actor!.replace(/^@/, ''))}&limit=30&filter=posts_no_replies`) as BskyFeed;
    return j.feed.filter((x) => !bskyHidden(x)).map(bskyPost);
  }
  const j = await getJson(http, `${BSKY_PUBLIC}/app.bsky.feed.getFeed?feed=${encodeURIComponent(src.feed || BSKY_DISCOVER)}&limit=40`) as BskyFeed;
  return j.feed.filter((x) => !bskyHidden(x)).map(bskyPost);
}

// --- Mastodon --------------------------------------------------------------------------------------

// the parts of a Mastodon status that are read
interface MastoAccount { username: string; display_name?: string; acct?: string; avatar?: string; avatar_static?: string }
interface MastoStatus {
  id: string; uri: string; url?: string; content?: string; created_at: string; sensitive?: boolean; reblog?: MastoStatus | null; account?: MastoAccount;
  media_attachments?: { type: string; preview_url?: string }[]; card?: { url?: string; image?: string } | null;
  favourites_count?: number; reblogs_count?: number; replies_count?: number;
}

function mastoPost(st: MastoStatus, instance: string): Post {
  const s = st.reblog || st;
  const a = (s.account || {}) as MastoAccount;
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

async function mastodon(http: Http, src: SocialSource): Promise<Post[]> {
  const inst = (src.instance || 'mastodon.social').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const base = `https://${inst}/api/v1`;
  let list: MastoStatus[];
  if (src.mode === 'home') list = await getJson(http, `${base}/timelines/home?limit=40`, { authorization: `Bearer ${src.token}` }) as MastoStatus[];
  else if (src.mode === 'tag') list = await getJson(http, `${base}/timelines/tag/${encodeURIComponent((src.tag || 'news').replace(/^#/, ''))}?limit=40`) as MastoStatus[];
  else if (src.mode === 'local') list = await getJson(http, `${base}/timelines/public?local=true&limit=40`) as MastoStatus[];
  else list = await getJson(http, `${base}/trends/statuses?limit=40`) as MastoStatus[];
  return list.filter((s) => !s.sensitive && !(s.reblog?.sensitive)).map((s) => mastoPost(s, inst));
}

// --- tech: Hacker News and Lobsters, newest first unless you pick otherwise --------------------------

/** What each tech site can show, the first being the default: its newest submissions. */
export const TECH_MODES: Record<'hn' | 'lobsters', Record<string, string>> = {
  hn: { newest: 'Newest', front: 'Front page', show: 'Show HN', ask: 'Ask HN' },
  lobsters: { newest: 'Newest', hottest: 'Hottest' },
};

interface HnHit { objectID: string; title?: string; url?: string; author: string; points?: number; num_comments?: number; created_at_i: number }
const HN_QUERY: Record<string, string> = { newest: 'search_by_date?tags=story', front: 'search?tags=front_page', show: 'search_by_date?tags=show_hn', ask: 'search_by_date?tags=ask_hn' };
const host = (u?: string) => { try { return u ? new URL(u).hostname.replace(/^www\./, '') : ''; } catch { return ''; } };

/** Hacker News, through Algolia's public HN API (no login, and browsers may call it directly). */
async function hn(http: Http, src: SocialSource): Promise<Post[]> {
  const j = await getJson(http, `https://hn.algolia.com/api/v1/${HN_QUERY[src.mode || 'newest'] || HN_QUERY.newest}&hitsPerPage=40`) as { hits: HnHit[] };
  return j.hits.filter((h) => h.title).map((h) => ({
    id: `hn:${h.objectID}`, network: 'hn' as const,
    author: { name: h.author, handle: host(h.url) || 'news.ycombinator.com', avatar: '' },
    text: h.title!, url: `https://news.ycombinator.com/item?id=${h.objectID}`, link: h.url || '', image: '',
    createdAt: h.created_at_i * 1000, likes: h.points || 0, reposts: 0, replies: h.num_comments || 0,
  }));
}

interface LobstersStory { short_id: string; title: string; url: string; comments_url: string; submitter_user: string | { username: string }; score: number; comment_count: number; created_at: string; tags: string[] }

/** Lobsters' public JSON (it doesn't allow browsers to call it, so it goes through the local server). */
async function lobsters(http: Http, src: SocialSource): Promise<Post[]> {
  const list = await getJson(http, `https://lobste.rs/${src.mode === 'hottest' ? 'hottest' : 'newest'}.json`) as LobstersStory[];
  return list.map((s) => ({
    id: `lobsters:${s.short_id}`, network: 'lobsters' as const,
    author: { name: typeof s.submitter_user === 'string' ? s.submitter_user : s.submitter_user.username, handle: s.tags.map((t) => `#${t}`).join(' ') || host(s.url), avatar: '' },
    text: s.title, url: s.comments_url, link: s.url || '', image: '',
    createdAt: Date.parse(s.created_at) || 0, likes: s.score || 0, reposts: 0, replies: s.comment_count || 0,
  }));
}

// --- any feed, read as posts (YouTube channels, a blog, Reddit when it lets us) ----------------------

async function rss(http: Http, src: SocialSource): Promise<Post[]> {
  const url = src.url!;
  const r = await http.get(url);
  if (!r.ok) throw new Error(`${r.status}`);
  return parseFeed(await r.text(), { id: src.id, name: src.name || new URL(url).hostname }).map((it) => ({
    id: `rss:${it.url}`,
    network: 'rss',
    author: { name: it.source, handle: new URL(url).hostname.replace(/^www\./, ''), avatar: '' },
    text: it.summary ? `${it.title} — ${it.summary}` : it.title,
    // from a curation site: the card is the post there, and its headline opens the article
    url: it.comments || it.url, link: it.comments ? it.url : '', image: it.image || '',
    createdAt: it.published || 0, likes: 0, reposts: 0, replies: 0,
  }));
}

// --- X ---------------------------------------------------------------------------------------------
// Read through X's official v2 API with a bearer token you bring (developer.x.com). Reading needs a
// paid API plan, so it's never a default; its rate limits are tight, so refresh it sparingly.

export const X_API = 'https://api.x.com/2';
const X_FIELDS = 'tweet.fields=created_at,public_metrics,attachments,referenced_tweets&expansions=author_id,attachments.media_keys&user.fields=name,username,profile_image_url&media.fields=preview_image_url,url,type';

interface XUser { id: string; name: string; username: string; profile_image_url?: string }
interface XMedia { media_key: string; type: string; url?: string; preview_image_url?: string }
interface XTweet {
  id: string; text: string; author_id?: string; created_at?: string;
  public_metrics?: { like_count?: number; retweet_count?: number; reply_count?: number };
  attachments?: { media_keys?: string[] };
}
interface XPage { data?: XTweet[]; includes?: { users?: XUser[]; media?: XMedia[] }; errors?: { detail?: string; title?: string }[]; detail?: string; title?: string }

/** Ids of the handles looked up already: the lookup costs a call against a small rate limit. */
const xUserIds = new Map<string, string>();

async function xGet(http: Http, src: SocialSource, path: string): Promise<XPage> {
  if (!src.bearer) throw new Error('needs your X API bearer token');
  const r = await http.call(`${X_API}${path}`, { method: 'GET', headers: { authorization: `Bearer ${src.bearer}` } });
  let j: XPage = {};
  try { j = await r.json() as XPage; } catch { /* keep the status */ }
  if (!r.ok) {
    const why = j.detail || j.title || j.errors?.[0]?.detail || '';
    throw new Error(r.status === 401 ? 'X said the token is invalid' : r.status === 403 ? `X refused (reading posts needs a paid API plan)${why ? `: ${why}` : ''}` : r.status === 429 ? 'X rate limit hit; try a longer refresh' : `${r.status}${why ? ` ${why}` : ''}`);
  }
  return j;
}

export function xPosts(page: XPage): Post[] {
  const users = new Map((page.includes?.users || []).map((u) => [u.id, u]));
  const media = new Map((page.includes?.media || []).map((m) => [m.media_key, m]));
  return (page.data || []).map((t) => {
    const u = users.get(t.author_id || '') || { id: '', name: 'X user', username: 'i' };
    const m = (t.attachments?.media_keys || []).map((k) => media.get(k)).find(Boolean);
    return {
      id: `x:${t.id}`,
      network: 'x' as const,
      author: { name: u.name, handle: `@${u.username}`, avatar: u.profile_image_url || '' },
      text: t.text.replace(/\s*https:\/\/t\.co\/\w+$/, ''),
      url: `https://x.com/${u.username}/status/${t.id}`,
      link: '',
      image: m ? (m.url || m.preview_image_url || '') : '',
      createdAt: Date.parse(t.created_at || '') || 0,
      likes: t.public_metrics?.like_count || 0, reposts: t.public_metrics?.retweet_count || 0, replies: t.public_metrics?.reply_count || 0,
    };
  });
}

async function x(http: Http, src: SocialSource): Promise<Post[]> {
  if (src.mode === 'list') return xPosts(await xGet(http, src, `/lists/${encodeURIComponent(src.listId || '')}/tweets?max_results=40&${X_FIELDS}`));
  if (src.mode === 'search') return xPosts(await xGet(http, src, `/tweets/search/recent?query=${encodeURIComponent(`${src.query || 'news'} -is:retweet -is:reply lang:en`)}&max_results=40&${X_FIELDS}`));
  const handle = (src.actor || '').replace(/^@/, '').toLowerCase();
  if (!handle) throw new Error('which account? add a handle');
  let id = xUserIds.get(handle);
  if (!id) {
    const u = await xGet(http, src, `/users/by/username/${encodeURIComponent(handle)}`) as unknown as { data?: { id: string } };
    if (!u.data?.id) throw new Error(`no X account @${handle}`);
    id = u.data.id;
    xUserIds.set(handle, id);
  }
  return xPosts(await xGet(http, src, `/users/${id}/tweets?max_results=40&exclude=replies,retweets&${X_FIELDS}`));
}

// --- breaking news ---------------------------------------------------------------------------------
// The newest stories across the big outlets' "latest" feeds, across the spectrum. The same story
// from several outlets becomes one item, credited to whoever had it first, with the others counted.
// (CNN's and MSNBC's RSS feeds no longer update, so they aren't here.)

export const BREAKING_OUTLETS: readonly { id: string; name: string; url: string }[] = [
  { id: 'nbc', name: 'NBC News', url: 'https://feeds.nbcnews.com/nbcnews/public/news' },
  { id: 'fox', name: 'Fox News', url: 'https://moxie.foxnews.com/google-publisher/latest.xml' },
  { id: 'cbs', name: 'CBS News', url: 'https://www.cbsnews.com/latest/rss/main' },
  { id: 'abc', name: 'ABC News', url: 'https://feeds.abcnews.com/abcnews/usheadlines' },
  { id: 'npr', name: 'NPR', url: 'https://feeds.npr.org/1001/rss.xml' },
  { id: 'nyt', name: 'The New York Times', url: 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml' },
  { id: 'wapo', name: 'The Washington Post', url: 'https://feeds.washingtonpost.com/rss/national' },
  { id: 'wsj', name: 'The Wall Street Journal', url: 'https://feeds.content.dowjones.io/public/rss/RSSWorldNews' },
  { id: 'bbc', name: 'BBC News', url: 'https://feeds.bbci.co.uk/news/rss.xml' },
  { id: 'pbs', name: 'PBS NewsHour', url: 'https://www.pbs.org/newshour/feeds/rss/headlines' },
  { id: 'hill', name: 'The Hill', url: 'https://thehill.com/news/feed/' },
];

/** How far back "breaking" reaches. */
const BREAKING_HOURS = 12;
/** How many of each outlet's newest stories make the cut. */
const PER_OUTLET = 8;

async function breaking(http: Http, src: SocialSource, now = Date.now()): Promise<Post[]> {
  const outlets = BREAKING_OUTLETS.filter((o) => !src.outlets?.length || src.outlets.includes(o.id));
  const lists = await Promise.all(outlets.map(async (o) => {
    try {
      const r = await http.get(o.url);
      if (!r.ok) return [];
      // each outlet's newest few, so one busy feed doesn't crowd out the rest
      return parseFeed(await r.text(), { id: o.id, name: o.name }).sort((x, y) => (y.published || 0) - (x.published || 0)).slice(0, PER_OUTLET);
    } catch { return []; }
  }));
  const fresh = lists.flat().filter((i) => i.published && now - i.published < BREAKING_HOURS * 3600_000 && i.published <= now + 600_000);
  if (!fresh.length) throw new Error(lists.flat().length ? 'nothing new in the last 12 hours' : 'none of the outlets answered');
  const clusters = await CLUSTERERS.get('keywords')!.cluster(fresh);
  return clusters.map((c) => {
    const items = [...c.items].sort((a, b) => (a.published || 0) - (b.published || 0));
    const first = items[0];
    const lead = items.find((i) => i.image) || first;
    const names = [...new Set(items.map((i) => i.source))];
    return {
      id: `breaking:${first.url}`,
      network: 'breaking' as const,
      author: { name: first.source, handle: names.length > 1 ? `+${names.length - 1} more` : now - (first.published || 0) < 30 * 60_000 ? 'just in' : '', avatar: '' },
      text: lead.summary && lead.summary.length > 40 ? `${lead.title} — ${lead.summary.slice(0, 160).replace(/\s+\S*$/, '')}…` : lead.title,
      url: first.url,
      link: '',
      image: lead.image || '',
      // newest development first: a story comes back up when another outlet picks it up
      createdAt: Math.max(...items.map((i) => i.published || 0)),
      likes: 0, reposts: 0, replies: 0,
      outlets: names,
    };
  });
}

const FETCHERS: Record<Network, (http: Http, src: SocialSource) => Promise<Post[]>> = { breaking, bluesky, mastodon, x, hn, lobsters, rss };

/**
 * Posts from every enabled source, newest first, de-duplicated; errors come back by source name.
 * `http` is how they're fetched: through the page's proxy, or straight from a server.
 */
export async function loadSocial(social: SocialSettings, http: Http): Promise<SocialFeed> {
  const errors: string[] = [];
  const lists = await Promise.all((social.sources || []).filter((s) => s.enabled).map(async (s) => {
    try { return await FETCHERS[s.type](http, s); } catch (e) { errors.push(`${s.name || s.type}: ${(e as Error).message}`); return []; }
  }));
  const seen = new Set<string>();
  const posts = lists.flat().filter((p) => p.text && !seen.has(p.id) && seen.add(p.id)).sort((a, b) => b.createdAt - a.createdAt).slice(0, 80);
  return { posts, errors, fetchedAt: Date.now() };
}

/** A post as a topic the coworkers can bring up, shaped like a newspaper article. */
export function postTopic(p: Post): Article {
  const net = NETWORKS[p.network]?.name || 'social media';
  const snippet = p.text.length > 160 ? `${p.text.slice(0, 160).replace(/\s+\S*$/, '')}…` : p.text;
  return {
    id: p.id, title: snippet, url: p.url, summary: p.text, image: p.image,
    source: `${p.author.name} (${p.author.handle}) on ${net}`, section: 'Social', coverage: [], post: p,
  };
}
