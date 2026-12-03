/**
 * The game's data: what's saved in settings (localStorage `watercooler.settings.v1`), what the paper
 * and the social feed are made of, and the pieces both the page and the server pass around. Types
 * only, with no DOM or three.js, so the server, the tests and the page can all name them.
 */

import type { Big5, LensMix } from './personality.js';

/** How a coworker leans, 0 to 1 each: what their face does when they hear something. */
export interface Temperament {
  warmth?: number;
  cynicism?: number;
  anxiety?: number;
}

/** What a coworker looks like. Every field is optional in what the player picks; a seed fills the rest. */
export interface Look {
  seed: number;
  color: string;
  eyes: string;
  pupil: string;
  mouth: string;
  hat: string;
  neck: string;
  accent: string;
  glasses: boolean;
  height: number;
  build: number;
  /** What the player chose, laid over the seed's look. */
  picked: Partial<Look>;
}

/** A coworker as Settings keeps them. */
export interface AgentSpec {
  id: string;
  persona: string;
  name: string;
  role: string;
  bio: string;
  quips: string[];
  temperament: Temperament;
  /** Personality beyond the bio: Big Five traits, an MBTI type that set them, the lenses they lean into (see personality.ts). */
  big5?: Big5;
  mbti?: string;
  lenses?: LensMix;
  pitch: number;
  voicePitch?: number;
  providerId: string;
  model: string;
  /** Whether they talk by text bubbles or out loud. */
  mode: 'text' | 'speech';
  /** A Kokoro voice id. */
  voice: string;
  speed: number;
  /** The section of the paper they tend to bring up. */
  beat: string;
  lookSeed?: number;
  look?: Partial<Look>;
}

export type ProviderType = 'mock' | 'anthropic' | 'openai';

/** A model hookup in Settings → Models. */
export interface Provider {
  id: string;
  type: ProviderType;
  name: string;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  keyHint?: string;
  keyUrl?: string;
  local?: boolean;
  builtin?: boolean;
}

/** A news source: an RSS / Atom / JSON feed, or Hacker News' API. */
export interface FeedSource {
  id: string;
  name: string;
  url: string;
  group?: string;
  /** A ranking signal (Google News): it votes for stories but never leads one. */
  signal?: boolean;
  type?: 'hn';
  enabled?: boolean;
}

/** One story as one outlet's feed has it. */
export interface FeedItem {
  title: string;
  url: string;
  summary: string;
  image: string;
  /** Milliseconds since the epoch, 0 if unknown. */
  published: number;
  /** Its place in its own feed, 0 the top. */
  rank: number;
  /** The outlet's name. */
  source: string;
  sourceId?: string;
  signal?: boolean;
  /** Hacker News' points and comments. */
  points?: number;
  comments?: string;
  commentCount?: number;
  /** The outlet named inside an aggregator's item (Google News). */
  outlet?: string;
  cats?: string[];
}

/** A story on the paper: a cluster of feed items, led by its best version. */
export interface Article {
  id: string;
  title: string;
  url: string;
  summary: string;
  image: string;
  source: string;
  section?: string;
  published?: number;
  /** Every outlet running it. */
  coverage: string[];
  also?: { source: string; url: string; title: string }[];
  comments?: string;
  /** The credited source's own discussion page (Hacker News, Lobsters), where "Read at" goes. */
  discussion?: string;
  points?: number;
  commentCount?: number;
  cats?: string[];
  score?: number;
  /** The image through the local proxy (or the demo's image endpoint). */
  imageProxy?: string;
  /** Set when the topic is a social post rather than a story. */
  post?: Post;
}

/** Today's paper. */
export interface Edition {
  sig?: string;
  preset?: string;
  fetchedAt: number;
  articles: Article[];
  sources: string[];
  errors?: string[];
}

export type Network = 'breaking' | 'bluesky' | 'mastodon' | 'x' | 'hn' | 'lobsters' | 'rss';

/** A post on the social feed rail, the same shape whatever network it's from. */
export interface Post {
  id: string;
  network: Network;
  author: { name: string; handle: string; avatar: string };
  text: string;
  url: string;
  link: string;
  image: string;
  createdAt: number;
  likes: number;
  reposts: number;
  replies: number;
  repostedBy?: string;
  /** Breaking news: every outlet running the story, the first to report it first. */
  outlets?: string[];
}

/** Where the social feed reads from. Which fields matter depends on `type` and `mode`. */
export interface SocialSource {
  id: string;
  type: Network;
  mode?: string;
  name?: string;
  enabled: boolean;
  /** Bluesky: a feed's at:// URI, an account to follow, or your own login for the home timeline. */
  feed?: string;
  actor?: string;
  handle?: string;
  appPassword?: string;
  /** Mastodon. */
  instance?: string;
  token?: string;
  tag?: string;
  /** X: your own API bearer token, and an account's handle, a list's id or a search (by `mode`). */
  bearer?: string;
  listId?: string;
  query?: string;
  /** Breaking news: which outlets' latest feeds to compile (ids from BREAKING_OUTLETS; all if unset). */
  outlets?: string[];
  /** A feed read as posts. */
  url?: string;
}

export interface SocialSettings {
  show: boolean;
  /** Breaking news has been offered to this player's feed (it's added once, then theirs to remove). */
  breakingAdded?: boolean;
  /** Whether the old built-in Bluesky Discover and Mastodon trending sources have been taken out (once). */
  oldDefaultsCleared?: boolean;
  collapsed?: boolean;
  refreshMins: number;
  sources: SocialSource[];
}

/** The social feed as loaded: newest first, with what failed by source name. */
export interface SocialFeed {
  posts: Post[];
  errors: string[];
  fetchedAt: number;
}

export interface NewsSettings {
  preset: string;
  sources: FeedSource[];
  count: number;
  refreshMins: number;
  ranker: string;
  clusterer: string;
  /** How often you've brought up or opened each section (the EdgeRank ranker's affinity). */
  affinity?: Record<string, number>;
  /** The body of your own ranker's score function. */
  customRanker?: string;
}

export interface AudioSettings {
  master: number;
  sfx: number;
  ambience: number;
  music: number;
  voiceVol: number;
  /** The mute button (M). */
  muted?: boolean;
}

export type SkinId = 'office' | 'sf' | 'fine';
export type Quality = 'low' | 'medium' | 'high';
/** The SF skin's time of day: your clock's, or one picked. */
/** The office pet asleep in the SF nook. */
export type Pet = 'corgi' | 'cat';

export type SfPhase = 'live' | 'dawn' | 'day' | 'golden' | 'dusk' | 'night';

/** Everything in Settings, as saved under `watercooler.settings.v1`. */
/** Looking things up (src/shared/search.ts). */
export interface SearchSettings {
  engine: 'off' | 'wikipedia' | 'brave' | 'searxng';
  braveKey?: string;
  /** A SearXNG instance's address. */
  searxUrl?: string;
}

export interface Settings {
  version: number;
  playerName: string;
  /** How you talk to them. */
  playerMode: 'text' | 'speech';
  sttEngine: 'whisper' | 'browser';
  ttsEngine: 'kokoro' | 'system';
  /** Subtitles for coworkers who speak. */
  captions: boolean;
  /** Soft voice blips for coworkers who use text. */
  babble: boolean;
  skin: SkinId;
  sfPhase: SfPhase;
  /** The SF nook's pet. */
  pet: Pet;
  quality: Quality;
  showThoughts: boolean;
  showEmotions: boolean;
  idleBanter: boolean;
  autoFocus: boolean;
  /** Go straight into the office on later visits, skipping the title screen: set by clocking in. */
  autoClockIn?: boolean;
  audio: AudioSettings;
  providers: Provider[];
  agents: AgentSpec[];
  news: NewsSettings;
  social: SocialSettings;
  /** Whether coworkers may look up what you bring up that they don't know, and where. */
  search: SearchSettings;
  /** How often a coworker brings up a social post instead of a story. Not in the panel; 0.3 unless set. */
  socialChance?: number;
}
