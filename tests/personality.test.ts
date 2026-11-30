// Personality: MBTI sets the traits, traits set the temperament and how talkative someone is, and
// the prompt says it all in words (only what's notably high or low).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { big5FromMbti, describeLenses, describeTraits, mainLens, pickLens, PERSONA_TRAITS, talkiness, temperamentFrom } from '../src/shared/personality';
import { LENSES, lensLine } from '../src/shared/lenses';
import { PERSONAS } from '../src/shared/personas';

test('an MBTI type sets four traits and keeps neuroticism', () => {
  const b = big5FromMbti('ENFJ', { o: 0.5, c: 0.5, e: 0.5, a: 0.5, n: 0.9 });
  assert.ok(b.e > 0.6 && b.o > 0.6 && b.a > 0.6 && b.c > 0.6);
  assert.equal(b.n, 0.9);
  const i = big5FromMbti('ISTP');
  assert.ok(i.e < 0.4 && i.o < 0.5 && i.a < 0.5 && i.c < 0.4);
});

test('traits become temperament and talkiness', () => {
  const kind = temperamentFrom({ o: 0.5, c: 0.5, e: 0.5, a: 0.9, n: 0.1 });
  const prickly = temperamentFrom({ o: 0.5, c: 0.5, e: 0.5, a: 0.1, n: 0.9 });
  assert.ok(kind.warmth! > prickly.warmth! && kind.cynicism! < prickly.cynicism! && kind.anxiety! < prickly.anxiety!);
  assert.ok(talkiness({ o: 0.5, c: 0.5, e: 0.9, a: 0.5, n: 0.5 }) > talkiness({ o: 0.5, c: 0.5, e: 0.1, a: 0.5, n: 0.5 }));
});

test('the prompt mentions only notable traits, and lenses strongly first', () => {
  assert.equal(describeTraits({ o: 0.5, c: 0.5, e: 0.5, a: 0.5, n: 0.5 }), '');
  assert.match(describeTraits({ o: 0.9, c: 0.5, e: 0.2, a: 0.5, n: 0.5 }, 'INTP'), /INTP.*curious.*quiet/s);
  const text = describeLenses({ factcheck: 1, tinfoil: 2 });
  assert.ok(text.indexOf('tinfoil') < text.indexOf('fact-checker'));
  assert.match(text, /never make real conspiracy claims/);
  assert.equal(describeLenses({}), '');
});

test('every preset has a personality; lens picks and badges follow the mix', () => {
  for (const p of PERSONAS) assert.ok(PERSONA_TRAITS[p.key], p.key);
  assert.equal(pickLens({}), null);
  assert.equal(pickLens({ tldr: 2 }, 1)?.id, 'tldr');
  assert.equal(mainLens({ tldr: 1, argument: 2 })?.id, 'argument');
});

test('every lens has demo lines that fill in the story', () => {
  for (const l of LENSES) {
    assert.ok(l.lines.length >= 3 && l.prompt.length > 80, l.id);
    const line = lensLine(l, { title: 'Senate passes stopgap bill', coverage: ['NPR', 'Fox News'] });
    assert.ok(!/\{[tn]\}/.test(line), line);
  }
});
