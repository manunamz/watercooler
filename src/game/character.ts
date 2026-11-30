// A coworker: a bean-shaped office worker in the style of Agent Office's agents
// (github.com/AgentSystemLabs/agent-office, MIT): a colored bean with big cartoon eyes, a
// headset and a status light on an antenna. The face is ours: lids, brows, cheeks and a mouth
// driven by emotion targets, gaze, blinks and lip sync. Forward is +z.

import * as THREE from 'three';
import type { AgentSpec, Look, Temperament } from '../shared/types.js';
import { EMOTIONS, type Emotion, type FaceTargets, type Pose } from './emotions.js';
import { INK, toon } from './toon.js';
import { clamp, damp, lerp, rng } from './util.js';

/** Bean colors: Agent Office's chair and rug paints plus a few more of the same weight. */
export const BEAN_COLORS = ['#ff8a5b', '#5bc0eb', '#9bc53d', '#b388eb', '#ffb400', '#f7aef8', '#06d6a0', '#ef476f', '#8ecae6', '#f4a261', '#90be6d', '#c9a0ff'];

/** A color for the next bean that's well apart in hue from the ones already standing there. */
export function distinctColor(want: string, taken: string[]): string {
  const hue = (c: string) => new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }).h;
  const gap = (c: string) => Math.min(...taken.map((t) => { const d = Math.abs(hue(c) - hue(t)); return Math.min(d, 1 - d); }), 1);
  if (!taken.length || gap(want) > 0.08) return want;
  return [...BEAN_COLORS].sort((a, b) => gap(b) - gap(a))[0];
}
const ACCENTS = ['#2b2d42', '#ef476f', '#ffd166', '#118ab2', '#06d6a0', '#ffffff', '#3d405b', '#e76f51'];

/** Everything about a look you can pick in Settings (the first of each is the plain one). */
export const LOOK_OPTIONS = {
  eyes: { round: 'Round', big: 'Big', small: 'Small', sleepy: 'Sleepy' },
  pupil: { '#2b2d42': 'Ink', '#5a3a22': 'Brown', '#2a6fdb': 'Blue', '#2f9e5b': 'Green', '#8a5cd6': 'Violet' },
  mouth: { smile: 'Smile', grin: 'Grin', flat: 'Flat', smirk: 'Smirk', open: 'Chatty' },
  hat: { none: 'None', beanie: 'Beanie', cap: 'Cap', bow: 'Bow', sprout: 'Sprout', tuft: 'Tuft' },
  neck: { none: 'None', tie: 'Tie', scarf: 'Scarf', lanyard: 'Lanyard', overalls: 'Overalls' },
  accents: ACCENTS,
  colors: BEAN_COLORS,
};
const EYE_SIZE: Record<string, number> = { round: 1, big: 1.18, small: 0.84, sleepy: 1 };
/** A mouth style is the face's resting offsets. */
const MOUTH_REST: Record<string, Partial<Record<FaceKey, number>>> = { smile: { smile: 0.05 }, grin: { smile: 0.32, width: 0.12 }, flat: { smile: -0.06 }, smirk: { smile: 0.15, mouthAsym: 0.4 }, open: { smile: 0.22, open: 0.12 } };

/** The status light: what they're doing, in Agent Office's status colors. */
export const STATUS_COLORS = { idle: '#8ecae6', thinking: '#ffd166', speaking: '#06d6a0', asking: '#ef476f' };

/** A look from a seed, with whatever the player picked laid over it. */
export function randomLook(seed: number, picked: Partial<Look> = {}): Look {
  const r = rng(seed);
  const pickKey = (o: Record<string, string>, weights?: string[]): string => (weights ? r.pick(weights) : r.pick(Object.keys(o)));
  // `picked` is laid on last, as a field of its own
  const look = {
    seed,
    color: r.pick(BEAN_COLORS),
    eyes: pickKey(LOOK_OPTIONS.eyes, ['round', 'round', 'round', 'big', 'big', 'small', 'sleepy']),
    pupil: r() < 0.7 ? '#2b2d42' : pickKey(LOOK_OPTIONS.pupil),
    mouth: pickKey(LOOK_OPTIONS.mouth, ['smile', 'smile', 'smile', 'grin', 'flat', 'smirk', 'open']),
    hat: pickKey(LOOK_OPTIONS.hat, ['none', 'none', 'none', 'none', 'beanie', 'cap', 'bow', 'sprout', 'tuft']),
    neck: pickKey(LOOK_OPTIONS.neck, ['none', 'none', 'none', 'tie', 'scarf', 'lanyard']),
    accent: r.pick(ACCENTS),
    glasses: r() < 0.3,
    height: r.range(0.94, 1.06),
    build: r.range(0.94, 1.1),
  } as Look;
  for (const [k, v] of Object.entries(picked || {})) if (v !== undefined && v !== null && v !== '') (look as unknown as Record<string, unknown>)[k] = v;
  look.picked = picked || {};
  return look;
}

const S = 1.22; // agent-office proportions, scaled up to stand at a water cooler
const R = 0.28; // bean radius
const MID = 0.55; // bean center
const HALF = 0.15; // half the bean's straight part
const MOUTH_SEG = 14;

type Status = keyof typeof STATUS_COLORS;
type FaceKey = 'browIn' | 'browOut' | 'browAsym' | 'lidUp' | 'lidLow' | 'smile' | 'open' | 'width' | 'mouthAsym' | 'tilt' | 'nod' | 'lean' | 'blush' | 'sweat';
/** What a coworker holds. */
export type CupKind = 'paper' | 'mug' | 'latte';
type Strip = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
type Add = <G extends THREE.BufferGeometry, M extends THREE.Material>(geo: G, mat: M, x: number, y: number, z: number, parent?: THREE.Object3D) => THREE.Mesh<G, M>;

interface Eye {
  s: number;
  socket: THREE.Group;
  pupil: THREE.Mesh;
  upper: THREE.Mesh;
  lowerPivot: THREE.Group;
  browPivot: THREE.Group;
  r: number;
}

interface Arm {
  shoulder: THREE.Group;
  x: number;
  z: number;
}

export class Character {
  /** Who they are in Settings; set when they're placed at the cooler. */
  spec!: AgentSpec;
  homeYaw = 0;
  name: string;
  look: Look;
  voicePitch: number;
  root: THREE.Group;
  cupKind: CupKind;
  t: number;
  emotion: Emotion;
  intensity: number;
  mood: { emotion: Emotion; intensity: number };
  reactionUntil: number;
  face: Record<FaceKey, number>;
  talk: number;
  talkTarget: number;
  speaking: boolean;
  thinking: boolean;
  asking: boolean;
  lookTarget: THREE.Vector3;
  lookSmooth: THREE.Vector3;
  saccade: THREE.Vector2;
  nextSaccade: number;
  blinkT: number;
  nextBlink: number;
  sipT: number;
  nextSip: number;
  hopT: number;
  gestureSeed: number;
  status: Status;
  nodPulse?: number;
  temperament?: Temperament;
  skinMat!: THREE.MeshToonMaterial;
  body!: THREE.Group;
  upper!: THREE.Group;
  bean!: THREE.Mesh;
  feet!: THREE.Mesh[];
  eyes!: Eye[];
  mouthG!: THREE.Group;
  mouth!: Strip;
  tongue!: Strip;
  teeth!: Strip;
  blush!: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>[];
  sweat!: THREE.Mesh<THREE.SphereGeometry, THREE.MeshToonMaterial>;
  bulbMat!: THREE.MeshToonMaterial;
  bulb!: THREE.Mesh;
  arms!: Record<number, Arm>;
  cup!: THREE.Group;

  constructor({ name, look, cup = 'paper', voicePitch = 1 }: { name: string; look: Look; cup?: CupKind; voicePitch?: number }) {
    this.name = name;
    this.look = look;
    this.voicePitch = voicePitch;
    this.root = new THREE.Group();
    this.root.name = 'agent';
    this.root.userData.character = this;
    this.cupKind = cup;
    this.t = Math.random() * 100;

    this.emotion = 'neutral';
    this.intensity = 0;
    this.mood = { emotion: 'neutral', intensity: 0 };
    this.reactionUntil = 0;
    this.face = { browIn: 0, browOut: 0, browAsym: 0, lidUp: 0, lidLow: 0, smile: 0.05, open: 0, width: 0, mouthAsym: 0, tilt: 0, nod: 0, lean: 0, blush: 0, sweat: 0 };
    this.talk = 0; this.talkTarget = 0;
    this.speaking = false;
    this.thinking = false;
    this.asking = false;
    this.lookTarget = new THREE.Vector3(0, 1.6, 2);
    this.lookSmooth = new THREE.Vector3(0, 1.6, 2);
    this.saccade = new THREE.Vector2();
    this.nextSaccade = 0;
    this.blinkT = 0; this.nextBlink = 1 + Math.random() * 3;
    this.sipT = -1; this.nextSip = 8 + Math.random() * 20;
    this.hopT = -1;
    this.gestureSeed = Math.random() * 10;
    this.status = 'idle';
    this.build();
  }

  build() {
    const L = this.look;
    const skin = (this.skinMat = toon(L.color));
    const ink = toon(INK);
    const white = toon('#ffffff');
    const pupilMat = toon(L.pupil || INK);

    // scale: everything below is in Agent Office's units, the bean ~1.1 tall
    const scaler = new THREE.Group();
    scaler.scale.set(S * L.build, S * L.height, S * L.build);
    this.root.add(scaler);
    // body pivots at its feet, so leaning and squashing look planted
    const body = (this.body = new THREE.Group());
    body.position.y = 0.12;
    scaler.add(body);
    const upper = (this.upper = new THREE.Group());
    upper.position.y = -0.12;
    body.add(upper);
    const add: Add = (geo, mat, x, y, z, parent = upper) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };

    this.bean = add(new THREE.CapsuleGeometry(R, HALF * 2, 10, 24), skin, 0, MID, 0);

    // feet
    this.feet = [-1, 1].map((s) => {
      const f = add(new THREE.CapsuleGeometry(0.06, 0.1, 4, 10), skin, s * 0.12, 0.1, 0.05, scaler);
      f.rotation.x = Math.PI / 2 - 0.3;
      return f;
    });

    // eyes: whites flattened onto the bean, pupils that look around, lids in the body's color
    this.eyes = [];
    const er = 0.09 * (EYE_SIZE[L.eyes] || 1);
    for (const s of [-1, 1]) {
      const socket = new THREE.Group();
      socket.position.set(s * 0.11, 0.7, 0.23);
      upper.add(socket);
      const flat = new THREE.Group();
      flat.scale.z = 0.6;
      socket.add(flat);
      add(new THREE.SphereGeometry(er, 18, 14), white, 0, 0, 0, flat);
      // lids are a touch bigger than the eye so they cover the pupils when shut
      const lidUpper = add(new THREE.SphereGeometry(er * 1.12, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), skin, 0, 0, 0, flat);
      const lowerPivot = new THREE.Group();
      flat.add(lowerPivot);
      const lidLower = add(new THREE.SphereGeometry(er * 1.1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), skin, 0, 0, 0, lowerPivot);
      lidLower.rotation.x = Math.PI;
      const pupil = add(new THREE.SphereGeometry(er * 0.5, 12, 10), pupilMat, 0, 0, er * 0.5, socket);
      pupil.scale.z = 0.3;
      const glint = add(new THREE.SphereGeometry(er * 0.14, 8, 6), white, er * 0.18, er * 0.2, er * 0.45, pupil);
      glint.userData.noOutline = true;
      // brows: chunky ink dashes over each eye, following the bean's curve
      const browPivot = new THREE.Group();
      browPivot.position.set(s * 0.115, 0.835, 0.225);
      browPivot.rotation.x = -0.45;
      upper.add(browPivot);
      const brow = add(new THREE.CapsuleGeometry(0.017, 0.07, 4, 8), ink, 0, 0, 0, browPivot);
      brow.rotation.z = Math.PI / 2;
      this.eyes.push({ s, socket, pupil, upper: lidUpper, lowerPivot, browPivot, r: er });
    }

    // mouth: a strip whose edges bend with smile and open, set into the bean below the eyes
    const mouthG = (this.mouthG = new THREE.Group());
    mouthG.position.set(0, 0.53, R + 0.008);
    mouthG.scale.setScalar(2.3);
    upper.add(mouthG);
    const strip = (color: number): Strip => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((MOUTH_SEG + 1) * 2 * 3), 3));
      const idx: number[] = [];
      for (let i = 0; i < MOUTH_SEG; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
      m.frustumCulled = false;
      mouthG.add(m);
      return m;
    };
    this.mouth = strip(0x7a2635);
    this.tongue = strip(0xff8fa3);
    this.tongue.position.z = 0.0005;
    this.teeth = strip(0xffffff);
    this.teeth.position.z = 0.001;

    // cheeks: always a little rosy, redder with feeling
    this.blush = [-1, 1].map((s) => {
      const c = new THREE.Mesh(new THREE.CircleGeometry(0.045, 20), new THREE.MeshBasicMaterial({ color: 0xff9f9f, transparent: true, opacity: 0.4, depthWrite: false }));
      c.position.set(s * 0.185, 0.585, 0.212); c.rotation.y = s * 0.72;
      upper.add(c);
      return c;
    });
    this.sweat = add(new THREE.SphereGeometry(0.03, 10, 8), toon('#a5e4ff', { transparent: true, opacity: 0 }), 0.2, 0.86, 0.16);
    this.sweat.scale.set(1, 1.5, 0.7);

    // headset: band, ear cups and a little mic boom
    // ear to ear over the crown, tipped back a little so it clears the brows
    const band = add(new THREE.TorusGeometry(0.29, 0.025, 6, 20, Math.PI), ink, 0, 0.72, -0.03);
    band.rotation.x = -0.25;
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.07, 10, 8), ink, s * 0.29, 0.72, 0);
    const boom = add(new THREE.CapsuleGeometry(0.012, 0.17, 3, 6), ink, -0.27, 0.62, 0.12);
    boom.rotation.set(0.6, 0, -0.35);
    add(new THREE.SphereGeometry(0.03, 8, 6), ink, -0.22, 0.56, 0.21);

    // antenna and status light
    add(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 6), ink, 0, 1.07, 0);
    this.bulbMat = toon(STATUS_COLORS.idle, { emissive: new THREE.Color(STATUS_COLORS.idle).multiplyScalar(0.6) });
    this.bulb = add(new THREE.SphereGeometry(0.06, 12, 10), this.bulbMat, 0, 1.2, 0);

    this.buildAccessory(add, L);

    // arms: stubby, pivoting at the shoulder
    this.arms = {};
    for (const s of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(s * 0.3, 0.58, 0.03);
      upper.add(shoulder);
      add(new THREE.CapsuleGeometry(0.055, 0.16, 4, 8), skin, 0, -0.12, 0, shoulder);
      this.arms[s] = { shoulder, x: 0, z: 0 };
    }
    // the cup lives in the right hand (s = -1, on -x when facing +z)
    const cupG = (this.cup = new THREE.Group());
    this.buildCup(cupG);
    cupG.position.set(0, -0.25, 0.02);
    cupG.scale.setScalar(1.5);
    this.arms[-1].shoulder.add(cupG);

    this.root.traverse((o) => { if (o instanceof THREE.Mesh) o.receiveShadow = false; });
  }

  buildAccessory(add: Add, L: Look) {
    const acc = toon(L.accent);
    const ink = toon(INK);
    for (const slot of [L.hat, L.neck]) switch (slot) {
      case 'tie': {
        const knot = add(new THREE.SphereGeometry(0.025, 8, 6), acc, 0, 0.44, R - 0.005);
        knot.scale.set(1, 0.8, 0.6);
        const tie = add(new THREE.ConeGeometry(0.04, 0.17, 4), acc, 0, 0.34, R - 0.012);
        tie.rotation.set(-0.08, Math.PI / 4, Math.PI);
        tie.scale.z = 0.4;
        break;
      }
      case 'bow':
        for (const s of [-1, 1]) {
          const w = add(new THREE.ConeGeometry(0.06, 0.1, 10), acc, s * 0.05, 1.0, 0.12);
          w.rotation.set(0, 0, s * Math.PI / 2);
          w.scale.z = 0.5;
        }
        add(new THREE.SphereGeometry(0.03, 8, 6), acc, 0, 1.0, 0.13);
        break;
      case 'beanie': {
        const hat = add(new THREE.SphereGeometry(0.29, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), acc, 0, 0.73, 0);
        hat.scale.y = 1.05;
        add(new THREE.TorusGeometry(0.255, 0.035, 6, 24), acc, 0, 0.9, 0).rotation.x = Math.PI / 2;
        add(new THREE.SphereGeometry(0.055, 10, 8), toon('#ffffff'), 0, 1.03, 0);
        break;
      }
      case 'cap': {
        add(new THREE.SphereGeometry(0.288, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.4), acc, 0, 0.74, 0);
        const brim = add(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 18, 1, false, -Math.PI / 2, Math.PI), acc, 0, 0.96, 0.18);
        brim.rotation.x = 0.18;
        break;
      }
      case 'scarf': {
        const s = add(new THREE.TorusGeometry(0.27, 0.05, 8, 24), acc, 0, 0.42, 0);
        s.rotation.x = Math.PI / 2;
        add(new THREE.CapsuleGeometry(0.04, 0.14, 4, 8), acc, 0.14, 0.32, 0.24).rotation.z = 0.2;
        break;
      }
      case 'lanyard': {
        const cord = add(new THREE.TorusGeometry(0.16, 0.008, 4, 24, Math.PI), toon('#118ab2'), 0, 0.46, 0.2);
        cord.rotation.set(-0.5, 0, Math.PI);
        const badge = add(new THREE.BoxGeometry(0.07, 0.09, 0.01), toon('#ffffff'), 0, 0.3, R + 0.005);
        badge.rotation.x = -0.05;
        add(new THREE.BoxGeometry(0.05, 0.02, 0.012), acc, 0, 0.32, R + 0.007);
        break;
      }
      case 'overalls': {
        // a shell over the bottom of the bean, a bib on the front and straps over the top
        const shell = R + 0.008;
        const cloth = toon(L.accent === '#ffffff' ? '#3d6fb8' : L.accent, { side: THREE.DoubleSide });
        add(new THREE.SphereGeometry(shell, 24, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), cloth, 0, MID - HALF, 0);
        add(new THREE.CylinderGeometry(shell, shell, 0.1, 24, 1, true), cloth, 0, MID - HALF + 0.05, 0);
        add(new THREE.CylinderGeometry(shell, shell, 0.15, 12, 1, true, -0.34, 0.68), cloth, 0, MID - HALF + 0.17, 0);
        add(new THREE.CylinderGeometry(shell + 0.003, shell + 0.003, 0.06, 8, 1, true, -0.16, 0.32), cloth, 0, MID - HALF + 0.17, 0);
        for (const sx of [-1, 1]) {
          const pivot = new THREE.Group();
          // the capsule's top is a sphere centered at MID + HALF: the strap runs up the front, then over it
          const rr = Math.sqrt(shell * shell - 0.095 * 0.095);
          pivot.position.set(sx * 0.095, MID + HALF, 0);
          pivot.rotation.y = -Math.PI / 2;
          this.upper.add(pivot);
          add(new THREE.TorusGeometry(rr, 0.014, 4, 16, 1.9), cloth, 0, 0, 0, pivot);
          add(new THREE.CylinderGeometry(0.014, 0.014, 0.08, 5), cloth, sx * 0.095, MID + HALF - 0.04, rr);
          add(new THREE.SphereGeometry(0.018, 8, 6), toon('#ffd166'), sx * 0.095, MID + 0.08, Math.sqrt(R * R - 0.095 * 0.095) + 0.012);
        }
        break;
      }
      case 'tuft':
        for (let i = 0; i < 3; i++) {
          const c = add(new THREE.ConeGeometry(0.03, 0.12, 6), ink, (i - 1) * 0.04, 1.0, 0.02);
          c.rotation.z = (1 - i) * 0.45;
        }
        break;
      case 'sprout': {
        const leaf = toon('#5fb760');
        for (const s of [-1, 1]) {
          const l = add(new THREE.SphereGeometry(0.05, 10, 8), leaf, s * 0.05, 1.04, 0.06);
          l.scale.set(1, 0.4, 0.6);
          l.rotation.z = s * 0.5;
        }
        add(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 5), leaf, 0, 1.0, 0.06);
        break;
      }
    }
    if (L.glasses) {
      for (const s of [-1, 1]) {
        const ring = add(new THREE.TorusGeometry(0.095 * (EYE_SIZE[L.eyes] || 1), 0.012, 6, 24), ink, s * 0.11, 0.7, 0.285);
        ring.userData.glasses = true;
      }
      add(new THREE.CylinderGeometry(0.01, 0.01, 0.05, 6), ink, 0, 0.72, 0.29).rotation.z = Math.PI / 2;
    }
  }

  buildCup(g: THREE.Group) {
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, y = 0) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; g.add(m); return m; };
    if (this.cupKind === 'mug') {
      const mug = toon('#f0e8d8');
      add(new THREE.CylinderGeometry(0.04, 0.038, 0.09, 16), mug);
      const handle = add(new THREE.TorusGeometry(0.022, 0.007, 6, 12, Math.PI), mug);
      handle.position.x = 0.04; handle.rotation.z = -Math.PI / 2;
      add(new THREE.CircleGeometry(0.035, 16), toon('#6b3b1f'), 0.0451).rotation.x = -Math.PI / 2;
    } else {
      const latte = this.cupKind === 'latte';
      add(new THREE.CylinderGeometry(0.038, 0.027, 0.09, 16), toon(latte ? '#fff4e6' : '#ffffff'));
      add(new THREE.CircleGeometry(0.036, 16), toon(latte ? '#c89a6a' : '#a5dcff'), 0.0451).rotation.x = -Math.PI / 2;
      if (latte) add(new THREE.CylinderGeometry(0.037, 0.032, 0.035, 16), toon('#c98b5a'));
    }
  }

  setTemperament(t: Temperament) { this.temperament = t; }

  // Speaker's own feeling: sticks as the mood for a while.
  feel(emotion: Emotion, intensity = 0.6) {
    this.emotion = emotion;
    this.intensity = clamp(intensity, 0, 1);
    this.mood = { emotion, intensity: this.intensity * 0.55 };
    this.reactionUntil = this.t + 6;
    if ((emotion === 'excited' || emotion === 'happy' || emotion === 'surprised') && intensity > 0.65) this.hopT = 0;
  }

  // A brief reaction (listener), decays back to mood.
  react(emotion: Emotion, intensity = 0.5, secs = 3.5) {
    this.emotion = emotion;
    this.intensity = clamp(intensity, 0, 1);
    this.reactionUntil = this.t + secs;
    if (Math.random() < 0.5) this.nodPulse = 1;
    if ((emotion === 'excited' || emotion === 'shocked') && intensity > 0.6 && Math.random() < 0.6) this.hopT = 0;
  }

  setLook(v: THREE.Vector3) { this.lookTarget.copy(v); }

  mouthFor(ch: string) {
    if (!ch || /\s/.test(ch)) return 0.05;
    if (/[.,!?;:—–-]/.test(ch)) return 0;
    const c = ch.toLowerCase();
    if ('aá'.includes(c)) return 0.95;
    if ('oóuú'.includes(c)) return 0.7;
    if ('eéií'.includes(c)) return 0.6;
    if ('mbp'.includes(c)) return 0.02;
    if ('fv'.includes(c)) return 0.15;
    return 0.3 + Math.random() * 0.15;
  }

  setTalkChar(ch: string) { this.talkTarget = this.mouthFor(ch); }

  setStatus(status: Status) {
    if (status === this.status) return;
    this.status = status;
    const c = new THREE.Color(STATUS_COLORS[status] || STATUS_COLORS.idle);
    this.bulbMat.color.copy(c);
    this.bulbMat.emissive.copy(c).multiplyScalar(0.6);
  }

  update(dt: number) {
    this.t += dt;
    const t = this.t;

    let emo = this.emotion, inten = this.intensity;
    if (t > this.reactionUntil) {
      this.emotion = emo = this.mood.emotion; this.intensity = inten = this.mood.intensity;
      this.mood.intensity = Math.max(0, this.mood.intensity - dt * 0.01);
    }
    if (this.thinking) { emo = 'thoughtful'; inten = Math.max(inten, 0.7); }
    const target: FaceTargets = EMOTIONS[emo] || {};
    const f = this.face;
    const rest = MOUTH_REST[this.look.mouth] || MOUTH_REST.smile;
    const sleepy = this.look.eyes === 'sleepy' ? 0.38 : 0;
    for (const k of Object.keys(f) as FaceKey[]) {
      const base = (rest[k] || 0) + (k === 'lidUp' ? sleepy : 0);
      f[k] = damp(f[k], base + (target[k] || 0) * inten, 6, dt);
    }

    this.setStatus(this.speaking ? 'speaking' : this.thinking ? 'thinking' : this.asking ? 'asking' : 'idle');
    const pulse = this.status === 'thinking' ? 0.45 + Math.sin(t * 6) * 0.35 : this.status === 'speaking' ? 0.6 + this.talk * 0.4 : 0.6;
    this.bulbMat.emissive.copy(this.bulbMat.color).multiplyScalar(pulse);

    // pose
    let pose = target.pose && inten > 0.35 ? target.pose : 'cup';
    if (this.speaking && pose === 'cup') pose = 'talk';
    if (this.thinking) pose = 'chin';
    if (this.sipT >= 0) pose = 'sip';
    this.updateArms(dt, pose);

    this.nextSip -= dt;
    if (this.nextSip <= 0 && !this.speaking && !this.thinking && this.sipT < 0) { this.sipT = 0; this.nextSip = 15 + Math.random() * 30; }
    if (this.sipT >= 0) { this.sipT += dt; if (this.sipT > 2.2) this.sipT = -1; }

    // body: breathe, sway, squash and stretch with feeling, a hop for big news
    const breathe = Math.sin(t * 1.6) * 0.5 + 0.5;
    let hop = 0;
    if (this.hopT >= 0) {
      this.hopT += dt;
      const k = this.hopT / 0.42;
      hop = k < 1 ? Math.sin(k * Math.PI) * 0.09 : 0;
      if (this.hopT > 0.9) this.hopT = -1;
    }
    const talkBob = this.speaking ? Math.abs(Math.sin(t * 7.5)) * 0.012 * (0.4 + this.talk) : 0;
    const stretch = 1 + breathe * 0.015 + (f.open > 0.4 ? 0.03 : 0) - Math.max(0, f.nod) * 0.12 + hop * 0.5;
    this.upper.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
    this.body.position.y = 0.12 + hop + talkBob;
    this.body.rotation.z = damp(this.body.rotation.z, -f.tilt * 0.22 + Math.sin(t * 0.37 + this.gestureSeed) * 0.025, 5, dt);

    // gaze: the whole bean turns part way, the pupils do the rest
    this.nextSaccade -= dt;
    if (this.nextSaccade <= 0) {
      this.saccade.set((Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.05);
      this.nextSaccade = 0.4 + Math.random() * 1.8;
    }
    const gaze = this.thinking ? 'up' : target.gaze && inten > 0.4 ? target.gaze : null;
    this.lookSmooth.lerp(this.lookTarget, 1 - Math.exp(-dt * 5));
    const eyeWorld = this.headWorld();
    const local = this.root.worldToLocal(this.lookSmooth.clone()).sub(this.root.worldToLocal(eyeWorld.clone()));
    let yaw = Math.atan2(local.x, local.z);
    let pitch = -Math.atan2(local.y, Math.hypot(local.x, local.z));
    if (gaze === 'up') { pitch -= 0.35; yaw += 0.35; }
    if (gaze === 'down') { pitch += 0.35; yaw *= 0.5; }
    if (gaze === 'away') { yaw += 0.6; }
    yaw = clamp(yaw, -1.2, 1.2); pitch = clamp(pitch, -0.6, 0.6);
    this.nodPulse = Math.max(0, (this.nodPulse || 0) - dt * 2.2);
    const nod = Math.sin((1 - this.nodPulse) * Math.PI * 2) * this.nodPulse * 0.08;
    const sipTilt = this.sipT >= 0 ? Math.sin(clamp(this.sipT / 2.2, 0, 1) * Math.PI) * -0.12 : 0;
    this.body.rotation.y = damp(this.body.rotation.y, yaw * 0.55 + Math.sin(t * 0.5) * 0.03, 6, dt);
    this.body.rotation.x = damp(this.body.rotation.x, pitch * 0.15 + f.nod * 0.25 + f.lean * 0.18 + (this.speaking ? 0.03 : 0) + nod + sipTilt, 5, dt);
    const eyeYaw = clamp(yaw - this.body.rotation.y, -0.6, 0.6) + this.saccade.x;
    const eyePitch = clamp(pitch - this.body.rotation.x, -0.5, 0.5) + this.saccade.y;

    this.nextBlink -= dt;
    if (this.nextBlink <= 0) { this.blinkT = 0.14; this.nextBlink = 1.8 + Math.random() * 4 + (Math.random() < 0.15 ? -1.5 : 0); }
    this.blinkT = Math.max(0, this.blinkT - dt);
    const blink = this.blinkT > 0 ? Math.sin((this.blinkT / 0.14) * Math.PI) : 0;

    for (const e of this.eyes) {
      e.pupil.position.x = Math.sin(eyeYaw) * e.r * 0.5;
      e.pupil.position.y = -Math.sin(eyePitch) * e.r * 0.5;
      // the upper lid's edge, as an angle above the middle of the eye: ~1 is wide open, -1.6 shut
      const edge = clamp(0.95 - clamp(f.lidUp, -0.6, 1) * 0.8 - Math.max(0, eyePitch) * 0.5, -1.2, 1.35);
      e.upper.rotation.x = -lerp(edge, -1.65, blink);
      e.lowerPivot.rotation.x = 1.3 - clamp(f.lidLow, 0, 1) * 0.6 - blink * 0.25;
      const asym = f.browAsym * (e.s > 0 ? 1 : -1);
      const inner = f.browIn + asym * 0.6, outer = f.browOut + asym * 0.6;
      e.browPivot.position.y = 0.835 + (inner + outer) * 0.5 * 0.035;
      e.browPivot.rotation.z = e.s * (outer - inner) * 0.32;
    }

    this.talk = damp(this.talk, this.speaking ? this.talkTarget : 0, 28, dt);
    if (!this.speaking) this.talkTarget = 0;
    const open = clamp(Math.max(f.open, this.talk * 0.85 + f.open * 0.3), 0, 1);
    const smile = clamp(f.smile * (this.speaking ? 0.6 : 1), -1, 1);
    const width = 0.024 + clamp(f.width, -0.3, 0.3) * 0.02 + Math.max(0, smile) * 0.004 - open * 0.002;
    this.updateMouth(smile, open, width, f.mouthAsym);

    const red = target.blushColor === 'red';
    for (const bl of this.blush) {
      bl.material.opacity = 0.35 + clamp(f.blush, 0, 1) * 0.5;
      bl.material.color.setHex(red && f.blush > 0.15 ? 0xff5a5a : 0xff9f9f);
    }
    this.sweat.material.opacity = clamp(f.sweat, 0, 1) * 0.9;
    this.sweat.position.y = 0.86 - ((t * 0.05) % 0.08) * (f.sweat > 0.2 ? 1 : 0);
    for (const foot of this.feet) foot.position.y = 0.1 + hop * 0.4;
  }

  updateArms(dt: number, pose: Pose) {
    const t = this.t;
    const g = Math.sin(t * 2.6 + this.gestureSeed), g2 = Math.sin(t * 1.7 + this.gestureSeed * 2);
    // [forward swing (-), outward lift (+)] for the cup arm (right) and the free arm (left)
    let r = [-1.0, 0.1], l = [0.05, 0.15];
    if (pose === 'talk' || pose === 'gesture') {
      const amp = pose === 'gesture' ? 1.5 : 1;
      l = [-0.9 - g * 0.3 * amp, 0.45 + g2 * 0.25 * amp];
    }
    if (pose === 'chin') l = [-1.9, -0.55];
    if (pose === 'crossed') { l = [-1.25, -0.95]; r = [-1.2, -0.8]; }
    if (pose === 'shrug') { l = [-0.35, 1.15]; r = [-0.6, 1.0]; }
    if (pose === 'fidget') l = [-0.6 + g * 0.1, -0.45];
    if (pose === 'sip') { const p = Math.sin(clamp(this.sipT / 2.2, 0, 1) * Math.PI); r = [lerp(-1.0, -1.85, p), lerp(0.1, -0.55, p)]; }
    for (const [s, v] of [[-1, r], [1, l]] as [number, number[]][]) {
      const arm = this.arms[s];
      arm.x = damp(arm.x, v[0], 6, dt); arm.z = damp(arm.z, v[1], 6, dt);
      arm.shoulder.rotation.set(arm.x, 0, s * arm.z);
    }
    // keep the cup upright whatever the arm does
    const R0 = this.arms[-1];
    this.cup.rotation.set(-R0.x, 0, R0.z);
  }

  updateMouth(smile: number, open: number, width: number, asym: number) {
    const set = (geo: THREE.BufferGeometry, topOff: number, botFn: (u: number, yTop: number) => number) => {
      const p = geo.attributes.position.array;
      for (let i = 0; i <= MOUTH_SEG; i++) {
        const u = (i / MOUTH_SEG) * 2 - 1;
        const x = u * width;
        const corner = u * u;
        const side = u * asym * 0.006;
        const yTop = smile * 0.011 * corner + side + topOff + open * 0.002 * (1 - corner);
        const yBot = botFn(u, yTop);
        const z = -corner * 0.004;
        p[i * 6] = x; p[i * 6 + 1] = yTop; p[i * 6 + 2] = z;
        p[i * 6 + 3] = x; p[i * 6 + 4] = yBot; p[i * 6 + 5] = z;
      }
      geo.attributes.position.needsUpdate = true;
    };
    const depth = (u: number) => Math.pow(Math.max(0, 1 - u * u), 0.75);
    const low = (u: number, yTop: number) => yTop - 0.003 - open * 0.03 * depth(u) - Math.max(0, smile) * open * 0.006 * depth(u);
    set(this.mouth.geometry, 0, low);
    // the tongue fills the bottom of an open mouth; teeth peek from the top
    set(this.tongue.geometry, 0, (u: number, yTop: number) => low(u, yTop) + (open > 0.15 ? Math.min(open * 0.012, 0.008) * depth(u) : 0));
    const tg = this.tongue.geometry.attributes.position.array, mg = this.mouth.geometry.attributes.position.array;
    for (let i = 0; i <= MOUTH_SEG; i++) { tg[i * 6 + 1] = tg[i * 6 + 4]; tg[i * 6 + 4] = mg[i * 6 + 4]; }
    this.tongue.geometry.attributes.position.needsUpdate = true;
    set(this.teeth.geometry, -0.0004, (u: number, yTop: number) => yTop - Math.min(open * 0.03, 0.005) * depth(u) * (open > 0.2 ? 1 : 0));
  }

  /** Between the eyes: where others look and the camera aims. */
  headWorld(out = new THREE.Vector3()) { return this.eyes[0].socket.parent!.localToWorld(out.set(0, 0.7, 0.2)); }

  /** Just over the antenna light, for the name tag and bubbles. */
  topWorld(out = new THREE.Vector3()) { return this.bulb.getWorldPosition(out).add(new THREE.Vector3(0, 0.12, 0)); }
}
