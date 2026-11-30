// All sound is synthesized: no assets to load, nothing to license.

import type { AudioSettings } from './shared/types.js';

/** Which room's bed of sound and music is playing. */
export type Ambience = 'office' | 'fancy' | 'fire';

interface NoiseOpts {
  dur?: number;
  type?: BiquadFilterType;
  freq?: number;
  q?: number;
  vol?: number;
  attack?: number;
  at?: number;
}

interface ToneOpts {
  freq?: number;
  to?: number | null;
  dur?: number;
  type?: OscillatorType;
  vol?: number;
  attack?: number;
  at?: number;
  release?: number | null;
}

export class Audio {
  /** Made on the first click (browsers start audio only after one); null until then. */
  ctx: AudioContext | null;
  settings: AudioSettings;
  ambienceNodes: AudioNode[];
  timers: ReturnType<typeof setTimeout>[];
  kind: Ambience | null;
  voices: SpeechSynthesisVoice[];
  muted?: boolean;
  master!: GainNode;
  sfxBus!: GainNode;
  ambBus!: GainNode;
  musicBus!: GainNode;
  voiceBus!: GainNode;
  noiseBuf!: AudioBuffer;

  constructor() {
    this.ctx = null;
    this.settings = { master: 0.7, sfx: 0.8, ambience: 0.5, music: 0.3, voiceVol: 0.8 };
    this.ambienceNodes = [];
    this.timers = [];
    this.kind = null;
    this.voices = [];
    if ('speechSynthesis' in window) {
      const load = () => { this.voices = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang)); };
      load(); speechSynthesis.onvoiceschanged = load;
    }
  }

  unlock() {
    if (!this.ctx) {
      const C: typeof AudioContext | undefined = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!C) return;
      this.ctx = new C();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.sfxBus = this.gain(this.master); this.ambBus = this.gain(this.master); this.musicBus = this.gain(this.master); this.voiceBus = this.gain(this.master);
      this.noiseBuf = this.makeNoise();
      this.apply();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  gain(to: AudioNode, v = 1) { const g = this.ctx!.createGain(); g.gain.value = v; g.connect(to); return g; }

  configure(s: Partial<AudioSettings>) { Object.assign(this.settings, s); this.apply(); }

  apply() {
    if (!this.ctx) return;
    const s = this.settings;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : s.master, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(s.sfx, t, 0.05);
    this.ambBus.gain.setTargetAtTime(s.ambience * 0.6, t, 0.05);
    this.musicBus.gain.setTargetAtTime(s.music * 0.5, t, 0.2);
    this.voiceBus.gain.setTargetAtTime(s.voiceVol, t, 0.05);
  }

  setMuted(m: boolean) { this.muted = m; this.apply(); if (m && 'speechSynthesis' in window) speechSynthesis.cancel(); }

  makeNoise() {
    const ctx = this.ctx!;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = w * 0.5 + last * 3; }
    return buf;
  }

  noise(dest: AudioNode, { dur = 0.2, type = 'bandpass', freq = 1000, q = 1, vol = 0.3, attack = 0.005, at = 0 }: NoiseOpts = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain(); g.gain.value = 0;
    g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }

  tone(dest: AudioNode, { freq = 440, to = null, dur = 0.15, type = 'sine', vol = 0.2, attack = 0.005, at = 0, release = null }: ToneOpts) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = this.ctx.createGain(); g.gain.value = 0;
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (release ?? dur));
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + (release ?? dur) + 0.05);
  }

  glug(strength = 1) {
    const n = Math.round(2 + strength * 4);
    for (let i = 0; i < n; i++) {
      const base = 140 + Math.random() * 120;
      this.tone(this.sfxBus, { freq: base, to: base * (2.2 + Math.random()), dur: 0.07 + Math.random() * 0.05, vol: 0.16 * strength, at: i * (0.09 + Math.random() * 0.07) });
    }
    this.noise(this.sfxBus, { dur: 0.25 + strength * 0.2, type: 'lowpass', freq: 500, vol: 0.05 * strength });
  }

  bloop(v = 1) {
    this.tone(this.sfxBus, { freq: 260, to: 880, dur: 0.12, vol: 0.22 * v });
    this.tone(this.sfxBus, { freq: 520, to: 1300, dur: 0.08, vol: 0.08 * v, at: 0.1 });
  }

  pour() {
    this.noise(this.sfxBus, { dur: 1.4, type: 'bandpass', freq: 900, q: 0.8, vol: 0.12, attack: 0.1 });
    for (let i = 0; i < 6; i++) this.tone(this.sfxBus, { freq: 500 + i * 60, to: 700 + i * 80, dur: 0.05, vol: 0.04, at: 0.2 + i * 0.18 });
    this.glug(0.7);
  }

  paper() {
    for (let i = 0; i < 3; i++) this.noise(this.sfxBus, { dur: 0.08 + Math.random() * 0.1, type: 'bandpass', freq: 2500 + Math.random() * 2500, q: 0.6, vol: 0.14, at: i * 0.05 });
  }

  click() { this.tone(this.sfxBus, { freq: 1200, to: 900, dur: 0.04, vol: 0.05, type: 'triangle' }); }

  // Babble voice: a soft blip per vowel, pitched per character.
  blip(pitch = 1, ch = 'a') {
    if (!this.ctx) return;
    const v = 'aeiou'.indexOf(ch.toLowerCase());
    const f = 180 * pitch * (1 + (v < 0 ? 0 : v) * 0.06) * (0.96 + Math.random() * 0.08);
    this.tone(this.voiceBus, { freq: f, to: f * 0.92, dur: 0.06, vol: 0.07, type: 'triangle' });
  }

  speak(text: string, { pitch = 1, voiceIndex = 0, rate = 1 } = {}): Promise<unknown> | null {
    if (!('speechSynthesis' in window) || this.muted) return null;
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      if (this.voices.length) u.voice = this.voices[voiceIndex % this.voices.length];
      u.pitch = Math.max(0.5, Math.min(1.6, pitch)); u.rate = rate; u.volume = this.settings.voiceVol * this.settings.master;
      u.onend = resolve; u.onerror = resolve;
      speechSynthesis.speak(u);
    });
  }

  stopSpeech() { if ('speechSynthesis' in window) speechSynthesis.cancel(); }

  // --- ambience + music ---------------------------------------------------------
  setAmbience(kind: Ambience) {
    if (!this.ctx || this.kind === kind) return;
    const ctx = this.ctx;
    this.stopAmbience();
    this.kind = kind;
    const bed = (freq: number, vol: number, type: BiquadFilterType = 'lowpass') => {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
      const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(vol, ctx.currentTime, 1.5);
      src.connect(f); f.connect(g); g.connect(this.ambBus); src.start();
      this.ambienceNodes.push(src, g);
    };
    const every = (min: number, max: number, fn: () => void) => {
      const loop = () => { fn(); this.timers.push(setTimeout(loop, (min + Math.random() * (max - min)) * 1000)); };
      this.timers.push(setTimeout(loop, (min + Math.random() * (max - min)) * 1000));
    };
    if (kind === 'office') {
      bed(180, 0.25);
      bed(60, 0.2);
      every(0.8, 3.5, () => { const n = 3 + Math.floor(Math.random() * 10); for (let i = 0; i < n; i++) this.noise(this.ambBus, { dur: 0.03, type: 'highpass', freq: 2500, vol: 0.03 + Math.random() * 0.02, at: i * (0.08 + Math.random() * 0.12) }); });
      every(50, 120, () => { for (let k = 0; k < 2; k++) for (let i = 0; i < 12; i++) this.tone(this.ambBus, { freq: i % 2 ? 480 : 440, dur: 0.05, vol: 0.012, at: k * 1.2 + i * 0.05 }); });
      every(40, 90, () => this.noise(this.ambBus, { dur: 2.5, type: 'bandpass', freq: 300, q: 2, vol: 0.04, attack: 0.4 })); // copier
    } else if (kind === 'fancy') {
      bed(140, 0.18);
      bed(900, 0.012, 'bandpass');
      every(55, 110, () => { // a distant foghorn
        this.tone(this.ambBus, { freq: 98, dur: 2.6, vol: 0.06, attack: 0.3, type: 'sawtooth', release: 2.8 });
        this.tone(this.ambBus, { freq: 196, dur: 2.6, vol: 0.02, attack: 0.3, release: 2.8 });
      });
      every(20, 50, () => { // espresso machine hiss
        this.noise(this.ambBus, { dur: 2, type: 'highpass', freq: 3000, vol: 0.015, attack: 0.3 });
      });
    } else if (kind === 'fire') {
      bed(120, 0.3);
      bed(600, 0.05, 'bandpass');
      every(0.05, 0.4, () => this.noise(this.ambBus, { dur: 0.02 + Math.random() * 0.05, type: 'highpass', freq: 1500 + Math.random() * 3000, vol: 0.04 + Math.random() * 0.08 }));
      every(3, 9, () => this.noise(this.ambBus, { dur: 0.6, type: 'lowpass', freq: 220, vol: 0.12, attack: 0.05 }));
    }
    this.startMusic(kind);
  }

  stopAmbience() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    for (const n of this.ambienceNodes) { try { n instanceof AudioScheduledSourceNode ? n.stop() : n.disconnect(); } catch { /* already stopped */ } }
    this.ambienceNodes = [];
    this.kind = null;
  }

  // An unbothered lofi loop: soft Rhodes-ish chords, a bass, brushed noise.
  startMusic(kind: Ambience) {
    if (!this.ctx) return;
    const bpm = kind === 'fire' ? 74 : kind === 'fancy' ? 80 : 86;
    const beat = 60 / bpm;
    const prog = kind === 'fancy'
      ? [[62, 65, 69, 72], [60, 64, 67, 71], [57, 60, 64, 67], [59, 62, 65, 69]]
      : [[60, 64, 67, 71], [57, 60, 64, 67], [62, 65, 69, 72], [55, 59, 62, 65]];
    const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.connect(this.musicBus);
    this.ambienceNodes.push(lp);
    let bar = 0;
    const playBar = () => {
      if (this.kind !== kind) return;
      const chord = prog[bar % prog.length];
      for (const n of chord) {
        this.tone(lp, { freq: hz(n), dur: beat * 3.6, vol: 0.035, attack: 0.04, type: 'triangle', release: beat * 3.8 });
        this.tone(lp, { freq: hz(n) * 2.001, dur: beat * 1.2, vol: 0.008, attack: 0.01, release: beat * 1.5 });
      }
      this.tone(lp, { freq: hz(chord[0] - 24), dur: beat * 1.6, vol: 0.09, attack: 0.02, release: beat * 1.8 });
      this.tone(lp, { freq: hz(chord[0] - 24 + 7), dur: beat * 0.9, vol: 0.06, attack: 0.02, at: beat * 2.5, release: beat });
      for (let i = 0; i < 4; i++) {
        this.noise(this.musicBus, { dur: 0.08, type: 'highpass', freq: 6000, vol: i % 2 ? 0.02 : 0.012, at: i * beat + (i % 2 ? beat * 0.08 : 0) });
        if (i % 2 === 0) this.tone(this.musicBus, { freq: 70, to: 40, dur: 0.18, vol: 0.12, at: i * beat });
      }
      if (Math.random() < 0.5) {
        const mel = chord[Math.floor(Math.random() * 4)] + 12;
        this.tone(lp, { freq: hz(mel), dur: beat * 0.8, vol: 0.02, at: beat * (1 + Math.floor(Math.random() * 3)), type: 'sine', release: beat * 1.4 });
      }
      bar++;
      this.timers.push(setTimeout(playBar, beat * 4 * 1000));
    };
    playBar();
  }
}
