// Demo mode: scripted coworkers, so the game works before any model is set up.
// Output uses the same FEEL / THINK / SAY format the real models are asked for.

import { reactTo } from '../../../shared/emotions';
import type { AgentSpec, Article } from '../../../shared/types';
import { lensLine } from '../../../shared/lenses';
import { pickLens } from '../../../shared/personality';

const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

const TAKES: Record<string, string[]> = {
  concerned: ['That’s rough. I hope the people involved are okay.', 'Yeah, that one sat with me this morning.', 'It’s a lot, honestly.'],
  worried: ['That kind of thing makes me nervous, not gonna lie.', 'I keep wondering who’s next.', 'I didn’t sleep great after reading that.'],
  skeptical: ['I’ll believe it when I see the details.', 'Headline sounds bigger than the story, I bet.', 'Feels like we’re only getting half of it.'],
  amused: ['You genuinely cannot make this stuff up.', 'I laughed, then felt bad about laughing.', 'Somebody’s intern wrote that headline.'],
  excited: ['Honestly? That’s kind of huge.', 'Okay, that’s actually good news for once.', 'I love that for us.'],
  thoughtful: ['I keep going back and forth on what it means.', 'It’s more complicated than the headline, probably.', 'Interesting timing, though.'],
  curious: ['Wait, does anyone know how that actually works?', 'I want to know what happens next with that.', 'Who even decides that kind of thing?'],
  hopeful: ['Maybe it turns out fine. Stranger things have happened.', 'I’m choosing optimism today.', 'Could be the start of something better.'],
  calm: ['Anyway. It’ll be fine.', 'Everything’s fine, honestly.', 'We’ve been through worse.'],
};

const THOUGHTS = [
  'I only read the headline, please don’t ask follow-ups.', 'Is it lunch yet?', 'I should text my sister about this.',
  'I hope nobody can tell I was doomscrolling at 2am.', 'Say something smart. Something smart.', 'I have a meeting in four minutes.',
  'Do I actually believe that, or do I just want to?', 'This cup of water is the best part of my day.',
  'Why do I feel like I’ve had this exact conversation before?', 'Note to self: actually read past the headline next time.',
];

const ACKS = ['Ha, fair.', 'Yeah, I hear you.', 'Hm, maybe.', 'Totally.', 'Right?', 'Okay, but', 'See, that’s the thing.', 'Honestly,'];

function shortTitle(t: string | undefined) {
  const words = String(t || 'that story').split(/\s+/);
  return words.length > 10 ? `${words.slice(0, 10).join(' ')}…` : words.join(' ');
}

/** What a demo line is about: who says it, what kind of turn, and what was said last. */
export interface MockOptions {
  persona: Pick<AgentSpec, 'temperament' | 'quips' | 'lenses'>;
  kind: string;
  topic?: Pick<Article, 'title'> | null;
  lastLine?: { name: string; text: string };
  player: string;
  label?: string;
  fine: boolean;
}

export function mockReply({ persona, kind, topic, lastLine, player, label, fine }: MockOptions) {
  const base = reactTo(`${topic?.title || ''} ${lastLine?.text || ''}`, persona.temperament);
  let emotion: string = TAKES[base.emotion] ? base.emotion : pick(['thoughtful', 'skeptical', 'concerned', 'amused', 'curious']);
  if (fine && Math.random() < 0.35) emotion = 'calm';
  const take = pick(TAKES[emotion]);
  const quip = Math.random() < 0.45 && persona.quips?.length ? ` ${pick(persona.quips)}` : '';
  let say: string;
  if (kind === 'event') {
    say = pick([`Did... did anyone else just see ${label} in the water cooler?`, `Okay, I’m not drinking from that today. That was ${label}.`, `So we’re all just going to ignore ${label}? Cool. Cool cool cool.`]);
    emotion = pick(['surprised', 'amused', 'confused']);
  } else if (kind === 'open') {
    say = `Morning, ${player}. Did you see the thing about “${shortTitle(topic?.title)}”? ${take}${quip}`;
  } else if (kind === 'newtopic') {
    say = `${pick(['Totally different subject, but', 'Speaking of the news,', 'Oh, also,'])} did anyone catch “${shortTitle(topic?.title)}”? ${take}`;
  } else if (kind === 'followup') {
    say = `${pick(ACKS)} ${lastLine ? `${lastLine.name}’s got a point. ` : ''}${take}${quip}`;
  } else {
    const q = /\?\s*$/.test(lastLine?.text || '');
    say = `${q ? pick(['Good question.', 'Ooh.', 'Hmm.']) : pick(ACKS)} ${take}${quip}${Math.random() < 0.3 ? ` What do you think, ${player}?` : ''}`;
  }
  // now and then they answer through their lens instead (a fact-check, a TL;DR, the hole, the framing…)
  const lens = kind === 'event' ? null : pickLens(persona.lenses);
  if (lens) say = kind === 'open' ? `Morning, ${player}. ${lensLine(lens, topic)}` : lensLine(lens, topic);
  const intensity = (0.45 + Math.random() * 0.45).toFixed(1);
  return `FEEL: ${emotion} ${intensity}\nTHINK: ${pick(THOUGHTS)}\nSAY: ${say.replace(/\s+/g, ' ').trim()}`;
}

export async function* streamMock(text: string, signal?: AbortSignal): AsyncGenerator<string> {
  await new Promise((r) => setTimeout(r, 500 + Math.random() * 900));
  for (let i = 0; i < text.length; i += 4) {
    if (signal?.aborted) return;
    yield text.slice(i, i + 4);
    await new Promise((r) => setTimeout(r, 18));
  }
}
