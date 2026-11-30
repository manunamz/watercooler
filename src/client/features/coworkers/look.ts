// What a coworker looks like: a bean color, eyes, a mouth, a hat and what they wear, picked from a
// seed with whatever the player chose in Settings laid over it.

import * as THREE from 'three';
import type { Look } from '../../../shared/types';
import { rng } from '../../world/util';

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
