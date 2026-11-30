// The cooler's sounds: the jug glugging, a cup being poured, and a bloop when something turns up.

import type { Audio } from '../../sound/audio';

export function glug(audio: Audio, strength = 1) {
  const n = Math.round(2 + strength * 4);
  for (let i = 0; i < n; i++) {
    const base = 140 + Math.random() * 120;
    audio.tone(audio.sfxBus, { freq: base, to: base * (2.2 + Math.random()), dur: 0.07 + Math.random() * 0.05, vol: 0.16 * strength, at: i * (0.09 + Math.random() * 0.07) });
  }
  audio.noise(audio.sfxBus, { dur: 0.25 + strength * 0.2, type: 'lowpass', freq: 500, vol: 0.05 * strength });
}

export function bloop(audio: Audio, v = 1) {
  audio.tone(audio.sfxBus, { freq: 260, to: 880, dur: 0.12, vol: 0.22 * v });
  audio.tone(audio.sfxBus, { freq: 520, to: 1300, dur: 0.08, vol: 0.08 * v, at: 0.1 });
}

export function pour(audio: Audio) {
  audio.noise(audio.sfxBus, { dur: 1.4, type: 'bandpass', freq: 900, q: 0.8, vol: 0.12, attack: 0.1 });
  for (let i = 0; i < 6; i++) audio.tone(audio.sfxBus, { freq: 500 + i * 60, to: 700 + i * 80, dur: 0.05, vol: 0.04, at: 0.2 + i * 0.18 });
  glug(audio, 0.7);
}
