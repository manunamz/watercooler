import { KNOWN_MODELS, TEMPLATES, providerFrom } from '../../../shared/providers';
import { detectLocal, listModels, testProvider } from '../../llm/providers';
import { PERSONAS, personaByKey } from '../../../shared/personas';
import { LIBRARY, PRESETS, SECTION_NAMES, presetSources } from '../../../shared/feeds';
import { CLUSTERERS, CUSTOM_EXAMPLE, RANKERS, customRanker } from '../../../shared/rank';
import { BREAKING_OUTLETS, BSKY_DISCOVER, NETWORKS, TECH_MODES } from '../../../shared/social';
import { DEMO, demoNote } from '../../demo';
import { searchCard } from './search';
import { LOOK_OPTIONS, randomLook } from '../coworkers/look';
import { KOKORO_VOICES } from '../speech/speech';
import { everyoneInput, everyonePicker } from './everyone';
import { personalityClick, personalityEditor, personalityInput, presetPersonality } from './personality';
import { ROOMS } from '../../core/rooms';
import type { SettingsChange } from '../../core/context';
import { agentFromPersona, defaults } from '../../settings';
import type { Audio } from '../../sound/audio';
import type { AgentSpec, AudioSettings, Network, Provider, Settings, SkinId, SocialSource } from '../../../shared/types';
import type { Speech } from '../speech/speech';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
const TABS: [TabId, string][] = [['agents', 'Coworkers'], ['providers', 'Models'], ['news', 'News'], ['voice', 'You & voice'], ['game', 'Game']];
const MB = (b: number | undefined) => (b ? `${Math.round(b / 1e6)} MB` : '');

export type TabId = 'agents' | 'providers' | 'news' | 'voice' | 'game';


export interface SettingsPanelDeps {
  root: HTMLElement;
  settings: () => Settings;
  save(): void;
  onChange(kind: SettingsChange, arg?: AgentSpec): void;
  speech: Speech;
  audio: Audio;
  toast(message: string, kind?: string): void;
}

type ModelState = 'loading' | 'ok' | 'error';
type LocalServer = Awaited<ReturnType<typeof detectLocal>>[number];

/**
 * The panel's inputs name the setting they edit (data-k, data-g, data-news and the like), so a change
 * writes to whichever field that is.
 */
const setField = (obj: object, key: string, value: unknown) => { (obj as Record<string, unknown>)[key] = value; };

export class SettingsPanel {
  root: HTMLElement;
  settings: () => Settings;
  save: () => void;
  onChange: (kind: SettingsChange, arg?: AgentSpec) => void;
  speech: Speech;
  audio: Audio;
  toast: (message: string, kind?: string) => void;
  tab: TabId;
  /** Provider id to the models it lists. */
  models: Record<string, string[]>;
  modelState: Record<string, ModelState>;
  modelKey?: Record<string, string>;
  modelError?: Record<string, string>;
  /** Model fields switched to "Other…": 'a0', 'p2'… */
  typing: Set<string>;
  body: HTMLElement;
  pendingRender?: boolean;
  probing?: boolean;
  probedAt?: number;
  local?: LocalServer[];
  newSocial?: Network;

  constructor({ root, settings, save, onChange, speech, audio, toast }: SettingsPanelDeps) {
    this.root = root; this.settings = settings; this.save = save; this.onChange = onChange; this.speech = speech; this.audio = audio; this.toast = toast;
    this.tab = 'agents';
    this.models = {};
    this.modelState = {};
    this.typing = new Set();
    root.innerHTML = `
      <div class="panel-backdrop" data-close></div>
      <div class="panel" role="dialog" aria-label="Settings">
        <header><h2>Settings</h2><nav>${TABS.map(([k, n]) => `<button data-tab="${k}">${n}</button>`).join('')}</nav><button class="x" data-close aria-label="Close">✕</button></header>
        <div class="body"></div>
        <footer><span class="saved">Changes save automatically.</span><button class="primary" data-close>Done</button></footer>
      </div>`;
    this.body = root.querySelector<HTMLElement>('.body')!;
    root.addEventListener('click', (e) => this.click(e));
    root.addEventListener('input', (e) => this.input(e));
    root.addEventListener('change', (e) => this.input(e, true));
    speech.onStatus(() => { if (this.isOpen && this.tab === 'voice') this.render(); });
    // a re-render that arrived while you were typing waits until you leave the field
    root.addEventListener('focusout', () => { if (this.pendingRender) setTimeout(() => { if (this.pendingRender && !this.editing()) this.render(); }, 0); });
  }

  get s() { return this.settings(); }
  get isOpen() { return this.root.classList.contains('open'); }
  open(tab?: TabId) { if (tab) this.tab = tab; this.root.classList.add('open'); this.render(); }
  close() { if (!this.isOpen) return; this.root.classList.remove('open'); this.onChange('close'); }

  commit(kind: SettingsChange) { this.save(); this.onChange(kind); }

  render() {
    this.pendingRender = false;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-tab]')) b.classList.toggle('on', b.dataset.tab === this.tab);
    this.body.innerHTML = this[`tab_${this.tab}` as const]();
    if (this.tab === 'agents' || this.tab === 'providers') {
      for (const p of this.s.providers) this.loadModels(p);
      // look for Ollama / LM Studio / llama.cpp running here (again each time Settings opens)
      if (!this.probing && Date.now() - (this.probedAt || 0) > 20_000) {
        this.probing = true;
        detectLocal().then((r) => { this.local = r; this.probedAt = Date.now(); this.probing = false; if (this.isOpen && r.length) this.softRender(); });
      }
    }
  }

  editing() { const el = document.activeElement; return !!el && this.body.contains(el) && /^(INPUT|TEXTAREA)$/.test(el.tagName); }
  softRender() { if (this.editing()) this.pendingRender = true; else this.render(); }

  /** Fetches a provider's model list once (again after its URL or key changes), for the dropdowns. */
  async loadModels(p: Provider, force = false) {
    if (p.type === 'mock') return;
    // a hosted provider can't list its models without a key (the known ones fill in meanwhile)
    if (!p.local && !p.apiKey && !/localhost|127\.0\.0\.1/.test(p.baseUrl || '')) return;
    const key = `${p.baseUrl}|${p.apiKey ? 'k' : ''}`;
    if (!force && (this.modelState[p.id] === 'loading' || this.modelKey?.[p.id] === key)) return;
    (this.modelKey ||= {})[p.id] = key;
    this.modelState[p.id] = 'loading';
    try { this.models[p.id] = await listModels(p); this.modelState[p.id] = 'ok'; }
    catch (err) { this.modelState[p.id] = 'error'; this.modelError = { ...this.modelError, [p.id]: (err as Error).message }; }
    if (this.isOpen) this.softRender();
  }

  /**
   * A model dropdown for provider `p`: its models (fetched), the current pick, and "Other…" to type
   * an id. Falls back to a text box while the list can't be had. `attrs` names the setting it edits;
   * `slot` remembers that this field was switched to typing.
   */
  modelPicker(p: Provider | undefined, value: string | undefined, attrs: string, slot: string, { inherit = null }: { inherit?: string | null } = {}) {
    // before a provider's own list can be fetched (say, no key yet), offer the models we know it has
    const list = p && this.models[p.id]?.length ? this.models[p.id] : ((p && KNOWN_MODELS[p.type]) || []);
    const state = p && this.modelState[p.id];
    const ids = [...list];
    if (value && !ids.includes(value)) ids.unshift(value);
    if (!p || p.type === 'mock') return `<select ${attrs} disabled><option>Scripted lines</option></select>`;
    if (this.typing.has(slot) || (state !== 'loading' && !list.length)) {
      const hint = state === 'error' ? 'type a model id (couldn’t list them)' : 'type a model id';
      return `<input ${attrs} list="dl-${esc(slot)}" placeholder="${inherit !== null ? `default: ${esc(inherit || 'none')}` : hint}" value="${esc(value)}" spellcheck="false">
        <datalist id="dl-${esc(slot)}">${list.map((m) => `<option value="${esc(m)}">`).join('')}</datalist>
        ${list.length ? `<button class="ghost sm" data-act="model-list" data-slot="${esc(slot)}" title="Pick from the list">▾</button>` : ''}`;
    }
    return `<select ${attrs}>
        ${inherit !== null ? `<option value="" ${!value ? 'selected' : ''}>Provider default${inherit ? ` (${esc(inherit)})` : ''}</option>` : ''}
        ${state === 'loading' && !list.length ? '<option disabled>Loading models…</option>' : ''}
        ${ids.map((m) => `<option value="${esc(m)}" ${m === value ? 'selected' : ''}>${esc(m)}</option>`).join('')}
        <option value="__other">Other…</option>
      </select>`;
  }

  // --- tabs ------------------------------------------------------------------
  tab_agents() {
    const s = this.s;
    // the providers you've set up, then local servers found running here, then the rest to add
    const have = new Set(s.providers.map((p) => p.baseUrl));
    const found = (this.local || []).filter((l) => !have.has(l.tpl.baseUrl));
    const foundKeys = new Set(found.map((l) => l.tpl.key));
    const provOpts = (sel: string) => s.providers.map((p) => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('')
      + (found.length ? `<optgroup label="Found on this computer">${found.map((l) => `<option value="add:${l.tpl.key}">＋ ${esc(l.tpl.name.replace(/ \(local\)$/, ''))} · ${l.models.length} model${l.models.length === 1 ? '' : 's'}</option>`).join('')}</optgroup>` : '')
      + `<optgroup label="Add a provider">${TEMPLATES.filter((t) => !foundKeys.has(t.key) && !(t.local && have.has(t.baseUrl))).map((t) => `<option value="add:${t.key}">＋ ${esc(t.name)}${t.local ? '' : ' (needs a key)'}</option>`).join('')}</optgroup>`;
    return `
      <p class="lead">Who’s at the cooler. Each coworker can run on a different model and can talk in text or out loud.</p>
      <div class="row"><label>How many</label>
        <div class="stepper"><button data-act="agents-" ${s.agents.length <= 1 ? 'disabled' : ''}>−</button><b>${s.agents.length}</b><button data-act="agents+" ${s.agents.length >= 6 ? 'disabled' : ''}>+</button></div>
        <label class="inline">Everyone on${everyonePicker(this.s, this.models)}</label>
      </div>
      ${s.agents.map((a, i) => `
        <section class="card agent">
          <div class="grid2">
            <label>Name<input data-a="${i}" data-k="name" value="${esc(a.name)}" maxlength="24"></label>
            <label>Personality preset<select data-a="${i}" data-k="persona">${PERSONAS.map((p) => `<option value="${p.key}" ${p.key === a.persona ? 'selected' : ''}>${esc(p.name)} — ${esc(p.role)}</option>`).join('')}</select></label>
            <label>Role<input data-a="${i}" data-k="role" value="${esc(a.role)}" maxlength="60"></label>
            <label>Usually brings up<select data-a="${i}" data-k="beat"><option value="" ${!a.beat ? 'selected' : ''}>Whatever’s on the front page</option>${SECTION_NAMES.map((n) => `<option value="${esc(n)}" ${n === a.beat ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
            <label>Model<span class="pair"><select data-a="${i}" data-k="providerId">${provOpts(a.providerId)}</select>
              ${this.modelPicker(s.providers.find((p) => p.id === a.providerId), a.model, `data-a="${i}" data-k="model"`, `a${i}`, { inherit: s.providers.find((p) => p.id === a.providerId)?.model || '' })}</span></label>
          </div>
          <label>Who they are<textarea data-a="${i}" data-k="bio" rows="2" maxlength="600">${esc(a.bio)}</textarea></label>
          ${personalityEditor(a, i)}
          ${this.lookEditor(a, i)}
          <div class="row">
            <span class="lbl">Talks by</span>
            <div class="seg"><button data-a="${i}" data-set="mode" data-v="text" class="${a.mode !== 'speech' ? 'on' : ''}">💬 Text</button><button data-a="${i}" data-set="mode" data-v="speech" class="${a.mode === 'speech' ? 'on' : ''}">🔊 Speech</button></div>
            <label class="inline ${a.mode === 'speech' ? '' : 'dim'}">Voice<select data-a="${i}" data-k="voice">${KOKORO_VOICES.map(([id, n]) => `<option value="${id}" ${id === a.voice ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
            <label class="inline ${a.mode === 'speech' ? '' : 'dim'}">Speed<input type="range" min="0.7" max="1.4" step="0.05" data-a="${i}" data-k="speed" value="${a.speed || 1}"></label>
            <button class="ghost" data-act="preview" data-a="${i}">▶ Hear</button>
            <span class="spacer"></span>
            <button class="ghost danger" data-act="remove" data-a="${i}" ${s.agents.length <= 1 ? 'disabled' : ''}>Remove</button>
          </div>
        </section>`).join('')}
`;
  }

  /** The social feed: its sources, and adding one (Bluesky, Mastodon, or any feed read as posts). */
  socialCard() {
    const so = this.s.social;
    const kind = this.newSocial || 'breaking';
    const desc = (x: SocialSource) => x.type === 'bluesky' ? (x.mode === 'timeline' ? `your timeline (${x.handle})` : x.mode === 'author' ? `posts by ${x.actor}` : x.feed === BSKY_DISCOVER ? 'Discover feed' : 'custom feed')
      : x.type === 'mastodon' ? `${x.mode === 'home' ? 'your home timeline' : x.mode === 'tag' ? `#${x.tag}` : x.mode === 'local' ? 'local timeline' : 'trending'} on ${x.instance}`
      : x.type === 'breaking' ? `${x.outlets?.length || BREAKING_OUTLETS.length} outlets’ latest stories, newest first`
      : x.type === 'hn' || x.type === 'lobsters' ? `${(TECH_MODES[x.type][x.mode || 'newest'] || 'Newest').toLowerCase()} stories`
      : x.type === 'x' ? (x.mode === 'list' ? `list ${x.listId}` : x.mode === 'search' ? `search: ${x.query}` : `posts by @${(x.actor || '').replace(/^@/, '')}`) + ' (your API token)'
      : x.url;
    const fields: Record<Network, string> = {
      bluesky: `<select data-ns="mode"><option value="feed">Discover (no login)</option><option value="author">One account's posts</option><option value="timeline">My timeline (app password)</option></select>
        <input data-ns="actor" placeholder="handle, e.g. nytimes.com (for one account)" spellcheck="false">
        <input data-ns="handle" placeholder="your handle (for your timeline)" spellcheck="false">
        <input data-ns="appPassword" type="password" placeholder="app password (Settings → App passwords)" autocomplete="off">`,
      mastodon: `<input data-ns="instance" placeholder="instance, e.g. mastodon.social" spellcheck="false">
        <select data-ns="mode"><option value="trends">Trending (no login)</option><option value="tag">A hashtag</option><option value="local">Local timeline</option><option value="home">My home timeline (token)</option></select>
        <input data-ns="tag" placeholder="hashtag, e.g. news" spellcheck="false">
        <input data-ns="token" type="password" placeholder="access token (Preferences → Development)" autocomplete="off">`,
      breaking: `<span class="muted small" style="flex-basis:100%">The newest stories from these outlets’ latest feeds, the same story from several merged into one:</span>
        ${BREAKING_OUTLETS.map((o) => `<label class="check"><input type="checkbox" data-outlet="${o.id}" checked> ${esc(o.name)}</label>`).join('')}`,
      x: `<select data-ns="mode"><option value="account">One account's posts</option><option value="list">A list</option><option value="search">A search</option></select>
        <input data-ns="actor" placeholder="handle, e.g. nasa (for one account)" spellcheck="false">
        <input data-ns="listId" placeholder="list id (the number in the list's URL)" spellcheck="false">
        <input data-ns="query" placeholder="search, e.g. #news or a topic" spellcheck="false">
        <input data-ns="bearer" type="password" placeholder="your X API bearer token" autocomplete="off">
        <span class="muted small" style="flex-basis:100%">Reading posts needs a paid X API plan: get a bearer token at <a href="https://developer.x.com" target="_blank" rel="noopener noreferrer">developer.x.com</a>. X's rate limits are tight, so set the refresh to 30 minutes or more. Already use an RSS bridge for X? Paste its feed URL as an RSS / Atom feed instead.</span>`,
      hn: `<select data-ns="mode">${Object.entries(TECH_MODES.hn).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>`,
      lobsters: `<select data-ns="mode">${Object.entries(TECH_MODES.lobsters).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>`,
      rss: `<input class="grow" data-ns="url" placeholder="any RSS / Atom feed URL: a YouTube channel, a blog…" spellcheck="false">`,
    };
    return `
      <section class="card">
        <h4>Social feed</h4>
        <p class="muted small">Posts scroll along the bottom (📱, or F). Coworkers sometimes bring them up, and so can you. Breaking news is on to start; add Hacker News or Lobsters (their newest stories), Bluesky, Mastodon, X (with your own API token; reading needs a paid X plan) or any feed. Facebook and Instagram have no API for reading your feed, so they aren't here.</p>
        <div class="row"><label class="check"><input type="checkbox" data-social-show ${so.show !== false ? 'checked' : ''}> Show the feed</label>
          <label class="inline">Refresh every<input type="number" min="2" max="240" data-social-num="refreshMins" value="${so.refreshMins || 10}"> min</label></div>
        <ul class="sources">${(so.sources || []).map((x, i) => `
          <li><label class="check"><input type="checkbox" data-social-src="${i}" ${x.enabled ? 'checked' : ''}> <b>${NETWORKS[x.type]?.icon || ''} ${esc(x.name || NETWORKS[x.type]?.name)}</b></label><span class="url">${esc(desc(x))}</span><button class="ghost danger sm" data-act="rm-social" data-v="${i}">✕</button></li>`).join('')}</ul>
        <div class="row wrap"><span class="lbl">Add from</span>${Object.entries(NETWORKS).map(([k, v]) => `<button class="chip sm ${k === kind ? 'on' : ''}" data-act="social-kind" data-v="${k}">${v.icon} ${v.name === 'Feed' ? 'RSS / Atom feed' : v.name}</button>`).join('')}</div>
        <div class="row wrap add-social">

          ${fields[kind]}
          <button data-act="add-social">Add</button>
        </div>
      </section>`;
  }

  addSocial() {
    const kind = this.newSocial || 'breaking';
    const v = (k: string) => this.body.querySelector<HTMLInputElement>(`[data-ns="${k}"]`)?.value.trim() || '';
    const id = `${kind}-${Date.now().toString(36)}`;
    let src: Omit<SocialSource, 'enabled'>;
    if (kind === 'bluesky') {
      const mode = v('mode');
      if (mode === 'author' && !v('actor')) return this.toast?.('Which account? Type a handle.');
      if (mode === 'timeline' && !(v('handle') && v('appPassword'))) return this.toast?.('Your timeline needs your handle and an app password.');
      src = { id, type: 'bluesky', mode, feed: BSKY_DISCOVER, actor: v('actor'), handle: v('handle'), appPassword: v('appPassword'), name: mode === 'timeline' ? 'My Bluesky' : mode === 'author' ? `@${v('actor').replace(/^@/, '')}` : 'Bluesky Discover' };
    } else if (kind === 'mastodon') {
      const mode = v('mode'), instance = v('instance') || 'mastodon.social';
      if (mode === 'home' && !v('token')) return this.toast?.('Your home timeline needs an access token.');
      src = { id, type: 'mastodon', mode, instance, tag: v('tag').replace(/^#/, '') || 'news', token: v('token'), name: mode === 'home' ? `My ${instance}` : mode === 'tag' ? `#${v('tag').replace(/^#/, '') || 'news'}` : `${mode === 'local' ? 'Local' : 'Trending'} on ${instance}` };
    } else if (kind === 'breaking') {
      const picked = [...this.body.querySelectorAll<HTMLInputElement>('[data-outlet]')].filter((c) => c.checked).map((c) => c.dataset.outlet!);
      if (!picked.length) return this.toast?.('Pick at least one outlet.');
      src = { id, type: 'breaking', outlets: picked.length === BREAKING_OUTLETS.length ? undefined : picked, name: picked.length === BREAKING_OUTLETS.length ? 'Breaking news' : `Breaking: ${picked.length} outlets` };
    } else if (kind === 'hn' || kind === 'lobsters') {
      const mode = v('mode') || 'newest';
      src = { id, type: kind, mode, name: `${NETWORKS[kind].name}${mode === 'newest' ? '' : `: ${TECH_MODES[kind][mode]}`}` };
    } else if (kind === 'x') {
      const mode = v('mode') || 'account';
      if (!v('bearer')) return this.toast?.('X needs your API bearer token (developer.x.com).');
      if (mode === 'account' && !v('actor')) return this.toast?.('Which account? Type a handle.');
      if (mode === 'list' && !/^\d+$/.test(v('listId'))) return this.toast?.('A list id is the number at the end of the list’s URL.');
      if (mode === 'search' && !v('query')) return this.toast?.('What should it search for?');
      src = { id, type: 'x', mode, actor: v('actor').replace(/^@/, ''), listId: v('listId'), query: v('query'), bearer: v('bearer'), name: mode === 'list' ? 'X list' : mode === 'search' ? `X: ${v('query')}` : `@${v('actor').replace(/^@/, '')} on X` };
      // X's limits are tight: don't refresh every few minutes
      if ((this.s.social.refreshMins || 10) < 30) this.s.social.refreshMins = 30;
    } else {
      if (!/^https?:\/\//.test(v('url'))) return this.toast?.('Paste a feed URL starting with http.');
      src = { id, type: 'rss', url: v('url'), name: new URL(v('url')).hostname.replace(/^www\./, '') };
    }
    this.s.social.sources.push({ ...src, enabled: true });
    this.commit('social'); this.render();
  }

  /** Pick a coworker's look: anything left alone comes from their random seed (🎲 rerolls that). */
  lookEditor(a: AgentSpec, i: number) {
    const L = randomLook(a.lookSeed ?? 0, a.look);
    const sel = (k: 'eyes' | 'pupil' | 'mouth' | 'hat' | 'neck', label: string) => `<label class="inline">${label}<select data-a="${i}" data-look="${k}">${Object.entries(LOOK_OPTIONS[k]).map(([v, n]) => `<option value="${v}" ${v === L[k] ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
    const swatches = (k: 'color' | 'accent', list: string[]) => `<span class="swatches">${list.map((c) => `<button class="swatch ${c === L[k] ? 'on' : ''}" style="--c:${c}" data-a="${i}" data-look-set="${k}" data-v="${c}" aria-label="${k} ${c}"></button>`).join('')}</span>`;
    return `
          <div class="look">
            <span class="bean-chip" style="--c:${L.color}"></span>
            <div class="look-opts">
              <div class="row"><span class="lbl">Color</span>${swatches('color', LOOK_OPTIONS.colors)}</div>
              <div class="row">${sel('eyes', 'Eyes')}${sel('pupil', 'Pupils')}${sel('mouth', 'Mouth')}${sel('hat', 'Hat')}${sel('neck', 'Wear')}
                <label class="check"><input type="checkbox" data-a="${i}" data-look-check="glasses" ${L.glasses ? 'checked' : ''}> Glasses</label></div>
              <div class="row"><span class="lbl">Accent</span>${swatches('accent', LOOK_OPTIONS.accents)}
                <span class="spacer"></span><button class="ghost" data-act="reroll" data-a="${i}">🎲 Surprise me</button></div>
            </div>
          </div>`;
  }

  tab_providers() {
    const s = this.s;
    if (DEMO) return `<section class="card demo-card"><h4>Models</h4><p>${demoNote()}</p><p class="muted small">Running it yourself, each coworker can use Anthropic, OpenAI, OpenRouter, Groq, Gemini, or a local model through Ollama, LM Studio or llama.cpp.</p></section>`;
    return `
      <p class="lead">Point coworkers at a hosted model or one running on this computer. Keys stay in this browser and go only to the provider (through the game’s local server when it’s running).</p>
      ${s.providers.map((p, i) => p.type === 'mock' ? `
        <section class="card"><div class="row"><b>${esc(p.name)}</b><span class="muted">Scripted lines, no model needed. Good for trying things out.</span></div></section>` : `
        <section class="card provider">
          <div class="grid2">
            <label>Name<input data-p="${i}" data-k="name" value="${esc(p.name)}"></label>
            <label>API style<select data-p="${i}" data-k="type"><option value="openai" ${p.type === 'openai' ? 'selected' : ''}>OpenAI-compatible</option><option value="anthropic" ${p.type === 'anthropic' ? 'selected' : ''}>Anthropic</option></select></label>
            <label>Base URL<input data-p="${i}" data-k="baseUrl" value="${esc(p.baseUrl)}" placeholder="https://…/v1" spellcheck="false"></label>
            <label>API key${p.keyUrl ? ` <a href="${esc(p.keyUrl)}" target="_blank" rel="noopener noreferrer">get one ↗</a>` : ''}<input data-p="${i}" data-k="apiKey" type="password" value="${esc(p.apiKey || '')}" placeholder="${p.local ? 'not needed for local models' : esc(p.keyHint || '')}" autocomplete="off" spellcheck="false"></label>
            <label>Default model<span class="pair">${this.modelPicker(p, p.model, `data-p="${i}" data-k="model"`, `p${i}`)}</span></label>
            <div class="btns"><button class="ghost" data-act="fetch-models" data-p="${i}">List models</button><button class="ghost" data-act="test" data-p="${i}">Test</button><button class="ghost danger" data-act="del-provider" data-p="${i}">Delete</button></div>
          </div>
          <div class="status" data-status="${esc(p.id)}"></div>
        </section>`).join('')}
      <div class="row"><label class="inline">Add<select data-act="add-provider"><option value="">Choose a provider…</option>${TEMPLATES.map((t) => `<option value="${t.key}">${esc(t.name)}</option>`).join('')}</select></label></div>
      ${searchCard(s.search)}
      <p class="muted small">Local models: start Ollama (<code>ollama serve</code>, then <code>ollama pull llama3.2</code>), LM Studio’s server, or <code>llama-server</code>, then add it here. Small models sometimes ignore the reply format; the game copes and just uses what they say.</p>`;
  }

  tab_news() {
    const s = this.s, n = s.news;
    if (DEMO) return `<section class="card demo-card"><h4>Today's paper</h4><p>The demo's paper is “what most Americans hear today” (NPR, CBS, NBC, ABC, Fox News and The New York Times, ranked by how many of them are running each story), refreshed every half hour. The feed is Bluesky's Discover and what's trending on mastodon.social.</p><p>${demoNote()} There you can point it at any RSS feed, Hacker News, your own Bluesky or Mastodon, and change how stories are ranked.</p></section>${this.socialCard().replace(/<ul class="sources">[\s\S]*$/, '</section>')}`;
    const enabled = new Set(n.sources.map((x) => x.url));
    const extras = LIBRARY.filter((l) => !enabled.has(l.url));
    return `
      <p class="lead">What lands on the paper and what everyone’s heard about. The default blends the big US outlets and ranks stories by how many of them are running it.</p>
      <div class="row presets">${Object.entries(PRESETS).map(([k, p]) => `<button class="chip ${n.preset === k ? 'on' : ''}" data-act="preset" data-v="${k}">${esc(p.name)}</button>`).join('')}</div>
      <section class="card">
        <h4>Sources</h4>
        <ul class="sources">${n.sources.map((src, i) => `
          <li><label class="check"><input type="checkbox" data-src="${i}" ${src.enabled ? 'checked' : ''}> <b>${esc(src.name)}</b>${src.signal ? ' <span class="muted">(ranking signal)</span>' : ''}</label><span class="url">${esc(src.url)}</span><button class="ghost danger sm" data-act="rm-src" data-v="${i}">✕</button></li>`).join('')}</ul>
        <div class="row">
          <input class="grow" data-new-src placeholder="Paste an RSS / Atom / JSON Feed URL (your feed reader, daily.dev, a blog, a subreddit’s .rss…)" spellcheck="false">
          <button data-act="add-src">Add</button>
          <label class="ghost file">Import OPML<input type="file" accept=".opml,.xml,text/xml" data-opml hidden></label>
        </div>
        ${extras.length ? `<div class="row wrap"><span class="muted">More:</span>${extras.map((l) => `<button class="chip sm" data-act="lib" data-v="${l.id}">+ ${esc(l.name)}</button>`).join('')}</div>` : ''}
      </section>
      <section class="card">
        <h4>Front page order</h4>
        <div class="grid2">
          <label>Rank by<select data-news-pick="ranker">${[...RANKERS.values()].map((r) => `<option value="${r.id}" ${r.id === (n.ranker || 'consensus') ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}<option value="custom" ${n.ranker === 'custom' ? 'selected' : ''}>Your own…</option></select>
            <span class="muted small">${esc(n.ranker === 'custom' ? 'A ranker you write: a few lines of JavaScript that score each story.' : (RANKERS.get(n.ranker) || RANKERS.get('consensus'))!.blurb)}</span></label>
          <label>Group the same story by<select data-news-pick="clusterer">${[...CLUSTERERS.values()].map((c) => `<option value="${c.id}" ${c.id === (n.clusterer || 'keywords') ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        </div>
        ${n.ranker === 'custom' ? `
        <label class="code">Your ranker <span class="muted small">(the body of <code>score(c, ctx, h)</code>; runs only in this browser)</span>
          <span class="warn small">It runs with full access to this page, API keys included: only paste code you wrote or have read.</span>
          <textarea data-news-code rows="9" spellcheck="false">${esc(n.customRanker || CUSTOM_EXAMPLE)}</textarea></label>
        <div class="row"><button class="ghost" data-act="apply-ranker">Re-rank the paper</button><button class="ghost" data-act="reset-ranker">Start over from the example</button><span class="status" data-ranker-status></span></div>
        <p class="muted small">Or register one from a script: <code>window.watercooler.news.registerRanker({ id, name, blurb, score(c, ctx) })</code>, then pick it above. See the README.</p>` : ''}
      </section>
      ${this.socialCard()}
      <div class="row">
        <label class="inline">Stories<input type="number" min="6" max="60" data-news="count" value="${n.count}"></label>
        <label class="inline">Refresh every<input type="number" min="5" max="1440" data-news="refreshMins" value="${n.refreshMins}"> min</label>
        <span class="spacer"></span>
        <button class="primary" data-act="refresh-news">Refresh now</button>
      </div>`;
  }

  tab_voice() {
    const s = this.s, st = this.speech.status;
    const model = (kind: 'tts' | 'stt', label: string, size: string, desc: string) => {
      const state = st[kind];
      const pct = Math.round((st[`${kind}Progress`] || 0) * 100);
      return `<div class="model ${state}">
        <div><b>${label}</b> <span class="muted">${desc}</span></div>
        ${state === 'ready' ? '<span class="ok">✓ Downloaded, runs on this computer</span>'
          : state === 'loading' ? `<div class="bar"><i style="width:${pct}%"></i></div><span class="muted">${pct}% ${MB(st[`${kind}Bytes`])}</span>`
          : `<button data-act="dl-${kind}">Download (${size})</button>${state === 'error' ? `<span class="err">${esc(st[`${kind}Error`])}</span>` : ''}`}
      </div>`;
    };
    return `
      <section class="card">
        <h4>You</h4>
        <div class="row"><label class="inline">Your name<input data-g="playerName" value="${esc(s.playerName)}" maxlength="24"></label></div>
        <div class="row"><span class="lbl">You talk by</span>
          <div class="seg"><button data-set-g="playerMode" data-v="text" class="${s.playerMode !== 'speech' ? 'on' : ''}">⌨️ Typing</button><button data-set-g="playerMode" data-v="speech" class="${s.playerMode === 'speech' ? 'on' : ''}">🎤 Speaking</button></div>
          <span class="muted">${s.playerMode === 'speech' ? 'Click the mic or hold <kbd>V</kbd>, talk, then pause.' : 'You can still click 🎤 any time.'}</span>
        </div>
        <div class="row"><span class="lbl">Listening with</span>
          <div class="seg"><button data-set-g="sttEngine" data-v="whisper" class="${s.sttEngine === 'whisper' ? 'on' : ''}">Whisper (local)</button><button data-set-g="sttEngine" data-v="browser" class="${s.sttEngine === 'browser' ? 'on' : ''}" ${this.speech.browserStt ? '' : 'disabled title="This browser has no speech recognition"'}>Browser</button></div>
        </div>
        ${model('stt', 'Whisper base.en', '~80 MB', 'open speech recognition by OpenAI; audio never leaves this computer')}
      </section>
      <section class="card">
        <h4>Coworkers who speak</h4>
        <p class="muted">Pick text or speech per coworker in <a href="#" data-tab-link="agents">Coworkers</a>.</p>
        <div class="row"><span class="lbl">Voices</span>
          <div class="seg"><button data-set-g="ttsEngine" data-v="kokoro" class="${s.ttsEngine === 'kokoro' ? 'on' : ''}">Kokoro (local)</button><button data-set-g="ttsEngine" data-v="system" class="${s.ttsEngine === 'system' ? 'on' : ''}">System voices</button></div>
        </div>
        ${model('tts', 'Kokoro-82M', '~90 MB', 'open text-to-speech model, Apache 2.0; until it’s downloaded, the system voices fill in')}
        <div class="row"><label class="check"><input type="checkbox" data-gb="captions" ${s.captions ? 'checked' : ''}> Captions for coworkers who speak</label></div>
        <div class="row"><label class="check"><input type="checkbox" data-gb="babble" ${s.babble ? 'checked' : ''}> Soft babble sounds for coworkers who use text</label></div>
        <div class="row"><button class="ghost danger" data-act="forget-models">Delete downloaded speech models</button></div>
      </section>`;
  }

  tab_game() {
    const s = this.s;
    const slider = (k: keyof AudioSettings, label: string) => `<label class="inline">${label}<input type="range" min="0" max="1" step="0.05" data-audio="${k}" value="${s.audio[k]}"></label>`;
    return `
      <h4>Office</h4>
      <div class="skins">${ROOMS.map(({ id: k, ...v }) => `<button class="skin ${s.skin === k ? 'on' : ''}" data-act="skin" data-v="${k}"><span class="sw sw-${k}"></span><b>${esc(v.name)}</b><span>${esc(v.blurb)}</span></button>`).join('')}</div>
      <div class="row"><span class="lbl">Time of day</span><div class="seg">${['live', 'dawn', 'day', 'golden', 'dusk', 'night'].map((p) => `<button data-set-g="sfPhase" data-v="${p}" class="${s.sfPhase === p ? 'on' : ''}">${p === 'live' ? 'Your clock' : p}</button>`).join('')}</div></div>
      <div class="row"><label class="check"><input type="checkbox" data-gb="autoClockIn" ${s.autoClockIn ? 'checked' : ''}> Go straight in on later visits (no title screen)</label></div>
      <div class="row"><span class="lbl">Office pet <span class="muted small">(SF)</span></span><div class="seg">${([['corgi', '🐕 Corgi'], ['cat', '🐈 Cat']] as const).map(([p, label]) => `<button data-set-g="pet" data-v="${p}" class="${(s.pet || 'corgi') === p ? 'on' : ''}">${label}</button>`).join('')}</div></div>
      <h4>Conversation</h4>
      <div class="row wrap">
        <label class="check"><input type="checkbox" data-gb="showThoughts" ${s.showThoughts ? 'checked' : ''}> Show private thoughts</label>
        <label class="check"><input type="checkbox" data-gb="showEmotions" ${s.showEmotions ? 'checked' : ''}> Show emotion labels</label>
        <label class="check"><input type="checkbox" data-gb="idleBanter" ${s.idleBanter ? 'checked' : ''}> Coworkers chat when you’re quiet</label>
        <label class="check"><input type="checkbox" data-gb="autoFocus" ${s.autoFocus ? 'checked' : ''}> Turn toward whoever’s talking</label>
      </div>
      <h4>Sound</h4>
      <div class="row wrap">${slider('master', 'Master')}${slider('sfx', 'Effects')}${slider('ambience', 'Room')}${slider('music', 'Music')}${slider('voiceVol', 'Voices')}</div>
      <h4>Graphics</h4>
      <div class="row"><div class="seg">${['low', 'medium', 'high'].map((q) => `<button data-set-g="quality" data-v="${q}" class="${s.quality === q ? 'on' : ''}">${q}</button>`).join('')}</div></div>
      <div class="row"><button class="ghost danger" data-act="reset">Reset everything</button></div>`;
  }

  // --- events ------------------------------------------------------------------
  async click(e: MouseEvent) {
    const t = (e.target as Element).closest<HTMLElement>('button, [data-close], [data-tab-link]');
    if (!t) return;
    const s = this.s;
    if (t.hasAttribute('data-close')) { this.close(); return; }
    if (t.dataset.tab) { this.tab = t.dataset.tab as TabId; this.render(); return; }
    if (t.dataset.tabLink) { e.preventDefault(); this.tab = t.dataset.tabLink as TabId; this.render(); return; }
    if (t.dataset.set) { setField(s.agents[+t.dataset.a!], t.dataset.set, t.dataset.v); this.commit('agents-soft'); this.render(); return; }
    if (personalityClick(s.agents, t)) { this.commit('agents'); this.render(); return; }
    if (t.dataset.lookSet) { this.setLook(+t.dataset.a!, t.dataset.lookSet, t.dataset.v); this.render(); return; }
    if (t.dataset.setG) { setField(s, t.dataset.setG, t.dataset.v); this.commit(t.dataset.setG as SettingsChange); this.render(); return; }
    const act = t.dataset.act;
    if (!act) return;
    const ai = +t.dataset.a!, pi = +t.dataset.p!;
    switch (act) {
      case 'agents+': {
        const used = new Set(s.agents.map((a) => a.persona));
        const next = PERSONAS.find((p) => !used.has(p.key)) || PERSONAS[s.agents.length % PERSONAS.length];
        const a = agentFromPersona(next.key, s.agents.length);
        a.providerId = s.agents[s.agents.length - 1]?.providerId || 'demo';
        a.model = s.agents[s.agents.length - 1]?.model || '';
        s.agents.push(a); this.commit('agents'); this.render(); break;
      }
      case 'agents-': s.agents.pop(); this.commit('agents'); this.render(); break;
      case 'remove': s.agents.splice(ai, 1); this.commit('agents'); this.render(); break;
      case 'reroll': s.agents[ai].lookSeed = Math.floor(Math.random() * 1e9); s.agents[ai].look = {}; this.commit('agents'); this.render(); break;
      case 'preview': this.onChange('preview', s.agents[ai]); break;
      case 'social-kind': this.newSocial = t.dataset.v as Network; this.render(); break;
      case 'add-social': this.addSocial(); break;
      case 'apply-ranker': {
        const code = this.body.querySelector<HTMLTextAreaElement>('[data-news-code]')!.value;
        const el = this.body.querySelector<HTMLElement>('[data-ranker-status]')!;
        try { customRanker(code); s.news.customRanker = code; this.commit('news'); el.textContent = 'Re-ranking…'; el.className = 'status ok'; }
        catch (err) { el.textContent = `Doesn’t compile: ${(err as Error).message}`; el.className = 'status err'; }
        break;
      }
      case 'reset-ranker': s.news.customRanker = CUSTOM_EXAMPLE; this.commit('news'); this.render(); break;
      case 'rm-social': this.s.social.sources.splice(+t.dataset.v!, 1); this.commit('social'); this.render(); break;
      case 'model-list': this.typing.delete(t.dataset.slot!); this.render(); break;
      case 'fetch-models': {
        const p = s.providers[pi];
        this.status(p.id, 'Listing models…');
        await this.loadModels(p, true);
        if (this.modelState[p.id] === 'ok') this.status(p.id, `${this.models[p.id].length} models available. Pick one in “Default model”.`, 'ok');
        else this.status(p.id, `Couldn’t list models: ${this.modelError?.[p.id] || 'no reply'}`, 'err');
        break;
      }
      case 'test': {
        const p = s.providers[pi];
        if (!p.model) { this.status(p.id, 'Pick a model first.', 'err'); break; }
        this.status(p.id, 'Testing…');
        try { const r = await testProvider(p, p.model); this.status(p.id, `Works. It said: “${r.slice(0, 60)}”`, 'ok'); }
        catch (err) { this.status(p.id, (err as Error).message, 'err'); }
        break;
      }
      case 'del-provider': {
        const p = s.providers[pi];
        s.providers.splice(pi, 1);
        for (const a of s.agents) if (a.providerId === p.id) a.providerId = 'demo';
        this.commit('providers'); this.render(); break;
      }
      case 'preset': s.news.preset = t.dataset.v!; s.news.sources = presetSources(t.dataset.v!); s.news.ranker = PRESETS[t.dataset.v!].ranker || 'consensus'; this.commit('news'); this.render(); break;
      case 'rm-src': s.news.sources.splice(+t.dataset.v!, 1); s.news.preset = 'custom'; this.commit('news'); this.render(); break;
      case 'lib': { const l = LIBRARY.find((x) => x.id === t.dataset.v)!; s.news.sources.push({ ...l, enabled: true }); s.news.preset = 'custom'; this.commit('news'); this.render(); break; }
      case 'add-src': this.addSource(); break;
      case 'refresh-news': this.onChange('refresh-news'); break;
      case 'dl-tts': this.speech.loadTts().catch(() => {}); this.render(); break;
      case 'dl-stt': this.speech.loadStt().catch(() => {}); this.render(); break;
      case 'forget-models': if (confirm('Delete the downloaded speech models from this browser?')) { await this.speech.forget(); this.render(); } break;
      case 'skin': s.skin = t.dataset.v as SkinId; this.commit('skin'); this.render(); break;
      case 'reset':
        if (confirm('Reset all settings, models and keys to defaults?')) { Object.assign(s, defaults()); this.commit('reset'); this.render(); }
        break;
    }
  }

  status(id: string, msg: string, cls = '') {
    const el = this.body.querySelector<HTMLElement>(`[data-status="${CSS.escape(id)}"]`);
    if (el) { el.textContent = msg; el.className = `status ${cls}`; }
  }

  addSource(url = this.body.querySelector<HTMLInputElement>('[data-new-src]')?.value.trim()) {
    if (!url) return;
    try { new URL(url); } catch { this.toast('That doesn’t look like a URL.', 'error'); return; }
    const s = this.s;
    let name = new URL(url).hostname.replace(/^www\.|^feeds?\./, '');
    if (/daily\.dev/.test(url)) name = 'daily.dev';
    s.news.sources.push({ id: `custom-${Date.now().toString(36)}`, name, url, enabled: true });
    s.news.preset = 'custom';
    this.commit('news'); this.render();
  }

  async importOpml(file: File) {
    const doc = new DOMParser().parseFromString(await file.text(), 'text/xml');
    const outlines = [...doc.querySelectorAll('outline[xmlUrl]')];
    for (const o of outlines.slice(0, 60)) this.s.news.sources.push({ id: `opml-${Math.random().toString(36).slice(2, 8)}`, name: o.getAttribute('title') || o.getAttribute('text') || 'Feed', url: o.getAttribute('xmlUrl')!, enabled: true });
    this.s.news.preset = 'custom';
    this.toast(`Imported ${outlines.length} feeds.`);
    this.commit('news'); this.render();
  }

  setLook(ai: number, k: string, v: string | boolean | undefined) {
    const a = this.s.agents[ai];
    a.look = { ...(a.look || {}), [k]: v };
    this.commit('agents');
  }

  input(e: Event, isChange = false) {
    // an input, select or textarea: all have a value, and the checkboxes and file pickers are inputs
    const t = e.target as HTMLInputElement, s = this.s;
    if (everyoneInput(s, t, isChange, () => { this.commit('agents-soft'); this.render(); })) return;
    if (personalityInput(s.agents, t, isChange)) { if (isChange || t.dataset.trait) this.commit('agents-soft'); if (t.dataset.mbti !== undefined && isChange) this.render(); return; }
    if (t.tagName === 'SELECT' && t.value === '__other') {
      this.typing.add(t.dataset.a !== undefined ? `a${t.dataset.a}` : `p${t.dataset.p}`);
      this.render();
      this.body.querySelector<HTMLInputElement>(`input[data-k=model][${t.dataset.a !== undefined ? `data-a="${t.dataset.a}"` : `data-p="${t.dataset.p}"`}]`)?.focus();
      return;
    }
    if (t.dataset.opml !== undefined && t.files?.[0]) { this.importOpml(t.files[0]); return; }
    if (t.dataset.socialShow !== undefined) { s.social.show = t.checked; this.commit('social'); return; }
    if (t.dataset.socialSrc !== undefined) { s.social.sources[+t.dataset.socialSrc].enabled = t.checked; this.commit('social'); return; }
    if (t.dataset.socialNum && isChange) { setField(s.social, t.dataset.socialNum, Math.max(+t.min, Math.min(+t.max, +t.value || 10))); this.commit('social'); return; }
    if (t.dataset.look && isChange) { this.setLook(+t.dataset.a!, t.dataset.look, t.value); this.render(); return; }
    if (t.dataset.lookCheck && isChange) { this.setLook(+t.dataset.a!, t.dataset.lookCheck, t.checked); return; }
    if (t.dataset.a !== undefined && t.dataset.k) {
      const a = s.agents[+t.dataset.a], k = t.dataset.k;
      if (k === 'persona' && isChange) {
        const p = personaByKey(t.value);
        Object.assign(a, { persona: p.key, name: p.name, role: p.role, bio: p.bio, quips: p.quips, temperament: { ...p.temperament }, pitch: p.pitch, beat: agentFromPersona(p.key).beat, ...presetPersonality(p.key) });
        this.commit('agents'); this.render(); return;
      }
      // picked "＋ Add …" in a coworker's provider list: set it up and switch them to it
      if (k === 'providerId' && t.value.startsWith('add:')) {
        const tpl = TEMPLATES.find((x) => x.key === t.value.slice(4))!;
        const local = (this.local || []).find((l) => l.tpl.key === tpl.key);
        const p = providerFrom(tpl, local?.models);
        if (local) { this.models[p.id] = local.models; this.modelState[p.id] = 'ok'; }
        s.providers.push(p);
        a.providerId = p.id; a.model = '';
        this.commit('providers'); this.commit('agents-soft');
        if (!tpl.local) { this.tab = 'providers'; this.toast?.(`Paste your ${tpl.name} API key here, then pick a model.`); }
        this.render();
        return;
      }
      setField(a, k, k === 'speed' ? +t.value : t.value);
      this.commit(k === 'name' ? 'agents-names' : 'agents-soft');
      if (k === 'providerId' && isChange) this.render();
      return;
    }
    if (t.dataset.p !== undefined && t.dataset.k) {
      const p = s.providers[+t.dataset.p];
      setField(p, t.dataset.k, t.value.trim());
      this.commit('providers');
      if (isChange && (t.dataset.k === 'baseUrl' || t.dataset.k === 'apiKey')) this.loadModels(p);
      return;
    }
    if (t.dataset.src !== undefined) { s.news.sources[+t.dataset.src].enabled = t.checked; s.news.preset = 'custom'; this.commit('news'); return; }
    if (t.dataset.newsPick) { setField(s.news, t.dataset.newsPick, t.value); this.commit('news'); this.render(); return; }
    if (t.dataset.news) { setField(s.news, t.dataset.news, Math.max(+t.min || 1, Math.min(+t.max || 999, +t.value || 0))); if (isChange) this.commit('news'); return; }
    if (t.dataset.g) { setField(s, t.dataset.g, t.value); this.commit('player'); return; }
    if (t.dataset.search) { setField(s.search, t.dataset.search, t.value.trim()); this.commit('search'); if (t.dataset.search === 'engine') this.render(); return; }
    if (t.dataset.gb) { setField(s, t.dataset.gb, t.checked); this.commit('display'); return; }
    if (t.dataset.audio) { setField(s.audio, t.dataset.audio, +t.value); this.commit('audio'); return; }
    if (t.dataset.act === 'add-provider' && t.value) {
      const tpl = TEMPLATES.find((x) => x.key === t.value)!;
      s.providers.push(providerFrom(tpl, (this.local || []).find((l) => l.tpl.key === tpl.key)?.models));
      this.commit('providers'); this.render();
    }
  }
}
