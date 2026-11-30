// Runs the open speech models off the main thread:
//   Kokoro-82M (TTS) via kokoro-js, Whisper base.en (STT) via transformers.js.
// Weights download once from Hugging Face and live in the browser's cache.

import { KokoroTTS } from 'kokoro-js';
import { pipeline } from '@huggingface/transformers';

export const TTS_MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
export const STT_MODEL = 'Xenova/whisper-base.en';

/** What the page asks the worker for. */
export type SpeechRequest =
  | { cmd: 'load-tts' }
  | { cmd: 'tts'; text: string; voice?: string; speed?: number }
  | { cmd: 'load-stt' }
  | { cmd: 'stt'; audio: Float32Array };

/** A model file downloading, as transformers.js reports it. */
export interface LoadProgress {
  status: string;
  file?: string;
  loaded?: number;
  total?: number;
}

/** What comes back: progress while loading, then the result or an error. */
export interface SpeechReply {
  id: number;
  ok?: true;
  progress?: LoadProgress;
  error?: string;
  audio?: Float32Array;
  rate?: number;
  text?: string;
}

type KokoroVoice = NonNullable<NonNullable<Parameters<KokoroTTS['generate']>[1]>['voice']>;
type Asr = (audio: Float32Array, opts: { chunk_length_s: number }) => Promise<{ text?: string }>;

let tts: KokoroTTS | null = null, asr: Asr | null = null;
let ttsLoading: Promise<KokoroTTS> | null = null, asrLoading: Promise<Asr> | null = null;

// this module runs as a worker, whatever the DOM types say `self` is
const scope = self as unknown as { postMessage(msg: SpeechReply, transfer: Transferable[]): void; onmessage: ((e: MessageEvent<SpeechRequest & { id: number }>) => void) | null };
const post = (msg: SpeechReply, transfer?: Transferable[]) => scope.postMessage(msg, transfer || []);

async function webgpu() {
  try { return !!(navigator.gpu && (await navigator.gpu.requestAdapter())); } catch { return false; }
}

scope.onmessage = async ({ data }) => {
  const { id, cmd } = data;
  const progress = (p: LoadProgress) => post({ id, progress: p });
  try {
    if (cmd === 'load-tts') {
      ttsLoading ||= KokoroTTS.from_pretrained(TTS_MODEL, { dtype: 'q8', device: 'wasm', progress_callback: progress });
      tts = await ttsLoading;
      post({ id, ok: true });
    } else if (cmd === 'tts') {
      if (!tts) throw new Error('voices not loaded');
      const out = await tts.generate(data.text, { voice: (data.voice || 'af_heart') as KokoroVoice, speed: data.speed || 1 });
      const audio = out.audio;
      post({ id, ok: true, audio, rate: out.sampling_rate }, [audio.buffer]);
    } else if (cmd === 'load-stt') {
      const gpu = await webgpu();
      asrLoading ||= pipeline('automatic-speech-recognition', STT_MODEL, { device: gpu ? 'webgpu' : 'wasm', dtype: gpu ? 'fp32' : 'q8', progress_callback: progress }) as unknown as Promise<Asr>;
      asr = await asrLoading;
      post({ id, ok: true });
    } else if (cmd === 'stt') {
      if (!asr) throw new Error('speech recognition not loaded');
      const out = await asr(data.audio, { chunk_length_s: 30 });
      post({ id, ok: true, text: (out.text || '').trim() });
    }
  } catch (e) {
    if (cmd === 'load-tts') ttsLoading = null;
    if (cmd === 'load-stt') asrLoading = null;
    post({ id, error: (e as Error)?.message || String(e) });
  }
};
