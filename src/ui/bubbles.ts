// Speech + thought bubbles and name tags, anchored over each coworker's head.

import * as THREE from 'three';
import { EMOTION_EMOJI } from '../game/emotions.js';
import { linkMentions } from '../news/mentions.js';
import type { Character } from '../game/character.js';
import type { Emotion } from '../game/emotions.js';
import type { World } from '../game/world.js';
import type { Article, Settings } from '../shared/types.js';

/** One coworker's bubbles and tag, and where they were last drawn. */
interface Item {
  el: HTMLDivElement;
  thought: HTMLElement;
  speech: HTMLElement;
  emo: HTMLElement;
  fadeAt: number;
  thoughtFade: number;
  pos: { x: number; y: number };
}

export class Bubbles {
  world: World;
  root: HTMLElement;
  settings: () => Settings;
  items: Map<Character, Item>;
  /** Today's stories, so what's said can link to them (set from main). */
  articles: () => Article[];
  onStory?: (id: string) => void;
  onTag?: (c: Character, stack: boolean) => void;

  constructor(world: World, root: HTMLElement, settings: () => Settings) {
    this.world = world; this.root = root; this.settings = settings;
    this.items = new Map();
    world.frameHooks.push(() => this.update());
    this.articles = () => [];
    // a news mention in a bubble opens that story in the paper
    root.addEventListener('click', (e) => {
      const a = (e.target as Element).closest<HTMLElement>('a.mention');
      if (!a) return;
      e.preventDefault();
      this.onStory?.(a.dataset.story!);
    });
  }

  setAgents(chars: Character[]) {
    for (const it of this.items.values()) it.el.remove();
    this.items.clear();
    for (const c of chars) {
      const el = document.createElement('div');
      el.className = 'agent-ui';
      el.innerHTML = `
        <div class="thought" aria-live="polite"><span class="dots"><i></i><i></i><i></i></span><span class="text"></span></div>
        <div class="speech" aria-live="polite"><span class="text"></span><span class="wave"><i></i><i></i><i></i><i></i><i></i></span></div>
        <div class="tag"><span class="emo"></span><span class="name"></span></div>`;
      el.querySelector('.name')!.textContent = c.spec.name;
      el.style.setProperty('--bean', c.look.color);
      el.querySelector<HTMLElement>('.tag')!.addEventListener('click', (e) => this.onTag?.(c, e.shiftKey));
      this.root.appendChild(el);
      this.items.set(c, { el, thought: el.querySelector<HTMLElement>('.thought')!, speech: el.querySelector<HTMLElement>('.speech')!, emo: el.querySelector<HTMLElement>('.emo')!, fadeAt: 0, thoughtFade: 0, pos: { x: -999, y: -999 } });
    }
  }

  thinking(c: Character, on: boolean) {
    const it = this.items.get(c); if (!it) return;
    it.thought.classList.toggle('on', on);
    it.thought.classList.toggle('pending', on);
    if (on) { it.thought.querySelector('.text')!.textContent = ''; it.thoughtFade = 0; }
    else it.thoughtFade = performance.now() + 3500;
    it.el.classList.toggle('active', on);
  }

  thought(c: Character, text: string, show: boolean) {
    const it = this.items.get(c); if (!it) return;
    const has = !!(show && text);
    it.thought.classList.toggle('pending', !has);
    it.thought.querySelector('.text')!.textContent = has ? text : '';
    it.thought.classList.add('on');
  }

  speech(c: Character, text: string | null, { fade = false, captions = true } = {}) {
    const it = this.items.get(c); if (!it) return;
    const el = it.speech.querySelector<HTMLElement>('.text')!;
    if (!captions || !text) el.textContent = '';
    // re-link only when the words change (the typewriter adds a few at a time)
    else if (el.dataset.raw !== text) { el.innerHTML = linkMentions(text, this.articles()); el.dataset.raw = text; }
    if (!captions || !text) delete el.dataset.raw;
    it.speech.classList.toggle('voice-only', !captions);
    it.speech.classList.toggle('on', !!text);
    it.speech.classList.toggle('fading', false);
    it.el.classList.toggle('active', !!text && !fade);
    it.fadeAt = fade ? performance.now() + 4200 : 0;
    // only one live speech bubble at a time
    if (text && !fade) for (const [other, o] of this.items) if (other !== c && o.speech.classList.contains('on')) { o.fadeAt = Math.min(o.fadeAt || Infinity, performance.now() + 300); }
  }

  emotion(c: Character, emo: Emotion) {
    const it = this.items.get(c); if (!it) return;
    it.emo.textContent = this.settings().showEmotions ? `${EMOTION_EMOJI[emo] || ''} ${emo}` : '';
    it.emo.classList.toggle('on', !!it.emo.textContent);
  }

  hover(c: Character | null) { for (const [k, it] of this.items) it.el.classList.toggle('hover', k === c); }

  update() {
    const now = performance.now();
    const W = window.innerWidth, H = window.innerHeight;
    const v = new THREE.Vector3();
    const placed: { x: number; y: number; w: number }[] = [];
    const playing = this.world.mode === 'play';
    this.root.classList.toggle('hidden', !playing);
    for (const [c, it] of this.items) {
      if (it.fadeAt && now > it.fadeAt) { it.speech.classList.add('fading'); if (now > it.fadeAt + 600) { it.speech.classList.remove('on', 'fading'); it.fadeAt = 0; } }
      if (it.thoughtFade && now > it.thoughtFade) { it.thought.classList.remove('on'); it.thoughtFade = 0; }
      if (!this.settings().showEmotions) it.emo.classList.remove('on');
      c.topWorld(v);
      const p = this.world.project(v);
      if (p.behind) { it.el.style.opacity = '0'; continue; }
      it.el.style.opacity = '';
      const w = it.el.offsetWidth || 200;
      const x = Math.max(12 + w / 2, Math.min(W - 12 - w / 2, p.x));
      let y = Math.max(it.el.offsetHeight + 12, Math.min(H - 150, p.y));
      // nudge up past bubbles already placed this frame
      for (const q of placed) if (Math.abs(q.x - x) < (q.w + w) / 2 - 10 && Math.abs(q.y - y) < 40) y = q.y - 42;
      placed.push({ x, y, w });
      it.pos.x += (x - it.pos.x) * (Math.abs(x - it.pos.x) > 300 ? 1 : 0.35);
      it.pos.y += (y - it.pos.y) * (Math.abs(y - it.pos.y) > 300 ? 1 : 0.35);
      it.el.style.transform = `translate(${it.pos.x.toFixed(1)}px, ${it.pos.y.toFixed(1)}px) translate(-50%, -100%)`;
      it.el.style.zIndex = it.el.classList.contains('active') ? '5' : '1';
    }
  }
}
