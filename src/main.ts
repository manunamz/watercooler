import './style.css';
import { Audio } from './audio.js';
import { World, SKINS } from './game/world.js';
import { Director } from './llm/director.js';
import { loadEdition } from './news/feeds.js';
import { CLUSTERERS, RANKERS, registerClusterer, registerRanker } from './news/rank.js';
import { loadSettings, saveSettings } from './settings.js';
import { Speech } from './speech/speech.js';
import { record } from './speech/mic.js';
import { Bubbles } from './ui/bubbles.js';
import { Hud } from './ui/hud.js';
import { Newspaper } from './ui/newspaper.js';
import { FeedRail } from './ui/feed-rail.js';
import { loadSocial, postTopic } from './social/sources.js';
import { SettingsPanel, type SettingsChange, type TabId } from './ui/settings-panel.js';
import type { AgentSpec, Article, Edition, Settings, SkinId } from './shared/types.js';

// the page's own elements, which index.html always has
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const settings = loadSettings();
const S = () => settings;
const save = () => saveSettings(settings);

function webglOk() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}
if (!webglOk()) {
  $('#title').innerHTML = '<div class="title-card"><h1>Watercooler</h1><p>This browser can’t run WebGL, which the office needs. Try a recent Chrome, Firefox, Safari or Edge.</p></div>';
  throw new Error('no webgl');
}

const audio = new Audio();
audio.configure(settings.audio);
const speech = new Speech(audio);
const world = new World($<HTMLCanvasElement>('#scene'), { audio });
world.setQuality(settings.quality);
world.setSkin(settings.skin, { sfPhase: settings.sfPhase });
world.setAgents(settings.agents);

let edition: Edition | null = null;
const hud = new Hud({
  root: $('#hud'), settings: S,
  onSend: (text) => director.playerSays(text),
  onTyping: () => director.playerTyping(),
  onMic: () => toggleListen(),
  onPaper: () => openPaper(),
  onSettings: (tab) => openSettings(tab),
  onMute: (m) => audio.setMuted(m),
});
const bubbles = new Bubbles(world, $('#bubbles'), S);
const director = new Director({ world, audio, speech, bubbles, ui: { addLine: (e) => hud.addLine(e), toast: (m, k) => hud.toast(m, k), prefill: (t) => hud.prefill(t), address: (n, stack) => hud.address(n, stack), talkingAbout: (id, who) => rail.talkingAbout(id, who) }, settings: S });
director.setAgents(world.characters);
bubbles.onTag = (c, stack) => director.addressAgent(c, stack);
// news mentions in what's said link to the story in the paper
bubbles.articles = () => edition?.articles || [];
hud.articles = () => edition?.articles || [];
const openStory = (id: string) => { if (!edition) return; noteInterest(edition.articles.find((a) => a.id === id)); director.pause(true); if (!paper.openStory(id)) paper.open(); };
bubbles.onStory = openStory;
hud.onStory = openStory;
hud.setMode(settings.playerMode);

const paper = new Newspaper({
  root: $('#paper'), audio, skin: settings.skin,
  onBringUp: (a) => { noteInterest(a); director.bringUp(a); },
  onClose: () => director.pause(false),
  onRefresh: () => refreshNews(true),
});
paper.setSkin(settings.skin);

const panel = new SettingsPanel({ root: $('#settings'), settings: S, save, speech, audio, toast: (m, k) => hud.toast(m, k), onChange: (kind, arg) => changed(kind, arg) });

function usingDemo() { return settings.agents.every((a) => (settings.providers.find((p) => p.id === a.providerId) || { type: 'mock' }).type === 'mock'); }

// --- news --------------------------------------------------------------------
let newsBusy = false;
async function refreshNews(force = false) {
  if (newsBusy) return;
  newsBusy = true;
  hud.setNewsStatus('Fetching the news…');
  setTitleStatus('Fetching today’s news…');
  try {
    edition = await loadEdition(settings.news, { force, onStatus: (t) => { hud.setNewsStatus(t); setTitleStatus(t); } });
    world.setArticles(edition.articles);
    director.setEdition(edition);
    paper.setEdition(edition);
    hud.setSuggestions(edition.articles);
    const mins = Math.round((Date.now() - edition.fetchedAt) / 60000);
    hud.setNewsStatus(`${edition.articles.length} stories · ${mins < 1 ? 'just updated' : `updated ${mins}m ago`}`);
    setTitleStatus(`${edition.articles.length} stories on the paper today.`, true);
    if (edition.errors?.length && force) hud.toast(`Some feeds didn’t load: ${edition.errors.slice(0, 3).join('; ')}`, 'error');
  } catch (e) {
    hud.setNewsStatus('No news yet');
    setTitleStatus(`Couldn’t fetch the news: ${(e as Error).message}. You can still chat, or change sources in Settings → News.`, true);
    hud.toast(`Couldn’t fetch the news: ${(e as Error).message}`, 'error');
    if (!edition) {
      edition = { fetchedAt: Date.now(), sources: [], articles: [{ id: 'none', title: 'The news feed is down, so everyone’s talking about the weather', url: 'https://weather.gov', summary: 'Nobody could load the paper this morning.', image: '', source: 'The Office', section: 'U.S.', coverage: [] }] };
      director.setEdition(edition); paper.setEdition(edition); world.setArticles(edition.articles);
    }
  } finally { newsBusy = false; }
}
setInterval(() => refreshNews(false), 5 * 60_000);

/** Which sections you bring up and open: what the EdgeRank ranker means by affinity. */
function noteInterest(article: Article | undefined) {
  if (!article?.section) return;
  const aff = (settings.news.affinity ||= {});
  aff[article.section] = Math.min(50, (aff[article.section] || 0) + 1);
  saveSettings(settings);
}

// --- the social feed rail ---------------------------------------------------------
const rail = new FeedRail($('#hud'), {
  onBringUp: (post) => { director.bringUpPost(postTopic(post)); },
});
function toggleFeed(on = !rail.shown) {
  rail.show(on);
  settings.social.show = on; saveSettings(settings);
  if (on && !rail.posts.length) refreshSocial();
}
rail.onClose = () => toggleFeed(false);
rail.collapse(!!settings.social.collapsed);
rail.onCollapse = (c) => { settings.social.collapsed = c; saveSettings(settings); };
hud.onFeed = () => toggleFeed();
let socialTimer: ReturnType<typeof setTimeout> | undefined;
async function refreshSocial() {
  const enabled = (settings.social.sources || []).filter((s) => s.enabled);
  if (!enabled.length) { rail.setPosts([]); director.setSocial([]); return; }
  rail.status('Refreshing…');
  const { posts, errors } = await loadSocial(settings.social);
  rail.setPosts(posts);
  director.setSocial(posts.map(postTopic));
  rail.status(errors.length && !posts.length ? 'Couldn’t load' : '');
  if (errors.length) console.warn('social feed:', errors.join('; '));
  clearTimeout(socialTimer);
  socialTimer = setTimeout(refreshSocial, Math.max(2, settings.social.refreshMins || 10) * 60_000);
}
rail.show(settings.social.show !== false);
refreshSocial();

// --- paper / settings ----------------------------------------------------------
function openPaper() {
  if (!edition) { hud.toast('The paper hasn’t arrived yet.'); return; }
  director.pause(true);
  paper.open();
}
function openSettings(tab?: TabId) { director.pause(true); panel.open(tab); }

let newsTimer: ReturnType<typeof setTimeout> | undefined;
function changed(kind: SettingsChange, arg?: AgentSpec) {
  switch (kind) {
    case 'close': director.pause(false); hud.setDemoHint(usingDemo()); break;
    case 'agents':
      world.setAgents(settings.agents);
      director.rebind(world.characters);
      hud.setDemoHint(usingDemo());
      break;
    case 'agents-names': bubbles.setAgents(world.characters); break;
    case 'agents-soft': hud.setDemoHint(usingDemo()); break;
    case 'skin': case 'sfPhase':
      world.setSkin(settings.skin, { sfPhase: settings.sfPhase });
      paper.setSkin(settings.skin);
      director.rebind(world.characters);
      document.body.dataset.skin = settings.skin;
      break;
    case 'quality':
      world.setQuality(settings.quality);
      world.setSkin(settings.skin, { sfPhase: settings.sfPhase });
      director.rebind(world.characters);
      break;
    case 'audio': audio.configure(settings.audio); break;
    case 'playerMode': hud.setMode(settings.playerMode); if (settings.playerMode === 'speech' && settings.sttEngine === 'whisper' && !speech.sttReady) speech.loadStt().catch(() => {}); break;
    case 'ttsEngine': if (settings.ttsEngine === 'kokoro' && !speech.ttsReady) speech.loadTts().catch(() => {}); break;
    case 'news': clearTimeout(newsTimer); newsTimer = setTimeout(() => refreshNews(true), 800); break;
    case 'social': clearTimeout(socialTimer); socialTimer = setTimeout(refreshSocial, 600); rail.show(settings.social.show !== false); break;
    case 'refresh-news': refreshNews(true); break;
    case 'preview': preview(arg!); break;
    case 'reset': save(); location.reload(); break;
  }
}

async function preview(agent: AgentSpec) {
  audio.unlock();
  const line = `Hey, it’s ${agent.name}. Did you see the news this morning?`;
  if (settings.ttsEngine === 'kokoro' && speech.ttsReady) {
    try {
      const buf = await speech.synth(line, { voice: agent.voice, speed: agent.speed });
      const src = audio.ctx!.createBufferSource(); src.buffer = buf; src.connect(audio.voiceBus); src.start();
      return;
    } catch (e) { hud.toast(`Voice failed: ${(e as Error).message}`, 'error'); }
  } else if (settings.ttsEngine === 'kokoro' && speech.status.tts !== 'loading') {
    hud.toast('Using a system voice. Download Kokoro in Settings → You & voice for natural voices.');
  }
  audio.speak(line, { pitch: agent.pitch, voiceIndex: settings.agents.indexOf(agent) * 3 + 1, rate: agent.speed || 1 });
}

// --- the player's voice ----------------------------------------------------------
let listening: { stop(): void } | null = null;
async function toggleListen() {
  audio.unlock();
  if (listening) { listening.stop(); return; }
  const useBrowser = settings.sttEngine === 'browser' || (!speech.sttReady && speech.browserStt && speech.status.stt !== 'loading');
  if (!useBrowser && !speech.sttReady) {
    if (speech.status.stt === 'loading') { hud.toast(`Whisper is still downloading (${Math.round(speech.status.sttProgress * 100)}%).`); return; }
    hud.toast('Downloading Whisper (~80 MB) so you can talk. This only happens once.');
    speech.loadStt().catch((e) => hud.toast(`Couldn’t load Whisper: ${e.message}`, 'error'));
    return;
  }
  director.playerTyping();
  if (useBrowser) {
    const rec = speech.browserListen({ onInterim: (t) => { hud.setInterim(t); director.playerTyping(); } });
    listening = { stop: () => rec.stop() };
    hud.setListening('listening', 0.5);
    try {
      const text = await rec.done;
      if (text) { hud.setInterim(''); director.playerSays(text); }
    } catch (e) { hud.toast(`Speech recognition: ${(e as Error).message}`, 'error'); }
    finally { listening = null; hud.setListening('idle'); }
    return;
  }
  const ctl = new AbortController();
  listening = { stop: () => ctl.abort() };
  hud.setListening('listening');
  try {
    const { audio: pcm, heard } = await record(audio.ctx!, { signal: ctl.signal, onLevel: (l) => { hud.setListening('listening', l); director.playerTyping(); } });
    listening = null;
    if (!heard || pcm.length < 16000 * 0.3) { hud.setListening('idle'); return; }
    hud.setListening('transcribing');
    const text = await speech.transcribe(pcm);
    hud.setListening('idle');
    if (text) director.playerSays(text);
    else hud.toast('Didn’t catch that.');
  } catch (e) {
    listening = null; hud.setListening('idle');
    hud.toast((e as Error).name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in the browser to talk.' : `Mic: ${(e as Error).message}`, 'error');
  }
}

// --- world events ------------------------------------------------------------------
world.on('newspaper', () => openPaper());
world.on('agent', (c, stack) => { director.addressAgent(c, stack); c.react('happy', 0.4, 2); });
world.on('hover', (p) => {
  bubbles.hover(p?.kind === 'agent' ? p.character : null);
  linkTip.hidden = p?.kind !== 'link';
  if (p?.kind === 'link') linkTip.innerHTML = `<b>${p.link.label}</b><span>${p.link.hint || ''}</span>`;
});
// the little label that follows the pointer over a clickable prop
const linkTip = document.createElement('div');
linkTip.className = 'link-tip';
linkTip.hidden = true;
document.body.appendChild(linkTip);
window.addEventListener('pointermove', (e) => { linkTip.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 16}px)`; });
world.on('surprise', (kind, label) => director.onSurprise(kind, label));

window.addEventListener('keydown', (e) => {
  const typing = (e.target as Element).closest?.('input, textarea, select, [contenteditable]');
  if (world.mode !== 'play' || panel.isOpen) return;
  if (e.key === 'Escape' && typing) { (e.target as HTMLElement).blur(); return; }
  if (typing || paper.isOpen) return;
  if (e.key === 'Enter') { e.preventDefault(); hud.focusInput(); }
  else if (e.key === 'n' || e.key === 'N') openPaper();
  else if (e.key === 'l' || e.key === 'L') hud.toggleLog();
  else if (e.key === 'f' || e.key === 'F') toggleFeed();
  else if (e.key === 'm' || e.key === 'M') $('[data-mute]').click();
  else if (e.key === ',') openSettings();
  else if ((e.key === 'v' || e.key === 'V') && !e.repeat) toggleListen();
});
window.addEventListener('keyup', (e) => {
  if ((e.key === 'v' || e.key === 'V') && listening && !(e.target as Element).closest?.('input, textarea')) listening.stop();
});

// --- title screen ------------------------------------------------------------------
function setTitleStatus(t: string, done?: boolean) { const el = document.querySelector('#title .status'); if (el) { el.textContent = t; el.classList.toggle('done', !!done); } }

function renderTitle() {
  $('#title').innerHTML = `
    <div class="title-card">
      <div class="logo"><span class="drop"></span><h1>Watercooler</h1></div>
      <p class="tag">Stand around the cooler and talk about today’s news with ${settings.agents.length === 1 ? 'a coworker' : `${settings.agents.length} coworkers`}.</p>
      <div class="skins">${Object.entries(SKINS).map(([k, v]) => `<button class="skin ${settings.skin === k ? 'on' : ''}" data-skin="${k}"><span class="sw sw-${k}"></span><b>${v.name}</b></button>`).join('')}</div>
      <button class="primary big" data-start>Clock in</button>
      <div class="row"><button class="link" data-title-settings>Coworkers, models & news…</button></div>
      <p class="status">Getting the paper…</p>
      <p class="fine">Runs in your browser. Models are yours to choose: hosted, local, or none.</p>
      <p class="fine">SF skyline: map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL); elevation from USGS 3DEP via AWS Terrain Tiles.</p>
    </div>`;
}
renderTitle();
document.body.dataset.skin = settings.skin;
$('#title')!.addEventListener('click', (e) => {
  const t = (e.target as Element).closest('button');
  if (!t) return;
  if (t.dataset.skin) { settings.skin = t.dataset.skin as SkinId; save(); changed('skin'); for (const b of $('#title').querySelectorAll<HTMLElement>('[data-skin]')) b.classList.toggle('on', b.dataset.skin === settings.skin); }
  if (t.hasAttribute('data-title-settings')) panel.open('agents');
  if (t.hasAttribute('data-start')) start();
});

function start() {
  audio.unlock();
  audio.setAmbience(world.skin!.ambience);
  $('#title').classList.add('gone');
  setTimeout(() => $('#title').remove(), 900);
  world.startGame();
  document.body.classList.add('playing');
  hud.setDemoHint(usingDemo());
  speech.resume();
  if (settings.agents.some((a) => a.mode === 'speech') && settings.ttsEngine === 'kokoro') speech.loadTts().catch(() => {});
  const go = () => director.start();
  if (edition) go(); else { const iv = setInterval(() => { if (edition) { clearInterval(iv); go(); } }, 300); }
}

declare global {
  interface Window {
    __watercooler?: { world: World; director: Director; speech: Speech; audio: Audio; settings: Settings };
    watercooler?: { news: { registerRanker: typeof registerRanker; registerClusterer: typeof registerClusterer; rankers: typeof RANKERS; clusterers: typeof CLUSTERERS; refresh(): void } };
  }
}

refreshNews(false);

// handy from the devtools console (and used by scripts/check.ts)
window.__watercooler = { world, director, speech, audio, settings };
// the public hook for your own news strategies (see the README): register, then pick it in Settings → News
window.watercooler = { news: { registerRanker, registerClusterer, rankers: RANKERS, clusterers: CLUSTERERS, refresh: () => refreshNews(true) } };
