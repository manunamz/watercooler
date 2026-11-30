/**
 * A coworker's personality, as a blend: the work role and bio they already have, Big Five traits
 * (which an MBTI type can set in one go), and the lenses they lean into (see lenses.ts), each
 * sometimes or strongly. It all becomes a few lines of their prompt; the traits also set how they
 * react to what's said (their temperament) and how readily they jump into the conversation.
 */
import { LENS_BY_ID, LENSES, type LensId } from './lenses.js';
import type { Temperament } from './types.js';

/** The Big Five, 0 to 1 each: openness, conscientiousness, extraversion, agreeableness, neuroticism. */
export interface Big5 { o: number; c: number; e: number; a: number; n: number }

/** How much a coworker leans into a lens: 1 sometimes, 2 strongly. */
export type LensMix = Partial<Record<Exclude<LensId, ''>, 1 | 2>>;

export const TRAITS: readonly { key: keyof Big5; name: string; low: string; high: string }[] = [
  { key: 'o', name: 'Openness', low: 'sticks to what they know and is wary of new ideas', high: 'curious and drawn to new ideas' },
  { key: 'c', name: 'Conscientiousness', low: 'easygoing about details and plans', high: 'organized, careful and detail-minded' },
  { key: 'e', name: 'Extraversion', low: 'quiet and reserved, speaks up when it counts', high: 'outgoing and talkative, quick to jump in' },
  { key: 'a', name: 'Agreeableness', low: 'blunt and happy to argue', high: 'warm, tactful and keen to get along' },
  { key: 'n', name: 'Neuroticism', low: 'calm and hard to rattle', high: 'easily worried and quick to feel things' },
];

export const MBTI_TYPES = ['INTJ', 'INTP', 'ENTJ', 'ENTP', 'INFJ', 'INFP', 'ENFJ', 'ENFP', 'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ', 'ISTP', 'ISFP', 'ESTP', 'ESFP'] as const;

/** The Big Five an MBTI type suggests (E/I → extraversion, N/S → openness, F/T → agreeableness, J/P → conscientiousness); neuroticism isn't in MBTI, so it stays. */
export function big5FromMbti(type: string, from: Big5 = { o: 0.5, c: 0.5, e: 0.5, a: 0.5, n: 0.4 }): Big5 {
  const t = type.toUpperCase();
  return {
    e: t[0] === 'E' ? 0.75 : 0.3,
    o: t[1] === 'N' ? 0.75 : 0.4,
    a: t[2] === 'F' ? 0.72 : 0.4,
    c: t[3] === 'J' ? 0.75 : 0.35,
    n: from.n,
  };
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));

/** How the traits show on their face (the temperament reactTo reads). */
export function temperamentFrom(b: Big5): Temperament {
  return {
    warmth: clamp(0.15 + 0.7 * b.a + 0.15 * b.e),
    cynicism: clamp(0.95 - 0.6 * b.a - 0.25 * b.o),
    anxiety: clamp(b.n),
  };
}

/** How readily they jump in: a weight for picking who speaks next. */
export function talkiness(b?: Big5): number {
  return b ? 0.4 + b.e * 1.2 : 1;
}

/** The traits in words, for their prompt (only what's notably high or low). */
export function describeTraits(b: Big5, mbti?: string): string {
  const said = TRAITS.map((t) => (b[t.key] >= 0.65 ? t.high : b[t.key] <= 0.35 ? t.low : '')).filter(Boolean);
  const type = mbti ? `You come across as an ${mbti} type. ` : '';
  return said.length ? `${type}Personality: you're ${said.join('; ')}.` : type.trim();
}

/** The lenses they lean into, for their prompt: strongly first. */
export function describeLenses(mix: LensMix | undefined): string {
  const on = LENSES.filter((l) => mix?.[l.id]).sort((x, y) => (mix![y.id]! - mix![x.id]!));
  if (!on.length) return '';
  return on.map((l) => `${mix![l.id] === 2 ? 'Your main lens' : 'Sometimes you also'} (${l.name.toLowerCase()}): ${l.prompt}`).join('\n');
}

/** A lens to answer in for a demo line, weighted by how strongly they lean into each; null for none. */
export function pickLens(mix: LensMix | undefined, chance = 0.55) {
  const on = Object.entries(mix || {}).filter(([, w]) => w) as [Exclude<LensId, ''>, 1 | 2][];
  if (!on.length || Math.random() > chance) return null;
  let r = Math.random() * on.reduce((n, [, w]) => n + w, 0);
  for (const [id, w] of on) { if ((r -= w) <= 0) return LENS_BY_ID[id]; }
  return LENS_BY_ID[on[0][0]];
}

/** The lens they lean into most (for the icon on their name tag), or null. */
export function mainLens(mix: LensMix | undefined) {
  const on = Object.entries(mix || {}).filter(([, w]) => w).sort((x, y) => (y[1] as number) - (x[1] as number));
  return on.length ? LENS_BY_ID[on[0][0]] : null;
}

/** Each preset's personality: type, traits and lenses. */
export const PERSONA_TRAITS: Record<string, { mbti: string; big5: Big5; lenses: LensMix }> = {
  dana: { mbti: 'ISTJ', big5: { o: 0.45, c: 0.8, e: 0.4, a: 0.45, n: 0.25 }, lenses: { argument: 1, tldr: 1 } },
  priya: { mbti: 'INTP', big5: { o: 0.85, c: 0.6, e: 0.45, a: 0.6, n: 0.3 }, lenses: { factcheck: 2 } },
  marcus: { mbti: 'ESFP', big5: { o: 0.6, c: 0.4, e: 0.9, a: 0.85, n: 0.15 }, lenses: {} },
  gloria: { mbti: 'ESTJ', big5: { o: 0.4, c: 0.85, e: 0.65, a: 0.7, n: 0.2 }, lenses: { tldr: 2 } },
  theo: { mbti: 'INFP', big5: { o: 0.9, c: 0.4, e: 0.55, a: 0.75, n: 0.8 }, lenses: { narrative: 2 } },
  walt: { mbti: 'ISTP', big5: { o: 0.55, c: 0.5, e: 0.5, a: 0.5, n: 0.35 }, lenses: { tinfoil: 2, argument: 1 } },
  sam: { mbti: 'INTJ', big5: { o: 0.7, c: 0.7, e: 0.2, a: 0.4, n: 0.2 }, lenses: { argument: 2 } },
  rosa: { mbti: 'ENFJ', big5: { o: 0.65, c: 0.6, e: 0.75, a: 0.9, n: 0.4 }, lenses: { narrative: 1 } },
};
