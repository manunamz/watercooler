// Records the player until they go quiet (or press again), returns 16 kHz mono.

export interface RecordOpts {
  onLevel?: (level: number, speaking: boolean) => void;
  maxSecs?: number;
  silenceSecs?: number;
  signal?: AbortSignal;
}

export async function record(ctx: AudioContext, { onLevel, maxSecs = 25, silenceSecs = 1.3, signal }: RecordOpts = {}): Promise<{ audio: Float32Array; heard: boolean }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const src = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const mute = ctx.createGain(); mute.gain.value = 0;
  src.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
  const chunks: Float32Array[] = [];
  let heard = false, quietFor = 0, total = 0, noise = 0.004;
  return new Promise((resolve) => {
    const stop = () => {
      proc.onaudioprocess = null;
      try { src.disconnect(); proc.disconnect(); mute.disconnect(); } catch { /* fine */ }
      stream.getTracks().forEach((t) => t.stop());
      const len = chunks.reduce((s, c) => s + c.length, 0);
      const all = new Float32Array(len);
      let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
      resolve({ audio: resample(all, ctx.sampleRate, 16000), heard });
    };
    signal?.addEventListener('abort', stop, { once: true });
    proc.onaudioprocess = (e: AudioProcessingEvent) => {
      const d = e.inputBuffer.getChannelData(0);
      chunks.push(new Float32Array(d));
      let sum = 0; for (let i = 0; i < d.length; i++) sum += d[i] * d[i];
      const rms = Math.sqrt(sum / d.length);
      const secs = d.length / ctx.sampleRate;
      total += secs;
      if (!heard) noise = noise * 0.9 + rms * 0.1;
      const speaking = rms > Math.max(0.012, noise * 3);
      if (speaking) { heard = true; quietFor = 0; } else if (heard) quietFor += secs;
      onLevel?.(Math.min(1, rms * 12), speaking);
      if ((heard && quietFor > silenceSecs) || total > maxSecs || (!heard && total > 8)) stop();
    };
  });
}

function resample(data: Float32Array, from: number, to: number) {
  if (from === to) return data;
  const ratio = from / to;
  const out = new Float32Array(Math.floor(data.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const x = i * ratio, i0 = Math.floor(x), f = x - i0;
    out[i] = (data[i0] || 0) * (1 - f) + (data[i0 + 1] || 0) * f;
  }
  return out;
}
