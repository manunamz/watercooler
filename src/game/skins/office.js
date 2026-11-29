// The average office, and its "this is fine" variant (same office, on fire,
// everyone unbothered). Palette for the fire skin follows memory-den's
// 'this is fine' skin: smoke-browned plaster, sage furniture, red sky.

import * as THREE from 'three';
import { box, canvasTexture, cyl, merged, place, radialSprite, rng, skyDome, speckle, tint, vc, wrapText } from '../util.js';

const W = 10.5, D0 = -3.6, D1 = 3.8, H = 2.7; // room: x ±W/2, z from D0 to D1

const FINE = {
  sage: 0x6a7a44, sageMid: 0x59683a, sageDark: 0x424e26, sageBack: 0x323a1e,
  paper: '#f0e0c0', ink: '#4a4a26', plateBg: '#323a1e', plateFg: '#e8f0b0',
  sky: { zenith: 0x3c0c0a, mid: 0xa82a14, horizon: 0xd8692e },
  fire: { outer: 0xd8320c, mid: 0xff7a18, core: 0xffd860 },
};

function flameMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { time: { value: 0 }, seed: { value: Math.random() * 10 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float time, seed; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*n(p); p*=2.03; a*=0.5; } return v; }
      void main(){
        vec2 uv = vUv; uv.x = (uv.x - 0.5) * 1.6;
        float t = time * 1.6 + seed;
        float q = fbm(vec2(uv.x * 3.0, uv.y * 2.2 - t));
        float shape = 1.0 - uv.y * 1.05 - abs(uv.x) * (1.4 + uv.y * 2.0) + q * 0.65 - 0.25;
        float a = smoothstep(0.0, 0.35, shape);
        vec3 outer = vec3(0.85, 0.2, 0.05), mid = vec3(1.0, 0.48, 0.09), core = vec3(1.0, 0.85, 0.38);
        vec3 col = mix(outer, mid, smoothstep(0.1, 0.45, shape));
        col = mix(col, core, smoothstep(0.45, 0.85, shape));
        gl_FragColor = vec4(col * a * 1.3, a);
      }`,
  });
}

function carpetTex(fine) {
  return canvasTexture(512, 512, (g, w, h) => {
    speckle(g, w, h, fine ? '#5a4a3c' : '#5d6877', 0.22, 26000, 1.6, 4);
    g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 2;
    g.strokeRect(1, 1, w - 2, h - 2);
    if (fine) {
      const r = rng(8);
      for (let i = 0; i < 6; i++) {
        const grad = g.createRadialGradient(r() * w, r() * h, 2, r() * w, r() * h, 60 + r() * 90);
        grad.addColorStop(0, 'rgba(20,10,5,0.5)'); grad.addColorStop(1, 'rgba(20,10,5,0)');
        g.fillStyle = grad; g.fillRect(0, 0, w, h);
      }
    }
  }, { repeat: [W / 1.2, (D1 - D0) / 1.2] });
}

function wallTex(fine) {
  return canvasTexture(512, 512, (g, w, h) => {
    speckle(g, w, h, fine ? '#a0785a' : '#e6dfcf', 0.05, 9000, 2, 6);
    if (fine) {
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(30,12,4,0.75)'); grad.addColorStop(0.45, 'rgba(60,24,8,0.25)'); grad.addColorStop(1, 'rgba(40,16,6,0.15)');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
    }
  }, { repeat: [4, 1] });
}

function ceilingTex(fine) {
  return canvasTexture(256, 256, (g, w, h) => {
    speckle(g, w, h, fine ? '#8a5230' : '#f1efe8', 0.12, 4000, 1.5, 9);
    const r = rng(2);
    g.fillStyle = 'rgba(0,0,0,0.08)';
    for (let i = 0; i < 180; i++) g.fillRect(r() * w, r() * h, 2, 1);
    g.strokeStyle = fine ? '#3a1a0c' : '#c9c5ba'; g.lineWidth = 6; g.strokeRect(0, 0, w, h);
  }, { repeat: [W / 0.6, (D1 - D0) / 0.6] });
}

function screenTex(kind, seed) {
  const r = rng(seed);
  return canvasTexture(256, 160, (g, w, h) => {
    if (kind === 'sheet') {
      g.fillStyle = '#fdfdfd'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#1f7a43'; g.fillRect(0, 0, w, 14);
      g.strokeStyle = '#d8dde2';
      for (let y = 24; y < h; y += 10) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      for (let x = 30; x < w; x += 40) { g.beginPath(); g.moveTo(x, 14); g.lineTo(x, h); g.stroke(); }
      g.fillStyle = '#556';
      for (let y = 30; y < h; y += 10) for (let x = 34; x < w; x += 40) if (r() < 0.7) g.fillRect(x, y - 5, 10 + r() * 20, 3);
    } else if (kind === 'code') {
      g.fillStyle = '#1e2230'; g.fillRect(0, 0, w, h);
      const cols = ['#c792ea', '#82aaff', '#c3e88d', '#f78c6c', '#89ddff', '#ddd'];
      for (let y = 10; y < h; y += 9) { let x = 8 + Math.floor(r() * 4) * 8; while (x < w - 20 && r() < 0.85) { const len = 8 + r() * 40; g.fillStyle = r.pick(cols); g.fillRect(x, y, len, 3); x += len + 6; } }
    } else if (kind === 'mail') {
      g.fillStyle = '#f4f6fa'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2b5fb8'; g.fillRect(0, 0, 56, h);
      for (let y = 8; y < h; y += 18) { g.fillStyle = y < 40 ? '#222' : '#777'; g.fillRect(64, y, 90 + r() * 60, 4); g.fillStyle = '#aaa'; g.fillRect(64, y + 7, 140 + r() * 40, 3); }
    } else {
      // a slide deck, naturally
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#e8743b'; g.fillRect(16, 16, 120, 10);
      g.fillStyle = '#19a979'; [40, 70, 55, 90].forEach((v, i) => g.fillRect(30 + i * 45, h - 20 - v, 30, v));
    }
  });
}

function bulletinTex(fine) {
  return canvasTexture(900, 600, (g, w, h) => {
    speckle(g, w, h, fine ? '#7a5a3a' : '#b98b58', 0.2, 18000, 2, 12);
    g.strokeStyle = fine ? '#2a1a10' : '#6d5436'; g.lineWidth = 28; g.strokeRect(0, 0, w, h);
    const notes = fine
      ? [['EVERYTHING', 'IS FINE', '#f0e0c0'], ['Fire drill', 'POSTPONED', '#e8f0b0'], ['Potluck', 'Bring a dish (or a hose)', '#ffd9a0'], ['Lost:', 'eyebrows. If found, see Gary', '#f0e0c0'], ['Q4 goals', 'still on track', '#e8f0b0'], ['PLEASE', 'stop asking about the smoke', '#ffb87a']]
      : [['LOST', 'red stapler. Reward.', '#fff59a'], ['POTLUCK', 'Friday! Sign up below', '#bfe6ff'], ['PLEASE', 'label your lunch', '#ffd1dc'], ['Fantasy', 'Football standings', '#ffffff'], ['5K FUN RUN', 'Sat 8am', '#d6f5c6'], ['Microwave', 'is not self-cleaning', '#fff59a'], ['Carpool?', 'Ask Dana', '#ffffff']];
    const r = rng(fine ? 41 : 40);
    notes.forEach(([a, b, col], i) => {
      const x = 50 + (i % 4) * 205 + r() * 20, y = 50 + Math.floor(i / 4) * 270 + r() * 30;
      g.save(); g.translate(x + 90, y + 100); g.rotate((r() - 0.5) * 0.16);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(-86, -96, 180, 210);
      g.fillStyle = col; g.fillRect(-90, -100, 180, 210);
      g.fillStyle = fine ? '#4a4a26' : '#222';
      g.font = fine ? '700 30px "Comic Sans MS", "Chalkboard SE", cursive' : '800 32px Helvetica, Arial, sans-serif';
      g.textAlign = 'center'; g.fillText(a, 0, -40);
      g.font = fine ? '22px "Comic Sans MS", "Chalkboard SE", cursive' : '22px Helvetica, Arial, sans-serif';
      wrapText(g, b, 0, 0, 160, 28, 4);
      if (a === 'POTLUCK' || a === 'Potluck') { g.strokeStyle = '#555'; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(-70, 50 + k * 14); g.lineTo(70, 50 + k * 14); g.stroke(); } }
      g.fillStyle = fine ? '#ffb030' : '#d33'; g.beginPath(); g.arc(0, -88, 9, 0, 7); g.fill();
      g.restore();
    });
  });
}

function posterTex(fine) {
  return canvasTexture(400, 520, (g, w, h) => {
    g.fillStyle = '#111'; g.fillRect(0, 0, w, h);
    const grad = g.createLinearGradient(0, 30, 0, 380);
    if (fine) { grad.addColorStop(0, '#3c0c0a'); grad.addColorStop(0.6, '#a82a14'); grad.addColorStop(1, '#d8692e'); }
    else { grad.addColorStop(0, '#2a3e7a'); grad.addColorStop(0.6, '#e88a5a'); grad.addColorStop(1, '#f6c46a'); }
    g.fillStyle = grad; g.fillRect(30, 30, w - 60, 350);
    g.fillStyle = '#111';
    g.beginPath(); g.moveTo(30, 380); g.lineTo(110, 250); g.lineTo(170, 310); g.lineTo(250, 200); g.lineTo(370, 380); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center';
    g.font = '700 44px Georgia, serif'; g.letterSpacing = '6px';
    g.fillText(fine ? 'RESILIENCE' : 'TEAMWORK', w / 2, 438);
    g.font = 'italic 17px Georgia, serif';
    g.fillText(fine ? 'It’s only a problem if you call it one.' : 'Together, everyone achieves more.', w / 2, 476);
  });
}

function signTex(text, sub, bg, fg, font) {
  return canvasTexture(700, 200, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(12, 12, w - 24, h - 24);
    g.fillStyle = fg; g.textAlign = 'center';
    g.font = `700 64px ${font}`; g.fillText(text, w / 2, sub ? 100 : 122);
    if (sub) { g.font = `28px ${font}`; g.fillText(sub, w / 2, 152); }
  });
}

function dangerDialTex() {
  return canvasTexture(512, 360, (g, w, h) => {
    g.fillStyle = '#e8dcc0'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#3a2a1a'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#3a2a1a'; g.textAlign = 'center'; g.font = '700 40px Helvetica, Arial, sans-serif';
    g.fillText('FIRE DANGER', w / 2, 52);
    const cols = ['#d8c898', '#e0b44a', '#d8862e', '#c85a26', '#a82a1e'];
    const labels = ['LOW', 'MOD', 'HIGH', 'V.HIGH', 'EXTREME'];
    const cx = w / 2, cy = 320, R = 220;
    cols.forEach((c, i) => {
      g.fillStyle = c; g.beginPath(); g.moveTo(cx, cy);
      g.arc(cx, cy, R, Math.PI + i * Math.PI / 5, Math.PI + (i + 1) * Math.PI / 5); g.closePath(); g.fill();
      const a = Math.PI + (i + 0.5) * Math.PI / 5;
      g.save(); g.translate(cx + Math.cos(a) * R * 0.68, cy + Math.sin(a) * R * 0.68); g.rotate(a + Math.PI / 2);
      g.fillStyle = '#2a1a10'; g.font = '700 20px Helvetica, Arial, sans-serif'; g.fillText(labels[i], 0, 0); g.restore();
    });
    // the arrow, pinned at the end
    g.strokeStyle = '#111'; g.lineWidth = 10; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(-0.12) * R * 0.95, cy + Math.sin(-0.12) * R * 0.95); g.stroke();
    g.fillStyle = '#111'; g.beginPath(); g.arc(cx, cy, 16, 0, 7); g.fill();
  });
}

function clockFace() {
  return canvasTexture(256, 256, (g, w) => {
    g.fillStyle = '#fbfaf6'; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 4, 0, 7); g.fill();
    g.fillStyle = '#222'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 26px Helvetica, Arial, sans-serif';
    for (let i = 1; i <= 12; i++) { const a = i / 12 * Math.PI * 2 - Math.PI / 2; g.fillText(String(i), w / 2 + Math.cos(a) * 96, w / 2 + Math.sin(a) * 96); }
    for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2; g.fillRect(w / 2 + Math.cos(a) * 116 - 1, w / 2 + Math.sin(a) * 116 - 1, i % 5 ? 2 : 4, i % 5 ? 2 : 4); }
  });
}

export function buildOffice({ fine = false, quality = 'high' }) {
  const group = new THREE.Group();
  const updaters = [];
  const r = rng(fine ? 77 : 76);
  const mat = vc({ roughness: 0.8 });
  const glossy = vc({ roughness: 0.35 });
  const statics = [], glossies = [];

  // --- shell ---------------------------------------------------------------
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D1 - D0), new THREE.MeshStandardMaterial({ map: carpetTex(fine), roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = (D0 + D1) / 2; floor.receiveShadow = true;
  group.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D1 - D0), new THREE.MeshStandardMaterial({ map: ceilingTex(fine), roughness: 0.95 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, (D0 + D1) / 2);
  group.add(ceil);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex(fine), roughness: 0.9 });
  const wall = (w, x, z, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), wallMat);
    m.position.set(x, H / 2, z); m.rotation.y = ry; m.receiveShadow = true; group.add(m); return m;
  };
  wall(W, 0, D0, 0);
  wall(W, 0, D1, Math.PI);
  wall(D1 - D0, -W / 2, (D0 + D1) / 2, Math.PI / 2);
  // right wall has a window band: build it in pieces around the opening
  const winY0 = 0.9, winY1 = 2.25, winZ0 = -2.6, winZ1 = 2.4;
  const rw = (h, y, d, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(d, h), wallMat); m.position.set(W / 2, y, z); m.rotation.y = -Math.PI / 2; group.add(m); };
  rw(winY0, winY0 / 2, D1 - D0, (D0 + D1) / 2);
  rw(H - winY1, (H + winY1) / 2, D1 - D0, (D0 + D1) / 2);
  rw(winY1 - winY0, (winY0 + winY1) / 2, winZ0 - D0, (D0 + winZ0) / 2);
  rw(winY1 - winY0, (winY0 + winY1) / 2, D1 - winZ1, (winZ1 + D1) / 2);

  const base = fine ? 0x2a1a10 : 0x3a3a3c;
  statics.push(box(W, 0.1, 0.02, base, 0, 0, D0 + 0.01), box(W, 0.1, 0.02, base, 0, 0, D1 - 0.01));
  statics.push(box(0.02, 0.1, D1 - D0, base, -W / 2 + 0.01, 0, (D0 + D1) / 2), box(0.02, 0.1, D1 - D0, base, W / 2 - 0.01, 0, (D0 + D1) / 2));

  // window frames, sill, mullions
  const frame = fine ? 0x3a2c22 : 0xd8d8d4;
  statics.push(box(0.12, 0.04, winZ1 - winZ0, frame, W / 2 - 0.06, winY0 - 0.04, (winZ0 + winZ1) / 2));
  statics.push(box(0.06, 0.05, winZ1 - winZ0, frame, W / 2 - 0.03, winY1, (winZ0 + winZ1) / 2));
  for (let z = winZ0; z <= winZ1 + 0.01; z += (winZ1 - winZ0) / 4) statics.push(box(0.06, winY1 - winY0, 0.05, frame, W / 2 - 0.03, winY0, z));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(winZ1 - winZ0, winY1 - winY0), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, roughness: 0.05, metalness: 0 }));
  glass.position.set(W / 2 - 0.01, (winY0 + winY1) / 2, (winZ0 + winZ1) / 2); glass.rotation.y = -Math.PI / 2;
  group.add(glass);

  // blinds: slats, some raised
  const slatGeo = new THREE.BoxGeometry(0.004, 0.025, (winZ1 - winZ0) / 4 - 0.06);
  const panels = 4, slatsPer = 30;
  const slats = new THREE.InstancedMesh(slatGeo, new THREE.MeshStandardMaterial({ color: fine ? 0x6a5a48 : 0xeeeae2, roughness: 0.6 }), panels * slatsPer);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  let si = 0;
  for (let p = 0; p < panels; p++) {
    const raised = [0.35, 0.8, 0.1, 0.55][p] * (fine ? 0.6 : 1);
    const zc = winZ0 + (p + 0.5) * (winZ1 - winZ0) / 4;
    for (let k = 0; k < slatsPer; k++) {
      const frac = k / slatsPer;
      const y = winY1 - 0.04 - (frac < raised ? frac * 0.15 : raised * 0.15 + (frac - raised) * (winY1 - winY0 - 0.06 - raised * 0.15) / Math.max(0.01, 1 - raised));
      q.setFromEuler(new THREE.Euler(0, 0, frac < raised ? 0.1 : (fine ? 0.4 : 0.9) + (p === 2 && k === 12 ? 0.6 : 0)));
      m4.compose(new THREE.Vector3(W / 2 - 0.09, y, zc), q, new THREE.Vector3(1, 1, 1));
      slats.setMatrixAt(si++, m4);
    }
  }
  group.add(slats);

  // outside the window
  const sky = fine
    ? skyDome(300, { top: FINE.sky.zenith, mid: FINE.sky.mid, bottom: 0x2a0c06, sunDir: new THREE.Vector3(1, 0.15, -0.3), sunColor: 0xf09a4a, glow: 0.6 })
    : skyDome(300, { top: 0x4f8fd8, mid: 0xbfdaf0, bottom: 0x8aa070, sunDir: new THREE.Vector3(1, 0.5, 0.2), sunColor: 0xfff2d0, glow: 0.3 });
  group.add(sky);
  const outside = [];
  outside.push(place(tint(new THREE.PlaneGeometry(120, 120), fine ? 0x3a2418 : 0x7a9a52), 60, -0.5, 0, -Math.PI / 2));
  // parking lot + cars, an office across the lot, trees
  if (!fine) {
    outside.push(place(tint(new THREE.PlaneGeometry(22, 40), 0x4a4c50), 18, -0.48, 0, -Math.PI / 2));
    for (let i = 0; i < 18; i++) {
      const z = -16 + (i % 9) * 3.8, x = 12 + Math.floor(i / 9) * 8;
      if (r() < 0.2) continue;
      const col = r.pick([0xb8332e, 0xeeeeee, 0x2a2a2e, 0x8a9aa8, 0x2a4a7a, 0xc8b89a]);
      outside.push(box(4.2, 0.8, 1.8, col, x, -0.48, z), box(2.2, 0.55, 1.6, shadeHex(col, -0.15), x - 0.2, 0.3, z));
    }
    outside.push(box(40, 12, 14, 0xc8c0b0, 45, -0.5, -4));
    for (let row = 0; row < 3; row++) for (let c = 0; c < 12; c++) outside.push(box(0.05, 2, 2.2, 0x3a5a7a, 37.9, 1 + row * 3.6, -14 + c * 3.2));
  } else {
    // burnt snags against the red sky
    for (let i = 0; i < 40; i++) {
      const x = 10 + r() * 60, z = -40 + r() * 80, h = 4 + r() * 10;
      outside.push(cyl(0.08, 0.25, h, 0x141110, x, -0.5, z, 6));
      if (r() < 0.6) outside.push(place(tint(new THREE.CylinderGeometry(0.03, 0.08, h * 0.35, 5), 0x141110), x, h * 0.6, z, 0, 0, r() * 1.4 - 0.7));
    }
  }
  const treeMat = vc({ roughness: 1 });
  const trees = [];
  if (!fine) for (let i = 0; i < 26; i++) {
    const x = 8 + r() * 50, z = -30 + r() * 60, s = 1.5 + r() * 2;
    if (x > 11 && x < 32 && Math.abs(z) < 18) continue;
    trees.push(cyl(0.15, 0.2, s * 1.2, 0x5a4030, x, -0.5, z, 6));
    trees.push(place(tint(new THREE.IcosahedronGeometry(s, 1), r.pick([0x5c8a3a, 0x4a7a32, 0x6e9a46])), x, s * 1.5, z));
  }
  const outsideMesh = merged([...outside, ...trees], treeMat, { cast: false, receive: false });
  group.add(outsideMesh);

  // --- ceiling lights -------------------------------------------------------
  const troffers = [];
  if (!fine) {
    const lightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e8, emissiveIntensity: 1.4 });
    for (let x = -3.6; x <= 3.7; x += 2.4) for (let z = -2.4; z <= 3; z += 2.4) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.02, 1.2), lightMat.clone());
      panel.position.set(x, H - 0.01, z); group.add(panel); troffers.push(panel);
      statics.push(box(0.64, 0.015, 1.24, 0xd8d8d4, x, H - 0.03, z));
    }
    // one of them flickers, as is tradition
    const bad = troffers[4];
    let nextFlick = 4;
    updaters.push((dt, t) => {
      nextFlick -= dt;
      const on = nextFlick > 0.25 || Math.sin(t * 60) > 0;
      bad.material.emissiveIntensity = on ? 1.4 : 0.2;
      if (nextFlick < 0) nextFlick = 5 + Math.random() * 12;
    });
  } else {
    // bare bulbs on their cords, unbothered
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffd8a0, emissive: 0xffb060, emissiveIntensity: 2.2 });
    for (const [x, z] of [[-2.4, -1.5], [0, -2], [2.4, -1.2], [-1.2, 1.8], [1.8, 2.2]]) {
      statics.push(cyl(0.004, 0.004, 0.6, 0x111111, x, H - 0.6, z, 4));
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), bulbMat.clone());
      bulb.position.set(x, H - 0.66, z); group.add(bulb); troffers.push(bulb);
    }
    const sootTex = radialSprite('rgba(20,10,4,0.75)', 'rgba(20,10,4,0)');
    for (const [x, z, sc] of [[-4.4, -3, 2.2], [2.5, -3.2, 1.6], [4.6, 1.5, 1.8], [-4.2, 2.6, 2], [-1.2, 0.6, 1.1]]) {
      const soot = new THREE.Mesh(new THREE.PlaneGeometry(sc, sc), new THREE.MeshBasicMaterial({ map: sootTex, transparent: true, depthWrite: false }));
      soot.rotation.x = Math.PI / 2; soot.position.set(x, H - 0.005, z); group.add(soot);
    }
  // a ceiling tile hanging by a corner
    const tile = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.015, 0.6), new THREE.MeshStandardMaterial({ map: ceilingTex(true), roughness: 1 }));
    tile.position.set(3.2, H - 0.3, 0.6); tile.rotation.set(0.9, 0.2, 0.1); group.add(tile);
  }

  // --- back wall: bulletin board, clock, poster, sign, vending machine -------
  const bb = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.07), new THREE.MeshStandardMaterial({ map: bulletinTex(fine), roughness: 0.9 }));
  bb.position.set(-1.4, 1.5, D0 + 0.02); group.add(bb);
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.78), new THREE.MeshStandardMaterial({ map: posterTex(fine), roughness: 0.5 }));
  poster.position.set(1.3, 1.55, D0 + 0.02); group.add(poster);
  statics.push(box(0.64, 0.82, 0.02, 0x1a1a1a, 1.3, 1.14, D0 + 0.005));

  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.2), new THREE.MeshStandardMaterial({
    map: fine ? signTex('EVERYTHING IS FINE', null, FINE.plateBg, FINE.plateFg, '"Comic Sans MS", "Chalkboard SE", cursive')
      : signTex('Stay hydrated!', 'Your coworkers care about you', '#2f6fb8', '#ffffff', 'Helvetica, Arial, sans-serif'),
    roughness: 0.6,
  }));
  sign.position.set(0, 2.25, D0 + 0.02); group.add(sign);
  if (fine) { sign.scale.set(2.4, 1.6, 1); sign.position.y = 2.32; }

  const clock = new THREE.Group();
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.15, 40), new THREE.MeshStandardMaterial({ map: clockFace(), roughness: 0.4 }));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.014, 8, 40), new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.4 }));
  const hand = (len, w, c) => { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.004), new THREE.MeshStandardMaterial({ color: c })); m.position.y = len / 2 - 0.01; g.add(m); g.position.z = 0.006; clock.add(g); return g; };
  clock.add(face, rim);
  const hh = hand(0.08, 0.012, 0x111111), mh = hand(0.12, 0.008, 0x111111), sh = hand(0.13, 0.003, 0xcc2222);
  clock.position.set(0.2, 2.25, D0 + 0.02);
  if (fine) clock.position.set(2.6, 2.1, D0 + 0.02); else clock.position.set(-3.1, 2.1, D0 + 0.02);
  group.add(clock);
  updaters.push(() => {
    const d = new Date();
    const s = d.getSeconds() + d.getMilliseconds() / 1000, m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
    sh.rotation.z = -s / 60 * Math.PI * 2; mh.rotation.z = -m / 60 * Math.PI * 2; hh.rotation.z = -h / 12 * Math.PI * 2;
    if (fine) clock.rotation.z = 0.15; // knocked crooked
  });

  if (fine) {
    const dial = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.49), new THREE.MeshStandardMaterial({ map: dangerDialTex(), roughness: 0.7 }));
    dial.position.set(3.4, 1.5, D0 + 0.02); group.add(dial);
  }

  // vending machine
  const vmX = 3.6;
  statics.push(box(0.9, 1.85, 0.75, fine ? 0x4a2a1e : 0x2a3e6a, vmX, 0, D0 + 0.4));
  const vmFront = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 1.3), new THREE.MeshStandardMaterial({
    emissive: 0xffffff, emissiveIntensity: fine ? 0.25 : 0.6,
    emissiveMap: canvasTexture(256, 600, (g, w, h) => {
      g.fillStyle = '#d8e8f0'; g.fillRect(0, 0, w, h);
      const cols = ['#e33', '#fc3', '#3a3', '#36f', '#f80', '#a3e', '#fff'];
      for (let row = 0; row < 6; row++) for (let c = 0; c < 5; c++) {
        g.fillStyle = cols[(row * 3 + c) % cols.length]; g.fillRect(14 + c * 46, 20 + row * 96, 34, 58);
        g.fillStyle = '#556'; g.fillRect(10, 84 + row * 96, w - 20, 6);
      }
    }), color: 0x111111,
  }));
  vmFront.position.set(vmX - 0.1, 1.1, D0 + 0.776); group.add(vmFront);

  // --- cubicles (left side) --------------------------------------------------
  const panelCol = fine ? FINE.sageMid : 0x7d8796;
  const deskCol = fine ? FINE.sage : 0xc9b79a;
  const screens = [];
  const deskSpots = [];
  for (let row = 0; row < 2; row++) for (let c = 0; c < 3; c++) {
    const x0 = -4.9 + row * 1.7, z0 = -2.9 + c * 1.75;
    deskSpots.push([x0, z0]);
    statics.push(box(1.5, 1.25, 0.05, panelCol, x0 + 0.75, 0, z0));
    statics.push(box(0.05, 1.25, 1.6, panelCol, x0 + 1.5, 0, z0 + 0.8));
    statics.push(box(1.5, 0.03, 0.05, shadeHex(panelCol, -0.1), x0 + 0.75, 1.25, z0));
    statics.push(box(1.4, 0.03, 0.7, deskCol, x0 + 0.72, 0.72, z0 + 0.4));
    statics.push(box(0.04, 0.72, 0.6, 0x555555, x0 + 0.05, 0, z0 + 0.4));
    // monitor
    glossies.push(box(0.5, 0.32, 0.03, 0x1a1a1a, x0 + 0.7, 0.86, z0 + 0.16), box(0.05, 0.12, 0.05, 0x2a2a2a, x0 + 0.7, 0.75, z0 + 0.16), box(0.2, 0.01, 0.15, 0x2a2a2a, x0 + 0.7, 0.75, z0 + 0.16));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.28), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveIntensity: fine ? 0.55 : 0.75, emissiveMap: screenTex(r.pick(['sheet', 'code', 'mail', 'deck']), r.int(1, 999)) }));
    scr.position.set(x0 + 0.7, 1.02, z0 + 0.18); group.add(scr); screens.push(scr);
    glossies.push(box(0.4, 0.015, 0.13, 0x2a2a2a, x0 + 0.7, 0.75, z0 + 0.45));
    glossies.push(box(0.07, 0.02, 0.1, 0x2a2a2a, x0 + 1.0, 0.75, z0 + 0.48));
    // chair
    const cx = x0 + 0.7 + r.range(-0.1, 0.1), cz = z0 + 0.95 + r.range(-0.05, 0.15), cr = r.range(-0.5, 0.5);
    statics.push(cyl(0.025, 0.025, 0.4, 0x222222, cx, 0.06, cz, 8));
    for (let k = 0; k < 5; k++) statics.push(place(tint(new THREE.BoxGeometry(0.3, 0.025, 0.04), 0x222222), cx + Math.cos(k * 1.256) * 0.15, 0.05, cz + Math.sin(k * 1.256) * 0.15, 0, -k * 1.256, 0));
    statics.push(place(tint(new THREE.BoxGeometry(0.48, 0.07, 0.46), fine ? FINE.sageDark : 0x2a2e36), cx, 0.48, cz, 0, cr));
    statics.push(place(tint(new THREE.BoxGeometry(0.46, 0.55, 0.06), fine ? FINE.sageDark : 0x2a2e36), cx + Math.sin(cr) * 0.22, 0.82, cz + Math.cos(cr) * 0.22, -0.1, cr));
    // clutter
    if (r() < 0.7) glossies.push(cyl(0.035, 0.032, 0.09, r.pick([0xffffff, 0xc8382e, 0x2a5aa8, 0xf0c040]), x0 + 1.15, 0.75, z0 + 0.25, 12));
    if (r() < 0.6) statics.push(box(0.22, 0.03, 0.3, 0xf4f4f0, x0 + 0.3, 0.75, z0 + 0.4, r() * 0.4));
    if (r() < 0.5) { statics.push(cyl(0.05, 0.04, 0.09, 0xc06a3a, x0 + 0.2, 0.75, z0 + 0.2, 10)); statics.push(place(tint(new THREE.IcosahedronGeometry(0.08, 1), fine ? 0x3a2a18 : 0x4a8a3a), x0 + 0.2, 0.92, z0 + 0.2)); }
    if (r() < 0.5) glossies.push(place(tint(new THREE.BoxGeometry(0.12, 0.16, 0.015), 0x6a4a2a), x0 + 1.2, 0.83, z0 + 0.12, -0.2, 0.3));
  }

  // copier with a note
  statics.push(box(0.75, 1.0, 0.6, fine ? 0x8a8070 : 0xe0ddd5, -3.6, 0, D1 - 0.5));
  statics.push(box(0.75, 0.12, 0.6, fine ? 0x3a3430 : 0x444444, -3.6, 1.0, D1 - 0.5));
  const note = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.12), new THREE.MeshStandardMaterial({ map: canvasTexture(128, 128, (g, w) => { g.fillStyle = '#fff176'; g.fillRect(0, 0, w, w); g.fillStyle = '#222'; g.font = '700 22px "Comic Sans MS", cursive'; g.textAlign = 'center'; g.fillText('OUT OF', w / 2, 52); g.fillText('ORDER', w / 2, 82); }) }));
  note.position.set(-3.6, 0.8, D1 - 0.799); note.rotation.y = Math.PI; note.rotation.z = 0.1; group.add(note);
  // door + exit sign behind the player
  statics.push(box(1.0, 2.1, 0.06, fine ? 0x2a1810 : 0x9a7a5a, 1.8, 0, D1 - 0.03));
  glossies.push(box(0.04, 0.04, 0.08, fine ? 0xff8a30 : 0xc8c8c8, 1.42, 1.0, D1 - 0.08));
  const exit = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.05), new THREE.MeshStandardMaterial({ color: 0x0a3a1a, emissive: 0x33ff77, emissiveIntensity: 1.2, emissiveMap: canvasTexture(256, 100, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '800 64px Helvetica, Arial'; g.textAlign = 'center'; g.fillText('EXIT', w / 2, 76); }) }));
  exit.position.set(1.8, 2.35, D1 - 0.05); group.add(exit);

  // plants, bins
  const pot = (x, z, s = 1) => {
    statics.push(cyl(0.2 * s, 0.15 * s, 0.4 * s, fine ? 0x7a4a36 : 0xe8e4dc, x, 0, z, 14));
    const leafCol = fine ? 0x2a1e1a : 0x3f7a35;
    for (let k = 0; k < 9; k++) statics.push(place(tint(new THREE.IcosahedronGeometry(0.22 * s, 1), shadeHex(leafCol, r.range(-0.05, 0.08))), x + r.range(-0.2, 0.2) * s, (0.6 + k * 0.12) * s, z + r.range(-0.2, 0.2) * s, 0, 0, 0, 1, 0.8, 1));
    statics.push(cyl(0.02, 0.03, 1.4 * s, 0x5a4030, x, 0.35 * s, z, 6));
  };
  pot(4.6, D0 + 0.4, 1.1); pot(-4.6, D1 - 0.4, 1); pot(4.6, D1 - 0.4, 0.9);
  statics.push(cyl(0.17, 0.14, 0.42, 0x2a5aa8, 0.65, 0, D0 + 0.3, 14), cyl(0.17, 0.14, 0.42, 0x4a4a4a, 1.05 - 0.0, 0, D0 + 0.3, 14));

  // the sage cafe table, a mug and a folded paper on it
  if (fine) {
    statics.push(cyl(0.32, 0.32, 0.03, FINE.sage, 3.4, 0.7, 1.6, 24), cyl(0.03, 0.03, 0.7, FINE.sageDark, 3.4, 0, 1.6, 8), cyl(0.2, 0.22, 0.02, FINE.sageDark, 3.4, 0, 1.6, 16));
    for (const a of [0.4, 2.9]) {
      const x = 3.4 + Math.cos(a) * 0.55, z = 1.6 + Math.sin(a) * 0.55;
      statics.push(box(0.38, 0.04, 0.38, FINE.sage, x, 0.45, z, a), box(0.38, 0.45, 0.04, FINE.sageMid, x + Math.cos(a) * 0.18, 0.47, z + Math.sin(a) * 0.18, Math.PI / 2 - a));
      for (const [dx, dz] of [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]]) statics.push(cyl(0.015, 0.015, 0.45, FINE.sageDark, x + dx, 0, z + dz, 6));
    }
    glossies.push(cyl(0.04, 0.038, 0.09, 0xf0e8d8, 3.3, 0.73, 1.55, 14));
    statics.push(box(0.26, 0.012, 0.18, 0xe8e0cc, 3.5, 0.73, 1.68, 0.3));
  }

  group.add(merged(statics, mat));
  group.add(merged(glossies, glossy));

  // --- light ---------------------------------------------------------------
  const lights = new THREE.Group();
  group.add(lights);
  const hemi = new THREE.HemisphereLight(fine ? 0xff9440 : 0xf4f6ff, fine ? 0x3a1608 : 0x8a7a66, fine ? 0.9 : 0.95);
  lights.add(hemi);
  const sun = new THREE.DirectionalLight(fine ? 0xf09a4a : 0xfff0dc, fine ? 1.4 : 1.9);
  sun.position.set(9, 6, 1); sun.target.position.set(0, 0, 0);
  sun.castShadow = quality !== 'low';
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 25 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  lights.add(sun, sun.target);
  const key = new THREE.PointLight(fine ? 0xffb060 : 0xfff4e6, fine ? 6 : 9, 9, 1.6);
  key.position.set(0, H - 0.2, 0.2);
  key.castShadow = quality === 'high';
  key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.002;
  lights.add(key);
  const fill = new THREE.PointLight(fine ? 0xff5010 : 0xfff0e0, fine ? 3 : 4, 10, 1.8);
  fill.position.set(-3, H - 0.3, 1.2);
  lights.add(fill);

  // --- the fire ---------------------------------------------------------------
  if (fine) {
    const flames = [];
    const fireLights = [];
    const spots = [
      [-4.9, 0, -3.4, 1.1, 1.0], [-3.3, 0.75, -2.5, 0.55, 0.6], [2.6, 0, -3.45, 0.8, 0.8], [5.1, 0.95, 1.6, 0.7, 0.9],
      [-1.2, 1.25, 0.6, 0.45, 0.5], [-4.6, 0, 2.6, 1.0, 1.2], [4.1, 1.85, D0 + 0.5, 0.5, 0.6], [-5.1, 1.6, -0.6, 0.6, 0.6],
      [-3.9, 1.9, D0 + 0.05, 0.55, 0.55], [2.6, 0, 3.4, 0.9, 1.1],
    ];
    for (const [x, y, z, w, h] of spots) {
      for (let k = 0; k < 3; k++) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w * (0.7 + k * 0.2), h * (0.9 + k * 0.25)), flameMaterial());
        m.position.set(x + (k - 1) * w * 0.3, y + h * (0.45 + k * 0.1), z);
        m.renderOrder = 5;
        group.add(m); flames.push(m);
      }
    }
    for (const [x, y, z] of [[-4.6, 0.6, -3.0], [2.6, 0.6, -3.2], [4.8, 1.3, 1.6], [-4.3, 0.6, 2.5]]) {
      const l = new THREE.PointLight(0xff7a20, 5, 7, 1.7); l.position.set(x, y, z); lights.add(l); fireLights.push(l);
    }
    // smoke under the ceiling
    const smokeTex = radialSprite('rgba(40,22,14,0.55)', 'rgba(40,22,14,0)');
    const smoke = [];
    for (let i = 0; i < (quality === 'low' ? 26 : 48); i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.5 + r() * 0.3 }));
      s.position.set(r.range(-5, 5), r.range(2.1, 2.6), r.range(-3.4, 3.6));
      const sc = r.range(1.4, 2.8); s.scale.set(sc, sc * 0.6, 1);
      s.userData.v = r.range(0.05, 0.15) * (r() < 0.5 ? -1 : 1);
      group.add(s); smoke.push(s);
    }
    // embers
    const N = quality === 'low' ? 120 : 260;
    const pos = new Float32Array(N * 3), vel = new Float32Array(N);
    for (let i = 0; i < N; i++) { const sp = spots[i % spots.length]; pos[i * 3] = sp[0] + r.range(-0.4, 0.4); pos[i * 3 + 1] = sp[1] + r() * 2; pos[i * 3 + 2] = sp[2] + r.range(-0.3, 0.3); vel[i] = r.range(0.2, 0.6); }
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xff8a30, size: 0.025, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    group.add(embers);
    updaters.push((dt, t, camera) => {
      for (const f of flames) {
        f.material.uniforms.time.value = t;
        if (camera) f.rotation.y = Math.atan2(camera.position.x - f.position.x, camera.position.z - f.position.z);
      }
      fireLights.forEach((l, i) => { l.intensity = 4 + Math.sin(t * 13 + i) * 0.8 + Math.sin(t * 7.3 + i * 3) * 0.7 + Math.random() * 0.4; });
      troffers.forEach((b, i) => { b.material.emissiveIntensity = 2 + Math.sin(t * 9 + i * 2) * 0.15 + (Math.random() < 0.01 ? -1.2 : 0); });
      key.intensity = 6 + Math.sin(t * 8) * 0.3;
      for (const s of smoke) { s.position.x += s.userData.v * dt; if (s.position.x > 5.5) s.position.x = -5.5; if (s.position.x < -5.5) s.position.x = 5.5; s.material.rotation += dt * 0.03; }
      for (let i = 0; i < N; i++) {
        pos[i * 3 + 1] += vel[i] * dt; pos[i * 3] += Math.sin(t * 2 + i) * dt * 0.1;
        if (pos[i * 3 + 1] > H) { const sp = spots[i % spots.length]; pos[i * 3] = sp[0] + (Math.random() - 0.5) * 0.8; pos[i * 3 + 1] = sp[1]; pos[i * 3 + 2] = sp[2] + (Math.random() - 0.5) * 0.6; }
      }
      eg.attributes.position.needsUpdate = true;
    });
  }

  return {
    group,
    fog: fine ? new THREE.FogExp2(0x3a1608, 0.035) : null,
    background: fine ? 0x3a1608 : 0xbfdaf0,
    envIntensity: fine ? 0.35 : 0.55,
    exposure: fine ? 1.0 : 1.05,
    cup: fine ? 'mug' : 'paper',
    ambience: fine ? 'fire' : 'office',
    flavor: fine
      ? 'The office is visibly on fire: flames along the walls, smoke under the ceiling, embers drifting past. Everyone, including you, is calmly ignoring it. You may mention it only in passing and in a calm, unbothered way, the way people do. Everything is fine.'
      : 'It’s a regular weekday in an ordinary mid-size office: carpet tiles, a flickering fluorescent light, a bulletin board with a potluck sign-up.',
    update(dt, t, camera) { for (const u of updaters) u(dt, t, camera); },
  };
}

function shadeHex(hex, l) { return new THREE.Color(hex).offsetHSL(0, 0, l).getHex(); }
