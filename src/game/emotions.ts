// Facial targets per emotion. Each value is the full-intensity offset from
// neutral; Character blends toward neutral + target * intensity.
//
// browIn/browOut: raise (+) or lower (-) the inner/outer ends of the brows
// browAsym: one brow up, the other down (skeptical)
// lidUp: upper lids lowered (+) or wide (-); lidLow: lower lids raised (squint)
// smile: mouth corners up (+) or down (-); open: jaw; width: mouth width; mouthAsym: smirk
// tilt: head roll; nod: head pitch (+ = down); lean: torso forward
// blush, sweat: overlays; gaze: 'away' | 'down' | 'up' looks away from the speaker
// pose: arm pose while feeling it

import type { Temperament } from '../shared/types.js';

/** A face's offsets from neutral (see the list above). */
export interface FaceTargets {
  browIn?: number;
  browOut?: number;
  browAsym?: number;
  lidUp?: number;
  lidLow?: number;
  smile?: number;
  open?: number;
  width?: number;
  mouthAsym?: number;
  tilt?: number;
  nod?: number;
  lean?: number;
  blush?: number;
  blushColor?: 'red';
  sweat?: number;
  gaze?: 'away' | 'down' | 'up';
  pose?: Pose;
}

/** How the arms are held. */
export type Pose = 'cup' | 'talk' | 'gesture' | 'chin' | 'crossed' | 'shrug' | 'fidget' | 'sip';

export const EMOTIONS = {
  neutral: {},
  happy: { smile: 0.8, lidLow: 0.35, browIn: 0.1, browOut: 0.15, blush: 0.15, nod: -0.05 },
  amused: { smile: 0.65, open: 0.25, lidLow: 0.45, tilt: 0.12, browOut: 0.2, mouthAsym: 0.15 },
  excited: { smile: 0.9, open: 0.45, browIn: 0.5, browOut: 0.5, lidUp: -0.3, lean: 0.25, blush: 0.25, pose: 'gesture' },
  curious: { browIn: 0.35, browAsym: 0.5, tilt: 0.2, lean: 0.18, smile: 0.1 },
  thoughtful: { browIn: -0.3, browOut: 0.1, lidUp: 0.2, smile: -0.05, mouthAsym: 0.2, gaze: 'up', pose: 'chin' },
  skeptical: { browAsym: 0.85, lidLow: 0.35, smile: -0.15, mouthAsym: 0.55, tilt: -0.1, nod: -0.06, pose: 'crossed' },
  concerned: { browIn: 0.6, browOut: -0.3, smile: -0.3, lidUp: 0.05, lean: 0.1 },
  worried: { browIn: 0.95, browOut: -0.4, smile: -0.4, open: 0.08, sweat: 0.7, lidUp: -0.1, pose: 'fidget' },
  sad: { browIn: 0.75, browOut: -0.5, lidUp: 0.4, smile: -0.6, nod: 0.22, gaze: 'down' },
  angry: { browIn: -1, browOut: 0.35, lidLow: 0.4, lidUp: 0.12, smile: -0.5, open: 0.12, width: -0.1, blush: 0.45, blushColor: 'red', lean: 0.2, pose: 'gesture' },
  disgusted: { browIn: -0.6, browOut: -0.1, lidLow: 0.6, smile: -0.45, mouthAsym: 0.6, nod: -0.1, tilt: -0.15 },
  surprised: { browIn: 0.8, browOut: 0.8, lidUp: -0.45, open: 0.55, width: -0.15, nod: -0.1 },
  shocked: { browIn: 1, browOut: 1, lidUp: -0.55, open: 0.95, width: -0.2, lean: -0.15, nod: -0.12 },
  embarrassed: { smile: 0.3, blush: 0.95, gaze: 'down', sweat: 0.4, tilt: 0.2, browIn: 0.45, browOut: -0.1 },
  smug: { smile: 0.45, mouthAsym: 0.7, lidUp: 0.35, browOut: 0.3, browAsym: 0.2, nod: -0.15, tilt: 0.1, pose: 'crossed' },
  bored: { lidUp: 0.5, smile: -0.1, gaze: 'away', tilt: 0.2, browIn: -0.1 },
  confused: { browAsym: 0.7, browIn: 0.4, open: 0.12, tilt: 0.28, mouthAsym: 0.35, pose: 'shrug' },
  hopeful: { browIn: 0.5, browOut: 0.1, smile: 0.4, lidUp: -0.1, nod: -0.08 },
  calm: { smile: 0.45, lidUp: 0.3, browIn: 0.1, browOut: 0.05 },
} satisfies Record<string, FaceTargets>;

export type Emotion = keyof typeof EMOTIONS;

const isEmotion = (w: string): w is Emotion => w in EMOTIONS;

export const EMOTION_NAMES = (Object.keys(EMOTIONS) as Emotion[]).filter((e) => e !== 'neutral');

export const EMOTION_EMOJI: Record<Emotion, string> = {
  neutral: '😐', happy: '😊', amused: '😄', excited: '🤩', curious: '🤔', thoughtful: '💭', skeptical: '🤨',
  concerned: '😟', worried: '😰', sad: '😢', angry: '😠', disgusted: '🤢', surprised: '😮', shocked: '😱',
  embarrassed: '😳', smug: '😏', bored: '🥱', confused: '😕', hopeful: '🙂', calm: '🙂',
};

const ALIASES: Record<string, Emotion> = {
  joy: 'happy', glad: 'happy', pleased: 'happy', delighted: 'happy', content: 'calm', relaxed: 'calm', fine: 'calm',
  laughing: 'amused', entertained: 'amused', thrilled: 'excited', enthusiastic: 'excited', interested: 'curious',
  intrigued: 'curious', pensive: 'thoughtful', reflective: 'thoughtful', doubtful: 'skeptical', unconvinced: 'skeptical',
  wary: 'skeptical', anxious: 'worried', nervous: 'worried', afraid: 'worried', scared: 'worried', fearful: 'worried',
  uneasy: 'concerned', troubled: 'concerned', unhappy: 'sad', disappointed: 'sad', somber: 'sad', melancholy: 'sad',
  mad: 'angry', annoyed: 'angry', frustrated: 'angry', irritated: 'angry', outraged: 'angry', grossed: 'disgusted',
  astonished: 'surprised', amazed: 'surprised', stunned: 'shocked', horrified: 'shocked', awkward: 'embarrassed',
  sheepish: 'embarrassed', proud: 'smug', satisfied: 'smug', unimpressed: 'bored', indifferent: 'bored', puzzled: 'confused',
  perplexed: 'confused', optimistic: 'hopeful', wistful: 'hopeful', sympathetic: 'concerned', empathetic: 'concerned',
};

export function normalizeEmotion(raw: unknown): Emotion {
  const w = String(raw || '').toLowerCase().replace(/[^a-z]/g, '');
  if (isEmotion(w)) return w;
  if (ALIASES[w]) return ALIASES[w];
  for (const k of Object.keys(EMOTIONS) as Emotion[]) if (w.startsWith(k.slice(0, 5))) return k;
  for (const [k, v] of Object.entries(ALIASES)) if (w.startsWith(k.slice(0, 5))) return v;
  return 'neutral';
}

// Tiny lexicon so listeners react to what was just said without an extra LLM call.
const LEX = {
  pos: /\b(great|love|awesome|good news|amazing|happy|win|wins|won|cool|nice|finally|hope|hopeful|excited|fun|lol|haha|ha|glad|beautiful|best|record high|breakthrough|celebrat\w*)\b/gi,
  neg: /\b(terrible|awful|sad|tragic|died|dead|death|killed|crash|war|attack|disaster|worse|worst|scary|fear|afraid|crisis|lost|layoffs?|fired|recession|shooting|victims?|fire|flood|storm|hurricane|collapse)\b/gi,
  anger: /\b(ridiculous|outrage\w*|unbelievable|insane|corrupt\w*|scam|absurd|furious|unacceptable|disgrace\w*)\b/gi,
  doubt: /\b(really\?|doubt|skeptic\w*|source\?|allegedly|claims?|supposedly|hmm|not sure|i don'?t buy|conspiracy)\b/gi,
  surprise: /\b(wow|whoa|what\?!|no way|seriously|wait|holy|can'?t believe|shocking|huh)\b/gi,
  joke: /(haha|lol|😂|kidding|joke|\bjk\b)/gi,
};

export function reactTo(text: string, temperament: Temperament = {}): { emotion: Emotion; intensity: number } {
  const count = (re: RegExp) => (text.match(re) || []).length;
  const pos = count(LEX.pos), neg = count(LEX.neg), anger = count(LEX.anger), doubt = count(LEX.doubt), sur = count(LEX.surprise), joke = count(LEX.joke);
  const { warmth = 0.5, cynicism = 0.3, anxiety = 0.3 } = temperament;
  const scores: Partial<Record<Emotion, number>> = {
    amused: joke * 1.4 + pos * 0.3 * warmth,
    happy: pos * (0.6 + warmth * 0.5),
    concerned: neg * (0.5 + warmth * 0.5),
    worried: neg * anxiety * 0.9,
    skeptical: doubt * 0.9 + cynicism * 0.6,
    surprised: sur * 0.9,
    angry: anger * (0.4 + cynicism * 0.4),
    thoughtful: 0.45,
    curious: text.includes('?') ? 0.6 : 0.2,
  };
  let best: Emotion = 'thoughtful', bestV = -1;
  for (const [k, v] of Object.entries(scores) as [Emotion, number][]) {
    const jittered = v + Math.random() * 0.35;
    if (jittered > bestV) { best = k; bestV = jittered; }
  }
  return { emotion: best, intensity: Math.min(0.8, 0.3 + bestV * 0.25) };
}
