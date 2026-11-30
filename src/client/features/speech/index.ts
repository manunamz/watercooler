/**
 * Talking out loud: hold V (or click 🎤) to speak to your coworkers, heard by Whisper in the page or
 * the browser's own recognition, and the voices coworkers speak in (Kokoro, or the system's).
 */
import type { AgentSpec } from '../../../shared/types';
import type { Ctx } from '../../core/context';
import type { Parts } from '../../core/parts';
import { record } from './mic';

export function installSpeech(ctx: Ctx, parts: Pick<Parts, 'conversation' | 'hud'>) {
  const { audio, speech, settings } = ctx;
  let listening: { stop(): void } | null = null;

  /** Starts listening, or stops: the browser's recognition, or Whisper once it's downloaded. */
  async function toggleListen() {
    const hud = parts.hud, director = parts.conversation;
    audio.unlock();
    if (listening) { listening.stop(); return; }
    const useBrowser = settings.sttEngine === 'browser' || (!speech.sttReady && speech.browserStt && speech.status.stt !== 'loading');
    if (!useBrowser && !speech.sttReady) {
      if (speech.status.stt === 'loading') { hud.toast(`Whisper is still downloading (${Math.round(speech.status.sttProgress * 100)}%).`); return; }
      hud.toast('Downloading Whisper (~80 MB) so you can talk. This only happens once.');
      speech.loadStt().catch((e) => hud.toast(`Couldn’t load Whisper: ${e.message}`, 'error'));
      return;
    }
    director.playerTyping();
    if (useBrowser) {
      const rec = speech.browserListen({ onInterim: (t) => { hud.setInterim(t); director.playerTyping(); } });
      listening = { stop: () => rec.stop() };
      hud.setListening('listening', 0.5);
      try {
        const text = await rec.done;
        if (text) { hud.setInterim(''); director.playerSays(text); }
      } catch (e) { hud.toast(`Speech recognition: ${(e as Error).message}`, 'error'); }
      finally { listening = null; hud.setListening('idle'); }
      return;
    }
    const ctl = new AbortController();
    listening = { stop: () => ctl.abort() };
    hud.setListening('listening');
    try {
      const { audio: pcm, heard } = await record(audio.ctx!, { signal: ctl.signal, onLevel: (l) => { hud.setListening('listening', l); director.playerTyping(); } });
      listening = null;
      if (!heard || pcm.length < 16000 * 0.3) { hud.setListening('idle'); return; }
      hud.setListening('transcribing');
      const text = await speech.transcribe(pcm);
      hud.setListening('idle');
      if (text) director.playerSays(text);
      else hud.toast('Didn’t catch that.');
    } catch (e) {
      listening = null; hud.setListening('idle');
      hud.toast((e as Error).name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in the browser to talk.' : `Mic: ${(e as Error).message}`, 'error');
    }
  }

  /** A coworker says hello in their voice (Settings → Coworkers, ▶). */
  async function preview(agent: AgentSpec) {
    audio.unlock();
    const line = `Hey, it’s ${agent.name}. Did you see the news this morning?`;
    if (settings.ttsEngine === 'kokoro' && speech.ttsReady) {
      try {
        const buf = await speech.synth(line, { voice: agent.voice, speed: agent.speed });
        const src = audio.ctx!.createBufferSource(); src.buffer = buf; src.connect(audio.voiceBus); src.start();
        return;
      } catch (e) { parts.hud.toast(`Voice failed: ${(e as Error).message}`, 'error'); }
    } else if (settings.ttsEngine === 'kokoro' && speech.status.tts !== 'loading') {
      parts.hud.toast('Using a system voice. Download Kokoro in Settings → You & voice for natural voices.');
    }
    audio.speak(line, { pitch: agent.pitch, voiceIndex: settings.agents.indexOf(agent) * 3 + 1, rate: agent.speed || 1 });
  }

  ctx.keys.bind({ key: ['v', 'V'], repeat: false, run: () => toggleListen() });
  ctx.keys.onUp((e) => {
    if ((e.key === 'v' || e.key === 'V') && listening && !(e.target as Element).closest?.('input, textarea')) listening.stop();
  });

  ctx.changes.on('playerMode', () => { if (settings.playerMode === 'speech' && settings.sttEngine === 'whisper' && !speech.sttReady) speech.loadStt().catch(() => {}); });
  ctx.changes.on('ttsEngine', () => { if (settings.ttsEngine === 'kokoro' && !speech.ttsReady) speech.loadTts().catch(() => {}); });
  ctx.changes.on('preview', (agent) => preview(agent!));
  // models downloaded on an earlier visit load from the cache as you clock in
  ctx.events.on('start', () => {
    speech.resume();
    if (settings.agents.some((a) => a.mode === 'speech') && settings.ttsEngine === 'kokoro') speech.loadTts().catch(() => {});
  });

  return { toggleListen };
}
