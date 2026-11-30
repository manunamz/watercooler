import { EMOTION_EMOJI } from '../game/emotions.js';
import { linkMentions } from '../news/mentions.js';
import { DEMO, demoNote } from '../demo.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class Hud {
  declare articles: any;
  declare form: any;
  declare hintDismissed: any;
  declare input: any;
  declare lines: any;
  declare logEl: any;
  declare mic: any;
  declare muted: any;
  declare onFeed: any;
  declare onStory: any;
  declare root: any;
  declare settings: any;

  constructor({ root, settings, onSend, onTyping, onMic, onPaper, onSettings, onMute }) {
    this.root = root; this.settings = settings;
    this.lines = [];
    root.innerHTML = `
      <div class="hud-top">
        <div class="brand"><b>Watercooler</b><span class="clock"></span><span class="news-status"></span></div>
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
    this.input = root.querySelector('input[name=msg]');
    this.logEl = root.querySelector('.log');
    this.logEl.addEventListener('click', (e) => {
      const m = e.target.closest('a.mention');
      if (m) { e.preventDefault(); this.onStory?.(m.dataset.story); }
    });
    this.form = root.querySelector('form');
    this.mic = root.querySelector('[data-mic]');
    this.form.addEventListener('submit', (e) => { e.preventDefault(); const v = this.input.value.trim(); if (v) { onSend(v); this.input.value = ''; } });
    this.input.addEventListener('input', () => onTyping());
    root.addEventListener('click', (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.hasAttribute('data-paper')) onPaper();
      if (t.hasAttribute('data-log')) this.toggleLog();
      if (t.hasAttribute('data-feed')) this.onFeed?.();
      if (t.hasAttribute('data-settings')) onSettings();
      if (t.hasAttribute('data-connect')) onSettings('providers');
      if (t.hasAttribute('data-dismiss')) { root.querySelector('.demo-hint').hidden = true; this.hintDismissed = true; }
      if (t.hasAttribute('data-mute')) { this.muted = !this.muted; t.textContent = this.muted ? '🔇' : '🔊'; onMute(this.muted); }
      if (t.hasAttribute('data-mic')) onMic();
      if (t.dataset.chip) { onSend(t.dataset.chip); }
    });
    setInterval(() => this.tick(), 1000 * 15);
    this.tick();
  }

  tick() {
    this.root.querySelector('.clock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  setNewsStatus(t) { this.root.querySelector('.news-status').textContent = t; }

  setMode(mode) {
    this.root.classList.toggle('speech-mode', mode === 'speech');
    this.input.placeholder = mode === 'speech' ? 'Or type here…' : 'Say something… (@name, a few @names, or @all)';
    this.root.querySelector('.speak-hint').textContent = mode === 'speech' ? 'Click the mic or hold V, talk, then pause.' : '';
  }

  setListening(state, level = 0) {
    this.mic.classList.toggle('on', state === 'listening');
    this.mic.classList.toggle('busy', state === 'transcribing');
    this.mic.style.setProperty('--lvl', level.toFixed(2));
    if (state === 'transcribing') this.input.placeholder = 'Transcribing…';
    else if (state === 'listening') this.input.placeholder = 'Listening…';
    else this.setMode(this.settings().playerMode);
  }

  setInterim(text) { this.input.value = text; }

  setDemoHint(show) { this.root.querySelector('.demo-hint').hidden = !show || this.hintDismissed; }

  setSuggestions(articles) {
    const chips = this.root.querySelector('.chips');
    if (!articles?.length) { chips.innerHTML = ''; return; }
    const top = articles[0];
    const short = (t) => (t.length > 60 ? `${t.slice(0, 58)}…` : t);
    const ideas = [
      `What does everyone think about “${short(top.title)}”?`,
      'Anything good in the news today?',
      articles[1] ? `Did anyone see “${short(articles[1].title)}”?` : null,
      'Okay, change of subject.',
    ].filter(Boolean);
    chips.innerHTML = ideas.map((i) => `<button data-chip="${esc(i)}">${esc(i)}</button>`).join('');
  }

  hideSuggestions() { this.root.querySelector('.chips').classList.add('used'); }

  /**
   * Points the message at a coworker by its leading @mentions: a click swaps them for `@name`,
   * shift+click adds `@name` to them (so you can talk to several). What you've typed stays.
   */
  address(name, stack = false) {
    const v = this.input.value;
    const tag = `@${name}`;
    const lead = v.match(/^\s*((?:@[^\s,]+[\s,]*)+)/);
    const rest = lead ? v.slice(lead[0].length) : v.trimStart();
    const tags = stack && lead ? lead[1].trim().split(/[\s,]+/) : [];
    if (!tags.some((t) => t.toLowerCase() === tag.toLowerCase())) tags.push(tag);
    this.prefill(`${tags.join(' ')} ${rest}`);
  }

  prefill(text) { this.input.value = text; this.input.focus(); this.input.setSelectionRange(text.length, text.length); }
  focusInput() { this.input.focus(); }

  toggleLog(force?) { this.logEl.classList.toggle('open', force ?? !this.logEl.classList.contains('open')); }

  addLine(entry) {
    this.lines.push(entry);
    const s = this.settings();
    const li = document.createElement('li');
    li.className = entry.who === 'player' ? 'me' : '';
    const time = new Date(entry.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    li.innerHTML = `<div class="who"><b>${esc(entry.name)}</b>${entry.emotion && entry.who !== 'player' ? ` <span class="emo">${EMOTION_EMOJI[entry.emotion] || ''} ${esc(entry.emotion)}</span>` : ''}<time>${time}</time></div>
      ${entry.thought && s.showThoughts ? `<div class="thought">💭 ${esc(entry.thought)}</div>` : ''}
      <div class="said">${entry.who === 'player' ? esc(entry.text) : linkMentions(entry.text, this.articles?.() || [])}</div>`;
    const ol = this.logEl.querySelector('ol');
    ol.appendChild(li);
    while (ol.children.length > 200) ol.firstChild.remove();
    ol.scrollTop = ol.scrollHeight;
    if (entry.who === 'player') this.hideSuggestions();
  }

  toast(msg, kind = 'info', ms = kind === 'error' ? 8000 : 4000) {
    const box = this.root.querySelector('.toasts');
    // don't stack the same message
    for (const el of box.children) if (el.dataset.msg === msg) return;
    const el = document.createElement('div');
    el.className = `toast ${kind}`; el.dataset.msg = msg; el.textContent = msg;
    el.addEventListener('click', () => el.remove());
    box.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, ms);
  }
}
