// Main-thread side of speech: natural voices (Kokoro) and listening (Whisper)
// in a worker, with the browser's own voices / recognition as fallbacks.

import type { Audio } from '../../sound/audio';
import type { LoadProgress, SpeechReply, SpeechRequest } from './worker';

export const KOKORO_VOICES = [
  ['af_heart', 'Heart (US, f)'], ['af_bella', 'Bella (US, f)'], ['af_nicole', 'Nicole (US, f)'], ['af_sarah', 'Sarah (US, f)'],
  ['af_sky', 'Sky (US, f)'], ['af_nova', 'Nova (US, f)'], ['af_river', 'River (US, f)'], ['af_jessica', 'Jessica (US, f)'],
  ['am_michael', 'Michael (US, m)'], ['am_adam', 'Adam (US, m)'], ['am_eric', 'Eric (US, m)'], ['am_liam', 'Liam (US, m)'],
  ['am_onyx', 'Onyx (US, m)'], ['am_puck', 'Puck (US, m)'], ['am_echo', 'Echo (US, m)'], ['am_fenrir', 'Fenrir (US, m)'],
  ['bf_emma', 'Emma (UK, f)'], ['bf_isabella', 'Isabella (UK, f)'], ['bf_alice', 'Alice (UK, f)'], ['bf_lily', 'Lily (UK, f)'],
  ['bm_george', 'George (UK, m)'], ['bm_lewis', 'Lewis (UK, m)'], ['bm_daniel', 'Daniel (UK, m)'], ['bm_fable', 'Fable (UK, m)'],
];

const FLAG = 'watercooler.speech.v1';

type ModelState = 'none' | 'loading' | 'ready' | 'error';

/** Where each model is: what Settings shows, and what the game checks before using one. */
export interface SpeechStatus {
  tts: ModelState;
  stt: ModelState;
  ttsProgress: number;
  sttProgress: number;
  ttsBytes?: number;
  sttBytes?: number;
  ttsError: string;
  sttError: string;
}

type Kind = 'tts' | 'stt';

interface Pending {
  resolve(r: SpeechReply): void;
  reject(e: Error): void;
  onProgress?: (p: LoadProgress) => void;
}

/** The browser's speech recognition, which the DOM types don't describe. */
interface Recognizer {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognizerClass = new () => Recognizer;
const recognizerClass = () => {
  const w = window as Window & { SpeechRecognition?: RecognizerClass; webkitSpeechRecognition?: RecognizerClass };
  return w.SpeechRecognition || w.webkitSpeechRecognition;
};

export class Speech {
  audio: Audio;
  worker: Worker | null;
  seq: number;
  pending: Map<number, Pending>;
  status: SpeechStatus;
  listeners: Set<(s: SpeechStatus) => void>;
  files: Record<Kind, Record<string, { loaded: number; total: number }>>;
  synthChain: Promise<unknown>;
  /** Which models were downloaded before, so they load from the cache on start. */
  flags!: { tts?: boolean; stt?: boolean };
  ttsLoad?: Promise<void>;
  sttLoad?: Promise<void>;

  constructor(audio: Audio) {
    this.audio = audio;
    this.worker = null;
    this.seq = 0;
    this.pending = new Map();
    this.status = { tts: 'none', stt: 'none', ttsProgress: 0, sttProgress: 0, ttsError: '', sttError: '' };
    this.listeners = new Set();
    this.files = { tts: {}, stt: {} };
    this.synthChain = Promise.resolve();
    try { this.flags = JSON.parse(localStorage.getItem(FLAG) || '{}'); } catch { this.flags = {}; }
  }

  onStatus(fn: (s: SpeechStatus) => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const fn of this.listeners) fn(this.status); }

  get browserStt() { return !!recognizerClass(); }
  get ttsReady() { return this.status.tts === 'ready'; }
  get sttReady() { return this.status.stt === 'ready'; }

  // Models fetched before load from the cache quickly; do that on start.
  resume() {
    if (this.flags.tts) this.loadTts();
    if (this.flags.stt) this.loadStt();
  }

  ensureWorker() {
    if (this.worker) return;
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }: MessageEvent<SpeechReply>) => {
      const p = this.pending.get(data.id);
      if (!p) return;
      if (data.progress) { p.onProgress?.(data.progress); return; }
      this.pending.delete(data.id);
      if (data.error) p.reject(new Error(data.error)); else p.resolve(data);
    };
    this.worker.onerror = (e: ErrorEvent) => {
      for (const p of this.pending.values()) p.reject(new Error(e.message || 'speech worker crashed'));
      this.pending.clear();
    };
  }

  call(msg: SpeechRequest, transfer?: Transferable[] | null, onProgress?: (p: LoadProgress) => void): Promise<SpeechReply> {
    this.ensureWorker();
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onProgress });
      this.worker!.postMessage({ ...msg, id }, transfer || []);
    });
  }

  progressFor(kind: Kind) {
    return (p: LoadProgress) => {
      if (p.status === 'progress' && p.file) {
        this.files[kind][p.file] = { loaded: p.loaded || 0, total: p.total || 0 };
        const fs = Object.values(this.files[kind]);
        const total = fs.reduce((s, f) => s + f.total, 0), loaded = fs.reduce((s, f) => s + f.loaded, 0);
        this.status[`${kind}Progress`] = total ? loaded / total : 0;
        this.status[`${kind}Bytes`] = total;
        this.emit();
      }
    };
  }

  async loadTts() {
    if (this.status.tts === 'ready' || this.status.tts === 'loading') return this.ttsLoad;
    this.status.tts = 'loading'; this.status.ttsError = ''; this.emit();
    this.ttsLoad = this.call({ cmd: 'load-tts' }, null, this.progressFor('tts')).then(() => {
      this.status.tts = 'ready'; this.flags.tts = true; this.save(); this.emit();
    }).catch((e) => { this.status.tts = 'error'; this.status.ttsError = e.message; this.emit(); throw e; });
    return this.ttsLoad;
  }

  async loadStt() {
    if (this.status.stt === 'ready' || this.status.stt === 'loading') return this.sttLoad;
    this.status.stt = 'loading'; this.status.sttError = ''; this.emit();
    this.sttLoad = this.call({ cmd: 'load-stt' }, null, this.progressFor('stt')).then(() => {
      this.status.stt = 'ready'; this.flags.stt = true; this.save(); this.emit();
    }).catch((e) => { this.status.stt = 'error'; this.status.sttError = e.message; this.emit(); throw e; });
    return this.sttLoad;
  }

  async forget() {
    this.flags = {}; this.save();
    try { await caches.delete('transformers-cache'); } catch { /* none */ }
    this.worker?.terminate(); this.worker = null;
    this.status = { tts: 'none', stt: 'none', ttsProgress: 0, sttProgress: 0, ttsError: '', sttError: '' };
    this.emit();
  }

  save() { try { localStorage.setItem(FLAG, JSON.stringify(this.flags)); } catch { /* fine */ } }

  // Kokoro → AudioBuffer. Calls are chained so sentences come back in order.
  synth(text: string, { voice = 'af_heart', speed = 1 } = {}): Promise<AudioBuffer> {
    const job = this.synthChain.then(async () => {
      const r = await this.call({ cmd: 'tts', text, voice, speed });
      const ctx = this.audio.ctx!;
      const audio = r.audio!;
      const buf = ctx.createBuffer(1, audio.length, r.rate!);
      buf.copyToChannel(audio as Float32Array<ArrayBuffer>, 0);
      return buf;
    });
    this.synthChain = job.catch(() => {});
    return job;
  }

  async transcribe(float32at16k: Float32Array): Promise<string | undefined> {
    const r = await this.call({ cmd: 'stt', audio: float32at16k }, [float32at16k.buffer]);
    return r.text;
  }

  // Browser speech recognition (Chrome/Safari send audio to their own service).
  browserListen({ onInterim }: { onInterim?: (text: string) => void } = {}) {
    const R = recognizerClass()!;
    const rec = new R();
    rec.lang = 'en-US'; rec.interimResults = true; rec.continuous = false;
    let final = '';
    const done = new Promise<string>((resolve, reject) => {
      rec.onresult = (e) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          if (e.results[i].isFinal) final += e.results[i][0].transcript; else interim += e.results[i][0].transcript;
        }
        onInterim?.(final + interim);
      };
      rec.onerror = (e) => (e.error === 'no-speech' ? resolve('') : reject(new Error(e.error)));
      rec.onend = () => resolve(final.trim());
    });
    rec.start();
    return { stop: () => rec.stop(), done };
  }
}
