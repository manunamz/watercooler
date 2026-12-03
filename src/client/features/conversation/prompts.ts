// What a coworker is asked: who they are, where they're standing, the day's headlines, the story on
// the table (read in full, when it could be), the conversation so far and whose turn it is, in the FEEL / THINK / SAY format, and how a reply is read.

import { EMOTION_NAMES, normalizeEmotion } from '../../../shared/emotions';
import type { Character } from '../coworkers/character';
import type { Article } from '../../../shared/types';
import type { Director } from './director';
import type { Reply, Turn } from './turn';
import { describeLenses, describeTraits } from '../../../shared/personality';

export const FORMAT = `Respond in exactly this format and nothing else:
FEEL: <one word from: ${EMOTION_NAMES.join(', ')}> <intensity from 0.1 to 1.0>
THINK: <a private thought you would NOT say out loud: candid, specific, first person, under 20 words>
SAY: <what you actually say out loud: 1 to 3 short sentences of casual spoken English>`;

export function parseReply(raw: string): Reply {
  const text = raw.replace(/<think>[\s\S]*?(<\/think>|$)/gi, '').replace(/^\s*```\w*\s*/, '');
  const out: Reply = { feel: null, intensity: 0.6, think: '', say: '', sawMarkers: false };
  const fm = text.match(/FEEL\s*:\s*\**\s*([A-Za-z]+)[^\S\n]*([0-9.]+)?[^\n]*\n/i);
  if (fm) { out.feel = normalizeEmotion(fm[1]); out.intensity = Math.max(0.1, Math.min(1, parseFloat(fm[2]) || 0.6)); out.sawMarkers = true; }
  const tm = text.match(/THINK\s*:\s*([\s\S]*?)(?=\n\s*\**SAY\s*:|$)/i);
  if (tm) { out.think = tm[1].replace(/\*+/g, '').trim(); out.sawMarkers = true; }
  const sm = text.match(/SAY\s*:\s*([\s\S]*)$/i);
  if (sm) { out.say = sm[1]; out.sawMarkers = true; }
  if (!out.sawMarkers && text.length > 140) out.say = text; // model ignored the format: just speak it
  out.say = out.say.replace(/\*+/g, '').replace(/^\s*["“]|["”]\s*$/g, '').replace(/^\s*[A-Z][a-z]+:\s+/, '').replace(/\s+/g, ' ').replace(/^\s+/, '');
  return out;
}

/**
 * Whether a reply streaming in is a request to look something up (see LOOK_UP): 'wait' until it's
 * clear, then 'no', or 'yes' with the query. `done`: the reply's all in.
 */
export function lookupQuery(raw: string, done: boolean): { state: 'wait' | 'no' | 'yes'; q?: string } {
  const text = raw.replace(/<think>[\s\S]*?<\/think>/gi, '');
  if (/<think>/i.test(text)) return done ? { state: 'no' } : { state: 'wait' };
  const t = text.replace(/^[\s`*"]+/, '');
  if (!t) return done ? { state: 'no' } : { state: 'wait' };
  const m = t.match(/^SEARCH[^\S\n]*:[^\S\n]*([^\n]*)(\n)?/i);
  if (m) {
    if (!m[2] && !done) return { state: 'wait' };
    const q = m[1].replace(/^[\s<"“'*`]+|[\s>"”'*`]+$/g, '');
    return q ? { state: 'yes', q } : { state: 'no' };
  }
  // the start of "SEARCH:" still coming in
  if (!done && t.length < 7 && 'SEARCH:'.startsWith(t.toUpperCase())) return { state: 'wait' };
  return { state: 'no' };
}

export function headlines(d: Director, agent: Character) {
  if (!d.edition) return 'You haven’t looked at the news yet today.';
  const lines = d.edition.articles.slice(0, 12).map((a, i) => {
    const cur = d.topic && a.id === d.topic.id;
    const sum = (a.summary || '').slice(0, cur ? 600 : 160);
    return `${i + 1}. ${a.title} (${a.source}${a.coverage?.length > 1 ? `, also covered by ${a.coverage.length - 1} other outlets` : ''})${sum ? `: ${sum}` : ''}${cur ? '   <-- the story on the table right now' : ''}`;
  });
  let out = `Today's headlines, which you skimmed this morning (${new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}):\n${lines.join('\n')}`;
  const social = (d.social || []).slice(0, 8);
  if (social.length) {
    const cur = d.topic?.post ? d.topic : null;
    out += `\n\nPosts going around on social media that you may have scrolled past:\n${social.map((t) => `- ${t.source}: "${t.title}"${cur && t.id === cur.id ? '   <-- the post on the table right now' : ''}`).join('\n')}`;
  }
  return out;
}

/** The story on the table (or the article a post on the table links to), which they've read in full. */
function reading(topic: Article | null | undefined, text: string) {
  if (!topic || !text) return '';
  const what = topic.post ? `The post on the table links to an article, which you clicked through and read in full` : `The story on the table right now, which you read in full this morning: "${topic.title}" (${topic.source})`;
  return `${what}. Here's the article:\n"""\n${text}\n"""\nYou know what it says, so you can bring up its details, quotes and numbers, but talk about it like a person who read it, not like you're reading it out.`;
}

/** What's been looked up so far, for everyone to know. */
function lookups(d: Director) {
  return d.lookups.length ? `What's been looked up during this conversation (everyone saw it):\n${d.lookups.map((l) => `${l.by}: ${l.text}`).join('\n\n')}` : '';
}

/** The way out of the format when they may look something up first (see lookupQuery). */
const LOOK_UP = (player: string) => `If ${player} just brought up something specific you don't recognize (a person, a thing, an event) that isn't in the headlines, the article or anything said so far, you can look it up on your phone before answering: reply with only the line "SEARCH: <a short search query>" and nothing else, and you'll answer once you've seen the results. If you know enough already, just answer.`;

/**
 * What a coworker is told for `turn`, with `story`: the text of the story on the table, if it could be
 * read; `lookUp`: whether they may look something up first.
 */
export function buildPrompt(d: Director, turn: Turn, story = '', lookUp = false) {
  const a = turn.agent, s = d.s;
  const others = d.agents.filter((x) => x !== a).map((x) => `${x.spec.name} (${x.spec.role || 'coworker'})`);
  const player = s.playerName || 'You';
  const system = [
    `You are ${a.spec.name}, ${a.spec.role ? `${a.spec.role}. ` : ''}${a.spec.bio}${a.spec.beat ? ` You follow ${a.spec.beat} news more closely than most and tend to steer toward it.` : ''}`,
    // the rest of their personality: traits (or a type), and the lenses they read the news through
    a.spec.big5 ? describeTraits(a.spec.big5, a.spec.mbti) : '',
    describeLenses(a.spec.lenses),
    `You're standing around the office water cooler making small talk about today's news with ${others.length ? `${others.join(', ')} and ` : ''}${player}, a coworker.`,
    d.ctx.rooms.current?.flavor || '',
    'Talk like a real person at work: short, casual, specific, a bit of personality. Have genuine opinions that fit your character, and feel free to disagree, tease, ask questions, or change your mind. Be a decent coworker. Only claim facts that are in the headlines, the article you read, or common knowledge; if you don’t know details, say so like a person would. No emojis, no markdown, no stage directions, never mention being an AI.',
    headlines(d, a),
    reading(turn.topic || d.topic, story),
    lookups(d),
    FORMAT,
  ].filter(Boolean).join('\n\n');

  const recent = d.history.slice(-14).map((h) => `${h.name}: ${h.text}`).join('\n');
  const prev = d.history[d.history.length - 1];
  let ask: string;
  const topic = turn.topic || d.topic;
  const groupLabel = (group: Character[] | 'all', me: Character) => group === 'all' ? 'everyone' : `you and ${group.filter((g) => g !== me).map((g) => g.spec.name).join(' and ')}`;
  // a story from the paper, or a post someone saw scrolling
  const about = topic?.post ? `this post you saw on your phone, by ${topic.source}: "${topic.post.text.slice(0, 400)}"` : `this story: "${topic?.title}"`;
  switch (turn.kind) {
    case 'open': ask = `You just walked up to the water cooler. Greet ${player} casually and bring up ${about}. Say what you heard and what you make of it.`; break;
    case 'newtopic': ask = topic?.post ? `There's been a lull. Bring up ${about}. Mention it naturally, like you were scrolling this morning, and say what you make of it.` : `There's been a lull. Bring up a different story from today's headlines, naturally, like you saw it this morning: "${topic?.title}".`; break;
    case 'followup': ask = `Jump in after ${prev?.name || 'them'}: react to what was just said. Agree, push back, add something, or crack a joke. Don't repeat points already made.`; break;
    case 'event': ask = `Something weird just happened: ${turn.label} appeared in the water cooler jug for a few seconds and then vanished. React in one short line, in character.`; break;
    case 'answer': ask = `${player} asked ${groupLabel(turn.group!, a)}, and ${prev?.name || 'someone'} just answered. Now give ${player} your own answer: you can build on or disagree with what's been said, but don't repeat it.`; break;
    default: ask = `${prev?.name || player} just spoke. Respond, mostly to ${player}, in character.${turn.group ? ` ${player} was asking ${groupLabel(turn.group, a)}, so others will answer too; just give yours.` : ''}`;
  }
  const prompt = `${recent ? `The conversation so far:\n${recent}\n\n` : 'Nobody has said anything yet.\n\n'}It's your turn, ${a.spec.name}. ${ask}\n\n${FORMAT}${lookUp ? `\n\n${LOOK_UP(player)}` : ''}`;
  return { system, prompt };
}
