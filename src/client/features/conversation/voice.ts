// Saying a line: typed out at reading pace for a coworker who talks in text, or voiced a sentence at
// a time (Kokoro, else the system voice) for one who speaks, with the mouth following along.

import type { Director } from './director';
import { blip } from './sound';
import type { Playing, Sentence, Turn } from './turn';

// Text agents: typed out at reading pace, mouth from the letters, soft babble.
export function revealText(d: Director, turn: Turn, dt: number) {
  const p = turn.parsed!, a = turn.agent;
  const backlog = p.say.length - turn.revealed;
  const rate = backlog > 120 ? 30 : backlog > 60 ? 22 : 16;
  const before = Math.floor(turn.revealed);
  turn.revealed = Math.min(p.say.length, turn.revealed + rate * dt);
  for (let i = before; i < Math.floor(turn.revealed); i++) {
    const ch = p.say[i];
    a.setTalkChar(ch);
    if (d.s.babble && 'aeiouy'.includes(ch.toLowerCase()) && Math.random() < 0.7) blip(d.audio, a.spec.pitch || 1, ch);
  }
}

export function speaks(d: Director, turn: Turn) { return turn.agent.spec.mode === 'speech' && !!d.audio.ctx; }

// Cut finished sentences off the streaming SAY text and start voicing them.
export function pumpSentences(d: Director, turn: Turn) {
  const say = turn.parsed?.say || '';
  turn.sents ||= []; turn.cut ||= 0;
  const re = /[^.!?…]+[.!?…]+["”’)]*(\s+|$)/g;
  re.lastIndex = turn.cut;
  let m: RegExpExecArray | null;
  while ((m = re.exec(say))) {
    if (!/\s$/.test(m[0]) && !turn.streamDone) break;
    turn.sents.push(voiceSentence(d, turn, say, m.index, m.index + m[0].length));
    turn.cut = m.index + m[0].length;
    if (turn.cut >= say.length) break;
  }
  if (turn.streamDone && say.slice(turn.cut).trim()) { turn.sents.push(voiceSentence(d, turn, say, turn.cut, say.length)); turn.cut = say.length; }
}

export function voiceSentence(d: Director, turn: Turn, say: string, start: number, end: number) {
  const sent: Sentence = { start, end, text: say.slice(start, end).trim(), state: 'system', buffer: null };
  const spec = turn.agent.spec;
  if (d.s.ttsEngine !== 'system' && d.speech.ttsReady) {
    sent.state = 'synth';
    d.speech.synth(sent.text, { voice: spec.voice || 'af_heart', speed: spec.speed || 1 })
      .then((b) => { sent.buffer = b; sent.state = 'ready'; })
      .catch(() => { sent.state = 'system'; });
  }
  return sent;
}

export function playSpeech(d: Director, turn: Turn, t: number) {
  const a = turn.agent, ctx = d.audio.ctx!;
  turn.playIdx ||= 0;
  if (!turn.playing) {
    const sent = turn.sents?.[turn.playIdx];
    if (!sent || sent.state === 'synth') { a.talkTarget = 0; return; }
    if (sent.state === 'ready') {
      if (!d.analyser) {
        d.analyser = ctx.createAnalyser(); d.analyser.fftSize = 512;
        d.analyser.connect(d.audio.voiceBus);
        d.wave = new Float32Array(d.analyser.fftSize);
      }
      const src = ctx.createBufferSource(); src.buffer = sent.buffer;
      src.connect(d.analyser); src.start();
      turn.playing = { sent, t0: t, dur: sent.buffer!.duration, src };
      src.onended = () => { if (turn.playing?.src === src) turn.playing.ended = true; };
      turn.stopAudio = () => { try { src.stop(); } catch { /* done */ } };
    } else {
      const est = Math.max(0.8, sent.text.length / 14);
      const pr = d.audio.speak(sent.text, { pitch: a.spec.pitch || 1, voiceIndex: d.agents.indexOf(a) * 3 + 1, rate: a.spec.speed || 1 });
      const playing: Playing = { sent, t0: t, dur: est, system: true, waiting: !!pr };
      if (pr) pr.then(() => { playing.ended = true; });
      turn.playing = playing;
    }
  }
  const pl = turn.playing;
  const prog = Math.min(1, (t - pl.t0) / pl.dur);
  turn.revealed = Math.max(turn.revealed, pl.sent.start + (pl.sent.end - pl.sent.start) * prog);
  if (pl.system) {
    const ch = turn.parsed!.say[Math.floor(turn.revealed)] || ' ';
    if (Math.random() < 0.5) a.setTalkChar(ch);
    if (prog >= 1 && pl.waiting) a.talkTarget = 0.15 + Math.random() * 0.3;
  } else {
    const wave = d.wave!;
    d.analyser!.getFloatTimeDomainData(wave);
    let sum = 0; for (let i = 0; i < wave.length; i++) sum += wave[i] * wave[i];
    a.talkTarget = Math.min(1, Math.sqrt(sum / wave.length) * 7);
  }
  if (pl.ended || (pl.system && !pl.waiting && prog >= 1)) {
    turn.revealed = Math.max(turn.revealed, pl.sent.end);
    turn.playing = null; turn.playIdx++;
  }
}
