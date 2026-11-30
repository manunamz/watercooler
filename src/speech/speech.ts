// Main-thread side of speech: natural voices (Kokoro) and listening (Whisper)
// in a worker, with the browser's own voices / recognition as fallbacks.

export const KOKORO_VOICES = [
  ['af_heart', 'Heart (US, f)'], ['af_bella', 'Bella (US, f)'], ['af_nicole', 'Nicole (US, f)'], ['af_sarah', 'Sarah (US, f)'],
  ['af_sky', 'Sky (US, f)'], ['af_nova', 'Nova (US, f)'], ['af_river', 'River (US, f)'], ['af_jessica', 'Jessica (US, f)'],
  ['am_michael', 'Michael (US, m)'], ['am_adam', 'Adam (US, m)'], ['am_eric', 'Eric (US, m)'], ['am_liam', 'Liam (US, m)'],
  ['am_onyx', 'Onyx (US, m)'], ['am_puck', 'Puck (US, m)'], ['am_echo', 'Echo (US, m)'], ['am_fenrir', 'Fenrir (US, m)'],
  ['bf_emma', 'Emma (UK, f)'], ['bf_isabella', 'Isabella (UK, f)'], ['bf_alice', 'Alice (UK, f)'], ['bf_lily', 'Lily (UK, f)'],
  ['bm_george', 'George (UK, m)'], ['bm_lewis', 'Lewis (UK, m)'], ['bm_daniel', 'Daniel (UK, m)'], ['bm_fable', 'Fable (UK, m)'],
];

const FLAG = 'watercooler.speech.v1';

export class Speech {
  declare audio: any;
  declare files: any;
  declare flags: any;
  declare listeners: any;
  declare pending: any;
  declare seq: any;
  declare status: any;
  declare sttLoad: any;
  declare synthChain: any;
  declare ttsLoad: any;
  declare worker: any;

  constructor(audio) {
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

  onStatus(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const fn of this.listeners) fn(this.status); }

  get browserStt() { return !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition); }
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
    this.worker.onmessage = ({ data }) => {
      const p = this.pending.get(data.id);
      if (!p) return;
      if (data.progress) { p.onProgress?.(data.progress); return; }
      this.pending.delete(data.id);
      if (data.error) p.reject(new Error(data.error)); else p.resolve(data);
    };
    this.worker.onerror = (e) => {
      for (const p of this.pending.values()) p.reject(new Error(e.message || 'speech worker crashed'));
      this.pending.clear();
    };
  }

  call(msg, transfer?, onProgress?): Promise<any> {
    this.ensureWorker();
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onProgress });
      this.worker.postMessage({ ...msg, id }, transfer || []);
    });
  }

  progressFor(kind) {
    return (p) => {
      if (p.status === 'progress' && p.file) {
        this.files[kind][p.file] = { loaded: p.loaded || 0, total: p.total || 0 };
        const fs: any[] = Object.values(this.files[kind]);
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
  synth(text, { voice = 'af_heart', speed = 1 } = {}) {
    const job = this.synthChain.then(async () => {
      const r = await this.call({ cmd: 'tts', text, voice, speed });
      const ctx = this.audio.ctx;
      const buf = ctx.createBuffer(1, r.audio.length, r.rate);
      buf.copyToChannel(r.audio, 0);
      return buf;
    });
    this.synthChain = job.catch(() => {});
    return job;
  }

  async transcribe(float32at16k) {
    const r = await this.call({ cmd: 'stt', audio: float32at16k }, [float32at16k.buffer]);
    return r.text;
  }

  // Browser speech recognition (Chrome/Safari send audio to their own service).
  browserListen({ onInterim }: any = {}) {
    const R = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const rec = new R();
    rec.lang = 'en-US'; rec.interimResults = true; rec.continuous = false;
    let final = '';
    const done = new Promise((resolve, reject) => {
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
