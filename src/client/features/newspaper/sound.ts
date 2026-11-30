// The paper rustling as it opens, closes and turns a page.

import type { Audio } from '../../sound/audio';

export function rustle(audio: Audio) {
  for (let i = 0; i < 3; i++) audio.noise(audio.sfxBus, { dur: 0.08 + Math.random() * 0.1, type: 'bandpass', freq: 2500 + Math.random() * 2500, q: 0.6, vol: 0.14, at: i * 0.05 });
}
