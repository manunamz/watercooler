// Canvas textures for the office skins: floors, rugs, walls, signs, screens and boards.
// Every board is painted in Agent Office's sticker-book way: flat fills, rounded cards, ink lines.

import { canvasTexture, rng, speckle, wrapText } from '../../util.js';

export const INK = '#2b2d42';
export const ROUND = '"Arial Rounded MT Bold", "Trebuchet MS", "Helvetica Neue", Arial, sans-serif';
export const HAND = '"Comic Sans MS", "Chalkboard SE", "Marker Felt", cursive';

function rrect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

function soot(g: CanvasRenderingContext2D, w: number, h: number, seed: number, count: number, alpha = 0.55, size: readonly [number, number] = [40, 120]) {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const x = r() * w, y = r() * h, rad = size[0] + r() * (size[1] - size[0]);
    const grad = g.createRadialGradient(x, y, 2, x, y, rad);
    grad.addColorStop(0, `rgba(24,12,6,${alpha})`); grad.addColorStop(1, 'rgba(24,12,6,0)');
    g.fillStyle = grad; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

/** Agent Office's chunky two-tone planks; the fire skin's are darker and scorched. */
export function plankTex(fine: boolean, repeat: readonly [number, number]) {
  const [a, b, seam] = fine ? ['#b07e52', '#9c6b43', '#6a4428'] : ['#f2d7b0', '#e9c89a', '#d9b88c'];
  return canvasTexture(512, 512, (g) => {
    g.fillStyle = a; g.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 8; row++) {
      const offset = (row % 2) * 128;
      for (let col = -1; col < 3; col++) {
        g.fillStyle = (row + col) % 3 === 0 ? b : a;
        g.fillRect(col * 256 + offset + 2, row * 64 + 2, 252, 60);
        g.fillStyle = seam; g.fillRect(col * 256 + offset, row * 64, 3, 64);
      }
      g.fillStyle = seam; g.fillRect(0, row * 64, 512, 3);
    }
    if (fine) soot(g, 512, 512, 21, 9, 0.5, [30, 110]);
  }, { repeat });
}

/** A round rug: rings of pastel with a stitched line, drawn for a CircleGeometry's UVs. */
export function rugTex(fine: boolean) {
  return canvasTexture(512, 512, (g, w) => {
    const c = w / 2;
    const rings = fine ? ['#b8744a', '#d89a66', '#c98458', '#e0b07a'] : ['#8ecae6', '#bde0fe', '#ffd6a5', '#fff3e0'];
    rings.forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(c, c, c - i * 52, 0, 7); g.fill(); });
    g.strokeStyle = fine ? 'rgba(60,30,14,0.55)' : 'rgba(255,255,255,0.85)'; g.lineWidth = 4; g.setLineDash([14, 10]);
    for (const rad of [c - 24, c - 128]) { g.beginPath(); g.arc(c, c, rad, 0, 7); g.stroke(); }
    g.setLineDash([]);
    if (fine) {
      // singed: dark bites out of the rim
      const r = rng(5);
      for (let i = 0; i < 7; i++) {
        const a = r() * Math.PI * 2, x = c + Math.cos(a) * (c - 20), y = c + Math.sin(a) * (c - 20), rad = 40 + r() * 50;
        const grad = g.createRadialGradient(x, y, 4, x, y, rad);
        grad.addColorStop(0, 'rgba(30,14,6,0.95)'); grad.addColorStop(0.6, 'rgba(50,22,8,0.6)'); grad.addColorStop(1, 'rgba(50,22,8,0)');
        g.fillStyle = grad; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
    }
  }, { mipmaps: true });
}

/** Cream plaster (or smoke-browned plaster, darkest near the ceiling). */
export function wallTex(fine: boolean) {
  return canvasTexture(512, 512, (g, w, h) => {
    speckle(g, w, h, fine ? '#b48862' : '#fff6ea', fine ? 0.05 : 0.012, 6000, 2, 6);
    if (fine) {
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(40,16,6,0.7)'); grad.addColorStop(0.4, 'rgba(60,24,8,0.22)'); grad.addColorStop(1, 'rgba(40,16,6,0.05)');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      soot(g, w, h * 0.5, 17, 6, 0.35, [60, 140]);
    }
  }, { repeat: [4, 1] });
}

/** Lower wall below the chair rail: a soft stripe. */
export function wainscotTex(fine: boolean) {
  return canvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = fine ? '#8e6a4c' : '#ffe8d6'; g.fillRect(0, 0, w, h);
    g.fillStyle = fine ? 'rgba(30,12,4,0.18)' : 'rgba(232,168,124,0.22)';
    for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 12, h);
  }, { repeat: [12, 1] });
}

export function ceilingTex(fine: boolean, repeat: readonly [number, number]) {
  return canvasTexture(256, 256, (g, w, h) => {
    speckle(g, w, h, fine ? '#94603c' : '#fffaf3', fine ? 0.1 : 0.03, 3000, 1.5, 9);
    g.strokeStyle = fine ? '#4a2412' : '#efe0cc'; g.lineWidth = 8; g.strokeRect(0, 0, w, h);
    if (fine) soot(g, w, h, 3, 2, 0.35, [40, 90]);
  }, { repeat });
}

export function screenTex(kind: string, seed: number, fine: boolean) {
  const r = rng(seed);
  return canvasTexture(256, 160, (g, w, h) => {
    if (kind === 'sheet') {
      g.fillStyle = '#fdfdfd'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2fa36b'; g.fillRect(0, 0, w, 16);
      g.strokeStyle = '#d8dde2';
      for (let y = 26; y < h; y += 11) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      for (let x = 30; x < w; x += 40) { g.beginPath(); g.moveTo(x, 16); g.lineTo(x, h); g.stroke(); }
      g.fillStyle = '#556';
      for (let y = 32; y < h; y += 11) for (let x = 34; x < w; x += 40) if (r() < 0.7) g.fillRect(x, y - 5, 10 + r() * 20, 4);
    } else if (kind === 'code') {
      g.fillStyle = '#2b2d42'; g.fillRect(0, 0, w, h);
      const cols = ['#c792ea', '#82aaff', '#c3e88d', '#f78c6c', '#89ddff', '#eee'];
      for (let y = 12; y < h; y += 10) { let x = 10 + Math.floor(r() * 4) * 10; while (x < w - 20 && r() < 0.85) { const len = 8 + r() * 40; g.fillStyle = r.pick(cols); g.fillRect(x, y, len, 4); x += len + 7; } }
    } else if (kind === 'mail') {
      g.fillStyle = '#f4f6fa'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#5b8def'; g.fillRect(0, 0, 58, h);
      for (let y = 10; y < h; y += 20) { g.fillStyle = y < 40 ? '#2b2d42' : '#888'; g.fillRect(68, y, 90 + r() * 60, 5); g.fillStyle = '#bbb'; g.fillRect(68, y + 8, 140 + r() * 40, 4); }
    } else if (kind === 'fire') {
      // a search results page, calm
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#5b8def'; g.font = `700 18px ${ROUND}`; g.fillText('is smoke bad', 12, 26);
      g.strokeStyle = '#ccc'; g.strokeRect(8, 8, w - 16, 26);
      for (let y = 50; y < h; y += 26) { g.fillStyle = '#3a6fd8'; g.fillRect(12, y, 120 + r() * 80, 6); g.fillStyle = '#aaa'; g.fillRect(12, y + 10, 200, 4); }
    } else {
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ff8a5b'; g.fillRect(16, 16, 130, 12);
      g.fillStyle = '#9bc53d'; [40, 70, 55, 92].forEach((v, i) => g.fillRect(34 + i * 48, h - 18 - v, 32, v));
    }
    if (fine) { g.fillStyle = 'rgba(80,30,10,0.18)'; g.fillRect(0, 0, w, h); }
  });
}

export function bulletinTex(fine: boolean) {
  return canvasTexture(900, 600, (g, w, h) => {
    speckle(g, w, h, fine ? '#a87a4c' : '#d8a86a', 0.18, 14000, 2, 12);
    if (fine) soot(g, w, h, 9, 4, 0.5, [80, 200]);
    const notes = fine
      ? [['EVERYTHING', 'IS FINE', '#f0e0c0'], ['Fire drill', 'POSTPONED', '#e8f0b0'], ['POTLUCK', 'Bring a dish (or a hose)', '#ffd9a0'], ['Lost:', 'eyebrows. If found, see Gary', '#f0e0c0'], ['Q4 goals', 'still on track', '#e8f0b0'], ['PLEASE', 'stop asking about the smoke', '#ffb87a'], ['Smoke', 'is just the vibe', '#f0e0c0']]
      : [['LOST', 'red stapler. Reward.', '#fff59a'], ['POTLUCK', 'Friday! Sign up below', '#bde0fe'], ['PLEASE', 'label your lunch', '#ffc6ff'], ['Fantasy', 'Football standings', '#ffffff'], ['5K FUN RUN', 'Sat 8am', '#caffbf'], ['Microwave', 'is not self-cleaning', '#fff59a'], ['Carpool?', 'Ask Dana', '#ffd6a5']];
    const r = rng(fine ? 41 : 40);
    notes.forEach(([a, b, col], i) => {
      const x = 40 + (i % 4) * 210 + r() * 16, y = 40 + Math.floor(i / 4) * 275 + r() * 24;
      g.save(); g.translate(x + 95, y + 110); g.rotate((r() - 0.5) * 0.14);
      g.fillStyle = 'rgba(43,45,66,0.22)'; rrect(g, -86, -94, 186, 218, 14); g.fill();
      g.fillStyle = col; rrect(g, -92, -100, 184, 216, 14); g.fill();
      g.fillStyle = fine ? '#4a4a26' : INK;
      g.font = fine ? `700 30px ${HAND}` : `800 30px ${ROUND}`;
      g.textAlign = 'center'; g.fillText(a, 0, -42);
      g.font = fine ? `22px ${HAND}` : `21px ${ROUND}`;
      wrapText(g, b, 0, -2, 160, 27, 4);
      if (a === 'POTLUCK') {
        g.font = `18px ${HAND}`; g.textAlign = 'left';
        const rows = fine ? ['Pat: s’mores', 'Sam: hot dogs', 'Lee: ice'] : ['Pat: 7-layer dip', 'Sam: chips', 'Lee: ???'];
        rows.forEach((s, k) => g.fillText(s, -76, 48 + k * 22));
        g.strokeStyle = '#8a8f98'; g.lineWidth = 1.5; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(-78, 52 + k * 22); g.lineTo(78, 52 + k * 22); g.stroke(); }
      }
      g.fillStyle = fine ? '#ffb030' : ['#ef476f', '#5b8def', '#ffb400'][i % 3]; g.beginPath(); g.arc(0, -86, 10, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(-3, -89, 3.5, 0, 7); g.fill();
      g.restore();
    });
  });
}

export function posterTex(fine: boolean) {
  return canvasTexture(400, 520, (g, w, h) => {
    g.fillStyle = INK; g.fillRect(0, 0, w, h);
    const grad = g.createLinearGradient(0, 30, 0, 380);
    if (fine) { grad.addColorStop(0, '#3c0c0a'); grad.addColorStop(0.6, '#a82a14'); grad.addColorStop(1, '#d8692e'); }
    else { grad.addColorStop(0, '#5b8def'); grad.addColorStop(0.6, '#ffb38a'); grad.addColorStop(1, '#ffd166'); }
    g.fillStyle = grad; rrect(g, 28, 28, w - 56, 352, 18); g.fill();
    g.fillStyle = fine ? '#1a0e0a' : '#3d405b';
    g.beginPath(); g.moveTo(28, 380); g.lineTo(110, 250); g.lineTo(170, 310); g.lineTo(250, 196); g.lineTo(372, 380); g.fill();
    g.fillStyle = fine ? '#ffd860' : '#fff7d6'; g.beginPath(); g.arc(280, 140, 34, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center';
    g.font = `700 44px ${ROUND}`;
    g.fillText(fine ? 'RESILIENCE' : 'TEAMWORK', w / 2, 438);
    g.font = `italic 17px Georgia, serif`;
    g.fillText(fine ? 'It’s only a problem if you call it one.' : 'Together, everyone achieves more.', w / 2, 476);
  });
}

export function signTex(text: string, sub: string | null, bg: string, fg: string, font: string, { w = 700, h = 200, scorch = false } = {}) {
  return canvasTexture(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = fg; g.lineWidth = 6; g.setLineDash([18, 10]); rrect(g, 16, 16, w - 32, h - 32, 18); g.stroke(); g.setLineDash([]);
    g.fillStyle = fg; g.textAlign = 'center';
    const big = Math.round(h * 0.34);
    g.font = `700 ${big}px ${font}`; g.fillText(text, w / 2, sub ? h * 0.52 : h * 0.62);
    if (sub) { g.font = `${Math.round(h * 0.14)}px ${font}`; g.fillText(sub, w / 2, h * 0.78); }
    if (scorch) {
      const grad = g.createRadialGradient(w, h, 10, w, h, h * 0.9);
      grad.addColorStop(0, 'rgba(10,6,2,1)'); grad.addColorStop(0.5, 'rgba(40,16,6,0.7)'); grad.addColorStop(1, 'rgba(40,16,6,0)');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
    }
  });
}

/** "Days without an incident" counter. */
export function daysTex(fine: boolean) {
  return canvasTexture(320, 256, (g, w, h) => {
    g.fillStyle = fine ? '#e8dcc0' : '#ffffff'; rrect(g, 0, 0, w, h, 24); g.fill();
    g.fillStyle = fine ? '#a82a1e' : '#2fa36b'; rrect(g, 0, 0, w, 64, 24); g.fill(); g.fillRect(0, 40, w, 24);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `800 24px ${ROUND}`;
    g.fillText(fine ? 'DAYS SINCE' : 'DAYS WITHOUT A', w / 2, 30); g.fillText(fine ? 'LAST FIRE' : 'MICROWAVE INCIDENT', w / 2, 56);
    g.fillStyle = INK; rrect(g, w / 2 - 70, 84, 140, 120, 14); g.fill();
    g.fillStyle = fine ? '#ff7a18' : '#ffd166'; g.font = `800 92px ${ROUND}`; g.fillText(fine ? '0' : '12', w / 2, 178);
    g.fillStyle = INK; g.font = `16px ${HAND}`; g.fillText(fine ? 'and counting!' : 'personal best: 19', w / 2, 236);
  });
}

export function dangerDialTex() {
  return canvasTexture(512, 360, (g, w, h) => {
    g.fillStyle = '#e8dcc0'; rrect(g, 0, 0, w, h, 26); g.fill();
    g.strokeStyle = '#3a2a1a'; g.lineWidth = 8; rrect(g, 8, 8, w - 16, h - 16, 22); g.stroke();
    g.fillStyle = '#3a2a1a'; g.textAlign = 'center'; g.font = `700 40px ${ROUND}`;
    g.fillText('FIRE DANGER', w / 2, 56);
    const cols = ['#d8c898', '#e0b44a', '#d8862e', '#c85a26', '#a82a1e'];
    const labels = ['LOW', 'MOD', 'HIGH', 'V.HIGH', 'EXTREME'];
    const cx = w / 2, cy = 320, R = 220;
    cols.forEach((c, i) => {
      g.fillStyle = c; g.beginPath(); g.moveTo(cx, cy);
      g.arc(cx, cy, R, Math.PI + i * Math.PI / 5, Math.PI + (i + 1) * Math.PI / 5); g.closePath(); g.fill();
      const a = Math.PI + (i + 0.5) * Math.PI / 5;
      g.save(); g.translate(cx + Math.cos(a) * R * 0.68, cy + Math.sin(a) * R * 0.68); g.rotate(a + Math.PI / 2);
      g.fillStyle = '#2a1a10'; g.font = `700 20px ${ROUND}`; g.fillText(labels[i], 0, 0); g.restore();
    });
    g.strokeStyle = '#111'; g.lineWidth = 10; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(-0.12) * R * 0.95, cy + Math.sin(-0.12) * R * 0.95); g.stroke();
    g.fillStyle = '#111'; g.beginPath(); g.arc(cx, cy, 16, 0, 7); g.fill();
  });
}

export function clockFace(fine: boolean) {
  return canvasTexture(256, 256, (g, w) => {
    g.fillStyle = fine ? '#efe2c8' : '#fffdf8'; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 2, 0, 7); g.fill();
    g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 28px ${ROUND}`;
    for (let i = 1; i <= 12; i++) { const a = i / 12 * Math.PI * 2 - Math.PI / 2; g.fillText(String(i), w / 2 + Math.cos(a) * 94, w / 2 + Math.sin(a) * 94); }
    for (let i = 0; i < 60; i++) { if (i % 5) continue; const a = i / 60 * Math.PI * 2; g.beginPath(); g.arc(w / 2 + Math.cos(a) * 118, w / 2 + Math.sin(a) * 118, 3, 0, 7); g.fill(); }
    if (fine) { const grad = g.createLinearGradient(0, 0, 0, w); grad.addColorStop(0, 'rgba(40,16,6,0.45)'); grad.addColorStop(0.6, 'rgba(40,16,6,0)'); g.fillStyle = grad; g.fillRect(0, 0, w, w); }
  });
}

export function whiteboardTex(fine: boolean) {
  return canvasTexture(640, 400, (g, w, h) => {
    g.fillStyle = fine ? '#e6dccb' : '#fbfcff'; g.fillRect(0, 0, w, h);
    if (fine) soot(g, w, h * 0.4, 31, 3, 0.4, [60, 160]);
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.textAlign = 'left';
    if (!fine) {
      g.fillStyle = '#5b8def'; g.font = `700 40px ${HAND}`; g.fillText('Q4 PRIORITIES', 34, 62);
      g.fillStyle = INK; g.font = `28px ${HAND}`;
      ['1. Synergy', '2. ???', '3. Potluck (Fri!)', '4. Fix the printer'].forEach((s, i) => g.fillText(s, 40, 120 + i * 44));
      g.strokeStyle = '#ef476f'; g.lineWidth = 5; g.beginPath(); g.moveTo(36, 247); g.lineTo(300, 241); g.stroke();
      // a hopeful chart
      g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.moveTo(380, 80); g.lineTo(380, 320); g.lineTo(600, 320); g.stroke();
      g.strokeStyle = '#2fa36b'; g.lineWidth = 6; g.beginPath(); g.moveTo(390, 290); g.lineTo(450, 260); g.lineTo(500, 275); g.lineTo(590, 110); g.stroke();
      g.fillStyle = '#2fa36b'; g.font = `24px ${HAND}`; g.fillText('engagement!!', 430, 360);
    } else {
      g.fillStyle = '#a82a1e'; g.font = `700 40px ${HAND}`; g.fillText('EVACUATION PLAN', 34, 62);
      g.fillStyle = INK; g.font = `28px ${HAND}`;
      ['1. Stay calm', '2. Finish standup', '3. Circle back', '4. Evacuate (Q1?)'].forEach((s, i) => g.fillText(s, 40, 120 + i * 44));
      g.strokeStyle = '#a82a1e'; g.lineWidth = 5; g.beginPath(); g.moveTo(36, 247); g.lineTo(320, 238); g.stroke();
      g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(390, 90, 200, 150);
      g.beginPath(); g.moveTo(440, 200); g.lineTo(540, 130); g.stroke(); g.beginPath(); g.moveTo(540, 130); g.lineTo(520, 132); g.moveTo(540, 130); g.lineTo(536, 148); g.stroke();
      g.fillStyle = INK; g.font = `24px ${HAND}`; g.fillText('exit (probably)', 400, 280);
    }
  });
}

/** Framed pictures on the left wall: employee of the month, a certificate, a team photo. */
export function frameTex(kind: string, fine: boolean) {
  return canvasTexture(256, 200, (g, w, h) => {
    g.fillStyle = '#fffaf0'; g.fillRect(0, 0, w, h);
    g.textAlign = 'center';
    if (kind === 'eotm') {
      g.fillStyle = '#ffd166'; g.fillRect(0, 0, w, 40);
      g.fillStyle = INK; g.font = `800 18px ${ROUND}`; g.fillText('EMPLOYEE OF THE MONTH', w / 2, 27);
      g.fillStyle = '#9bc53d'; g.beginPath(); g.ellipse(w / 2, 125, 44, 56, 0, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(w / 2 - 15, 112, 11, 0, 7); g.arc(w / 2 + 15, 112, 11, 0, 7); g.fill();
      g.fillStyle = INK; g.beginPath(); g.arc(w / 2 - 13, 114, 5, 0, 7); g.arc(w / 2 + 17, 114, 5, 0, 7); g.fill();
      g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc(w / 2, 132, 12, 0.2, Math.PI - 0.2); g.stroke();
    } else if (kind === 'cert') {
      g.strokeStyle = '#c98b5a'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20);
      g.fillStyle = INK; g.font = `italic 700 22px Georgia, serif`; g.fillText('Certificate', w / 2, 58);
      g.font = `15px Georgia, serif`; g.fillText('of Appreciation', w / 2, 82);
      g.fillStyle = '#888'; for (let i = 0; i < 3; i++) g.fillRect(50, 104 + i * 16, w - 100, 4);
      g.fillStyle = '#ef476f'; g.beginPath(); g.arc(w - 52, h - 44, 20, 0, 7); g.fill();
    } else {
      g.fillStyle = '#bde0fe'; g.fillRect(12, 12, w - 24, h - 24);
      g.fillStyle = '#9bc53d'; g.fillRect(12, h - 70, w - 24, 58);
      ['#ff8a5b', '#5bc0eb', '#b388eb', '#ffb400', '#f7aef8'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.ellipse(48 + i * 40, h - 74, 16, 24, 0, 0, 7); g.fill(); });
      g.fillStyle = INK; g.font = `700 16px ${ROUND}`; g.fillText('TEAM OFFSITE', w / 2, 40);
    }
    if (fine) { const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, 'rgba(40,16,6,0.55)'); grad.addColorStop(1, 'rgba(40,16,6,0.1)'); g.fillStyle = grad; g.fillRect(0, 0, w, h); }
  });
}

export function vendingTex(fine: boolean) {
  return canvasTexture(256, 512, (g, w, h) => {
    g.fillStyle = fine ? '#a89070' : '#e8f4ff'; g.fillRect(0, 0, w, h);
    const cols = ['#ef476f', '#ffd166', '#9bc53d', '#5b8def', '#ff8a5b', '#b388eb', '#fff'];
    for (let row = 0; row < 5; row++) {
      for (let c = 0; c < 4; c++) {
        const x = 14 + c * 60, y = 18 + row * 98;
        g.fillStyle = cols[(row * 3 + c) % cols.length]; rrect(g, x, y, 44, 62, 8); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(x + 6, y + 8, 8, 40);
      }
      g.fillStyle = '#8d99ae'; g.fillRect(8, 84 + row * 98, w - 16, 7);
    }
    if (fine) { g.fillStyle = 'rgba(60,20,6,0.3)'; g.fillRect(0, 0, w, h); }
  });
}

export function noteTex(lines: readonly string[], bg = '#fff176') {
  return canvasTexture(128, 128, (g, w) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, w);
    g.fillStyle = INK; g.font = `700 22px ${HAND}`; g.textAlign = 'center';
    lines.forEach((s, i) => g.fillText(s, w / 2, 50 + i * 30));
  });
}

/** Painted parking lot: asphalt with stall lines along z. */
export function lotTex(fine: boolean) {
  return canvasTexture(256, 512, (g, w, h) => {
    speckle(g, w, h, fine ? '#3e3230' : '#9aa3b5', 0.12, 4000, 2, 14);
    g.fillStyle = fine ? 'rgba(220,180,140,0.5)' : '#ffffff';
    for (let y = 0; y < h; y += 64) { g.fillRect(0, y, 70, 5); g.fillRect(w - 70, y, 70, 5); }
    g.fillStyle = fine ? 'rgba(220,160,60,0.5)' : '#ffd166';
    for (let y = 10; y < h; y += 64) g.fillRect(w / 2 - 3, y, 6, 34);
  }, { repeat: [1, 5] });
}

export function exitTex() {
  return canvasTexture(256, 100, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = `800 62px ${ROUND}`; g.textAlign = 'center'; g.fillText('EXIT', w / 2, 74);
  });
}

export function bannerTex() {
  return canvasTexture(1024, 192, (g, w, h) => {
    g.fillStyle = '#323a1e'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#e8f0b0'; g.lineWidth = 5; g.setLineDash([16, 10]); rrect(g, 14, 14, w - 28, h - 28, 16); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#e8f0b0'; g.textAlign = 'center'; g.font = `700 84px ${HAND}`;
    const word = 'EVERYTHING IS FINE';
    // hand-lettered: each letter bobs a little
    const r = rng(12);
    let x = w / 2 - g.measureText(word).width / 2;
    g.textAlign = 'left';
    for (const ch of word) { g.save(); g.translate(x, 128 + (r() - 0.5) * 10); g.rotate((r() - 0.5) * 0.12); g.fillText(ch, 0, 0); g.restore(); x += g.measureText(ch).width; }
    // the corner that caught
    const grad = g.createRadialGradient(w - 10, h, 10, w - 10, h, 220);
    grad.addColorStop(0, 'rgba(0,0,0,1)'); grad.addColorStop(0.35, 'rgba(20,8,2,0.9)'); grad.addColorStop(0.55, 'rgba(120,40,8,0.5)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
  });
}


/** Cubicle fabric: a soft weave, multiplied over the panels' vertex colors. */
export function fabricTex(fine: boolean) {
  return canvasTexture(256, 256, (g, w, h) => {
    speckle(g, w, h, '#ffffff', fine ? 0.14 : 0.08, 9000, 1.4, 27);
    g.fillStyle = fine ? 'rgba(30,14,6,0.08)' : 'rgba(43,45,66,0.05)';
    for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
    if (fine) soot(g, w, h * 0.6, 44, 3, 0.35, [40, 110]);
  });
}
