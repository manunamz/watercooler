/**
 * The time of day in the two offices: the sky out the window, the sun (or moon) through it, how much
 * the room's own lights carry, the lot's lamps and the office park's windows. The same five phases as
 * the SF room, picked the same way (from your clock, or fixed in Settings).
 */
import * as THREE from 'three';
import type { SfPhase } from '../../../shared/types';
import { phaseForHour } from '../sf/room';

export type Phase = 'dawn' | 'day' | 'golden' | 'dusk' | 'night';

export interface Daylight {
  sky: { top: number; mid: number; bottom: number; sunDir: THREE.Vector3; sunColor: number; sunSize?: number; glow: number };
  background: number;
  hemi: [number, number, number];
  ambient: number;
  sun: { color: number; intensity: number; at: [number, number, number] };
  /** How much harder the room's own key light works (the troffers carry the room at night). */
  key: number;
  /** 0–1: the lot's lamps and the office park's lit windows. */
  lamps: number;
  stars: boolean;
  /** Distance haze: it falls on the lot outside (15–40 m away) and hardly on the room, so night darkens the view, not the office. */
  fog: { color: number; density: number } | null;
  /** For the coworkers' prompt. */
  words: string;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const OFFICE: Record<Phase, Daylight> = {
  dawn: { sky: { top: 0x8a9ad8, mid: 0xffc8a8, bottom: 0xfff0dc, sunDir: v(1, 0.08, 0.45), sunColor: 0xffc070, glow: 0.55 }, background: 0xffd8c0, hemi: [0xffe8d6, 0xc9a27a, 1.2], ambient: 0.45, sun: { color: 0xffc89a, intensity: 1.5, at: [9, 2.2, 3] }, key: 1.2, lamps: 0.4, stars: false, fog: { color: 0xffd8c0, density: 0.012 }, words: 'It’s early morning, before most people are in, the sun just up over the lot.' },
  day: { sky: { top: 0x6fb6e8, mid: 0xbfe3ff, bottom: 0xe6f6ff, sunDir: v(1, 0.45, -0.5), sunColor: 0xfff2d0, glow: 0.35 }, background: 0xbfe3ff, hemi: [0xfff5e6, 0xc9a27a, 1.5], ambient: 0.5, sun: { color: 0xfff1d6, intensity: 2.0, at: [9, 6, -2] }, key: 1, lamps: 0, stars: false, fog: null, words: 'It’s the middle of the workday.' },
  golden: { sky: { top: 0x6f8fd0, mid: 0xffcf90, bottom: 0xfff0d0, sunDir: v(1, 0.1, -0.45), sunColor: 0xffb050, glow: 0.6 }, background: 0xffd6a5, hemi: [0xffe2c0, 0xc9a27a, 1.25], ambient: 0.45, sun: { color: 0xffb468, intensity: 1.9, at: [9, 2.2, -4] }, key: 1.1, lamps: 0.2, stars: false, fog: { color: 0xffd6a5, density: 0.01 }, words: 'It’s late afternoon, the low sun pouring in through the blinds.' },
  dusk: { sky: { top: 0x2a2f62, mid: 0xe8907a, bottom: 0xffc0a0, sunDir: v(1, 0.02, -0.5), sunColor: 0xff8a5a, glow: 0.6 }, background: 0xe8907a, hemi: [0xc0a8d8, 0x6a5060, 0.8], ambient: 0.35, sun: { color: 0xff8a5a, intensity: 0.9, at: [9, 1.2, -5] }, key: 1.4, lamps: 0.8, stars: false, fog: { color: 0x6a5078, density: 0.035 }, words: 'It’s after hours, the lot emptying out and the lamps coming on.' },
  night: { sky: { top: 0x070b1e, mid: 0x1c2848, bottom: 0x2a3a66, sunDir: v(1, 0.5, 0.4), sunColor: 0xdde6ff, sunSize: 0.015, glow: 0.15 }, background: 0x1c2848, hemi: [0x6a7aaa, 0x2a2430, 0.45], ambient: 0.28, sun: { color: 0x9ab0e0, intensity: 0.35, at: [9, 7, 4] }, key: 1.8, lamps: 1, stars: true, fog: { color: 0x0c1430, density: 0.06 }, words: 'It’s late at night: the building’s mostly dark and quiet, just the cooler humming and the lot lamps outside.' },
};

// the fire office keeps its red sky; night only makes it darker, with the fires carrying the room
const FINE: Record<Phase, Daylight> = {
  dawn: { ...OFFICE.dawn, sky: { top: 0x4a1408, mid: 0xc8401a, bottom: 0x3a1008, sunDir: v(1, 0.08, 0.45), sunColor: 0xffb060, sunSize: 0.06, glow: 0.7 }, background: 0x4a1a0a, hemi: [0xffb070, 0x5a2410, 1.0], ambient: 0.35, sun: { color: 0xff9a5a, intensity: 1.3, at: [9, 2.2, 3] }, key: 1, lamps: 0, stars: false, fog: { color: 0x4a1a0a, density: 0.03 }, words: 'It’s early morning; the sky outside is red with smoke.' },
  day: { ...OFFICE.day, sky: { top: 0x3c0c0a, mid: 0xa82a14, bottom: 0x2a0c06, sunDir: v(1, 0.12, -0.35), sunColor: 0xffb060, sunSize: 0.06, glow: 0.7 }, background: 0x3a1608, hemi: [0xffb070, 0x5a2410, 1.0], ambient: 0.35, sun: { color: 0xff8a4a, intensity: 1.3, at: [9, 6, -2] }, key: 1, lamps: 0, stars: false, fog: { color: 0x3a1608, density: 0.03 }, words: 'It’s the middle of the workday under a red sky.' },
  golden: { ...OFFICE.golden, sky: { top: 0x3c0c0a, mid: 0xc8401a, bottom: 0x2a0c06, sunDir: v(1, 0.08, -0.45), sunColor: 0xffa040, sunSize: 0.07, glow: 0.8 }, background: 0x4a1a0a, hemi: [0xffa060, 0x5a2410, 1.0], ambient: 0.35, sun: { color: 0xff8a3a, intensity: 1.4, at: [9, 2.2, -4] }, key: 1.1, lamps: 0, stars: false, fog: { color: 0x4a1a0a, density: 0.03 }, words: 'It’s late afternoon; the sun is a low orange disc in the smoke.' },
  dusk: { ...OFFICE.dusk, sky: { top: 0x1e0606, mid: 0x7a1e10, bottom: 0x2a0806, sunDir: v(1, 0.02, -0.5), sunColor: 0xff6a3a, sunSize: 0.05, glow: 0.6 }, background: 0x2a0c06, hemi: [0xff9050, 0x3a1608, 0.8], ambient: 0.3, sun: { color: 0xff6a3a, intensity: 0.9, at: [9, 1.2, -5] }, key: 1.25, lamps: 0, stars: false, fog: { color: 0x2a0c06, density: 0.035 }, words: 'It’s after hours; the sky is going dark red.' },
  night: { ...OFFICE.night, sky: { top: 0x100404, mid: 0x4a120a, bottom: 0x1a0604, sunDir: v(1, 0.5, 0.4), sunColor: 0xff9a6a, sunSize: 0.02, glow: 0.3 }, background: 0x1a0604, hemi: [0xff8040, 0x200804, 0.55], ambient: 0.25, sun: { color: 0xff7a4a, intensity: 0.5, at: [9, 7, 4] }, key: 1.6, lamps: 0, stars: false, fog: { color: 0x1a0604, density: 0.045 }, words: 'It’s late at night; the fires light the whole floor.' },
};

/** The phase a setting means now ('live' follows your clock), and its light for the office or the fire office. */
export function officeDaylight(setting: SfPhase, fine: boolean): Daylight & { phase: Phase } {
  const now = new Date();
  const phase = setting === 'live' ? phaseForHour(now.getHours() + now.getMinutes() / 60) : setting;
  return { ...(fine ? FINE : OFFICE)[phase], phase };
}
