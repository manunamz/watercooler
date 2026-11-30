// Runs the conversation: who talks next, what they're told, streaming their
// FEEL / THINK / SAY into faces and bubbles, listener reactions, and gaze.

import * as THREE from 'three';
import { EMOTION_NAMES, normalizeEmotion, reactTo } from '../../../shared/emotions';
import { streamChat } from '../../llm/providers';
import { mockReply, streamMock } from './mock';
import type { Audio } from '../../sound/audio';
import type { Character } from '../coworkers/character';
import type { Emotion } from '../../../shared/emotions';
import type { Ctx } from '../../core/context';
import type { Cooler } from '../cooler/world';
import { blip } from './sound';
import type { Article, Edition, Provider, Settings } from '../../../shared/types';
import type { Speech } from '../speech/speech';
import type { Bubbles } from '../coworkers/bubbles';

const FORMAT = `Respond in exactly this format and nothing else:
FEEL: <one word from: ${EMOTION_NAMES.join(', ')}> <intensity from 0.1 to 1.0>
THINK: <a private thought you would NOT say out loud: candid, specific, first person, under 20 words>
SAY: <what you actually say out loud: 1 to 3 short sentences of casual spoken English>`;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

/** A reply as the format asks for it: a feeling, a private thought, and what's said. */
interface Reply {
  feel: Emotion | null;
  intensity: number;
  think: string;
  say: string;
  sawMarkers: boolean;
}

function parseReply(raw: string): Reply {
  const text = raw.replace(/<think>[\s\S]*?(<\/think>|$)/gi, '').replace(/^\s*```\w*\s*/, '');
  const out: Reply = { feel: null, intensity: 0.6, think: '', say: '', sawMarkers: false };
  const fm = text.match(/FEEL\s*:\s*\**\s*([A-Za-z]+)[^\S\n]*([0-9.]+)?[^\n]*\n/i);
  if (fm) { out.feel = normalizeEmotion(fm[1]); out.intensity = Math.max(0.1, Math.min(1, parseFloat(fm[2]) || 0.6)); out.sawMarkers = true; }
  const tm = text.match(/THINK\s*:\s*([\s\S]*?)(?=\n\s*\**SAY\s*:|$)/i);
  if (tm) { out.think = tm[1].replace(/\*+/g, '').trim(); out.sawMarkers = true; }
  const sm = text.match(/SAY\s*:\s*([\s\S]*)$/i);
  if (sm) { out.say = sm[1]; out.sawMarkers = true; }
  if (!out.sawMarkers && text.length > 140) out.say = text; // model ignored the format: just speak it
  out.say = out.say.replace(/\*+/g, '').replace(/^\s*["“]|["”]\s*$/g, '').replace(/^\s*[A-Z][a-z]+:\s+/, '').replace(/\s+/g, ' ').replace(/^\s+/, '');
  return out;
}

/** A line in the conversation log, from the player or a coworker. */
export interface LogEntry {
  /** 'player', or the coworker's spec id. */
  who: string;
  name: string;
  text: string;
  ts: number;
  emotion?: Emotion | null;
  intensity?: number;
  thought?: string;
  /** Cut off mid-sentence. */
  cut?: boolean;
}

/** What the director tells the HUD and the feed rail. */
export interface DirectorUi {
  addLine(e: LogEntry): void;
  toast(message: string, kind?: string): void;
  prefill?(text: string): void;
  address?(name: string, stack: boolean): void;
  talkingAbout?(postId: string, who: string): void;
}

type TurnKind = 'open' | 'newtopic' | 'followup' | 'event' | 'answer' | 'reply';

/** One sentence of a spoken line: synthesized by Kokoro, or left to the system voice. */
interface Sentence {
  start: number;
  end: number;
  text: string;
  state: 'system' | 'synth' | 'ready';
  buffer: AudioBuffer | null;
}

interface Playing {
  sent: Sentence;
  t0: number;
  dur: number;
  src?: AudioBufferSourceNode;
  system?: boolean;
  waiting?: boolean;
  ended?: boolean;
}

/** A coworker's turn to talk, from planning it to the last word. */
interface Turn {
  agent: Character;
  kind: TurnKind;
  group?: Character[] | 'all' | null;
  topic?: Article | null;
  label?: string;
  raw: string;
  parsed: Reply | null;
  revealed: number;
  started: boolean;
  streamDone: boolean;
  failed: unknown;
  spokenTo: number;
  ttsPending: number;
  abort?: AbortController;
  activeAt?: number;
  entry?: LogEntry;
  felt?: boolean;
  shownThink?: string;
  speakAt?: number;
  shown?: number;
  reacted?: boolean;
  doneAt?: number;
  sents?: Sentence[];
  cut?: number;
  playIdx?: number;
  playing?: Playing | null;
  stopAudio?: () => void;
}

type GazeTarget = Character | 'player' | 'surprise' | 'cooler' | 'paper' | 'down';

export interface DirectorDeps {
  ctx: Ctx;
  /** The cooler standing in the room now, for where everyone looks. */
  cooler: () => Cooler | null;
  audio: Audio;
  speech: Speech;
  bubbles: Bubbles;
  ui: DirectorUi;
  /** The live settings object (it's edited in place). */
  settings: () => Settings;
}

export class Director {
  ctx: Ctx;
  cooler: () => Cooler | null;
  audio: Audio;
  speech: Speech;
  bubbles: Bubbles;
  ui: DirectorUi;
  settings: () => Settings;
  agents: Character[];
  history: LogEntry[];
  queue: Turn[];
  active: Turn | null;
  edition: Edition | null;
  /** The story (or post) on the table. */
  topic: Article | null;
  discussed: Set<string>;
  idleT: number;
  idleLimit: number;
  idleRun: number;
  paused: boolean;
  gaze: Map<Character, { until: number; target?: GazeTarget }>;
  typingUntil: number;
  event: { label: string; until: number } | null;
  started: boolean;
  social?: Article[];
  analyser?: AnalyserNode;
  wave?: Float32Array<ArrayBuffer>;

  constructor({ ctx, cooler, audio, speech, bubbles, ui, settings }: DirectorDeps) {
    this.ctx = ctx; this.cooler = cooler; this.audio = audio; this.speech = speech; this.bubbles = bubbles; this.ui = ui;
    this.settings = settings; // () => settings object
    this.agents = [];
    this.history = [];
    this.queue = [];
    this.active = null;
    this.edition = null;
    this.topic = null;
    this.discussed = new Set();
    this.idleT = 0; this.idleLimit = rand(24, 40); this.idleRun = 0;
    this.paused = false;
    this.gaze = new Map();
    this.typingUntil = 0;
    this.event = null;
    this.started = false;
  }

  get s() { return this.settings(); }

  setEdition(edition: Edition) {
    this.edition = edition;
    if (!this.topic && edition.articles.length) this.topic = edition.articles[0];
  }

  // New bodies for the same people (skin or look changed): keep the conversation.
  rebind(characters: Character[]) {
    this.interrupt();
    this.agents = characters;
    this.gaze.clear();
    this.bubbles.setAgents(characters);
    for (const c of characters) { const last = [...this.history].reverse().find((h) => h.who === c.spec.id); if (last?.emotion) c.feel(last.emotion, (last.intensity || 0.5) * 0.6); }
  }

  setAgents(characters: Character[]) {
    this.cancelAll();
    this.agents = characters;
    this.gaze.clear();
    this.bubbles.setAgents(characters);
  }

  provider(agent: Character): { provider: Provider; model: string } {
    const s = this.s;
    const p = s.providers.find((x) => x.id === agent.spec.providerId) || s.providers.find((x) => x.id === 'demo')!;
    return { provider: p, model: agent.spec.model || p.model || '' };
  }

  /**
   * A story for `agent` to bring up: usually one from their beat (the section they follow) that
   * nobody's talked about yet, else the next undiscussed story, else anything.
   */
  topicFor(agent: Character | undefined, beatChance = 0.8): Article {
    // now and then it's something they saw scrolling instead of in the paper
    const posts = (this.social || []).filter((x) => !this.discussed.has(x.id) && x !== this.topic);
    if (posts.length && Math.random() < (this.s.socialChance ?? 0.3)) {
      // the liveliest of the newest few
      const pickFrom = posts.slice(0, 12).sort((a, b) => (b.post!.likes + b.post!.reposts * 2) - (a.post!.likes + a.post!.reposts * 2));
      return pickFrom[Math.floor(Math.random() * Math.min(3, pickFrom.length))];
    }
    const arts = this.edition?.articles || [];
    const fresh = arts.filter((x) => !this.discussed.has(x.id) && x !== this.topic);
    const beat = agent?.spec.beat;
    const mine = beat ? fresh.filter((x) => x.section === beat) : [];
    return (mine.length && Math.random() < beatChance ? mine[0] : fresh[0]) || pick(arts);
  }

  start() {
    if (this.started) return;
    this.started = true;
    setTimeout(() => {
      if (this.history.length || !this.agents.length) return;
      const first = this.agents[0];
      // the opener is usually the day's top story, sometimes the first one off their beat
      if (first.spec.beat && Math.random() < 0.4) { this.topic = this.topicFor(first, 1); this.discussed.add(this.topic.id); }
      this.enqueue(first, 'open');
      if (this.agents.length > 1 && Math.random() < 0.75) this.enqueue(this.pickOther([first]), 'followup');
    }, 1800);
  }

  // --- input from the player ------------------------------------------------
  playerTyping() { this.typingUntil = this.ctx.time() + 2.5; this.idleT = 0; }

  playerSays(text: string) {
    text = text.trim();
    if (!text) return;
    this.interrupt();
    const entry = { who: 'player', name: this.s.playerName || 'You', text, ts: Date.now() };
    this.history.push(entry);
    this.ui.addLine(entry);
    this.idleT = 0; this.idleRun = 0;
    this.maybeSwitchTopic(text);
    for (const a of this.agents) {
      const r = reactTo(text, a.spec.temperament);
      setTimeout(() => a.react(r.emotion, r.intensity * 0.8, 2.5), rand(150, 900));
    }
    this.planReplies(text);
  }

  /** Social posts from the feed rail (as topics: postTopic in src/shared/social.ts). */
  setSocial(topics: Article[]) { this.social = topics || []; }

  /** The player brings up a post from the feed rail. */
  bringUpPost(t: Article) {
    this.topic = t;
    this.discussed.add(t.id);
    const p = t.post!;
    this.playerSays(`Did you see this ${p.network === 'rss' ? 'post' : `post on ${p.network === 'bluesky' ? 'Bluesky' : 'Mastodon'}`} from ${p.author.name}? “${t.title}”`);
  }

  bringUp(article: Article) {
    this.topic = article;
    this.discussed.add(article.id);
    this.playerSays(`Did you all see this one? “${article.title}”${article.source ? ` (${article.source})` : ''}`);
  }

  /** Click talks to one coworker (replacing whoever you'd picked); shift+click adds them to the list. */
  addressAgent(c: Character, stack = false) { if (this.ui.address) this.ui.address(c.spec.name, stack); else this.ui.prefill?.(`@${c.spec.name} `); }

  onSurprise(kind: string, label: string) {
    this.event = { label, until: this.ctx.time() + 4 };
    for (const a of this.agents) setTimeout(() => a.react(pick(['surprised', 'amused', 'confused'] as const), rand(0.5, 0.9), 3), rand(200, 700));
    // someone comments if nobody's mid-sentence
    if (!this.active && !this.queue.length && this.agents.length && Math.random() < 0.8) {
      setTimeout(() => { if (!this.active && !this.queue.length) this.enqueue(pick(this.agents), 'event', { label }); }, 1200);
    }
  }

  pause(p: boolean) { this.paused = p; }

  // --- planning ----------------------------------------------------------------
  maybeSwitchTopic(text: string) {
    if (!this.edition) return;
    const words = new Set(text.toLowerCase().split(/\W+/).filter((w) => w.length > 3));
    let best: Article | null = null, bestN = 1;
    for (const a of this.edition.articles) {
      const n = a.title.toLowerCase().split(/\W+/).filter((w) => w.length > 3 && words.has(w)).length;
      if (n > bestN) { best = a; bestN = n; }
    }
    if (best) { this.topic = best; this.discussed.add(best.id); }
  }

  mentioned(text: string) {
    const lower = text.toLowerCase();
    return this.agents.filter((a) => new RegExp(`(^|[^a-z])@?${a.spec.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(lower));
  }

  lastAgentSpeaker(): Character | null | undefined {
    for (let i = this.history.length - 1; i >= 0; i--) if (this.history[i].who !== 'player') return this.agents.find((a) => a.spec.id === this.history[i].who);
    return null;
  }

  pickOther(exclude: (Character | null | undefined)[] = []): Character {
    const pool = this.agents.filter((a) => !exclude.includes(a));
    if (!pool.length) return this.agents[0];
    // favour whoever has spoken least recently
    const lastIdx = (a: Character) => { for (let i = this.history.length - 1; i >= 0; i--) if (this.history[i].who === a.spec.id) return i; return -1; };
    pool.sort((a, b) => lastIdx(a) - lastIdx(b));
    return Math.random() < 0.65 ? pool[0] : pick(pool);
  }

  /** Who the player is talking to: named coworkers (in the order named), and whether it's everyone. */
  addressees(text: string) {
    const lower = text.toLowerCase();
    const named = this.mentioned(text).sort((a, b) => lower.indexOf(a.spec.name.toLowerCase()) - lower.indexOf(b.spec.name.toLowerCase()));
    const all = /(^|\s)@(all|everyone|everybody|team|here)\b/i.test(text);
    const everyone = all || /\b(every(one|body)|you all|all of you|y'?all|guys|folks|team)\b/i.test(text);
    return { named, all, everyone };
  }

  planReplies(text: string) {
    if (!this.agents.length) return;
    const { named, all, everyone } = this.addressees(text);
    const n = this.agents.length;
    let turns: Character[];
    if (all) {
      // @all: everyone answers, whoever was named first, the rest by who's been quiet longest
      turns = [...named];
      while (turns.length < n) turns.push(this.pickOther(turns));
    } else if (named.length > 1) {
      // several named: each of them answers, and nobody else butts in
      turns = named;
    } else {
      turns = [named[0] || this.pickOther(n > 1 ? [this.lastAgentSpeaker()].filter(Boolean) : [])];
      if (turns.length < n && (everyone ? Math.random() < 0.9 : Math.random() < (n >= 3 ? 0.55 : 0.4))) turns.push(this.pickOther(turns));
      if (turns.length < n && n >= 3 && (everyone ? Math.random() < 0.6 : Math.random() < 0.2)) turns.push(this.pickOther(turns));
    }
    const group = all ? 'all' as const : named.length > 1 ? named : null;
    turns.forEach((a, i) => this.enqueue(a, i === 0 ? 'reply' : group ? 'answer' : 'followup', { group }));
  }

  enqueue(agent: Character, kind: TurnKind, extra: Partial<Turn> = {}) {
    const turn: Turn = { agent, kind, ...extra, raw: '', parsed: null, revealed: 0, started: false, streamDone: false, failed: null, spokenTo: 0, ttsPending: 0 };
    this.queue.push(turn);
    if (!this.active) this.next();
    return turn;
  }

  next() {
    this.active = this.queue.shift() || null;
    const tp = this.active && (this.active.topic || (this.active.kind !== 'event' ? this.topic : null));
    if (tp?.post) this.ui.talkingAbout?.(tp.post.id, this.active!.agent.spec.name);
    if (!this.active) { for (const a of this.agents) { a.speaking = false; a.thinking = false; } this.ctx.view.focus = null; return; }
    const t = this.active;
    t.activeAt = this.ctx.time();
    t.agent.thinking = true;
    this.bubbles.thinking(t.agent, true);
    if (!t.started) this.generate(t);
  }

  interrupt() {
    const t = this.active;
    if (t) {
      t.abort?.abort();
      const said = (t.parsed?.say || '').slice(0, Math.floor(t.revealed));
      if (said.length > 3) {
        const entry = { who: t.agent.spec.id, name: t.agent.spec.name, text: `${said}—`, emotion: t.parsed?.feel, thought: t.parsed?.think, cut: true, ts: Date.now() };
        this.history.push(entry);
        this.ui.addLine(entry);
        t.agent.react('surprised', 0.4, 1.5);
      }
      t.agent.speaking = false; t.agent.thinking = false;
      this.bubbles.speech(t.agent, said ? `${said}—` : null, { fade: true });
      this.bubbles.thinking(t.agent, false);
      t.stopAudio?.();
      this.audio.stopSpeech();
    }
    for (const q of this.queue) q.abort?.abort();
    this.queue = [];
    this.active = null;
  }

  cancelAll() { this.interrupt(); this.history = []; this.started = false; }

  // --- prompts -------------------------------------------------------------------
  headlines(agent: Character) {
    if (!this.edition) return 'You haven’t looked at the news yet today.';
    const lines = this.edition.articles.slice(0, 12).map((a, i) => {
      const cur = this.topic && a.id === this.topic.id;
      const sum = (a.summary || '').slice(0, cur ? 600 : 160);
      return `${i + 1}. ${a.title} (${a.source}${a.coverage?.length > 1 ? `, also covered by ${a.coverage.length - 1} other outlets` : ''})${sum ? `: ${sum}` : ''}${cur ? '   <-- the story on the table right now' : ''}`;
    });
    let out = `Today's headlines, which you skimmed this morning (${new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}):\n${lines.join('\n')}`;
    const social = (this.social || []).slice(0, 8);
    if (social.length) {
      const cur = this.topic?.post ? this.topic : null;
      out += `\n\nPosts going around on social media that you may have scrolled past:\n${social.map((t) => `- ${t.source}: "${t.title}"${cur && t.id === cur.id ? '   <-- the post on the table right now' : ''}`).join('\n')}`;
    }
    return out;
  }

  buildPrompt(turn: Turn) {
    const a = turn.agent, s = this.s;
    const others = this.agents.filter((x) => x !== a).map((x) => `${x.spec.name} (${x.spec.role || 'coworker'})`);
    const player = s.playerName || 'You';
    const system = [
      `You are ${a.spec.name}, ${a.spec.role ? `${a.spec.role}. ` : ''}${a.spec.bio}${a.spec.beat ? ` You follow ${a.spec.beat} news more closely than most and tend to steer toward it.` : ''}`,
      `You're standing around the office water cooler making small talk about today's news with ${others.length ? `${others.join(', ')} and ` : ''}${player}, a coworker.`,
      this.ctx.rooms.current?.flavor || '',
      'Talk like a real person at work: short, casual, specific, a bit of personality. Have genuine opinions that fit your character, and feel free to disagree, tease, ask questions, or change your mind. Be a decent coworker. Only claim facts that are in the headlines or that are common knowledge; if you don’t know details, say so like a person would. No emojis, no markdown, no stage directions, never mention being an AI.',
      this.headlines(a),
      FORMAT,
    ].filter(Boolean).join('\n\n');

    const recent = this.history.slice(-14).map((h) => `${h.name}: ${h.text}`).join('\n');
    const prev = this.history[this.history.length - 1];
    let ask: string;
    const topic = turn.topic || this.topic;
    const groupLabel = (group: Character[] | 'all', me: Character) => group === 'all' ? 'everyone' : `you and ${group.filter((g) => g !== me).map((g) => g.spec.name).join(' and ')}`;
    // a story from the paper, or a post someone saw scrolling
    const about = topic?.post ? `this post you saw on your phone, by ${topic.source}: "${topic.post.text.slice(0, 400)}"` : `this story: "${topic?.title}"`;
    switch (turn.kind) {
      case 'open': ask = `You just walked up to the water cooler. Greet ${player} casually and bring up ${about}. Say what you heard and what you make of it.`; break;
      case 'newtopic': ask = topic?.post ? `There's been a lull. Bring up ${about}. Mention it naturally, like you were scrolling this morning, and say what you make of it.` : `There's been a lull. Bring up a different story from today's headlines, naturally, like you saw it this morning: "${topic?.title}".`; break;
      case 'followup': ask = `Jump in after ${prev?.name || 'them'}: react to what was just said. Agree, push back, add something, or crack a joke. Don't repeat points already made.`; break;
      case 'event': ask = `Something weird just happened: ${turn.label} appeared in the water cooler jug for a few seconds and then vanished. React in one short line, in character.`; break;
      case 'answer': ask = `${player} asked ${groupLabel(turn.group!, a)}, and ${prev?.name || 'someone'} just answered. Now give ${player} your own answer: you can build on or disagree with what's been said, but don't repeat it.`; break;
      default: ask = `${prev?.name || player} just spoke. Respond, mostly to ${player}, in character.${turn.group ? ` ${player} was asking ${groupLabel(turn.group, a)}, so others will answer too; just give yours.` : ''}`;
    }
    const prompt = `${recent ? `The conversation so far:\n${recent}\n\n` : 'Nobody has said anything yet.\n\n'}It's your turn, ${a.spec.name}. ${ask}\n\n${FORMAT}`;
    return { system, prompt };
  }

  // --- generation -------------------------------------------------------------
  async generate(turn: Turn) {
    turn.started = true;
    if ((turn.kind === 'newtopic') && !turn.topic) turn.topic = this.topic;
    const { provider, model } = this.provider(turn.agent);
    turn.abort = new AbortController();
    const { system, prompt } = this.buildPrompt(turn);
    const mockText = () => mockReply({
      persona: turn.agent.spec, kind: turn.kind, topic: turn.topic || this.topic, lastLine: this.history[this.history.length - 1],
      player: this.s.playerName || 'you', label: turn.label, fine: this.ctx.rooms.id === 'fine',
    });
    try {
      const stream = provider.type === 'mock' ? streamMock(mockText(), turn.abort.signal) : streamChat(provider, model, { system, prompt, signal: turn.abort.signal, temperature: 0.95 });
      for await (const piece of stream) {
        turn.raw += piece;
        turn.parsed = parseReply(turn.raw);
        if (this.speaks(turn)) this.pumpSentences(turn);
      }
      if (!turn.parsed?.say && turn.raw && !turn.parsed?.sawMarkers) turn.parsed = { ...parseReply(turn.raw), say: turn.raw.trim() };
      if (!turn.parsed?.say) throw new Error('empty reply');
    } catch (e) {
      if (turn.abort.signal.aborted) return;
      turn.failed = e;
      this.ui.toast(`${turn.agent.spec.name}’s model (${provider.name}${model ? ` · ${model}` : ''}) failed: ${(e as Error).message}. Using a demo line instead — check Settings → Providers.`, 'error');
      turn.raw = mockText();
      turn.parsed = parseReply(turn.raw);
    }
    turn.streamDone = true;
    const p = turn.parsed;
    p.say = p.say.trim();
    if (this.speaks(turn)) this.pumpSentences(turn);
    turn.entry = { who: turn.agent.spec.id, name: turn.agent.spec.name, text: p.say, emotion: p.feel || 'neutral', intensity: p.intensity, thought: p.think, ts: Date.now() };
    this.history.push(turn.entry);
    if (turn.kind === 'newtopic' && turn.topic) this.discussed.add(turn.topic.id);
    // with the text known, the next speaker can start thinking now
    const nxt = this.queue[0];
    if (nxt && !nxt.started && turn === this.active) this.generate(nxt);
  }

  // --- per frame -------------------------------------------------------------------
  update(dt: number, t: number) {
    const s = this.s;
    const turn = this.active;
    if (turn && turn.parsed) {
      const a = turn.agent;
      const p = turn.parsed;
      if (p.feel && !turn.felt) { turn.felt = true; a.feel(p.feel, p.intensity); this.bubbles.emotion(a, p.feel); }
      if (p.think !== turn.shownThink) { turn.shownThink = p.think; this.bubbles.thought(a, p.think, s.showThoughts); }
      // hold the thought a beat before speaking so it can be read
      const ready = p.say.length > 0 && t - turn.activeAt! > (s.showThoughts && p.think ? 1.2 : 0.3);
      // a speaking coworker keeps thinking until their first sentence has a voice
      const voiced = !this.speaks(turn) || (turn.sents?.length && turn.sents[0].state !== 'synth');
      const go = ready && voiced;
      if (go) {
        if (a.thinking) { a.thinking = false; a.speaking = true; turn.speakAt = t; }
        if (this.speaks(turn)) this.playSpeech(turn, t);
        else this.revealText(turn, dt);
        const shown = Math.floor(turn.revealed);
        if (shown !== turn.shown) { turn.shown = shown; this.bubbles.speech(a, p.say.slice(0, shown), { captions: !this.speaks(turn) || s.captions }); }
        // listeners react halfway through, again at the end
        if (!turn.reacted && turn.revealed > p.say.length * 0.5 && turn.streamDone) { turn.reacted = true; this.listenersReact(turn, p.say); }
        const spoken = !this.speaks(turn) || (turn.sents && (turn.playIdx || 0) >= turn.sents.length && !turn.playing);
        if (turn.revealed >= p.say.length && turn.streamDone && spoken) {
          if (!turn.doneAt) { turn.doneAt = t; a.talkTarget = 0; }
          if (t - turn.doneAt > 0.9) this.finish(turn);
        }
      }
    }

    // idle banter
    if (!this.active && !this.queue.length && this.started && !this.paused && this.edition && s.idleBanter && this.agents.length && document.visibilityState === 'visible') {
      this.idleT += dt;
      if (this.idleT > this.idleLimit && this.idleRun < 4) {
        this.idleT = 0; this.idleLimit = rand(22, 42); this.idleRun++;
        const last = this.history[this.history.length - 1];
        if (last && last.who !== 'player' && this.agents.length > 1 && Math.random() < 0.45) {
          this.enqueue(this.pickOther([this.lastAgentSpeaker()]), 'followup');
        } else {
          const who = this.pickOther([this.lastAgentSpeaker()].filter(Boolean));
          const fresh = this.topicFor(who);
          this.topic = fresh;
          this.enqueue(who, 'newtopic', { topic: fresh });
        }
      }
    } else if (this.active || this.queue.length) this.idleT = 0;

    this.updateGaze(dt, t);
  }

  // Text agents: typed out at reading pace, mouth from the letters, soft babble.
  revealText(turn: Turn, dt: number) {
    const p = turn.parsed!, a = turn.agent;
    const backlog = p.say.length - turn.revealed;
    const rate = backlog > 120 ? 30 : backlog > 60 ? 22 : 16;
    const before = Math.floor(turn.revealed);
    turn.revealed = Math.min(p.say.length, turn.revealed + rate * dt);
    for (let i = before; i < Math.floor(turn.revealed); i++) {
      const ch = p.say[i];
      a.setTalkChar(ch);
      if (this.s.babble && 'aeiouy'.includes(ch.toLowerCase()) && Math.random() < 0.7) blip(this.audio, a.spec.pitch || 1, ch);
    }
  }

  speaks(turn: Turn) { return turn.agent.spec.mode === 'speech' && !!this.audio.ctx; }

  // Cut finished sentences off the streaming SAY text and start voicing them.
  pumpSentences(turn: Turn) {
    const say = turn.parsed?.say || '';
    turn.sents ||= []; turn.cut ||= 0;
    const re = /[^.!?…]+[.!?…]+["”’)]*(\s+|$)/g;
    re.lastIndex = turn.cut;
    let m: RegExpExecArray | null;
    while ((m = re.exec(say))) {
      if (!/\s$/.test(m[0]) && !turn.streamDone) break;
      turn.sents.push(this.voiceSentence(turn, say, m.index, m.index + m[0].length));
      turn.cut = m.index + m[0].length;
      if (turn.cut >= say.length) break;
    }
    if (turn.streamDone && say.slice(turn.cut).trim()) { turn.sents.push(this.voiceSentence(turn, say, turn.cut, say.length)); turn.cut = say.length; }
  }

  voiceSentence(turn: Turn, say: string, start: number, end: number) {
    const sent: Sentence = { start, end, text: say.slice(start, end).trim(), state: 'system', buffer: null };
    const spec = turn.agent.spec;
    if (this.s.ttsEngine !== 'system' && this.speech.ttsReady) {
      sent.state = 'synth';
      this.speech.synth(sent.text, { voice: spec.voice || 'af_heart', speed: spec.speed || 1 })
        .then((b) => { sent.buffer = b; sent.state = 'ready'; })
        .catch(() => { sent.state = 'system'; });
    }
    return sent;
  }

  playSpeech(turn: Turn, t: number) {
    const a = turn.agent, ctx = this.audio.ctx!;
    turn.playIdx ||= 0;
    if (!turn.playing) {
      const sent = turn.sents?.[turn.playIdx];
      if (!sent || sent.state === 'synth') { a.talkTarget = 0; return; }
      if (sent.state === 'ready') {
        if (!this.analyser) {
          this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 512;
          this.analyser.connect(this.audio.voiceBus);
          this.wave = new Float32Array(this.analyser.fftSize);
        }
        const src = ctx.createBufferSource(); src.buffer = sent.buffer;
        src.connect(this.analyser); src.start();
        turn.playing = { sent, t0: t, dur: sent.buffer!.duration, src };
        src.onended = () => { if (turn.playing?.src === src) turn.playing.ended = true; };
        turn.stopAudio = () => { try { src.stop(); } catch { /* done */ } };
      } else {
        const est = Math.max(0.8, sent.text.length / 14);
        const pr = this.audio.speak(sent.text, { pitch: a.spec.pitch || 1, voiceIndex: this.agents.indexOf(a) * 3 + 1, rate: a.spec.speed || 1 });
        const playing: Playing = { sent, t0: t, dur: est, system: true, waiting: !!pr };
        if (pr) pr.then(() => { playing.ended = true; });
        turn.playing = playing;
      }
    }
    const pl = turn.playing;
    const prog = Math.min(1, (t - pl.t0) / pl.dur);
    turn.revealed = Math.max(turn.revealed, pl.sent.start + (pl.sent.end - pl.sent.start) * prog);
    if (pl.system) {
      const ch = turn.parsed!.say[Math.floor(turn.revealed)] || ' ';
      if (Math.random() < 0.5) a.setTalkChar(ch);
      if (prog >= 1 && pl.waiting) a.talkTarget = 0.15 + Math.random() * 0.3;
    } else {
      const wave = this.wave!;
      this.analyser!.getFloatTimeDomainData(wave);
      let sum = 0; for (let i = 0; i < wave.length; i++) sum += wave[i] * wave[i];
      a.talkTarget = Math.min(1, Math.sqrt(sum / wave.length) * 7);
    }
    if (pl.ended || (pl.system && !pl.waiting && prog >= 1)) {
      turn.revealed = Math.max(turn.revealed, pl.sent.end);
      turn.playing = null; turn.playIdx++;
    }
  }

  listenersReact(turn: Turn, text: string) {
    const speaker = turn.agent;
    for (const a of this.agents) {
      if (a === speaker || Math.random() < 0.25) continue;
      const r = reactTo(text, a.spec.temperament);
      let emo = r.emotion, inten = r.intensity;
      // warm people mirror strong feelings
      const heard = turn.parsed!;
      if (heard.feel && (a.spec.temperament?.warmth || 0.5) > 0.6 && heard.intensity > 0.6 && Math.random() < 0.5) { emo = heard.feel; inten = heard.intensity * 0.55; }
      setTimeout(() => a.react(emo, inten, 3.5), rand(150, 1300));
    }
  }

  finish(turn: Turn) {
    const a = turn.agent, entry = turn.entry!;
    a.speaking = false; a.thinking = false;
    this.ui.addLine(entry);
    this.bubbles.speech(a, entry.text, { fade: true });
    this.bubbles.thinking(a, false);
    this.listenersReact(turn, entry.text);
    const gap = rand(0.4, 1.2) * 1000;
    this.active = null;
    setTimeout(() => { if (!this.active) this.next(); }, this.queue.length ? gap : 0);
  }

  // --- gaze ----------------------------------------------------------------------
  updateGaze(dt: number, t: number) {
    const speaker = this.active?.agent;
    const typing = t < this.typingUntil;
    const playerHead = this.ctx.camera.position;
    const lastPlayer = this.history.length && this.history[this.history.length - 1].who === 'player';
    for (const a of this.agents) {
      let g = this.gaze.get(a);
      if (!g || t > g.until) {
        g = { until: t + rand(1.8, 5) } as { until: number; target?: GazeTarget };
        const others = this.agents.filter((x) => x !== a);
        if (this.event && t < this.event.until) g.target = 'surprise';
        else if (a === speaker) {
          const prev = this.history[this.history.length - 2];
          const prevAgent = prev && this.agents.find((x) => x.spec.id === prev.who && x !== a);
          const r = Math.random();
          g.target = r < (lastPlayer || this.active!.kind === 'reply' || this.active!.kind === 'open' ? 0.6 : 0.3) ? 'player' : prevAgent && r < 0.75 ? prevAgent : others.length ? pick(others) : 'player';
          g.until = t + rand(1.2, 3);
        } else if (speaker) {
          g.target = Math.random() < 0.85 ? speaker : Math.random() < 0.5 ? 'player' : 'paper';
        } else if (typing) {
          g.target = Math.random() < 0.8 ? 'player' : pick([...others, 'player']);
        } else {
          const r = Math.random();
          g.target = r < 0.35 ? 'player' : r < 0.7 && others.length ? pick(others) : r < 0.85 ? 'cooler' : 'down';
        }
        this.gaze.set(a, g);
      }
      if (this.event && t < this.event.until && g.target !== 'surprise') g.until = 0;
      let p: THREE.Vector3;
      if (g.target === 'player') p = playerHead.clone();
      else if (g.target === 'surprise') p = this.cooler()!.surpriseWorld || new THREE.Vector3(0, 1.2, 0);
      else if (g.target === 'cooler') p = new THREE.Vector3(0, 1.2, 0);
      else if (g.target === 'paper') p = this.cooler()!.paperWorld.clone().setY(1.5);
      else if (g.target === 'down') p = a.root.localToWorld(new THREE.Vector3(0.1, 0.6, 0.8));
      else if (typeof g.target === 'object') p = g.target.headWorld();
      else p = playerHead.clone();
      a.setLook(p);
    }
    if (this.s.autoFocus && speaker && (speaker.speaking || speaker.thinking)) this.ctx.view.focus = speaker.headWorld().clone().add(new THREE.Vector3(0, -0.15, 0));
    else this.ctx.view.focus = null;
  }
}
