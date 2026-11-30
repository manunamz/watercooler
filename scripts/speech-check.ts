// Downloads Kokoro + Whisper in headless Chromium, has Kokoro say a sentence,
// then has Whisper transcribe it back. Usage: yarn dev, then node --import tsx scripts/speech-check.ts
import { chromium } from 'playwright';
import type { Audio } from '../src/client/sound/audio.js';
import type { Speech } from '../src/client/features/speech/speech.js';

/** The handles the page leaves on window for scripts like this one (see src/main.ts). */
type Handles = { __watercooler: { speech: Speech; audio: Audio } };

const browser = await chromium.launch();
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message)); page.on('console', (m) => console.log('console', m.type(), m.text().slice(0, 400)));
await page.goto(process.argv[2] || 'http://localhost:5333/');
await page.waitForFunction(() => (window as unknown as Handles).__watercooler);
const out = await page.evaluate(async () => {
  const { speech, audio } = (window as unknown as Handles).__watercooler;
  audio.unlock();
  const t0 = performance.now();
  await speech.loadTts();
  const t1 = performance.now();
  const text = 'Did you see the news about the bridge this morning?';
  const buf = await speech.synth(text, { voice: 'am_michael' });
  const t2 = performance.now();
  await speech.loadStt();
  const t3 = performance.now();
  // 24 kHz -> 16 kHz for Whisper
  const src = buf.getChannelData(0), ratio = buf.sampleRate / 16000;
  const pcm = new Float32Array(Math.floor(src.length / ratio));
  for (let i = 0; i < pcm.length; i++) pcm[i] = src[Math.floor(i * ratio)];
  const heard = await speech.transcribe(pcm);
  const t4 = performance.now();
  return { said: text, heard, secs: buf.duration.toFixed(2), loadTts: ((t1 - t0) / 1000).toFixed(1), synth: ((t2 - t1) / 1000).toFixed(1), loadStt: ((t3 - t2) / 1000).toFixed(1), transcribe: ((t4 - t3) / 1000).toFixed(1) };
});
console.log(out);
await browser.close();
