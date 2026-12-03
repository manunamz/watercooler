// Runs the conversation: who talks next, what they're told (prompts.ts), streaming their
// FEEL / THINK / SAY into faces and bubbles (voice.ts), listener reactions, and gaze (gaze.ts).

import { reactTo } from '../../../shared/emotions';
import { streamChat } from '../../llm/providers';
import { mockReply, streamMock } from './mock';
import type { Audio } from '../../sound/audio';
import type { Character } from '../coworkers/character';
import type { Ctx } from '../../core/context';
import type { Cooler } from '../cooler/world';
import type { Article, Edition, Provider, Settings } from '../../../shared/types';
import type { Speech } from '../speech/speech';
import type { Bubbles } from '../coworkers/bubbles';
import { buildPrompt, lookupQuery, parseReply } from './prompts';
import { lookUp, mayLookUp } from './lookup';
import { read, readFor } from './reading';
import { pick, rand, type DirectorUi, type LogEntry, type Turn, type TurnKind } from './turn';
import { playSpeech, pumpSentences, revealText, speaks } from './voice';
import { updateGaze, type GazeTarget } from './gaze';
import { NETWORKS } from '../../../shared/social';
import { talkiness } from '../../../shared/personality';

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
  /** What's been looked up this conversation (lookup.ts), and the last line of yours it was for. */
  lookups: { by: string; q: string; text: string }[];
  searchedFor: number;
  /** A story or post you're bringing up: in the chat box, and the topic once you send it. */
  staged: Article | null;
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
    this.staged = null;
    this.lookups = [];
    this.searchedFor = -1;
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
    // a story you brought up is the topic, as long as what you sent still has its headline
    if (this.staged && text.includes(this.staged.title)) { this.topic = this.staged; this.discussed.add(this.staged.id); }
    this.staged = null;
    for (const a of this.agents) {
      const r = reactTo(text, a.spec.temperament);
      setTimeout(() => a.react(r.emotion, r.intensity * 0.8, 2.5), rand(150, 900));
    }
    this.planReplies(text);
  }

  /** Social posts from the feed rail (as topics: postTopic in src/shared/social.ts). */
  setSocial(topics: Article[]) { this.social = topics || []; }

  /** The player brings up a post from the feed rail: it goes in the chat box, to add to before sending. */
  bringUpPost(t: Article) {
    const p = t.post!;
    this.stage(t, `Did you see this ${p.network === 'rss' ? 'post' : `post on ${NETWORKS[p.network].name}`} from ${p.author.name}? “${t.title}”`);
  }

  /** The player brings up a story from the paper: it goes in the chat box, to add to before sending. */
  bringUp(article: Article) {
    this.stage(article, `Did you all see this one? “${article.title}”${article.source ? ` (${article.source})` : ''}`);
  }

  stage(t: Article, text: string) {
    this.staged = t;
    read(t); // they start reading it now, so it's read by the time you've sent it
    this.ui.prefill?.(`${text} `);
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
    if (Math.random() < 0.6) return pool[0];
    // otherwise the more outgoing jump in more often
    let r = Math.random() * pool.reduce((n, a) => n + talkiness(a.spec.big5), 0);
    for (const a of pool) { if ((r -= talkiness(a.spec.big5)) <= 0) return a; }
    return pick(pool);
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

  cancelAll() { this.interrupt(); this.history = []; this.lookups = []; this.searchedFor = -1; this.started = false; }

  // --- generation -------------------------------------------------------------
  async generate(turn: Turn) {
    turn.started = true;
    if ((turn.kind === 'newtopic') && !turn.topic) turn.topic = this.topic;
    const { provider, model } = this.provider(turn.agent);
    turn.abort = new AbortController();
    // the story on the table, read in full (only a model can use it; the demo lines don't)
    const story = provider.type === 'mock' || turn.kind === 'event' ? '' : await readFor(turn.topic || this.topic);
    if (turn.abort.signal.aborted) return;
    const mockText = () => mockReply({
      persona: turn.agent.spec, kind: turn.kind, topic: turn.topic || this.topic, lastLine: this.history[this.history.length - 1],
      player: this.s.playerName || 'you', label: turn.label, fine: this.ctx.rooms.id === 'fine',
    });
    /** Streams the reply in; with `lookUp`, stops at a "SEARCH:" line instead and hands back its query. */
    const run = async (lookUp: boolean): Promise<string | null> => {
      const { system, prompt } = buildPrompt(this, turn, story, lookUp);
      // its own signal, so a lookup can stop this stream without stopping the turn
      const ctl = new AbortController();
      turn.abort!.signal.addEventListener('abort', () => ctl.abort(), { once: true });
      const stream = provider.type === 'mock' ? streamMock(mockText(), ctl.signal) : streamChat(provider, model, { system, prompt, signal: ctl.signal, temperature: 0.95 });
      let deciding = lookUp;
      for await (const piece of stream) {
        turn.raw += piece;
        if (deciding) {
          const d = lookupQuery(turn.raw, false);
          if (d.state === 'wait') continue;
          deciding = false;
          if (d.state === 'yes') { ctl.abort(); return d.q!; }
        }
        turn.parsed = parseReply(turn.raw);
        if (speaks(this, turn)) pumpSentences(this, turn);
      }
      if (deciding) {
        const d = lookupQuery(turn.raw, true);
        if (d.state === 'yes') return d.q!;
        turn.parsed = parseReply(turn.raw);
      }
      return null;
    };
    try {
      const q = await run(provider.type !== 'mock' && mayLookUp(this, turn));
      if (q) {
        turn.raw = ''; turn.parsed = null;
        await lookUp(this, turn, q);
        if (turn.abort.signal.aborted) return;
        await run(false);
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
    if (speaks(this, turn)) pumpSentences(this, turn);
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
      const voiced = !speaks(this, turn) || (turn.sents?.length && turn.sents[0].state !== 'synth');
      // while the player holds a bubble to read it, nobody new starts talking and the text waits
      const holding = !!this.bubbles.held;
      const go = ready && voiced && !(holding && a.thinking);
      if (go) {
        if (a.thinking) { a.thinking = false; a.speaking = true; turn.speakAt = t; }
        // (held: a sentence already playing finishes, the next one waits)
        if (speaks(this, turn)) { if (!holding || (turn.playing && !turn.playing.ended)) playSpeech(this, turn, t); }
        else if (!holding) revealText(this, turn, dt);
        const shown = Math.floor(turn.revealed);
        if (shown !== turn.shown) { turn.shown = shown; this.bubbles.speech(a, p.say.slice(0, shown), { captions: !speaks(this, turn) || s.captions }); }
        // listeners react halfway through, again at the end
        if (!turn.reacted && turn.revealed > p.say.length * 0.5 && turn.streamDone) { turn.reacted = true; this.listenersReact(turn, p.say); }
        const spoken = !speaks(this, turn) || (turn.sents && (turn.playIdx || 0) >= turn.sents.length && !turn.playing);
        if (turn.revealed >= p.say.length && turn.streamDone && spoken) {
          if (!turn.doneAt) { turn.doneAt = t; a.talkTarget = 0; }
          if (holding) turn.doneAt = t;
          else if (t - turn.doneAt > 0.9) this.finish(turn);
        }
      }
    }

    // idle banter
    if (!this.active && !this.queue.length && this.started && !this.paused && this.edition && s.idleBanter && this.agents.length && document.visibilityState === 'visible') {
      if (!this.bubbles.held) this.idleT += dt;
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

    updateGaze(this, dt, t);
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
}
