// Runs the open speech models off the main thread:
//   Kokoro-82M (TTS) via kokoro-js, Whisper base.en (STT) via transformers.js.
// Weights download once from Hugging Face and live in the browser's cache.

import { KokoroTTS } from 'kokoro-js';
import { pipeline } from '@huggingface/transformers';

export const TTS_MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
export const STT_MODEL = 'Xenova/whisper-base.en';

let tts = null, asr = null;
let ttsLoading = null, asrLoading = null;

const post = (msg, transfer?) => self.postMessage(msg, transfer || []);

async function webgpu() {
  try { return !!(navigator.gpu && (await navigator.gpu.requestAdapter())); } catch { return false; }
}

self.onmessage = async ({ data }) => {
  const { id, cmd } = data;
  const progress = (p) => post({ id, progress: p });
  try {
    if (cmd === 'load-tts') {
      ttsLoading ||= KokoroTTS.from_pretrained(TTS_MODEL, { dtype: 'q8', device: 'wasm', progress_callback: progress });
      tts = await ttsLoading;
      post({ id, ok: true });
    } else if (cmd === 'tts') {
      if (!tts) throw new Error('voices not loaded');
      const out = await tts.generate(data.text, { voice: data.voice || 'af_heart', speed: data.speed || 1 });
      const audio = out.audio;
      post({ id, ok: true, audio, rate: out.sampling_rate }, [audio.buffer]);
    } else if (cmd === 'load-stt') {
      const gpu = await webgpu();
      asrLoading ||= pipeline('automatic-speech-recognition', STT_MODEL, { device: gpu ? 'webgpu' : 'wasm', dtype: gpu ? 'fp32' : 'q8', progress_callback: progress });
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
    post({ id, error: e?.message || String(e) });
  }
};
