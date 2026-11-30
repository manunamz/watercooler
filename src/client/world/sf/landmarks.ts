// Hand-made landmark models and moving things for the SF skin: Salesforce Tower, Transamerica, Coit
// Tower, the Ferry Building, the suspension bridges, boats, gulls and clouds. Positions are set by the
// caller (realcity.ts); each model is built around its own origin.

import * as THREE from 'three';
import { box, canvasTexture, clamp, cyl, lerp, merged, place, radialSprite, rng, tint, vc } from '../util';
import { SEA } from './geo';
import { wake } from './sky';
import type { Rng } from './kit';
import type { Quality } from '../../../shared/types';

export const GG_RED = 0xd24a30;

export function salesforceTower() {
  const g = new THREE.Group();
  const H = 326, W = 52;
  const geo = new THREE.CylinderGeometry(1, 1, H, 48, 40, false);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) + H / 2, z = p.getZ(i);
    const a = Math.atan2(z, x);
    const se = 1 / Math.pow(Math.abs(Math.cos(a)) ** 4 + Math.abs(Math.sin(a)) ** 4, 0.25);
    const t = y / H;
    let s = lerp(1, 0.78, t);
    if (t > 0.86) s *= Math.sqrt(Math.max(0.02, 1 - ((t - 0.86) / 0.14) ** 2)) * 0.9 + 0.1;
    const r = (W / 2) * s * lerp(se, 1, 0.25);
    const len = Math.hypot(x, z) || 1;
    p.setXYZ(i, (x / len) * r, y, (z / len) * r);
  }
  geo.computeVertexNormals();
  const tex = canvasTexture(64, 256, (c, w, h) => {
    c.fillStyle = '#c8d8e4'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#e8eef2'; for (let x = 0; x < w; x += 8) c.fillRect(x, 0, 3, h);
    c.fillStyle = 'rgba(80,110,140,0.25)'; for (let y = 0; y < h; y += 6) c.fillRect(0, y, w, 1);
  }, { repeat: [24, 30] });
  const lit = canvasTexture(64, 256, (c, w, h) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
    const r = rng(5);
    for (let y = 0; y < h; y += 6) for (let x = 0; x < w; x += 8) if (r() < 0.45) { c.fillStyle = '#ffe2b0'; c.fillRect(x + 3, y, 5, 4); }
  }, { repeat: [24, 30] });
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: lit, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.25, metalness: 0.35 });
  const m = new THREE.Mesh(geo, mat);
  g.add(m);
  // the crown: an open lattice that glows at night
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(13, 19.5, 38, 32, 6, true), new THREE.MeshStandardMaterial({
    color: 0xe8eef0, emissive: 0xfff0d8, emissiveIntensity: 0, transparent: true, opacity: 0.85, side: THREE.DoubleSide,
    alphaMap: canvasTexture(64, 64, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; for (let x = 0; x < w; x += 8) c.fillRect(x, 0, 2, h); for (let y = 0; y < h; y += 8) c.fillRect(0, y, w, 2); }, { repeat: [12, 4], srgb: false }),
  }));
  crown.position.y = H - 30;
  g.add(crown);
  g.userData.night = [mat, crown.material];
  return g;
}

export function transamerica() {
  const g = new THREE.Group();
  const H = 260, B = 50;
  const geo = new THREE.ConeGeometry(B * 0.7071, H, 4, 1, false, Math.PI / 4);
  geo.translate(0, H / 2, 0);
  const tex = canvasTexture(128, 512, (c, w, h) => {
    c.fillStyle = '#f4efe6'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#9aa6b0'; for (let y = 6; y < h; y += 10) for (let x = 4; x < w; x += 10) c.fillRect(x, y, 5, 6);
  }, { repeat: [1, 1] });
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  g.add(new THREE.Mesh(geo, mat));
  // the wings, east and west
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(9, 70, 14), new THREE.MeshStandardMaterial({ color: 0xf0ebe2, roughness: 0.6 }));
    wing.position.set(s * (B * 0.18 + 2), 150, 0);
    g.add(wing);
  }
  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.5, 60, 4), new THREE.MeshStandardMaterial({ color: 0xe8e4dc, emissive: 0xff3a2a, emissiveIntensity: 0 }));
  spire.position.y = H + 20; g.add(spire);
  g.userData.night = [spire.material];
  return g;
}

export function coitTower(base: THREE.Vector3) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xf2e8d6, roughness: 0.7 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.4, 64, 24), mat);
  shaft.position.y = 32; g.add(shaft);
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.8, 56, 0.8), new THREE.MeshStandardMaterial({ color: 0xe0d4c0, roughness: 0.8 }));
    f.position.set(Math.cos(a) * 7.2, 30, Math.sin(a) * 7.2); g.add(f);
  }
  const top = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 7.6, 6, 24), new THREE.MeshStandardMaterial({ color: 0x5a4a3a, emissive: 0xffd8a0, emissiveIntensity: 0 }));
  top.position.y = 60; g.add(top);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(7.0, 7.8, 3, 24), mat); cap.position.y = 64.5; g.add(cap);
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(14, 16, 6, 24), mat); plinth.position.y = 1; g.add(plinth);
  g.position.copy(base);
  g.userData.night = [top.material];
  return g;
}

export function ferryBuilding(base: THREE.Vector3) {
  const g = new THREE.Group();
  const facade = canvasTexture(512, 64, (c, w, h) => {
    c.fillStyle = '#efe2c8'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#7a6a5a';
    for (let x = 6; x < w; x += 16) { c.beginPath(); c.arc(x + 5, 24, 5, Math.PI, 0); c.fill(); c.fillRect(x, 24, 10, 22); }
    c.fillStyle = '#c8b090'; c.fillRect(0, 0, w, 6); c.fillRect(0, 52, w, 4);
  });
  const mat = new THREE.MeshStandardMaterial({ map: facade, roughness: 0.7 });
  const hall = new THREE.Mesh(new THREE.BoxGeometry(200, 16, 32), [mat, mat, new THREE.MeshStandardMaterial({ color: 0x8a6a5a, roughness: 0.8 }), mat, mat, mat]);
  hall.position.y = 8; g.add(hall);
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9a7a66, roughness: 0.8 });
  const stone = new THREE.MeshStandardMaterial({ color: 0xf0e4cc, roughness: 0.7 });
  const tiers = [[16, 30], [13, 14], [11, 12], [8, 10], [6, 6]];
  let y = 16;
  for (const [w, h] of tiers) { const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), stone); t.position.y = y + h / 2; g.add(t); y += h; }
  const dome = new THREE.Mesh(new THREE.ConeGeometry(4, 8, 8), roofMat); dome.position.y = y + 4; g.add(dome);
  const clock = canvasTexture(64, 64, (c, w) => { c.fillStyle = '#fbf6e8'; c.beginPath(); c.arc(32, 32, 30, 0, 7); c.fill(); c.strokeStyle = '#222'; c.lineWidth = 3; c.beginPath(); c.moveTo(32, 32); c.lineTo(32, 10); c.moveTo(32, 32); c.lineTo(46, 36); c.stroke(); });
  const clockMat = new THREE.MeshStandardMaterial({ map: clock, emissive: 0xfff0c8, emissiveIntensity: 0 });
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.CircleGeometry(4.5, 20), clockMat);
    const a = i * Math.PI / 2;
    f.position.set(Math.sin(a) * 6.6, 16 + 30 + 7, Math.cos(a) * 6.6); f.rotation.y = a; g.add(f);
  }
  g.position.copy(base);
  g.rotation.y = -0.5;
  g.userData.night = [clockMat];
  return g;
}

// A suspension bridge between two tower points on the water.
/** Where a suspension bridge's towers stand and how it's drawn: the Golden Gate's art deco or the Bay Bridge's X-braced towers. */
export interface SpanSpec {
  a: THREE.Vector3; b: THREE.Vector3; towerH: number; deckY: number; color: THREE.ColorRepresentation;
  towerStyle: 'deco' | 'x'; cableR: number; suspenderEvery?: number; cars?: number;
  /** How far the deck runs past each tower (m), how far the main cables run past it to their anchorages
   *  (a fraction of the span), and whether to leave the deck out (when the caller lays one continuous deck). */
  deckExt?: number; anchorExt?: number; noDeck?: boolean;
}
export function suspensionSpan({ a, b, towerH, deckY, color, towerStyle, cableR, suspenderEvery = 18, cars = 0, deckExt = 200, anchorExt = 0.38, noDeck = false }: SpanSpec) {
  const g = new THREE.Group();
  const dir = new THREE.Vector3().subVectors(b, a); const len = dir.length(); dir.normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.2 });
  const deckW = 27;
  const aviation = new THREE.MeshStandardMaterial({ color: 0x8a2a20, emissive: 0xff2a1a, emissiveIntensity: 0 });
  // deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 7, len + 2 * deckExt), mat);
  deck.position.copy(a).addScaledVector(dir, len / 2); deck.position.y = deckY;
  deck.rotation.y = Math.atan2(dir.x, dir.z);
  if (!noDeck) g.add(deck);
  const deckLamps: THREE.Vector3[] = [];
  if (towerStyle === 'deco' && !noDeck) {
    // a darker stiffening truss under the roadway, white-ish rails and lamp posts on top
    const truss = new THREE.Mesh(new THREE.BoxGeometry(deckW - 2, 8, len + 2 * deckExt), new THREE.MeshStandardMaterial({ color: new THREE.Color(color).offsetHSL(0, 0, -0.12), roughness: 0.7 }));
    truss.position.copy(deck.position); truss.position.y -= 7.5; truss.rotation.copy(deck.rotation); g.add(truss);
    const rails: THREE.BufferGeometry[] = [];
    for (const sd of [-1, 1]) {
      const rail = new THREE.BoxGeometry(1.2, 2.2, len + 2 * deckExt); place(rail, deck.position.x + side.x * sd * (deckW / 2 - 0.6), deckY + 4.6, deck.position.z + side.z * sd * (deckW / 2 - 0.6), 0, deck.rotation.y, 0); rails.push(tint(rail, color));
      for (let u = -deckExt / len; u <= 1 + deckExt / len; u += 0.035) {
        const px = a.x + dir.x * u * len + side.x * sd * (deckW / 2 - 0.6), pz = a.z + dir.z * u * len + side.z * sd * (deckW / 2 - 0.6);
        rails.push(cyl(0.5, 0.5, 9, 0xe0e4e8, px, deckY + 3.5, pz, 5));
        deckLamps.push(new THREE.Vector3(px, deckY + 13, pz));
      }
    }
    g.add(merged(rails, vc({ roughness: 0.6 }), { cast: false, receive: false }));
  }
  const towers: THREE.Group[] = [];
  for (const p of [a, b]) {
    const t = new THREE.Group();
    t.position.set(p.x, SEA, p.z); t.rotation.y = Math.atan2(dir.x, dir.z) + Math.PI / 2;
    const legH = towerH - SEA + 2;
    for (const s of [-1, 1]) {
      const legGeo = towerStyle === 'deco' ? new THREE.BoxGeometry(10, legH, 11) : new THREE.BoxGeometry(7, legH, 7);
      legGeo.translate(0, legH / 2, 0);
      // taper
      const lp = legGeo.attributes.position;
      for (let i = 0; i < lp.count; i++) { const k = 1 - lp.getY(i) / legH * 0.35; lp.setX(i, lp.getX(i) * k); lp.setZ(i, lp.getZ(i) * k); }
      legGeo.computeVertexNormals();
      const leg = new THREE.Mesh(legGeo, mat);
      leg.position.z = s * (deckW / 2 + 1);
      t.add(leg);
    }
    if (towerStyle === 'deco' && !noDeck) {
      // the stepped, recessed face of each leg: a darker groove up the middle and setbacks near the top
      for (const sd of [-1, 1]) {
        const groove = new THREE.Mesh(new THREE.BoxGeometry(11.2, legH * 0.9, 3), new THREE.MeshStandardMaterial({ color: new THREE.Color(color).offsetHSL(0, 0, -0.1), roughness: 0.7 }));
        groove.position.set(0, legH * 0.47, sd * (deckW / 2 + 1)); t.add(groove);
        for (const [fy, sw] of [[0.7, 1.2], [0.83, 1.1], [0.94, 1.0]]) { const st = new THREE.Mesh(new THREE.BoxGeometry(12 * sw, 1.8, 13 * sw), mat); st.position.set(0, legH * fy, sd * (deckW / 2 + 1)); t.add(st); }
        const red = new THREE.Mesh(new THREE.SphereGeometry(2.2, 8, 6), aviation); red.position.set(0, legH + 1.5, sd * (deckW / 2 + 1)); t.add(red);
      }
    }
    const struts = towerStyle === 'deco' ? [0.62, 0.76, 0.88, 0.99] : [0.55, 0.75, 0.97];
    for (const f of struts) {
      const sy = (deckY - SEA) + (legH - (deckY - SEA)) * f;
      const st = new THREE.Mesh(new THREE.BoxGeometry(towerStyle === 'deco' ? 8 : 5, towerStyle === 'deco' ? 9 : 5, deckW + 4), mat);
      st.position.y = sy; t.add(st);
    }
    if (towerStyle !== 'deco') {
      // X-bracing on the Bay Bridge towers
      const lo = deckY - SEA + 10, hi = legH - 6;
      for (const s of [-1, 1]) {
        const br = new THREE.Mesh(new THREE.BoxGeometry(2, Math.hypot(hi - lo, deckW) , 2), mat);
        br.position.y = (lo + hi) / 2; br.rotation.x = s * Math.atan2(deckW, hi - lo); t.add(br);
      }
    }
    const pier = new THREE.Mesh(new THREE.BoxGeometry(22, 14, deckW + 22), new THREE.MeshStandardMaterial({ color: 0xb8b0a4, roughness: 0.9 }));
    pier.position.y = 2; t.add(pier);
    g.add(t); towers.push(t);
  }
  // cables: main span sags between tower tops, side spans fall to the anchorages
  const topY = towerH;
  const cableMat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0 });
  const sus: number[] = [];
  const lights: THREE.Vector3[] = [];
  for (const s of [-1, 1]) {
    const pts: THREE.Vector3[] = [];
    const off = side.clone().multiplyScalar(s * (deckW / 2 + 1));
    const ext = anchorExt, nExt = Math.ceil(ext * 40);
    for (let i = -nExt; i <= 40 + nExt; i++) {
      const u = i / 40; // 0..1 is main span
      const p = a.clone().addScaledVector(dir, u * len).add(off);
      let y;
      if (u < 0) y = topY + (deckY + 4 - topY) * clamp(-u / ext, 0, 1);
      else if (u > 1) y = topY + (deckY + 4 - topY) * clamp((u - 1) / ext, 0, 1);
      else y = deckY + 6 + (topY - deckY - 6) * (4 * (u - 0.5) ** 2);
      p.y = y; pts.push(p);
      if (u > 0 && u < 1) {
        for (let k = 0; k < 2; k++) {
          const uu = u + k * 0.0125;
          const q = a.clone().addScaledVector(dir, uu * len).add(off);
          const yy = deckY + 6 + (topY - deckY - 6) * (4 * (uu - 0.5) ** 2);
          sus.push(q.x, yy, q.z, q.x, deckY + 3, q.z);
        }
      } else if (towerStyle === 'deco' && y > deckY + 6) sus.push(p.x, y, p.z, p.x, deckY + 3, p.z); // side-span suspenders
      if (i % 2 === 0) lights.push(p.clone());
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 120, cableR, 6), cableMat);
    g.add(cable);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sus, 3));
  const suspenders = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.75 }));
  g.add(suspenders);
  // little lights along the cables for the evening
  const lg = new THREE.BufferGeometry(); lg.setFromPoints(lights);
  const cableLights = new THREE.Points(lg, new THREE.PointsMaterial({ color: 0xfff2d8, size: 3.2, sizeAttenuation: false, transparent: true, opacity: 0 }));
  g.add(cableLights);
  if (deckLamps.length) {
    const dl = new THREE.Points(new THREE.BufferGeometry().setFromPoints(deckLamps), new THREE.PointsMaterial({ color: 0xffc070, size: 2.6, sizeAttenuation: false, transparent: true, opacity: 0 }));
    g.add(dl); g.userData.deckLamps = dl;
  }
  Object.assign(g.userData, { night: [cableMat], aviation, cableLights, dir, a, len, deckY, side, deckW });
  return g;
}

export function sailboat(r: Rng) {
  const g = new THREE.Group();
  g.add(wake(26, 7));
  const hull = new THREE.Mesh(new THREE.CapsuleGeometry(1.4, 7, 4, 8), new THREE.MeshStandardMaterial({ color: r.pick([0xffffff, 0xf4efe6, 0x2a4a7a, 0xb8332e]), roughness: 0.5 }));
  hull.rotation.x = Math.PI / 2; hull.scale.set(1, 1, 0.5); g.add(hull);
  const sail = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 1), new THREE.Vector2(0, 14), new THREE.Vector2(5, 1)])), new THREE.MeshStandardMaterial({ color: 0xfffaf2, side: THREE.DoubleSide, roughness: 0.8 }));
  sail.rotation.y = Math.PI / 2; g.add(sail);
  if (r() < 0.4) {
    const jib = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 1), new THREE.Vector2(0, 11), new THREE.Vector2(-4, 1)])), new THREE.MeshStandardMaterial({ color: r.pick([0xff7a5a, 0x5ab0e8, 0xf6d04a]), side: THREE.DoubleSide }));
    jib.rotation.y = Math.PI / 2; g.add(jib);
  }
  return g;
}

export function ferryBoat() {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(9, 4, 34), new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.5 }));
  hull.position.y = 1; g.add(hull);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(9.2, 1, 34.2), new THREE.MeshStandardMaterial({ color: 0x2a6a5a, roughness: 0.5 }));
  stripe.position.y = 1.2; g.add(stripe);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(7, 3.5, 22), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe0b0, emissiveIntensity: 0, roughness: 0.4 }));
  cabin.position.y = 4.7; g.add(cabin);
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(14, 90), new THREE.MeshBasicMaterial({ map: radialSprite('rgba(255,255,255,0.7)', 'rgba(255,255,255,0)'), transparent: true, depthWrite: false }));
  wake.rotation.x = -Math.PI / 2; wake.position.set(0, -0.6, -55); g.add(wake);
  g.userData.night = [cabin.material];
  return g;
}

export function containerShip(r: Rng) {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(32, 12, 220), new THREE.MeshStandardMaterial({ color: 0x2a3440, roughness: 0.6 }));
  hull.position.y = 2; g.add(hull);
  const red = new THREE.Mesh(new THREE.BoxGeometry(32.2, 3, 220.2), new THREE.MeshStandardMaterial({ color: 0x9a2a22 }));
  red.position.y = -2.5; g.add(red);
  const cont: THREE.BufferGeometry[] = [];
  for (let z = -90; z < 80; z += 14) for (let x = -12; x <= 12; x += 6) cont.push(box(5.6, 2.6 * r.int(2, 4), 12.5, r.pick([0xb8332e, 0x2a6aa8, 0xe8a030, 0x3a8a5a, 0xd8d0c0, 0x6a4a8a]), x, 8, z));
  g.add(merged(cont, vc({ roughness: 0.8 }), { cast: false, receive: false }));
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(30, 18, 14), new THREE.MeshStandardMaterial({ color: 0xf0ece4 }));
  bridge.position.set(0, 16, 95); g.add(bridge);
  return g;
}

export function gull() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.45, 4, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
  body.rotation.x = Math.PI / 2; g.add(body);
  const wingShape = new THREE.Shape([new THREE.Vector2(0, -0.15), new THREE.Vector2(0.9, 0.05), new THREE.Vector2(0.95, 0.15), new THREE.Vector2(0, 0.18)]);
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xe8ecef, side: THREE.DoubleSide, roughness: 0.6 });
  const tipMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    const w = new THREE.Mesh(new THREE.ShapeGeometry(wingShape), wingMat);
    w.rotation.x = -Math.PI / 2; w.scale.x = s;
    const tip = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.15), tipMat);
    tip.rotation.x = -Math.PI / 2; tip.position.set(s * 0.85, 0.005, -0.1);
    pivot.add(w, tip); g.add(pivot);
    g.userData[s < 0 ? 'l' : 'r'] = pivot;
  }
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 6), new THREE.MeshStandardMaterial({ color: 0xf0b030 }));
  beak.rotation.x = Math.PI / 2; beak.position.z = 0.38; g.add(beak);
  g.scale.setScalar(1.4);
  return g;
}

export function buildClouds(r: Rng, quality: Quality) {
  const geos: THREE.BufferGeometry[] = [];
  const n = quality === 'low' ? 10 : 18;
  for (let i = 0; i < n; i++) {
    // mostly out ahead (north, -z), a few behind
    const a = (r() < 0.8 ? r.range(-1.3, 1.3) : r.range(2, 4.3)), d = r.range(5500, 12000);
    const cx = Math.sin(a) * d, cz = -Math.cos(a) * d, cy = r.range(500, 1500);
    const sc = r.range(160, 340);
    const puffs = r.int(4, 7);
    for (let k = 0; k < puffs; k++) {
      const u = (k / (puffs - 1) - 0.5) * 2;
      const rad = sc * (1 - Math.abs(u) * 0.45) * r.range(0.75, 1.05);
      const g = new THREE.SphereGeometry(rad, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.62);
      place(g, cx + u * sc * 1.6 * Math.cos(a), cy + r.range(-0.1, 0.2) * sc, cz + u * sc * 1.6 * Math.sin(a), 0, r() * 6, 0, 1, 0.62, 1);
      geos.push(g);
    }
    // a flat base under it
    const base = new THREE.CylinderGeometry(sc * 1.9, sc * 1.6, sc * 0.15, 14);
    place(base, cx, cy - sc * 0.05, cz, 0, -a, 0, 1, 1, 0.55);
    geos.push(base);
  }
  // there are always clouds, so this is a mesh, never merged's empty group
  return merged(geos, vc({ roughness: 1, fog: false }), { cast: false, receive: false }) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
}

