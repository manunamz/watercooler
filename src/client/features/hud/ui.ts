import { EMOTION_EMOJI } from '../../../shared/emotions';
import { linkMentions } from '../../../shared/mentions';
import { DEMO, demoNote } from '../../demo';
import type { LogEntry } from '../conversation/turn';
import type { TabId } from '../settings/panel';
import type { Article, Settings } from '../../../shared/types';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

export interface HudDeps {
  root: HTMLElement;
  settings: () => Settings;
  onSend(text: string): void;
  onTyping(): void;
  onMic(): void;
  onPaper(): void;
  /** Opens Settings, at a tab if given. */
  onSettings(tab?: TabId): void;
  onMute(muted: boolean): void;
}

export type ListenState = 'idle' | 'listening' | 'transcribing';

export class Hud {
  root: HTMLElement;
  settings: () => Settings;
  lines: LogEntry[];
  input: HTMLInputElement;
  logEl: HTMLElement;
  form: HTMLFormElement;
  mic: HTMLButtonElement;
  muted?: boolean;
  hintDismissed = false;
  /** Today's stories, so the log can link to them (see features/hud). */
  articles?: () => Article[];
  onStory?: (id: string) => void;
  onFeed?: () => void;

  constructor({ root, settings, onSend, onTyping, onMic, onPaper, onSettings, onMute }: HudDeps) {
    this.root = root; this.settings = settings;
    this.lines = [];
    root.innerHTML = `
      <div class="hud-top">
        <div class="brand"><img class="mark" src="${import.meta.env.BASE_URL}favicon.svg" alt=""><b>Watercooler</b><span class="clock"></span><span class="news-status"></span></div>
        <div class="tools">
          <button data-log title="Conversation log (L)">📜 <span>Log</span></button>
          <button data-paper title="Read the paper (N)">📰 <span>Paper</span></button>
          <button data-feed title="Social feed (F)">📱 <span>Feed</span></button>
          <button data-mute title="Mute (M)">🔊</button>
          <button data-settings title="Settings (,)">⚙ <span>Settings</span></button>
        </div>
      </div>
      <aside class="log" aria-label="Conversation log"><header><b>Conversation</b><button data-log aria-label="Close log">✕</button></header><ol></ol></aside>
      <div class="toasts" aria-live="polite"></div>
      <div class="demo-hint" hidden>${DEMO ? `<span>${demoNote()}</span>` : 'Your coworkers are in <b>demo mode</b> (scripted lines). <button data-connect>Connect a model</button>'}<button data-dismiss aria-label="Dismiss">✕</button></div>
      <div class="chat">
        <div class="chips"></div>
        <form class="bar" autocomplete="off">
          <button type="button" class="mic" data-mic title="Talk (hold V)"><span class="ring"></span>🎤</button>
          <input name="msg" placeholder="Say something… (@name, a few @names, or @all)" maxlength="500" aria-label="Say something">
          <button type="submit" class="send">Send</button>
        </form>
        <div class="speak-hint"></div>
      </div>`;
    this.input = root.querySelector<HTMLInputElement>('input[name=msg]')!;
    this.logEl = root.querySelector<HTMLElement>('.log')!;
    this.logEl.addEventListener('click', (e) => {
      const m = (e.target as Element).closest<HTMLElement>('a.mention');
      if (m) { e.preventDefault(); this.onStory?.(m.dataset.story!); }
    });
    this.form = root.querySelector('form')!;
    this.mic = root.querySelector<HTMLButtonElement>('[data-mic]')!;
    this.form.addEventListener('submit', (e) => { e.preventDefault(); const v = this.input.value.trim(); if (v) { onSend(v); this.input.value = ''; } });
    this.input.addEventListener('input', () => onTyping());
    root.addEventListener('click', (e) => {
      const t = (e.target as Element).closest('button');
      if (!t) return;
      if (t.hasAttribute('data-paper')) onPaper();
      if (t.hasAttribute('data-log')) this.toggleLog();
      if (t.hasAttribute('data-feed')) this.onFeed?.();
      if (t.hasAttribute('data-settings')) onSettings();
      if (t.hasAttribute('data-connect')) onSettings('providers');
      if (t.hasAttribute('data-dismiss')) { root.querySelector<HTMLElement>('.demo-hint')!.hidden = true; this.hintDismissed = true; }
      if (t.hasAttribute('data-mute')) { this.setMuted(!this.muted); onMute(!!this.muted); }
      if (t.hasAttribute('data-mic')) onMic();
      if (t.dataset.chip) { onSend(t.dataset.chip); }
    });
    setInterval(() => this.tick(), 1000 * 15);
    this.tick();
  }

  tick() {
    this.root.querySelector('.clock')!.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  setNewsStatus(t: string) { this.root.querySelector('.news-status')!.textContent = t; }

  setMode(mode: Settings['playerMode']) {
    this.root.classList.toggle('speech-mode', mode === 'speech');
    this.input.placeholder = mode === 'speech' ? 'Or type here…' : 'Say something… (@name, a few @names, or @all)';
    this.root.querySelector('.speak-hint')!.textContent = mode === 'speech' ? 'Click the mic or hold V, talk, then pause.' : '';
  }

  setListening(state: ListenState, level = 0) {
    this.mic.classList.toggle('on', state === 'listening');
    this.mic.classList.toggle('busy', state === 'transcribing');
    this.mic.style.setProperty('--lvl', level.toFixed(2));
    if (state === 'transcribing') this.input.placeholder = 'Transcribing…';
    else if (state === 'listening') this.input.placeholder = 'Listening…';
    else this.setMode(this.settings().playerMode);
  }

  setInterim(text: string) { this.input.value = text; }

  setDemoHint(show: boolean) { this.root.querySelector<HTMLElement>('.demo-hint')!.hidden = !show || this.hintDismissed; }

  setSuggestions(articles: Article[]) {
    const chips = this.root.querySelector('.chips')!;
    if (!articles?.length) { chips.innerHTML = ''; return; }
    const top = articles[0];
    const short = (t: string) => (t.length > 60 ? `${t.slice(0, 58)}…` : t);
    const ideas = [
      `What does everyone think about “${short(top.title)}”?`,
      'Anything good in the news today?',
      articles[1] ? `Did anyone see “${short(articles[1].title)}”?` : null,
      'Okay, change of subject.',
    ].filter(Boolean);
    chips.innerHTML = ideas.map((i) => `<button data-chip="${esc(i)}">${esc(i)}</button>`).join('');
  }

  hideSuggestions() { this.root.querySelector('.chips')!.classList.add('used'); }

  /**
   * Points the message at a coworker by its leading @mentions: a click swaps them for `@name`,
   * shift+click adds `@name` to them (so you can talk to several). What you've typed stays.
   */
  address(name: string, stack = false) {
    const v = this.input.value;
    const tag = `@${name}`;
    const lead = v.match(/^\s*((?:@[^\s,]+[\s,]*)+)/);
    const rest = lead ? v.slice(lead[0].length) : v.trimStart();
    const tags = stack && lead ? lead[1].trim().split(/[\s,]+/) : [];
    if (!tags.some((t) => t.toLowerCase() === tag.toLowerCase())) tags.push(tag);
    this.prefill(`${tags.join(' ')} ${rest}`);
  }

  setMuted(m: boolean) { this.muted = m; this.root.querySelector('[data-mute]')!.textContent = m ? '🔇' : '🔊'; }

  prefill(text: string) { this.input.value = text; this.input.focus(); this.input.setSelectionRange(text.length, text.length); }
  focusInput() { this.input.focus(); }

  toggleLog(force?: boolean) { this.logEl.classList.toggle('open', force ?? !this.logEl.classList.contains('open')); }

  addLine(entry: LogEntry) {
    this.lines.push(entry);
    const s = this.settings();
    const li = document.createElement('li');
    li.className = entry.who === 'player' ? 'me' : '';
    const time = new Date(entry.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    li.innerHTML = `<div class="who"><b>${esc(entry.name)}</b>${entry.emotion && entry.who !== 'player' ? ` <span class="emo">${EMOTION_EMOJI[entry.emotion] || ''} ${esc(entry.emotion)}</span>` : ''}<time>${time}</time></div>
      ${entry.thought && s.showThoughts ? `<div class="thought">💭 ${esc(entry.thought)}</div>` : ''}
      <div class="said">${entry.who === 'player' ? esc(entry.text) : linkMentions(entry.text, this.articles?.() || [])}</div>`;
    const ol = this.logEl.querySelector('ol')!;
    ol.appendChild(li);
    while (ol.children.length > 200) ol.firstElementChild!.remove();
    ol.scrollTop = ol.scrollHeight;
    if (entry.who === 'player') this.hideSuggestions();
  }

  toast(msg: string, kind = 'info', ms = kind === 'error' ? 8000 : 4000) {
    const box = this.root.querySelector('.toasts')!;
    // don't stack the same message
    for (const el of box.children) if ((el as HTMLElement).dataset.msg === msg) return;
    const el = document.createElement('div');
    el.className = `toast ${kind}`; el.dataset.msg = msg; el.textContent = msg;
    el.addEventListener('click', () => el.remove());
    box.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, ms);
  }
}
