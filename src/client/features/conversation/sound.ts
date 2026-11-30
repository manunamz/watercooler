// Babble: the voice of a coworker who talks in text, a soft blip per vowel, pitched per character.

import type { Audio } from '../../sound/audio';

export function blip(audio: Audio, pitch = 1, ch = 'a') {
  if (!audio.ctx) return;
  const v = 'aeiou'.indexOf(ch.toLowerCase());
  const f = 180 * pitch * (1 + (v < 0 ? 0 : v) * 0.06) * (0.96 + Math.random() * 0.08);
  audio.tone(audio.voiceBus, { freq: f, to: f * 0.92, dur: 0.06, vol: 0.07, type: 'triangle' });
}
