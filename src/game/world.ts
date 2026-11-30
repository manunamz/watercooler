import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';
import { Cooler } from './cooler.js';
import { Character, distinctColor, randomLook } from './character.js';
import { outlineSafe, toonify } from './toon.js';
import { buildOffice } from './skins/office.js';
import { buildSF } from './skins/sf.js';
import { clamp, damp, disposeTree, hashString } from './util.js';
import type { Audio, Ambience } from '../audio.js';
import type { AgentSpec, Article, Quality, SfPhase, SkinId } from '../shared/types.js';
import type { CupKind } from './character.js';
import type { SurpriseKind } from './cooler.js';
import type { Staffing } from './skins/sf/openplan.js';

export const SKINS = {
  office: { name: 'Average office', blurb: 'Maple floors, a flickering light, a potluck sign-up.' },
  sf: { name: 'SF high-rise', blurb: 'A corner office forty floors over San Francisco.' },
  fine: { name: 'This is fine', blurb: 'The office is on fire. Everyone is fine.' },
};

// OutlineEffect is typed as taking a scene, but any object it can traverse will do
const outlineTarget = (o: THREE.Object3D) => o as THREE.Scene;

// a little off-centre so the jug doesn't hide whoever stands across from you
const PLAYER = new THREE.Vector3(-0.38, 1.64, 1.56);

/** What a room's builder hands back: its scenery, and how the scene around the cooler is set for it. */
export interface Skin {
  group: THREE.Group;
  /** Props that open a page when clicked. */
  links: THREE.Object3D[];
  fog: THREE.Fog | THREE.FogExp2 | null;
  background: THREE.ColorRepresentation;
  envIntensity: number;
  exposure: number;
  /** What the coworkers hold. */
  cup: CupKind;
  ambience: Ambience;
  far?: number;
  phase?: string;
  /** Who's in on the floor around the lounge (the SF room): its staffing at the hour, and where the sleeper is. */
  crowd?: Staffing & { hour: number; headcount: number; sleeperAt: { x: number; z: number } | null };
  /** A line for the coworkers' prompt about where they are. */
  flavor: string;
  update(dt: number, t: number, camera?: THREE.Camera): void;
}

/** A clickable prop's page (see props/bonsai.ts). */
export interface PropLink {
  url: string;
  label: string;
  hint?: string;
}

/** What the pointer is over. */
export type Picked =
  | { kind: 'newspaper' }
  | { kind: 'agent'; character: Character }
  | { kind: 'cooler' }
  | { kind: 'link'; object: THREE.Object3D; link: PropLink };

/** Where a point lands on the screen, in CSS pixels. */
export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
  behind?: boolean;
}

interface WorldEvents {
  newspaper: () => void;
  agent: (c: Character, stack: boolean) => void;
  hover: (p: Picked | null) => void;
  surprise: (kind: SurpriseKind, label: string) => void;
  cooler: () => void;
}

export class World {
  canvas: HTMLCanvasElement;
  audio: Audio;
  renderer: THREE.WebGLRenderer;
  outline: OutlineEffect;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  clock: THREE.Clock;
  t: number;
  quality: Quality;
  characters: Character[];
  agentRoot: THREE.Group;
  yaw: number;
  pitch: number;
  yawT: number;
  pitchT: number;
  fovT: number;
  fovBase = 58;
  mode: 'title' | 'play';
  titleBlend: number;
  titleQuat?: THREE.Quaternion;
  lastInput: number;
  /** What the camera drifts toward: whoever's talking, when the player isn't looking around. */
  focus: THREE.Vector3 | null;
  raycaster: THREE.Raycaster;
  pointer: THREE.Vector2;
  mouse?: { x: number; y: number };
  hovered: Character | THREE.Object3D | Picked['kind'] | null;
  hoverLink?: THREE.Object3D | null;
  handlers: Partial<WorldEvents>;
  frameHooks: ((dt: number, t: number) => void)[];
  skin?: Skin;
  skinId?: SkinId;
  cooler?: Cooler;
  articles?: Article[];
  agentSpecs?: AgentSpec[];

  constructor(canvas: HTMLCanvasElement, { audio }: { audio: Audio }) {
    this.canvas = canvas;
    this.audio = audio;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // flat toon colors read truest without tone mapping (as in Agent Office)
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // ink outlines, drawn over the coworkers and the cooler only (the room stays clean)
    this.outline = new OutlineEffect(this.renderer, { defaultThickness: 0.0035, defaultColor: [0.17, 0.18, 0.26] });
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.05, 400);
    this.camera.position.copy(PLAYER);
    this.clock = new THREE.Clock();
    this.t = 0;
    this.quality = 'high';
    this.characters = [];
    this.agentRoot = new THREE.Group();
    this.scene.add(this.agentRoot);
    this.yaw = 0; this.pitch = -0.12; this.yawT = 0; this.pitchT = -0.12; this.fovT = 58;
    this.mode = 'title';
    this.titleBlend = 1;
    this.lastInput = -10;
    this.focus = null;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2(-10, -10);
    this.hovered = null;
    this.handlers = {};
    this.frameHooks = [];

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    this.bindInput();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.renderer.setAnimationLoop(() => this.frame());
  }

  on<K extends keyof WorldEvents>(evt: K, fn: WorldEvents[K]) { this.handlers[evt] = fn; }
  emit<K extends keyof WorldEvents>(evt: K, ...a: Parameters<WorldEvents[K]>) { (this.handlers[evt] as ((...args: Parameters<WorldEvents[K]>) => void) | undefined)?.(...a); }

  setQuality(q: Quality) {
    this.quality = q;
    const dpr = Math.min(window.devicePixelRatio || 1, q === 'high' ? 2 : q === 'medium' ? 1.5 : 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = q !== 'low';
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // keep the circle in frame on tall screens
    this.fovBase = w / h < 0.8 ? 74 : w / h < 1.2 ? 66 : 58;
    this.camera.updateProjectionMatrix();
  }

  setSkin(id: SkinId, { sfPhase = 'live' }: { sfPhase?: SfPhase } = {}) {
    if (this.skin) { this.scene.remove(this.skin.group); disposeTree(this.skin.group); }
    if (this.cooler) { this.scene.remove(this.cooler.group); disposeTree(this.cooler.group); }
    this.skinId = id;
    this.skin = id === 'sf' ? buildSF({ quality: this.quality, phase: sfPhase }) : buildOffice({ fine: id === 'fine', quality: this.quality });
    toonify(this.skin.group);
    this.scene.add(this.skin.group);
    this.scene.fog = this.skin.fog;
    this.scene.background = new THREE.Color(this.skin.background);
    this.scene.environmentIntensity = this.skin.envIntensity;
    this.renderer.toneMappingExposure = this.skin.exposure;
    this.camera.far = this.skin.far || 400;
    this.camera.updateProjectionMatrix();
    this.cooler = new Cooler({ skin: id, audio: this.audio });
    toonify(this.cooler.group);
    outlineSafe(this.cooler.group);
    this.cooler.onSurprise = (kind, label) => this.emit('surprise', kind, label);
    this.scene.add(this.cooler.group);
    if (this.articles) this.cooler.setArticles(this.articles);
    if (this.agentSpecs) this.setAgents(this.agentSpecs);
    this.audio.setAmbience(this.skin.ambience);
  }

  setArticles(articles: Article[]) { this.articles = articles; this.cooler?.setArticles(articles); }

  setAgents(specs: AgentSpec[]) {
    this.agentSpecs = specs;
    for (const c of this.characters) { this.agentRoot.remove(c.root); disposeTree(c.root); }
    const n = specs.length;
    const step = Math.min(62, 250 / Math.max(1, n));
    // the jug hides whoever stands straight across from you, so turn the circle to leave that spot open
    const hidden = Math.atan2(-PLAYER.x, -PLAYER.z) * 180 / Math.PI + 360;
    const gap = (shift: number) => Math.min(...specs.map((_, i) => { const d = Math.abs(((180 + (i - (n - 1) / 2) * step + shift - hidden) % 360 + 540) % 360 - 180); return d; }));
    let shift = 0;
    for (let k = -step / 2; k <= step / 2; k += 1) if (gap(k) > gap(shift) + 0.5 || (Math.abs(gap(k) - gap(shift)) <= 0.5 && Math.abs(k) < Math.abs(shift))) shift = k;
    const taken: string[] = [];
    this.characters = specs.map((spec, i) => {
      const look = randomLook(spec.lookSeed ?? hashString(spec.id || spec.name), spec.look);
      // no two beans the same color, unless the player picked it
      if (!spec.look?.color) look.color = distinctColor(look.color, taken);
      taken.push(look.color);
      const c = new Character({ name: spec.name, look, cup: this.skin?.cup || 'paper', voicePitch: spec.voicePitch || 1 });
      c.spec = spec;
      outlineSafe(c.root);
      const theta = THREE.MathUtils.degToRad(180 + (i - (n - 1) / 2) * step + shift);
      const R = (n > 4 ? 1.32 : 1.22) + (i % 2) * 0.08;
      c.root.position.set(Math.sin(theta) * R, 0, Math.cos(theta) * R);
      c.root.rotation.y = Math.atan2(-c.root.position.x, -c.root.position.z);
      c.homeYaw = c.root.rotation.y;
      c.root.traverse((o) => { o.userData.character = c; });
      this.agentRoot.add(c.root);
      return c;
    });
    return this.characters;
  }

  get playerHead() { return this.camera.position; }

  startGame() { this.mode = 'play'; }

  lookAtPoint(p: THREE.Vector3, strength = 1) {
    // turn the player's view toward a world point (used when someone speaks)
    const d = new THREE.Vector3().subVectors(p, PLAYER);
    const yaw = Math.atan2(-d.x, -d.z);
    const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    this.yawT = clamp(this.yawT + (yaw - this.yawT) * strength, -1.4, 1.4);
    this.pitchT = clamp(this.pitchT + (pitch - this.pitchT) * strength, -0.6, 0.5);
  }

  bindInput() {
    const el = this.canvas;
    let drag: { x: number; y: number; moved: number; id: number } | null = null;
    el.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      const rect = el.getBoundingClientRect();
      this.pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      this.mouse = { x: e.clientX, y: e.clientY };
      if (drag && this.mode === 'play') {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        drag.x = e.clientX; drag.y = e.clientY;
        const k = 0.0042 * (this.camera.fov / 58);
        this.yawT = clamp(this.yawT - dx * k, -3.1, 3.1);
        this.pitchT = clamp(this.pitchT - dy * k, -0.75, 0.55);
        this.lastInput = this.t;
      }
    });
    el.addEventListener('pointerup', (e) => {
      if (drag && drag.moved < 6) this.click(e);
      drag = null;
      try { el.releasePointerCapture(e.pointerId); } catch { /* fine */ }
    });
    el.addEventListener('pointerleave', () => this.pointer.set(-10, -10));
    el.addEventListener('wheel', (e) => {
      if (this.mode !== 'play') return;
      this.fovT = clamp(this.fovT + e.deltaY * 0.03, 30, 75);
      this.lastInput = this.t;
      e.preventDefault();
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      if (this.mode !== 'play' || (e.target as Element).closest?.('input, textarea, select, [contenteditable]')) return;
      const k = 0.12;
      if (e.key === 'ArrowLeft' || e.key === 'a') { this.yawT = clamp(this.yawT + k, -3.1, 3.1); this.lastInput = this.t; }
      if (e.key === 'ArrowRight' || e.key === 'd') { this.yawT = clamp(this.yawT - k, -3.1, 3.1); this.lastInput = this.t; }
      if (e.key === 'ArrowUp' || e.key === 'w') { this.pitchT = clamp(this.pitchT + k * 0.7, -0.75, 0.55); this.lastInput = this.t; }
      if (e.key === 'ArrowDown' || e.key === 's') { this.pitchT = clamp(this.pitchT - k * 0.7, -0.75, 0.55); this.lastInput = this.t; }
    });
  }

  pick(): Picked | null {
    if (this.pointer.x < -2 || !this.cooler) return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const targets = [this.cooler.group, this.agentRoot, ...(this.skin?.links || [])];
    const hits = this.raycaster.intersectObjects(targets, true);
    for (const h of hits) {
      if (h.distance > 6) break;
      let o: THREE.Object3D | null = h.object;
      while (o) {
        if (o.name === 'newspaper') return { kind: 'newspaper' };
        if (o.userData.character) return { kind: 'agent', character: o.userData.character };
        if (o.name === 'cooler') return { kind: 'cooler' };
        if (o.userData.link) return { kind: 'link', object: o, link: o.userData.link };
        o = o.parent;
      }
    }
    return null;
  }

  click(e?: PointerEvent) {
    if (this.mode !== 'play') return;
    const p = this.pick();
    if (!p) return;
    if (p.kind === 'newspaper') this.emit('newspaper');
    else if (p.kind === 'agent') this.emit('agent', p.character, !!e?.shiftKey);
    else if (p.kind === 'link') window.open(p.link.url, '_blank', 'noopener,noreferrer');
    else if (p.kind === 'cooler') {
      this.audio.pour();
      this.cooler?.glug(1.2);
      this.emit('cooler');
      if (Math.random() < 0.22) setTimeout(() => this.cooler?.triggerSurprise(), 900);
    }
  }

  project(v: THREE.Vector3, out: ScreenPoint = { x: 0, y: 0, visible: false }) {
    const p = v.clone().project(this.camera);
    out.visible = p.z < 1 && p.z > -1;
    out.x = (p.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (-p.y * 0.5 + 0.5) * window.innerHeight;
    out.behind = p.z >= 1;
    return out;
  }

  frame() {
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this.t += dt;
    const t = this.t;

    // camera
    if (this.mode === 'title') {
      const a = t * 0.06 + 0.6;
      const orbit = new THREE.Vector3(Math.sin(a) * 3.4, 2.0 + Math.sin(t * 0.2) * 0.1, Math.cos(a) * 3.4);
      this.camera.position.lerp(orbit, 1 - Math.exp(-dt * 2));
      this.camera.lookAt(0, 1.35, 0);
      this.titleQuat = this.camera.quaternion.clone();
    } else {
      // gently follow whoever is talking unless the player has looked around recently
      if (this.focus && t - this.lastInput > 4) this.lookAtPoint(this.focus, dt * 0.9);
      this.yaw = damp(this.yaw, this.yawT, 7, dt);
      this.pitch = damp(this.pitch, this.pitchT, 7, dt);
      const bob = Math.sin(t * 1.5) * 0.004;
      this.camera.position.lerp(new THREE.Vector3(PLAYER.x, PLAYER.y + bob, PLAYER.z), 1 - Math.exp(-dt * 2.5));
      const target = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
      this.camera.quaternion.slerp(target, 1 - Math.exp(-dt * (this.camera.position.distanceTo(PLAYER) > 0.05 ? 2.5 : 30)));
    }
    const fov = (this.mode === 'play' ? this.fovT : 58) + (this.fovBase - 58);
    if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = damp(this.camera.fov, fov, 6, dt); this.camera.updateProjectionMatrix(); }

    // hover
    if (this.mode === 'play') {
      const p = this.pick();
      const key = p ? (p.kind === 'agent' ? p.character : p.kind === 'link' ? p.object : p.kind) : null;
      this.hoverLink = p?.kind === 'link' ? p.object : null;
      if (key !== this.hovered) {
        this.hovered = key;
        this.cooler?.hover(p?.kind === 'newspaper');
        this.canvas.style.cursor = p ? 'pointer' : 'grab';
        this.emit('hover', p);
      }
    }

    this.skin?.update(dt, t, this.camera);
    this.cooler?.update(dt, this.camera.position);
    for (const c of this.characters) c.update(dt);
    for (const h of this.frameHooks) h(dt, t);
    this.renderer.render(this.scene, this.camera);
    if (this.quality !== 'low') {
      this.outline.renderOutline(outlineTarget(this.agentRoot), this.camera);
      if (this.cooler) this.outline.renderOutline(outlineTarget(this.cooler.group), this.camera);
      // a clickable prop gets an ink outline while you point at it
      if (this.hoverLink) this.outline.renderOutline(outlineTarget(this.hoverLink), this.camera);
    }
  }
}
