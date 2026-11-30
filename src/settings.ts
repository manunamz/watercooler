import { DEMO_PROVIDER } from './llm/providers.js';
import { PERSONAS, personaByKey } from './llm/personas.js';
import { presetSources } from './news/feeds.js';
import { defaultSocial } from './social/sources.js';
import type { AgentSpec, Settings } from './shared/types.js';

const KEY = 'watercooler.settings.v1';

const VOICE_FOR: Record<string, string> = { dana: 'af_sarah', priya: 'bf_emma', marcus: 'am_michael', gloria: 'af_heart', theo: 'am_puck', walt: 'am_onyx', sam: 'am_eric', rosa: 'af_bella' };

// the section of the paper each persona tends to bring up
const BEAT_FOR: Record<string, string> = { dana: 'U.S.', priya: 'Science & Health', marcus: 'Sports', gloria: 'Business', theo: 'Culture', walt: 'Politics', sam: 'Tech', rosa: 'Culture' };

export function agentFromPersona(key: string, i = 0): AgentSpec {
  const p = personaByKey(key);
  return {
    id: `${p.key}-${Date.now().toString(36)}-${i}`,
    persona: p.key, name: p.name, role: p.role, bio: p.bio, quips: p.quips, temperament: { ...p.temperament },
    pitch: p.pitch, providerId: 'demo', model: '',
    mode: 'text', voice: VOICE_FOR[p.key] || 'af_heart', speed: 1,
    beat: BEAT_FOR[p.key] || '',
    lookSeed: Math.floor(Math.random() * 1e9),
  };
}

export function defaults(): Settings {
  return {
    version: 1,
    playerName: 'You',
    playerMode: 'text',        // 'text' | 'speech': how you talk to them
    sttEngine: 'whisper',      // 'whisper' (local, downloaded) | 'browser'
    ttsEngine: 'kokoro',       // 'kokoro' (local, downloaded) | 'system'
    captions: true,            // subtitles for agents who speak
    babble: true,              // soft voice blips for agents who use text
    skin: 'office',
    sfPhase: 'live',
    quality: 'high',
    showThoughts: true,
    showEmotions: true,
    idleBanter: true,
    autoFocus: true,
    audio: { master: 0.7, sfx: 0.8, ambience: 0.5, music: 0.3, voiceVol: 0.8 },
    providers: [{ ...DEMO_PROVIDER }],
    agents: ['dana', 'priya', 'marcus'].map((k, i) => agentFromPersona(k, i)),
    news: { preset: 'us', sources: presetSources('us'), count: 24, refreshMins: 45, ranker: 'consensus', clusterer: 'keywords' },
    social: defaultSocial(),
  };
}

export function loadSettings(): Settings {
  const d = defaults();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null') as Partial<Settings> | null;
    if (!raw) return d;
    const s: Settings = { ...d, ...raw, audio: { ...d.audio, ...raw.audio }, news: { ...d.news, ...raw.news }, social: { ...d.social, ...raw.social } };
    if (!s.providers.some((p) => p.id === 'demo')) s.providers.unshift({ ...DEMO_PROVIDER });
    s.agents = (s.agents || []).slice(0, 6).map((a) => ({ ...agentFromPersona(a.persona || 'dana'), ...a }));
    if (!s.agents.length) s.agents = d.agents;
    return s;
  } catch { return d; }
}

export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked */ }
}

export { PERSONAS };
