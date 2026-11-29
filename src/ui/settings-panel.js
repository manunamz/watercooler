import { TEMPLATES, listModels, testProvider } from '../llm/providers.js';
import { PERSONAS, personaByKey } from '../llm/personas.js';
import { LIBRARY, PRESETS, presetSources } from '../news/feeds.js';
import { KOKORO_VOICES } from '../speech/speech.js';
import { SKINS } from '../game/world.js';
import { agentFromPersona, defaults } from '../settings.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TABS = [['agents', 'Coworkers'], ['providers', 'Models'], ['news', 'News'], ['voice', 'You & voice'], ['game', 'Game']];
const MB = (b) => (b ? `${Math.round(b / 1e6)} MB` : '');

export class SettingsPanel {
  constructor({ root, settings, save, onChange, speech, audio, toast }) {
    this.root = root; this.settings = settings; this.save = save; this.onChange = onChange; this.speech = speech; this.audio = audio; this.toast = toast;
    this.tab = 'agents';
    this.models = {}; // providerId -> [ids]
    root.innerHTML = `
      <div class="panel-backdrop" data-close></div>
      <div class="panel" role="dialog" aria-label="Settings">
        <header><h2>Settings</h2><nav>${TABS.map(([k, n]) => `<button data-tab="${k}">${n}</button>`).join('')}</nav><button class="x" data-close aria-label="Close">✕</button></header>
        <div class="body"></div>
        <footer><span class="saved">Changes save automatically.</span><button class="primary" data-close>Done</button></footer>
      </div>`;
    this.body = root.querySelector('.body');
    root.addEventListener('click', (e) => this.click(e));
    root.addEventListener('input', (e) => this.input(e));
    root.addEventListener('change', (e) => this.input(e, true));
    window.addEventListener('keydown', (e) => { if (this.isOpen && e.key === 'Escape') this.close(); });
    speech.onStatus(() => { if (this.isOpen && this.tab === 'voice') this.render(); });
  }

  get s() { return this.settings(); }
  get isOpen() { return this.root.classList.contains('open'); }
  open(tab) { if (tab) this.tab = tab; this.root.classList.add('open'); this.render(); }
  close() { if (!this.isOpen) return; this.root.classList.remove('open'); this.onChange('close'); }

  commit(kind) { this.save(); this.onChange(kind); }

  render() {
    for (const b of this.root.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === this.tab);
    this.body.innerHTML = this[`tab_${this.tab}`]();
  }

  // --- tabs ------------------------------------------------------------------
  tab_agents() {
    const s = this.s;
    const provOpts = (sel) => s.providers.map((p) => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
    return `
      <p class="lead">Who’s at the cooler. Each coworker can run on a different model and can talk in text or out loud.</p>
      <div class="row"><label>How many</label>
        <div class="stepper"><button data-act="agents-" ${s.agents.length <= 1 ? 'disabled' : ''}>−</button><b>${s.agents.length}</b><button data-act="agents+" ${s.agents.length >= 6 ? 'disabled' : ''}>+</button></div>
        <button class="ghost" data-act="all-provider">Use one model for everyone…</button>
      </div>
      ${s.agents.map((a, i) => `
        <section class="card agent">
          <div class="grid2">
            <label>Name<input data-a="${i}" data-k="name" value="${esc(a.name)}" maxlength="24"></label>
            <label>Personality preset<select data-a="${i}" data-k="persona">${PERSONAS.map((p) => `<option value="${p.key}" ${p.key === a.persona ? 'selected' : ''}>${esc(p.name)} — ${esc(p.role)}</option>`).join('')}</select></label>
            <label>Role<input data-a="${i}" data-k="role" value="${esc(a.role)}" maxlength="60"></label>
            <label>Model<span class="pair"><select data-a="${i}" data-k="providerId">${provOpts(a.providerId)}</select>
              <input data-a="${i}" data-k="model" list="models-${esc(a.providerId)}" placeholder="provider default" value="${esc(a.model)}"></span></label>
          </div>
          <label>Who they are<textarea data-a="${i}" data-k="bio" rows="2" maxlength="600">${esc(a.bio)}</textarea></label>
          <div class="row">
            <span class="lbl">Talks by</span>
            <div class="seg"><button data-a="${i}" data-set="mode" data-v="text" class="${a.mode !== 'speech' ? 'on' : ''}">💬 Text</button><button data-a="${i}" data-set="mode" data-v="speech" class="${a.mode === 'speech' ? 'on' : ''}">🔊 Speech</button></div>
            <label class="inline ${a.mode === 'speech' ? '' : 'dim'}">Voice<select data-a="${i}" data-k="voice">${KOKORO_VOICES.map(([id, n]) => `<option value="${id}" ${id === a.voice ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
            <label class="inline ${a.mode === 'speech' ? '' : 'dim'}">Speed<input type="range" min="0.7" max="1.4" step="0.05" data-a="${i}" data-k="speed" value="${a.speed || 1}"></label>
            <button class="ghost" data-act="preview" data-a="${i}">▶ Hear</button>
            <span class="spacer"></span>
            <button class="ghost" data-act="reroll" data-a="${i}">🎲 New look</button>
            <button class="ghost danger" data-act="remove" data-a="${i}" ${s.agents.length <= 1 ? 'disabled' : ''}>Remove</button>
          </div>
        </section>`).join('')}
      ${s.providers.map((p) => `<datalist id="models-${esc(p.id)}">${(this.models[p.id] || []).map((m) => `<option value="${esc(m)}">`).join('')}${p.model ? `<option value="${esc(p.model)}">` : ''}</datalist>`).join('')}`;
  }

  tab_providers() {
    const s = this.s;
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
            <label>Default model<input data-p="${i}" data-k="model" list="pm-${esc(p.id)}" value="${esc(p.model)}" placeholder="pick or type a model id" spellcheck="false"></label>
            <div class="btns"><button class="ghost" data-act="fetch-models" data-p="${i}">List models</button><button class="ghost" data-act="test" data-p="${i}">Test</button><button class="ghost danger" data-act="del-provider" data-p="${i}">Delete</button></div>
          </div>
          <datalist id="pm-${esc(p.id)}">${(this.models[p.id] || []).map((m) => `<option value="${esc(m)}">`).join('')}</datalist>
          <div class="status" data-status="${esc(p.id)}"></div>
        </section>`).join('')}
      <div class="row"><label class="inline">Add<select data-act="add-provider"><option value="">Choose a provider…</option>${TEMPLATES.map((t) => `<option value="${t.key}">${esc(t.name)}</option>`).join('')}</select></label></div>
      <p class="muted small">Local models: start Ollama (<code>ollama serve</code>, then <code>ollama pull llama3.2</code>), LM Studio’s server, or <code>llama-server</code>, then add it here. Small models sometimes ignore the reply format; the game copes and just uses what they say.</p>`;
  }

  tab_news() {
    const s = this.s, n = s.news;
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
      <div class="row">
        <label class="inline">Stories<input type="number" min="6" max="60" data-news="count" value="${n.count}"></label>
        <label class="inline">Refresh every<input type="number" min="5" max="1440" data-news="refreshMins" value="${n.refreshMins}"> min</label>
        <span class="spacer"></span>
        <button class="primary" data-act="refresh-news">Refresh now</button>
      </div>`;
  }

  tab_voice() {
    const s = this.s, st = this.speech.status;
    const model = (kind, label, size, desc) => {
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
    const slider = (k, label) => `<label class="inline">${label}<input type="range" min="0" max="1" step="0.05" data-audio="${k}" value="${s.audio[k]}"></label>`;
    return `
      <h4>Office</h4>
      <div class="skins">${Object.entries(SKINS).map(([k, v]) => `<button class="skin ${s.skin === k ? 'on' : ''}" data-act="skin" data-v="${k}"><span class="sw sw-${k}"></span><b>${esc(v.name)}</b><span>${esc(v.blurb)}</span></button>`).join('')}</div>
      ${s.skin === 'sf' ? `<div class="row"><span class="lbl">Time of day</span><div class="seg">${['live', 'dawn', 'day', 'golden', 'dusk', 'night'].map((p) => `<button data-set-g="sfPhase" data-v="${p}" class="${s.sfPhase === p ? 'on' : ''}">${p === 'live' ? 'Your clock' : p}</button>`).join('')}</div></div>` : ''}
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
  async click(e) {
    const t = e.target.closest('button, [data-close], [data-tab-link]');
    if (!t) return;
    const s = this.s;
    if (t.hasAttribute('data-close')) { this.close(); return; }
    if (t.dataset.tab) { this.tab = t.dataset.tab; this.render(); return; }
    if (t.dataset.tabLink) { e.preventDefault(); this.tab = t.dataset.tabLink; this.render(); return; }
    if (t.dataset.set) { s.agents[+t.dataset.a][t.dataset.set] = t.dataset.v; this.commit('agents-soft'); this.render(); return; }
    if (t.dataset.setG) { s[t.dataset.setG] = t.dataset.v; this.commit(t.dataset.setG); this.render(); return; }
    const act = t.dataset.act;
    if (!act) return;
    const ai = +t.dataset.a, pi = +t.dataset.p;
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
      case 'reroll': s.agents[ai].lookSeed = Math.floor(Math.random() * 1e9); this.commit('agents'); break;
      case 'preview': this.onChange('preview', s.agents[ai]); break;
      case 'all-provider': {
        const p = s.providers.find((x) => x.type !== 'mock') || s.providers[0];
        const choice = prompt(`Model provider for everyone:\n${s.providers.map((x, i) => `${i + 1}. ${x.name}`).join('\n')}`, String(s.providers.indexOf(p) + 1));
        const chosen = s.providers[(+choice || 0) - 1];
        if (chosen) { for (const a of s.agents) { a.providerId = chosen.id; a.model = ''; } this.commit('agents-soft'); this.render(); }
        break;
      }
      case 'fetch-models': {
        const p = s.providers[pi];
        this.status(p.id, 'Listing models…');
        try { this.models[p.id] = await listModels(p); this.render(); this.status(p.id, `${this.models[p.id].length} models available. Pick one in “Default model”.`, 'ok'); }
        catch (err) { this.status(p.id, `Couldn’t list models: ${err.message}`, 'err'); }
        break;
      }
      case 'test': {
        const p = s.providers[pi];
        if (!p.model) { this.status(p.id, 'Pick a model first.', 'err'); break; }
        this.status(p.id, 'Testing…');
        try { const r = await testProvider(p, p.model); this.status(p.id, `Works. It said: “${r.slice(0, 60)}”`, 'ok'); }
        catch (err) { this.status(p.id, err.message, 'err'); }
        break;
      }
      case 'del-provider': {
        const p = s.providers[pi];
        s.providers.splice(pi, 1);
        for (const a of s.agents) if (a.providerId === p.id) a.providerId = 'demo';
        this.commit('providers'); this.render(); break;
      }
      case 'preset': s.news.preset = t.dataset.v; s.news.sources = presetSources(t.dataset.v); this.commit('news'); this.render(); break;
      case 'rm-src': s.news.sources.splice(+t.dataset.v, 1); s.news.preset = 'custom'; this.commit('news'); this.render(); break;
      case 'lib': { const l = LIBRARY.find((x) => x.id === t.dataset.v); s.news.sources.push({ ...l, enabled: true }); s.news.preset = 'custom'; this.commit('news'); this.render(); break; }
      case 'add-src': this.addSource(); break;
      case 'refresh-news': this.onChange('refresh-news'); break;
      case 'dl-tts': this.speech.loadTts().catch(() => {}); this.render(); break;
      case 'dl-stt': this.speech.loadStt().catch(() => {}); this.render(); break;
      case 'forget-models': if (confirm('Delete the downloaded speech models from this browser?')) { await this.speech.forget(); this.render(); } break;
      case 'skin': s.skin = t.dataset.v; this.commit('skin'); this.render(); break;
      case 'reset':
        if (confirm('Reset all settings, models and keys to defaults?')) { Object.assign(s, defaults()); this.commit('reset'); this.render(); }
        break;
    }
  }

  status(id, msg, cls = '') {
    const el = this.body.querySelector(`[data-status="${CSS.escape(id)}"]`);
    if (el) { el.textContent = msg; el.className = `status ${cls}`; }
  }

  addSource(url = this.body.querySelector('[data-new-src]')?.value.trim()) {
    if (!url) return;
    try { new URL(url); } catch { this.toast('That doesn’t look like a URL.', 'error'); return; }
    const s = this.s;
    let name = new URL(url).hostname.replace(/^www\.|^feeds?\./, '');
    if (/daily\.dev/.test(url)) name = 'daily.dev';
    s.news.sources.push({ id: `custom-${Date.now().toString(36)}`, name, url, enabled: true });
    s.news.preset = 'custom';
    this.commit('news'); this.render();
  }

  async importOpml(file) {
    const doc = new DOMParser().parseFromString(await file.text(), 'text/xml');
    const outlines = [...doc.querySelectorAll('outline[xmlUrl]')];
    for (const o of outlines.slice(0, 60)) this.s.news.sources.push({ id: `opml-${Math.random().toString(36).slice(2, 8)}`, name: o.getAttribute('title') || o.getAttribute('text') || 'Feed', url: o.getAttribute('xmlUrl'), enabled: true });
    this.s.news.preset = 'custom';
    this.toast(`Imported ${outlines.length} feeds.`);
    this.commit('news'); this.render();
  }

  input(e, isChange = false) {
    const t = e.target, s = this.s;
    if (t.dataset.opml !== undefined && t.files?.[0]) { this.importOpml(t.files[0]); return; }
    if (t.dataset.a !== undefined && t.dataset.k) {
      const a = s.agents[+t.dataset.a], k = t.dataset.k;
      if (k === 'persona' && isChange) {
        const p = personaByKey(t.value);
        Object.assign(a, { persona: p.key, name: p.name, role: p.role, bio: p.bio, quips: p.quips, temperament: { ...p.temperament }, pitch: p.pitch });
        this.commit('agents'); this.render(); return;
      }
      a[k] = k === 'speed' ? +t.value : t.value;
      this.commit(k === 'name' ? 'agents-names' : 'agents-soft');
      if (k === 'providerId' && isChange) this.render();
      return;
    }
    if (t.dataset.p !== undefined && t.dataset.k) {
      const p = s.providers[+t.dataset.p];
      p[t.dataset.k] = t.value.trim();
      this.commit('providers');
      return;
    }
    if (t.dataset.src !== undefined) { s.news.sources[+t.dataset.src].enabled = t.checked; s.news.preset = 'custom'; this.commit('news'); return; }
    if (t.dataset.news) { s.news[t.dataset.news] = Math.max(+t.min || 1, Math.min(+t.max || 999, +t.value || 0)); if (isChange) this.commit('news'); return; }
    if (t.dataset.g) { s[t.dataset.g] = t.value; this.commit('player'); return; }
    if (t.dataset.gb) { s[t.dataset.gb] = t.checked; this.commit('display'); return; }
    if (t.dataset.audio) { s.audio[t.dataset.audio] = +t.value; this.commit('audio'); return; }
    if (t.dataset.act === 'add-provider' && t.value) {
      const tpl = TEMPLATES.find((x) => x.key === t.value);
      s.providers.push({ id: `${tpl.key}-${Date.now().toString(36)}`, type: tpl.type, name: tpl.name, baseUrl: tpl.baseUrl, model: tpl.model, apiKey: '', keyHint: tpl.keyHint, keyUrl: tpl.keyUrl, local: tpl.local });
      this.commit('providers'); this.render();
    }
  }
}
