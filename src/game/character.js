// A coworker: procedural body + an expressive face driven by emotion targets,
// gaze, blinks and lip sync.

import * as THREE from 'three';
import { EMOTIONS } from './emotions.js';
import { clamp, damp, lerp, rng } from './util.js';

const SKIN = [0xf6d7c3, 0xeec1a2, 0xe0a980, 0xc98e66, 0xa86d4a, 0x8a5536, 0x6b3f28, 0x4e2d1c];
const HAIR = [0x1c1410, 0x2c1e16, 0x4a3020, 0x6b4428, 0x8f6236, 0xb98b4e, 0xd9b77a, 0x9a9590, 0xd8d4cc, 0x7a2a1a, 0x3a2a4a];
const SHIRT = [0x4f7cac, 0x7aa37a, 0xd98c5f, 0xe2c26b, 0x8e6bb0, 0xc75b6e, 0x5aa6a6, 0xe9e4da, 0x3b4a5e, 0xb35c44, 0x9fb8d8, 0x6e8a52];
const PANTS = [0x2a2f3a, 0x3d3a36, 0x5a4a3a, 0x2c3e55, 0x6a6258, 0x1f2226];
const IRIS = [0x4a2e1a, 0x6b4a2a, 0x3a6a8a, 0x4a7a4a, 0x2a2018, 0x7a8a9a];
const HAIRSTYLES = ['short', 'long', 'bun', 'curly', 'buzz', 'bald', 'bob', 'ponytail', 'swoop'];

export function randomLook(seed) {
  const r = rng(seed);
  const style = r.pick(HAIRSTYLES);
  return {
    seed,
    skin: r.pick(SKIN),
    hair: r() < 0.12 ? r.pick([0x9a9590, 0xd8d4cc]) : r.pick(HAIR),
    style,
    shirt: r.pick(SHIRT),
    pants: r.pick(PANTS),
    iris: r.pick(IRIS),
    glasses: r() < 0.35,
    beard: style !== 'long' && style !== 'bun' && style !== 'ponytail' && r() < 0.25 ? r.pick(['full', 'stubble', 'mustache']) : null,
    height: r.range(0.94, 1.06),
    build: r.range(0.92, 1.12),
    top: r.pick(['shirt', 'shirt', 'sweater', 'blazer', 'cardigan']),
    lanyard: r() < 0.55,
    tie: r() < 0.15,
  };
}

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });

function shade(hex, l) { return new THREE.Color(hex).offsetHSL(0, 0, l); }

// mouth: a closed-ish strip whose upper/lower edges bend with smile/open
const MOUTH_SEG = 14;

export class Character {
  constructor({ name, look, cup = 'paper', voicePitch = 1 }) {
    this.name = name;
    this.look = look;
    this.voicePitch = voicePitch;
    this.root = new THREE.Group();
    this.root.name = 'agent';
    this.root.userData.character = this;
    this.cupKind = cup;
    this.t = Math.random() * 100;

    // live state
    this.emotion = 'neutral';
    this.intensity = 0;
    this.mood = { emotion: 'neutral', intensity: 0 }; // baseline it relaxes to
    this.reactionUntil = 0;
    this.face = { browIn: 0, browOut: 0, browAsym: 0, lidUp: 0, lidLow: 0, smile: 0.05, open: 0, width: 0, mouthAsym: 0, tilt: 0, nod: 0, lean: 0, blush: 0, sweat: 0 };
    this.talk = 0; this.talkTarget = 0;
    this.speaking = false;
    this.thinking = false;
    this.lookTarget = new THREE.Vector3(0, 1.6, 2);
    this.lookSmooth = new THREE.Vector3(0, 1.6, 2);
    this.saccade = new THREE.Vector2();
    this.nextSaccade = 0;
    this.blinkT = 0; this.nextBlink = 1 + Math.random() * 3;
    this.pose = 'cup'; this.poseBlend = {};
    this.sipT = -1; this.nextSip = 8 + Math.random() * 20;
    this.gestureSeed = Math.random() * 10;
    this.build();
  }

  build() {
    const L = this.look;
    const h = L.height, b = L.build;
    const skin = std(L.skin, { roughness: 0.55 });
    const skinDark = std(shade(L.skin, -0.06), { roughness: 0.6 });
    this.skinMat = skin;
    const hairMat = std(L.hair, { roughness: 0.65 });
    const shirt = std(L.shirt, { roughness: 0.85 });
    const pants = std(L.pants, { roughness: 0.85 });
    const shoe = std(0x1e1a18, { roughness: 0.5 });

    const body = new THREE.Group();
    body.scale.set(b, h, b);
    this.root.add(body);
    this.body = body;

    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.72, 4, 12), pants);
      leg.position.set(s * 0.095, 0.44, 0); leg.castShadow = true;
      const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.12, 4, 10), shoe);
      foot.rotation.x = Math.PI / 2; foot.position.set(s * 0.095, 0.05, 0.04); foot.castShadow = true;
      body.add(leg, foot);
    }

    const hips = new THREE.Group();
    hips.position.y = 0.86;
    body.add(hips);
    this.hips = hips;

    const torso = new THREE.Group();
    hips.add(torso);
    this.torso = torso;
    const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.36, 6, 18), shirt);
    chest.scale.set(1, 1, 0.68); chest.position.y = 0.27; chest.castShadow = true;
    torso.add(chest);
    this.chest = chest;
    if (L.top === 'blazer' || L.top === 'cardigan') {
      const jacket = new THREE.Mesh(new THREE.CapsuleGeometry(0.176, 0.34, 6, 18, ), std(L.top === 'blazer' ? shade(L.pants, 0.05) : shade(L.shirt, -0.18), { roughness: 0.9 }));
      jacket.scale.set(1, 1, 0.7); jacket.position.y = 0.27; jacket.castShadow = true;
      // open front: a shirt panel in front
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.36), std(L.top === 'blazer' ? 0xf2f0ea : L.shirt));
      panel.position.set(0, 0.32, 0.125);
      torso.add(jacket, panel);
    }
    if (L.top === 'sweater') {
      const hem = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 6, 24), std(shade(L.shirt, -0.06), { roughness: 0.95 }));
      hem.rotation.x = Math.PI / 2; hem.scale.set(1.08, 0.72, 1); hem.position.y = 0.08;
      torso.add(hem);
    }
    if (L.tie) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.26, 0.01), std(0x8a2a2a, { roughness: 0.5 }));
      tie.position.set(0, 0.36, 0.123); tie.rotation.x = -0.12;
      torso.add(tie);
    }
    if (L.lanyard) {
      const cord = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.004, 4, 24, Math.PI), std(0x2a5aa8));
      cord.rotation.z = Math.PI; cord.position.set(0, 0.5, 0.11); cord.rotation.x = -0.35;
      const badge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.004), std(0xf6f6f2, { roughness: 0.4 }));
      badge.position.set(0, 0.36, 0.13);
      torso.add(cord, badge);
    }

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.12, 12), skin);
    neck.position.y = 0.6;
    torso.add(neck);

    // arms
    this.arms = {};
    for (const s of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(s * 0.215, 0.5, 0);
      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.24, 4, 10), L.top === 'blazer' || L.top === 'cardigan' ? torso.children[1].material : shirt);
      upper.position.y = -0.14; upper.castShadow = true;
      const elbow = new THREE.Group();
      elbow.position.y = -0.28;
      const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.2, 4, 10), upper.material);
      fore.position.y = -0.12; fore.castShadow = true;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), skin);
      hand.scale.set(0.85, 1.1, 0.7); hand.position.y = -0.26;
      elbow.add(fore, hand);
      shoulder.add(upper, elbow);
      torso.add(shoulder);
      this.arms[s] = { shoulder, elbow, hand, x: 0, z: 0, bend: 0, twist: 0 };
    }
    // the cup lives in the right hand (s = -1 is the character's right when facing +z)
    const cupG = new THREE.Group();
    if (this.cupKind === 'mug') {
      const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.038, 0.09, 18), std(0xf0e8d8, { roughness: 0.35 }));
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 12, Math.PI), mug.material);
      handle.position.x = 0.04; handle.rotation.z = -Math.PI / 2;
      const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.036, 16), std(0x3a2214, { roughness: 0.2 }));
      coffee.rotation.x = -Math.PI / 2; coffee.position.y = 0.04;
      cupG.add(mug, handle, coffee);
    } else {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.027, 0.09, 16, 1, true), std(this.cupKind === 'latte' ? 0xf4ede0 : 0xffffff, { roughness: 0.75, side: THREE.DoubleSide }));
      const water = new THREE.Mesh(new THREE.CircleGeometry(0.034, 16), std(this.cupKind === 'latte' ? 0xc89a6a : 0xbfe2ff, { roughness: 0.1 }));
      water.rotation.x = -Math.PI / 2; water.position.y = 0.03;
      cupG.add(cup, water);
      if (this.cupKind === 'latte') {
        const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.031, 0.035, 16, 1, true), std(0xa87a4a, { roughness: 0.9 }));
        cupG.add(sleeve);
      }
    }
    cupG.position.set(0, -0.3, 0.035);
    cupG.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.arms[-1].elbow.add(cupG);
    this.cup = cupG;

    // head
    const headPivot = new THREE.Group();
    headPivot.position.y = 0.68;
    torso.add(headPivot);
    this.headPivot = headPivot;
    const head = new THREE.Group();
    head.position.y = 0.1;
    headPivot.add(head);
    this.head = head;

    const skullScale = new THREE.Vector3(0.96, 1.1, 1.0);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 24), skin);
    skull.scale.copy(skullScale); skull.castShadow = true;
    head.add(skull);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16), skin);
    jaw.scale.set(1, 0.8, 1.02); jaw.position.set(0, -0.04, 0.008);
    head.add(jaw);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), skinDark);
      ear.scale.set(0.45, 1, 0.75); ear.position.set(s * 0.096, 0, -0.005);
      head.add(ear);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.016, 14, 10), skinDark);
    nose.scale.set(0.9, 1.2, 1); nose.position.set(0, -0.012, 0.1);
    head.add(nose);

    const hairG = new THREE.Group();
    hairG.scale.copy(skullScale);
    head.add(hairG);
    this.buildHair(hairG, hairMat, L.style);
    if (L.beard) this.buildBeard(head, hairMat, L.beard);

    // eyes
    this.eyes = [];
    const white = std(0xfbf8f4, { roughness: 0.25 });
    const irisMat = std(L.iris, { roughness: 0.3 });
    const pupilMat = std(0x070707, { roughness: 0.15 });
    const lidMat = std(shade(L.skin, -0.02), { roughness: 0.6, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const socket = new THREE.Group();
      socket.position.set(s * 0.037, 0.016, 0.079);
      const eye = new THREE.Group();
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.0175, 18, 14), white);
      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.0088, 18), irisMat);
      iris.position.z = 0.0172;
      const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.0043, 14), pupilMat);
      pupil.position.z = 0.0175;
      eye.add(sclera, iris, pupil);
      const glint = new THREE.Mesh(new THREE.CircleGeometry(0.0018, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      glint.position.set(0.004, 0.004, 0.0185);
      const upper = new THREE.Mesh(new THREE.SphereGeometry(0.0188, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
      const lower = new THREE.Mesh(new THREE.SphereGeometry(0.0186, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
      lower.rotation.x = Math.PI; // pointing -y
      const lowerPivot = new THREE.Group(); lowerPivot.add(lower);
      socket.add(eye, glint, upper, lowerPivot);
      head.add(socket);
      // brow
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.005, 0.026, 3, 6), std(shade(L.hair, L.style === 'bald' ? 0.05 : 0), { roughness: 0.8 }));
      brow.rotation.z = Math.PI / 2;
      const browPivot = new THREE.Group();
      browPivot.position.set(s * 0.038, 0.046, 0.087);
      browPivot.add(brow);
      head.add(browPivot);
      this.eyes.push({ s, eye, upper, lowerPivot, browPivot, glint });
    }

    if (L.glasses) {
      const frame = std(0x1a1a1a, { roughness: 0.3, metalness: 0.3 });
      const lensMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0, clearcoat: 1 });
      for (const s of [-1, 1]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0026, 6, 24), frame);
        ring.position.set(s * 0.038, 0.014, 0.103);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.021, 20), lensMat);
        lens.position.copy(ring.position);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.003, 0.1), frame);
        arm.position.set(s * 0.06, 0.016, 0.055); arm.rotation.y = s * 0.12;
        head.add(ring, lens, arm);
      }
      const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.03, 6), frame);
      bridge.rotation.z = Math.PI / 2; bridge.position.set(0, 0.02, 0.106);
      head.add(bridge);
    }

    // mouth
    const mgeo = new THREE.BufferGeometry();
    mgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((MOUTH_SEG + 1) * 2 * 3), 3));
    const idx = [];
    for (let i = 0; i < MOUTH_SEG; i++) {
      const a = i * 2, b2 = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b2, c, b2, d, c);
    }
    mgeo.setIndex(idx);
    this.mouth = new THREE.Mesh(mgeo, new THREE.MeshBasicMaterial({ color: 0x3d1418, side: THREE.DoubleSide }));
    this.mouth.position.set(0, -0.05, 0.0952);
    this.mouth.frustumCulled = false;
    head.add(this.mouth);
    const tgeo = mgeo.clone();
    tgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((MOUTH_SEG + 1) * 2 * 3), 3));
    this.teeth = new THREE.Mesh(tgeo, new THREE.MeshBasicMaterial({ color: 0xf4f0e8, side: THREE.DoubleSide }));
    this.teeth.position.copy(this.mouth.position); this.teeth.position.z += 0.0008;
    this.teeth.frustumCulled = false;
    head.add(this.teeth);
    // lips: a slightly darker skin line framing the mouth
    const lgeo = mgeo.clone();
    lgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((MOUTH_SEG + 1) * 2 * 3), 3));
    this.lips = new THREE.Mesh(lgeo, new THREE.MeshStandardMaterial({ color: shade(L.skin, -0.12).lerp(new THREE.Color(0xb05a5a), 0.25), roughness: 0.5, side: THREE.DoubleSide }));
    this.lips.position.copy(this.mouth.position); this.lips.position.z -= 0.0006;
    this.lips.frustumCulled = false;
    head.add(this.lips);

    // blush + sweat
    this.blush = [];
    for (const s of [-1, 1]) {
      const bl = new THREE.Mesh(new THREE.CircleGeometry(0.017, 18), new THREE.MeshBasicMaterial({ color: 0xff7a8a, transparent: true, opacity: 0, depthWrite: false }));
      bl.position.set(s * 0.056, -0.022, 0.0805); bl.rotation.y = s * 0.55;
      head.add(bl); this.blush.push(bl);
    }
    this.sweat = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 8), new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0, roughness: 0, clearcoat: 1 }));
    this.sweat.scale.set(1, 1.5, 0.7);
    this.sweat.position.set(0.075, 0.055, 0.046);
    head.add(this.sweat);

    this.root.traverse((o) => { if (o.isMesh && o !== this.mouth) o.receiveShadow = false; });
  }

  buildHair(g, mat, style) {
    const cap = (r, thetaLen, rotX = -0.35, phiStart = 0, phiLen = Math.PI * 2) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 18, phiStart, phiLen, 0, thetaLen), mat);
      m.rotation.x = rotX; m.castShadow = true; g.add(m); return m;
    };
    if (style === 'bald') {
      // a horseshoe fringe around the back, ear to ear
      const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.103, 28, 10, Math.PI * 0.92, Math.PI * 1.16, 1.25, 0.55), mat);
      fringe.castShadow = true; g.add(fringe);
      return;
    }
    if (style === 'buzz') { cap(0.1018, 1.25, -0.45); return; }
    if (style === 'curly') {
      const r = rng(this.look.seed + 5);
      cap(0.104, 1.2, -0.4);
      for (let i = 0; i < 46; i++) {
        const th = r.range(0, 1.35), ph = r.range(0, Math.PI * 2);
        const v = new THREE.Vector3(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
        v.applyAxisAngle(new THREE.Vector3(1, 0, 0), -0.4);
        const ball = new THREE.Mesh(new THREE.SphereGeometry(r.range(0.022, 0.032), 10, 8), mat);
        ball.position.copy(v.multiplyScalar(0.105)); ball.castShadow = true;
        g.add(ball);
      }
      return;
    }
    cap(0.107, 1.3, -0.4);
    if (style === 'short') { cap(0.105, 1.55, -0.85, Math.PI, Math.PI); return; }
    if (style === 'swoop') {
      const sw = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 10), mat);
      sw.scale.set(1.4, 0.5, 0.9); sw.position.set(0.02, 0.085, 0.055); sw.rotation.z = -0.3; g.add(sw);
      cap(0.105, 1.55, -0.85, Math.PI, Math.PI);
      return;
    }
    if (style === 'bob' || style === 'long') {
      const back = new THREE.Mesh(new THREE.SphereGeometry(0.112, 28, 18, Math.PI * 0.95, Math.PI * 1.1, 0.2, style === 'long' ? 2.3 : 1.9), mat);
      back.scale.set(1.02, style === 'long' ? 1.25 : 1.0, 1.0); back.position.y = style === 'long' ? -0.03 : -0.01;
      back.castShadow = true; g.add(back);
      for (const s of [-1, 1]) {
        const side = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, style === 'long' ? 0.12 : 0.06, 4, 8), mat);
        side.position.set(s * 0.092, style === 'long' ? -0.06 : -0.03, 0.02); side.castShadow = true;
        g.add(side);
      }
      return;
    }
    if (style === 'bun') {
      cap(0.105, 1.6, -0.9, Math.PI, Math.PI);
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 12), mat);
      bun.position.set(0, 0.085, -0.075); bun.castShadow = true; g.add(bun);
      return;
    }
    if (style === 'ponytail') {
      cap(0.105, 1.6, -0.9, Math.PI, Math.PI);
      const tie = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), mat);
      tie.position.set(0, 0.02, -0.105); g.add(tie);
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.13, 4, 10), mat);
      tail.position.set(0, -0.06, -0.12); tail.rotation.x = 0.25; tail.castShadow = true; g.add(tail);
      this.ponytail = tail;
    }
  }

  buildBeard(head, mat, kind) {
    if (kind === 'mustache') {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.035, 3, 8), mat);
      m.rotation.z = Math.PI / 2; m.position.set(0, -0.034, 0.099);
      head.add(m); return;
    }
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.089, 24, 16, Math.PI * 0.05, Math.PI * 0.9, Math.PI * 0.5, Math.PI * 0.4), kind === 'stubble'
      ? new THREE.MeshStandardMaterial({ color: mat.color, transparent: true, opacity: 0.45, roughness: 1 })
      : mat);
    beard.position.set(0, -0.035, 0.006); beard.scale.set(1.02, 0.95, 1.04);
    head.add(beard);
    if (kind === 'full') {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.04, 3, 8), mat);
      m.rotation.z = Math.PI / 2; m.position.set(0, -0.034, 0.099);
      head.add(m);
    }
  }

  setTemperament(t) { this.temperament = t; }

  // Speaker's own feeling: sticks as the mood for a while.
  feel(emotion, intensity = 0.6) {
    this.emotion = emotion;
    this.intensity = clamp(intensity, 0, 1);
    this.mood = { emotion, intensity: this.intensity * 0.55 };
    this.reactionUntil = this.t + 6;
  }

  // A brief reaction (listener), decays back to mood.
  react(emotion, intensity = 0.5, secs = 3.5) {
    this.emotion = emotion;
    this.intensity = clamp(intensity, 0, 1);
    this.reactionUntil = this.t + secs;
    if (Math.random() < 0.5) this.nodPulse = 1;
  }

  setLook(v) { this.lookTarget.copy(v); }

  // mouth shape from the character being spoken
  mouthFor(ch) {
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

  setTalkChar(ch) { this.talkTarget = this.mouthFor(ch); }

  update(dt, world) {
    this.t += dt;
    const t = this.t;

    // which emotion is driving the face right now
    let emo = this.emotion, inten = this.intensity;
    if (t > this.reactionUntil) {
      this.emotion = emo = this.mood.emotion; this.intensity = inten = this.mood.intensity;
      this.mood.intensity = Math.max(0, this.mood.intensity - dt * 0.01);
    }
    if (this.thinking) { emo = 'thoughtful'; inten = Math.max(inten, 0.7); }
    const target = EMOTIONS[emo] || {};
    const f = this.face;
    const keys = ['browIn', 'browOut', 'browAsym', 'lidUp', 'lidLow', 'smile', 'open', 'width', 'mouthAsym', 'tilt', 'nod', 'lean', 'blush', 'sweat'];
    for (const k of keys) {
      const base = k === 'smile' ? 0.05 : 0;
      f[k] = damp(f[k], base + (target[k] || 0) * inten, 6, dt);
    }

    // pose
    let pose = target.pose && inten > 0.35 ? target.pose : 'cup';
    if (this.speaking && pose === 'cup') pose = 'talk';
    if (this.thinking) pose = 'chin';
    if (this.sipT >= 0) pose = 'sip';
    this.updateArms(dt, pose);

    // sips when idle
    this.nextSip -= dt;
    if (this.nextSip <= 0 && !this.speaking && !this.thinking && this.sipT < 0) { this.sipT = 0; this.nextSip = 15 + Math.random() * 30; }
    if (this.sipT >= 0) { this.sipT += dt; if (this.sipT > 2.2) this.sipT = -1; }

    // body idle: breathe, sway, lean
    const breathe = Math.sin(t * 1.6) * 0.5 + 0.5;
    this.chest.scale.set(1 + breathe * 0.012, 1 + breathe * 0.008, 0.68 + breathe * 0.012);
    this.hips.rotation.z = Math.sin(t * 0.37 + this.gestureSeed) * 0.02;
    this.hips.position.x = Math.sin(t * 0.37 + this.gestureSeed) * 0.012;
    this.torso.rotation.x = damp(this.torso.rotation.x, f.lean * 0.2 + (this.speaking ? 0.04 : 0), 4, dt);

    // gaze: head takes part of the turn, eyes the rest
    this.nextSaccade -= dt;
    if (this.nextSaccade <= 0) {
      this.saccade.set((Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.05);
      this.nextSaccade = 0.4 + Math.random() * 1.8;
    }
    let aim = this.lookTarget.clone();
    const gaze = this.thinking ? 'up' : target.gaze && inten > 0.4 ? target.gaze : null;
    this.lookSmooth.lerp(aim, 1 - Math.exp(-dt * 5));
    const headWorld = this.headPivot.getWorldPosition(new THREE.Vector3());
    const local = this.root.worldToLocal(this.lookSmooth.clone()).sub(this.root.worldToLocal(headWorld.clone()));
    let yaw = Math.atan2(local.x, local.z);
    let pitch = -Math.atan2(local.y, Math.hypot(local.x, local.z));
    if (gaze === 'up') { pitch -= 0.35; yaw += 0.35; }
    if (gaze === 'down') { pitch += 0.35; yaw *= 0.5; }
    if (gaze === 'away') { yaw += 0.6; }
    yaw = clamp(yaw, -1.2, 1.2); pitch = clamp(pitch, -0.6, 0.6);
    this.nodPulse = Math.max(0, (this.nodPulse || 0) - dt * 2.2);
    const talkNod = this.speaking ? Math.sin(t * 5.3) * 0.03 * (0.5 + this.talk) : 0;
    const nod = Math.sin((1 - this.nodPulse) * Math.PI * 2) * this.nodPulse * 0.12;
    const sipTilt = this.sipT >= 0 ? Math.sin(clamp(this.sipT / 2.2, 0, 1) * Math.PI) * -0.25 : 0;
    this.headPivot.rotation.y = damp(this.headPivot.rotation.y, yaw * 0.65 + Math.sin(t * 0.5) * 0.03, 6, dt);
    this.headPivot.rotation.x = damp(this.headPivot.rotation.x, pitch * 0.6 + f.nod * 0.5 + talkNod + nod + sipTilt + Math.sin(t * 0.7) * 0.02, 6, dt);
    this.headPivot.rotation.z = damp(this.headPivot.rotation.z, -f.tilt * 0.35 + Math.sin(t * 0.43) * 0.02, 5, dt);
    const eyeYaw = clamp(yaw - this.headPivot.rotation.y, -0.45, 0.45) + this.saccade.x;
    const eyePitch = clamp(pitch - this.headPivot.rotation.x * 0.8, -0.35, 0.35) + this.saccade.y;

    // blinks
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) { this.blinkT = 0.14; this.nextBlink = 1.8 + Math.random() * 4 + (Math.random() < 0.15 ? -1.5 : 0); }
    this.blinkT = Math.max(0, this.blinkT - dt);
    const blink = this.blinkT > 0 ? Math.sin((this.blinkT / 0.14) * Math.PI) : 0;

    for (const e of this.eyes) {
      e.eye.rotation.y = eyeYaw; e.eye.rotation.x = eyePitch;
      // upper lid: 0.25 rad = relaxed open; π/2 = shut
      const lidOpen = 0.32 + clamp(f.lidUp, -0.6, 1) * 0.75 + Math.max(0, eyePitch) * 0.6;
      e.upper.rotation.x = lerp(clamp(lidOpen, 0.0, 1.65), 1.68, blink);
      e.lowerPivot.rotation.x = 1.25 - clamp(f.lidLow, 0, 1) * 0.6 - blink * 0.25;
      const asym = f.browAsym * (e.s > 0 ? 1 : -1);
      const inner = f.browIn + asym * 0.6, outer = f.browOut + asym * 0.6;
      e.browPivot.position.y = 0.046 + (inner + outer) * 0.5 * 0.009;
      e.browPivot.rotation.z = e.s * (outer - inner) * 0.28;
    }

    // mouth
    this.talk = damp(this.talk, this.speaking ? this.talkTarget : 0, 28, dt);
    if (!this.speaking) this.talkTarget = 0;
    const open = clamp(Math.max(f.open, this.talk * 0.85 + f.open * 0.3), 0, 1);
    const smile = clamp(f.smile * (this.speaking ? 0.6 : 1), -1, 1);
    const width = 0.024 + clamp(f.width, -0.3, 0.3) * 0.02 + Math.max(0, smile) * 0.004 - open * 0.002;
    this.updateMouth(smile, open, width, f.mouthAsym);

    // overlays
    const blushRed = target.blushColor === 'red';
    for (const bl of this.blush) {
      bl.material.opacity = clamp(f.blush, 0, 1) * 0.55;
      bl.material.color.setHex(blushRed ? 0xff4a4a : 0xff7a8a);
    }
    this.sweat.material.opacity = clamp(f.sweat, 0, 1) * 0.9;
    this.sweat.position.y = 0.055 - ((t * 0.02) % 0.03) * (f.sweat > 0.2 ? 1 : 0);
    if (this.ponytail) this.ponytail.rotation.z = Math.sin(t * 1.3) * 0.05 - this.headPivot.rotation.z;
  }

  updateArms(dt, pose) {
    const t = this.t;
    const R = this.arms[-1], Lf = this.arms[1];
    // [shoulderX, shoulderZ(outward), elbowBend, twist] for right(cup) and left
    let r = [-0.35, 0.08, -1.25, 0], l = [0, 0.1, -0.15, 0];
    const g = Math.sin(t * 2.6 + this.gestureSeed), g2 = Math.sin(t * 1.7 + this.gestureSeed * 2);
    if (pose === 'talk' || pose === 'gesture') {
      const amp = pose === 'gesture' ? 1.4 : 1;
      l = [-0.55 - g * 0.18 * amp, 0.25 + g2 * 0.12 * amp, -1.0 - g2 * 0.25 * amp, 0.3];
    }
    if (pose === 'chin') l = [-0.75, 0.05, -2.35, 0.2];
    if (pose === 'crossed') { l = [-0.5, -0.35, -1.75, 0]; r = [-0.5, -0.25, -1.6, 0]; }
    if (pose === 'shrug') { l = [-0.4, 0.45, -1.3, 0]; r = [-0.45, 0.35, -1.25, 0]; }
    if (pose === 'fidget') l = [-0.3, -0.1, -1.4 + g * 0.1, 0];
    if (pose === 'sip') { const p = Math.sin(clamp(this.sipT / 2.2, 0, 1) * Math.PI); r = [lerp(-0.35, -0.9, p), lerp(0.08, -0.25, p), lerp(-1.25, -2.25, p), 0]; }
    const shrugUp = pose === 'shrug' ? 0.03 : 0;
    for (const [arm, v, s] of [[R, r, -1], [Lf, l, 1]]) {
      arm.x = damp(arm.x, v[0], 6, dt); arm.z = damp(arm.z, v[1], 6, dt); arm.bend = damp(arm.bend, v[2], 6, dt);
      arm.shoulder.rotation.set(arm.x, 0, s * arm.z);
      arm.shoulder.position.y = damp(arm.shoulder.position.y, 0.5 + shrugUp, 6, dt);
      arm.elbow.rotation.x = arm.bend;
    }
    this.cup.rotation.x = -R.bend - R.x - (pose === 'sip' ? 0.3 : 0);
  }

  updateMouth(smile, open, width, asym) {
    const set = (geo, topOff, botFn) => {
      const p = geo.attributes.position.array;
      for (let i = 0; i <= MOUTH_SEG; i++) {
        const u = (i / MOUTH_SEG) * 2 - 1; // -1..1
        const x = u * width;
        const corner = u * u;
        const side = u * asym * 0.006;
        const yTop = smile * 0.011 * corner + side + topOff + open * 0.002 * (1 - corner);
        const yBot = botFn(u, yTop);
        const z = -corner * 0.0045;
        p[i * 6] = x; p[i * 6 + 1] = yTop; p[i * 6 + 2] = z;
        p[i * 6 + 3] = x; p[i * 6 + 4] = yBot; p[i * 6 + 5] = z;
      }
      geo.attributes.position.needsUpdate = true;
    };
    const depth = (u) => Math.pow(Math.max(0, 1 - u * u), 0.75);
    set(this.mouth.geometry, 0, (u, yTop) => yTop - 0.0018 - open * 0.03 * depth(u) - Math.max(0, smile) * open * 0.006 * depth(u));
    set(this.teeth.geometry, -0.0004, (u, yTop) => yTop - Math.min(open * 0.03, 0.0065) * depth(u) * (open > 0.12 ? 1 : 0));
    set(this.lips.geometry, 0.0028, (u, yTop) => yTop - 0.0072 - open * 0.03 * depth(u) - Math.max(0, smile) * open * 0.006 * depth(u));
  }

  headWorld(out = new THREE.Vector3()) { return this.head.getWorldPosition(out); }
}
