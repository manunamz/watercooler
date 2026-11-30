// The water cooler: cabinet, jug, water, bubbles, the newspaper on top, and
// the occasional visitor in the water.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { canvasTexture, clamp, lerp, rng, smoothstep, wrapText } from './util.js';
import { toToon } from './toon.js';
import type { Audio } from '../audio.js';
import type { Article, SkinId } from '../shared/types.js';

// toon-shaded everywhere except the glass, water and bubbles
const std = (o: THREE.MeshStandardMaterialParameters) => toToon(new THREE.MeshStandardMaterial(o));

const BASE_H = 0.95;
const JUG_TOP = 1.475;
const WATER_LEVEL = 1.34;
const JUG_R = 0.135;

// Jug radius as a function of height (it sits upside-down, neck in the collar).
function jugRadius(y: number) {
  if (y < 0.99) return 0.032;
  if (y < 1.09) return lerp(0.032, JUG_R, smoothstep(0.99, 1.09, y));
  if (y < 1.40) {
    const ridge = Math.exp(-((y - 1.19) ** 2) / 0.00012) + Math.exp(-((y - 1.31) ** 2) / 0.00012);
    return JUG_R + ridge * 0.004;
  }
  const t = (y - 1.40) / (JUG_TOP - 1.40);
  return JUG_R * Math.sqrt(Math.max(0, 1 - t * t * 0.62)) * (1 - t * 0.12);
}

function latheProfile(scale = 1, maxY = JUG_TOP, closeTop = true) {
  const pts = [new THREE.Vector2(0, 0.95)];
  for (let y = 0.95; y <= maxY + 1e-6; y += 0.006) pts.push(new THREE.Vector2(jugRadius(y) * scale, y));
  if (closeTop) pts.push(new THREE.Vector2(0, maxY));
  return pts;
}

/** What can turn up in the jug, and how each is drawn. */
export interface SurpriseSpec {
  label: string;
  body: number;
  fin?: number;
  belly?: number;
  beak?: number;
  spots?: number;
  stripes?: boolean;
  puffer?: boolean;
  duck?: boolean;
  sealion?: boolean;
  whiskers?: boolean;
  sleepy?: boolean;
  flame?: boolean;
}

export const SURPRISES = {
  goldfish: { label: 'a goldfish', body: 0xff8a1f, fin: 0xffb35c, belly: 0xffd29a },
  clownfish: { label: 'a clownfish', body: 0xff6a12, fin: 0xff6a12, belly: 0xff8c3a, stripes: true },
  pufferfish: { label: 'a pufferfish', body: 0xe8d08a, fin: 0xd8b860, belly: 0xfff4d0, puffer: true },
  duck: { label: 'a rubber duck', duck: true, body: 0xffd02a, beak: 0xff8a1a },
  sealion: { label: 'a very small sea lion', sealion: true, body: 0x6a5240, belly: 0x8a6e56 },
  catfish: { label: 'a sooty catfish', body: 0x2e2a28, fin: 0x3a3430, belly: 0x6a5e54, spots: 0xff8a2a, whiskers: true, sleepy: true },
  fireduck: { label: 'a rubber duck whose tail is on fire', duck: true, body: 0x3a3532, beak: 0xc8923a, flame: true },
} satisfies Record<string, SurpriseSpec>;

export type SurpriseKind = keyof typeof SURPRISES;

/** The lead story's photo, once it's loading, for the paper's front page. */
const leadImages = new WeakMap<Article, HTMLImageElement>();

function fishMesh(spec: SurpriseSpec) {
  const g = new THREE.Group();
  const mat = (c: THREE.ColorRepresentation | undefined, extra: THREE.MeshStandardMaterialParameters = {}) => std({ color: c, roughness: 0.45, ...extra });
  if (spec.duck) {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 14), mat(spec.body, { roughness: 0.3 }));
    body.scale.set(1.25, 0.85, 1);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.019, 16, 12), body.material);
    head.position.set(0.024, 0.028, 0);
    const beak = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 8), mat(spec.beak));
    beak.scale.set(1.5, 0.5, 1); beak.position.set(0.043, 0.025, 0);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.022, 10), body.material);
    tail.rotation.z = 1.0; tail.position.set(-0.034, 0.012, 0);
    g.add(body, head, beak, tail);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 8, 6), mat(0x111111));
      eye.position.set(0.034, 0.035, s * 0.012); g.add(eye);
    }
    if (spec.flame) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.03, 8), new THREE.MeshBasicMaterial({ color: 0xff7a18, transparent: true, opacity: 0.9 }));
      flame.position.set(-0.04, 0.034, 0); flame.name = 'flame'; g.add(flame);
    }
    g.userData.floats = true;
    return g;
  }
  if (spec.sealion) {
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.05, 6, 14), mat(spec.body, { roughness: 0.35 }));
    body.rotation.z = Math.PI / 2;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.016, 14, 10), body.material);
    head.position.set(0.04, 0.01, 0);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), mat(spec.belly));
    snout.position.set(0.054, 0.006, 0);
    g.add(body, head, snout);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.003, 8, 6), mat(0x111111));
      eye.position.set(0.05, 0.016, s * 0.008); g.add(eye);
      const flip = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), body.material);
      flip.scale.set(1, 0.25, 0.6); flip.position.set(0.01, -0.012, s * 0.016); g.add(flip);
    }
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), body.material);
    tail.scale.set(0.5, 0.2, 1.4); tail.position.set(-0.045, 0, 0); tail.name = 'tail'; g.add(tail);
    return g;
  }
  let bodyMap: THREE.CanvasTexture | null = null;
  if (spec.stripes || spec.spots) {
    bodyMap = canvasTexture(256, 128, (c, w, h) => {
      c.fillStyle = `#${new THREE.Color(spec.body).getHexString()}`; c.fillRect(0, 0, w, h);
      if (spec.stripes) {
        for (const x of [0.28, 0.52, 0.78]) {
          c.fillStyle = '#111'; c.fillRect(x * w - 12, 0, 24, h);
          c.fillStyle = '#fff'; c.fillRect(x * w - 8, 0, 16, h);
        }
      }
      if (spec.spots) {
        const r = rng(9);
        for (let i = 0; i < 40; i++) { c.fillStyle = `#${new THREE.Color(spec.spots).getHexString()}`; c.beginPath(); c.arc(r() * w, r() * h, 2 + r() * 3, 0, 7); c.fill(); }
      }
    });
  }
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.022, 24, 16), mat(spec.body, { map: bodyMap, roughness: 0.3 }));
  body.scale.set(1.6, 1, spec.puffer ? 1 : 0.62);
  body.name = 'body';
  g.add(body);
  const finMat = mat(spec.fin, { side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0); tailShape.quadraticCurveTo(-0.02, 0.022, -0.03, 0.024); tailShape.quadraticCurveTo(-0.022, 0, -0.03, -0.024); tailShape.quadraticCurveTo(-0.02, -0.022, 0, 0);
  const tail = new THREE.Mesh(new THREE.ShapeGeometry(tailShape), finMat);
  tail.position.x = -0.03; tail.name = 'tail';
  g.add(tail);
  const dorsal = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.015, 0), new THREE.Vector2(0.01, 0), new THREE.Vector2(-0.01, 0.014)])), finMat);
  dorsal.position.y = 0.019; g.add(dorsal);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 10, 8), mat(0xffffff, { roughness: 0.2 }));
    eye.position.set(0.024, 0.006, s * 0.011);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 8, 6), mat(0x0a0a0a, { roughness: 0.1 }));
    pupil.position.set(0.0275, 0.006, s * 0.0135);
    g.add(eye, pupil);
    if (spec.sleepy) {
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(spec.body));
      lid.position.copy(eye.position); lid.rotation.z = -0.5; g.add(lid);
    }
    if (spec.whiskers) {
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.0004, 0.03, 4), mat(0x2e2826));
      wh.position.set(0.04, -0.008, s * 0.012); wh.rotation.set(s * 0.6, 0, 1.0); g.add(wh);
    }
  }
  if (spec.puffer) {
    const spikes = new THREE.Group(); spikes.name = 'spikes';
    const sm = mat(0xc8a858);
    const r = rng(4);
    for (let i = 0; i < 46; i++) {
      const d = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.0025, 0.01, 4), sm);
      sp.position.copy(d).multiplyScalar(0.024);
      sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      spikes.add(sp);
    }
    spikes.scale.setScalar(0.6);
    g.add(spikes);
  }
  return g;
}

function paperTexture(articles: Article[], skin: SkinId) {
  return canvasTexture(1024, 720, (g, w, h) => {
    g.fillStyle = skin === 'fine' ? '#efdcb8' : '#f3eee2'; g.fillRect(0, 0, w, h);
    if (skin === 'fine') {
      const grad = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.7);
      grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(110,50,10,0.45)');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
    }
    g.fillStyle = '#1c1a17';
    g.textAlign = 'center';
    g.font = '700 78px "UnifrakturMaguntia", "Old English Text MT", Georgia, serif';
    g.fillText('The Watercooler Gazette', w / 2, 92);
    g.fillRect(40, 112, w - 80, 4); g.fillRect(40, 146, w - 80, 2);
    g.font = '600 22px Georgia, serif';
    const d = new Date();
    g.fillText(d.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).toUpperCase(), w / 2, 137);
    const lead = articles[0];
    g.textAlign = 'left';
    g.font = '800 52px "Playfair Display", Georgia, serif';
    let y = wrapText(g, lead ? lead.title : 'Fetching today’s news…', 48, 210, w - 96, 56, 3);
    const img = lead && leadImages.get(lead);
    const colTop = y + 8;
    if (img && img.complete && img.naturalWidth) {
      const iw = 540, ih = Math.min(320, iw * img.naturalHeight / img.naturalWidth);
      try { g.drawImage(img, 48, colTop, iw, ih); } catch { /* tainted, skip */ }
      g.font = '400 19px Georgia, serif';
      g.fillStyle = '#333';
      wrapText(g, lead.summary || '', 610, colTop + 20, w - 660, 24, 12);
    } else {
      g.font = '400 19px Georgia, serif'; g.fillStyle = '#333';
      wrapText(g, lead?.summary || '', 48, colTop + 20, w - 96, 24, 6);
    }
    g.fillStyle = '#1c1a17';
    g.font = '700 26px Georgia, serif';
    let x = 48;
    for (const a of articles.slice(1, 4)) {
      wrapText(g, a.title, x, h - 70, 290, 28, 2);
      x += 320;
    }
  });
}

interface Bubble {
  x: number;
  z: number;
  y: number;
  vy: number;
  r: number;
  ph: number;
  delay: number;
}

/** A visitor in the jug, for as long as its visit lasts. */
interface Surprise {
  kind: SurpriseKind;
  spec: SurpriseSpec;
  mesh: THREE.Group;
  t: number;
  dur: number;
  dir: number;
  puffed?: boolean;
}

export class Cooler {
  audio?: Audio;
  group: THREE.Group;
  skin: SkinId;
  bubbles: Bubble[];
  surprise: Surprise | null;
  onSurprise: ((kind: SurpriseKind, label: string) => void) | null;
  wobble: number;
  wobbleV: number;
  t: number;
  nextGlug: number;
  nextSurprise: number;
  water!: THREE.Mesh;
  waterPivot!: THREE.Group;
  slices?: THREE.Mesh[];
  bubbleMesh!: THREE.InstancedMesh;
  paperMat!: THREE.MeshStandardMaterial | THREE.MeshToonMaterial;
  paper!: THREE.Mesh;
  paperHover!: number;
  paperHoverTarget?: number;

  constructor({ skin = 'office', audio }: { skin?: SkinId; audio?: Audio }) {
    this.audio = audio;
    this.group = new THREE.Group();
    this.skin = skin;
    this.bubbles = [];
    this.surprise = null;
    this.onSurprise = null;
    this.wobble = 0;
    this.wobbleV = 0;
    this.t = 0;
    this.nextGlug = 6 + Math.random() * 10;
    this.nextSurprise = 50 + Math.random() * 50;
    this.build();
  }

  build() {
    const fancy = this.skin === 'sf';
    const fine = this.skin === 'fine';
    const cab = std({ color: fancy ? 0x2a2c30 : fine ? 0xd8cbb0 : 0xeeeeea, roughness: fancy ? 0.42 : 0.55, metalness: fancy ? 0.25 : 0.05 });
    const dark = std({ color: 0x1d1f22, roughness: 0.6 });
    const trim = std({ color: fancy ? 0xc8a060 : 0xb8bcc2, roughness: 0.3, metalness: fancy ? 0.9 : 0.6 });

    const body = new THREE.Mesh(new RoundedBoxGeometry(0.32, BASE_H, 0.32, 4, 0.025), cab);
    body.position.y = BASE_H / 2; body.castShadow = body.receiveShadow = true;
    body.name = 'cooler';
    this.group.add(body);

    const alcove = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.22, 0.04, 2, 0.012), dark);
    alcove.position.set(0, 0.72, 0.148);
    this.group.add(alcove);
    const tray = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.02, 0.07, 2, 0.006), trim);
    tray.position.set(0, 0.615, 0.17);
    this.group.add(tray);
    for (const [x, c] of [[-0.05, 0x2f7fe0], [0.05, 0xe03a2f]]) {
      const tap = new THREE.Mesh(new RoundedBoxGeometry(0.035, 0.045, 0.05, 2, 0.008), std({ color: c, roughness: 0.35 }));
      tap.position.set(x, 0.79, 0.18); tap.castShadow = true;
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.02, 10), trim);
      spout.position.set(x, 0.76, 0.19);
      this.group.add(tap, spout);
    }
    if (fine) {
      // scorched from the foot up, but holding
      const soot = new THREE.Mesh(new THREE.BoxGeometry(0.322, 0.22, 0.322), std({ color: 0x2a1a10, transparent: true, opacity: 0.55, roughness: 1 }));
      soot.position.y = 0.11; this.group.add(soot);
    }

    // brand plate
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.05), std({
      map: canvasTexture(256, 80, (g, w, h) => {
        g.fillStyle = fancy ? '#2a2c30' : '#e9e9e4'; g.fillRect(0, 0, w, h);
        g.fillStyle = fancy ? '#c8a060' : '#2f6fb8';
        g.font = `italic 700 ${fancy ? 34 : 38}px Georgia, serif`; g.textAlign = 'center';
        g.fillText(fancy ? 'Aqua Lux' : fine ? 'AquaFine' : 'AquaPure', w / 2, 52);
      }), roughness: 0.5,
    }));
    plate.position.set(0, 0.45, 0.161);
    this.group.add(plate);

    // cup dispenser on the side
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.3, 16, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, roughness: 0.1 }));
    tube.position.set(0.2, 0.62, 0.02);
    const cups = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.026, 0.26, 16), std({ color: fancy ? 0xf1e6d2 : 0xffffff, roughness: 0.7 }));
    cups.position.copy(tube.position).add(new THREE.Vector3(0, -0.015, 0));
    const holder = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.005, 6, 20), trim);
    holder.rotation.x = Math.PI / 2; holder.position.set(0.2, 0.47, 0.02);
    this.group.add(tube, cups, holder);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.03, 32), cab);
    collar.position.y = BASE_H + 0.012; collar.castShadow = true;
    this.group.add(collar);

    const jug = new THREE.Mesh(new THREE.LatheGeometry(latheProfile(1, JUG_TOP, false), 48), new THREE.MeshPhysicalMaterial({
      color: 0xdff0ff, transparent: true, opacity: 0.2, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05,
      envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide,
    }));
    jug.renderOrder = 2;
    jug.name = 'cooler';
    this.group.add(jug);

    this.water = new THREE.Mesh(new THREE.LatheGeometry(latheProfile(0.965, WATER_LEVEL, true), 48), toToon(new THREE.MeshStandardMaterial({
      // cartoon water: a flat candy blue you can see the fish through
      color: fine ? 0x9ab8a8 : 0x5bc0eb, transparent: true, opacity: 0.45, depthWrite: false,
    })));
    this.water.renderOrder = 1;
    this.water.name = 'cooler';
    this.waterPivot = new THREE.Group();
    this.waterPivot.position.y = 0.95;
    this.water.position.y = -0.95;
    this.waterPivot.add(this.water);
    this.group.add(this.waterPivot);

    if (fancy) {
      // cucumber and lemon slices, naturally
      const r = rng(11);
      for (let i = 0; i < 7; i++) {
        const lemon = i % 2 === 0;
        const s = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.004, 20), std({
          color: lemon ? 0xf8e070 : 0x9ccc6a, roughness: 0.6,
          map: canvasTexture(64, 64, (g, w) => {
            g.fillStyle = lemon ? '#f4d23c' : '#5c9a3a'; g.beginPath(); g.arc(w / 2, w / 2, w / 2, 0, 7); g.fill();
            g.fillStyle = lemon ? '#fff3b0' : '#d8f0b8'; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 5, 0, 7); g.fill();
            g.strokeStyle = lemon ? '#f4d23c' : '#9ccc6a'; g.lineWidth = 2;
            for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; g.beginPath(); g.moveTo(w / 2, w / 2); g.lineTo(w / 2 + Math.cos(a) * 26, w / 2 + Math.sin(a) * 26); g.stroke(); }
          }),
        }));
        s.position.set(r.range(-0.07, 0.07), r.range(1.03, 1.3), r.range(-0.07, 0.07));
        s.rotation.set(r() * 3, r() * 3, r() * 3);
        s.userData.drift = { base: s.position.clone(), ph: r() * 6, sp: r.range(0.3, 0.6) };
        this.group.add(s);
        (this.slices ||= []).push(s);
      }
    }

    // bubbles
    const bubbleGeo = new THREE.SphereGeometry(1, 10, 8);
    this.bubbleMesh = new THREE.InstancedMesh(bubbleGeo, new THREE.MeshPhysicalMaterial({
      color: 0xffffff, transparent: true, opacity: 0.55, roughness: 0, transmission: 0, clearcoat: 1, depthWrite: false, envMapIntensity: 2,
    }), 64);
    this.bubbleMesh.count = 0;
    this.bubbleMesh.renderOrder = 3;
    this.bubbleMesh.frustumCulled = false;
    this.group.add(this.bubbleMesh);

    // the newspaper, draped over the jug's dome
    const geo = new THREE.PlaneGeometry(0.27, 0.19, 30, 22);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const r = Math.hypot(x, z);
      let y = JUG_TOP;
      for (let yy = JUG_TOP; yy > 1.38; yy -= 0.002) if (jugRadius(yy) >= r) { y = yy; break; }
      if (r > JUG_R) y = 1.40 - (r - JUG_R) * 1.4;
      // folded along the middle, a little crease
      y += 0.004 + Math.abs(x) * 0.02 - Math.max(0, Math.abs(x) - 0.12) * 0.15;
      pos.setY(i, y);
    }
    geo.computeVertexNormals();
    this.paperMat = std({ map: paperTexture([], this.skin), roughness: 0.92, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0 });
    this.paper = new THREE.Mesh(geo, this.paperMat);
    this.paper.rotation.y = -0.18;
    this.paper.castShadow = true;
    this.paper.name = 'newspaper';
    this.group.add(this.paper);
    this.paperHover = 0;
  }

  setArticles(articles: Article[]) {
    const draw = () => {
      const old = this.paperMat.map;
      this.paperMat.map = paperTexture(articles, this.skin);
      this.paperMat.needsUpdate = true;
      old?.dispose();
    };
    const lead = articles[0];
    if (lead?.image) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = draw; img.onerror = draw;
      img.src = lead.imageProxy || lead.image;
      leadImages.set(lead, img);
    }
    draw();
    // fonts may arrive after the first paint
    document.fonts?.ready.then(draw);
  }

  glug(strength = 1) {
    const n = Math.round(6 + strength * 10);
    for (let i = 0; i < n; i++) {
      this.bubbles.push({
        x: (Math.random() - 0.5) * 0.02, z: (Math.random() - 0.5) * 0.02, y: 0.97 - Math.random() * 0.04,
        vy: 0.22 + Math.random() * 0.25, r: 0.004 + Math.random() * 0.011 * strength, ph: Math.random() * 6, delay: i * 0.05 + Math.random() * 0.08,
      });
    }
    this.wobbleV += 0.06 * strength;
    this.audio?.glug(strength);
  }

  triggerSurprise(kind?: SurpriseKind) {
    if (this.surprise) return;
    const pool: SurpriseKind[] = this.skin === 'fine' ? ['catfish', 'fireduck', 'goldfish', 'duck'] : this.skin === 'sf' ? ['sealion', 'goldfish', 'clownfish', 'pufferfish', 'duck'] : ['goldfish', 'clownfish', 'pufferfish', 'duck'];
    kind ||= pool[Math.floor(Math.random() * pool.length)];
    const spec: SurpriseSpec = SURPRISES[kind];
    const mesh = fishMesh(spec);
    mesh.scale.setScalar(0.001);
    this.group.add(mesh);
    this.surprise = { kind, spec, mesh, t: 0, dur: spec.duck ? 9 : 10, dir: Math.random() < 0.5 ? 1 : -1 };
    this.audio?.bloop();
    this.glug(0.6);
    this.onSurprise?.(kind, spec.label);
  }

  hover(on: boolean) { this.paperHoverTarget = on ? 1 : 0; }

  get paperWorld() { return this.paper.getWorldPosition(new THREE.Vector3()); }
  get surpriseWorld() { return this.surprise ? this.surprise.mesh.getWorldPosition(new THREE.Vector3()) : null; }

  update(dt: number, cameraPos?: THREE.Vector3) {
    this.t += dt;
    const t = this.t;

    this.nextGlug -= dt;
    if (this.nextGlug <= 0) { this.glug(0.4 + Math.random() * 0.8); this.nextGlug = 9 + Math.random() * 22; }
    this.nextSurprise -= dt;
    if (this.nextSurprise <= 0) { this.triggerSurprise(); this.nextSurprise = 70 + Math.random() * 110; }

    // water slosh: damped spring on tilt
    this.wobbleV += -this.wobble * 40 * dt - this.wobbleV * 2.5 * dt;
    this.wobble += this.wobbleV * dt * 10;
    this.waterPivot.rotation.x = this.wobble * Math.sin(t * 7.3);
    this.waterPivot.rotation.z = this.wobble * Math.cos(t * 6.1);

    // bubbles
    const m = new THREE.Matrix4();
    let n = 0;
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      if (b.delay > 0) { b.delay -= dt; continue; }
      b.y += b.vy * dt; b.vy += dt * 0.15;
      const wob = Math.sin(t * 9 + b.ph) * 0.004;
      const lim = jugRadius(b.y) * 0.85;
      const rr = Math.hypot(b.x, b.z);
      if (rr < lim) { b.x *= 1 + dt * 0.4; b.z *= 1 + dt * 0.4; }
      if (b.y > WATER_LEVEL - b.r) { this.bubbles.splice(i, 1); this.wobbleV += 0.002; continue; }
      if (n < 64) {
        m.makeScale(b.r, b.r * 0.9, b.r).setPosition(b.x + wob, b.y, b.z);
        this.bubbleMesh.setMatrixAt(n++, m);
      }
    }
    this.bubbleMesh.count = n;
    this.bubbleMesh.instanceMatrix.needsUpdate = true;

    if (this.slices) for (const s of this.slices) {
      const d = s.userData.drift;
      s.position.y = d.base.y + Math.sin(t * d.sp + d.ph) * 0.01;
      s.rotation.y += dt * 0.1;
    }

    // newspaper hover lift
    this.paperHover = lerp(this.paperHover, this.paperHoverTarget || 0, 1 - Math.exp(-dt * 10));
    this.paper.position.y = this.paperHover * 0.012;
    this.paperMat.emissiveIntensity = this.paperHover * 0.12;

    // surprise visitor
    const s = this.surprise;
    if (s) {
      s.t += dt;
      const p = s.t / s.dur;
      const appear = smoothstep(0, 0.08, p) * (1 - smoothstep(0.88, 1, p));
      const mesh = s.mesh;
      let scale = 0.001 + appear * 1.0;
      if (s.spec.duck) {
        const a = t * 0.6 * s.dir;
        mesh.position.set(Math.cos(a) * 0.05, lerp(1.0, WATER_LEVEL - 0.006, smoothstep(0, 0.15, p)) + Math.sin(t * 3) * 0.002, Math.sin(a) * 0.05);
        mesh.rotation.y = -a - s.dir * Math.PI / 2;
        mesh.rotation.z = Math.sin(t * 2.1) * 0.08;
        const flame = mesh.getObjectByName('flame');
        if (flame) { flame.scale.set(1 + Math.sin(t * 23) * 0.2, 1 + Math.sin(t * 17) * 0.3, 1); }
      } else {
        const lap = s.t * 1.1 * s.dir;
        const rad = 0.065 + Math.sin(s.t * 0.7) * 0.015;
        const y = 1.17 + Math.sin(s.t * 1.3) * 0.08;
        mesh.position.set(Math.cos(lap) * rad, y, Math.sin(lap) * rad);
        // near the middle of the visit, turn to face the camera for a beat
        const look = smoothstep(0.45, 0.52, p) * (1 - smoothstep(0.62, 0.7, p));
        const swimYaw = -lap - s.dir * Math.PI / 2;
        let faceYaw = swimYaw;
        if (cameraPos) {
          const local = this.group.worldToLocal(cameraPos.clone());
          faceYaw = Math.atan2(-(local.z - mesh.position.z), local.x - mesh.position.x);
        }
        mesh.rotation.y = lerp(swimYaw, faceYaw, look);
        const tail = mesh.getObjectByName('tail');
        if (tail) tail.rotation.y = Math.sin(t * (s.spec.sealion ? 6 : 14)) * 0.5;
        if (s.spec.puffer) {
          const puff = smoothstep(0.4, 0.5, p) * (1 - smoothstep(0.7, 0.8, p));
          scale *= 1 + puff * 0.7;
          mesh.getObjectByName('body')!.scale.set(lerp(1.6, 1.25, puff), lerp(1, 1.25, puff), lerp(1, 1.25, puff));
          mesh.getObjectByName('spikes')!.scale.setScalar(0.6 + puff * 0.7);
          if (puff > 0.5 && !s.puffed) { s.puffed = true; this.audio?.bloop(0.6); }
        }
        if (Math.random() < dt * 1.2) this.bubbles.push({ x: mesh.position.x, z: mesh.position.z, y: mesh.position.y + 0.02, vy: 0.12, r: 0.003, ph: 0, delay: 0 });
      }
      mesh.scale.setScalar(scale);
      if (p >= 1) {
        this.group.remove(mesh);
        mesh.traverse((o) => { const m = o as Partial<THREE.Mesh>; m.geometry?.dispose(); (m.material as { dispose?: () => void } | undefined)?.dispose?.(); });
        this.surprise = null;
        this.glug(0.3);
      }
    }
  }
}
