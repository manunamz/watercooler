import { DEMO_PROVIDER } from '../shared/providers';
import { PERSONAS, personaByKey } from '../shared/personas';
import { presetSources } from '../shared/feeds';
import { defaultSocial } from '../shared/social';
import type { AgentSpec, Settings } from '../shared/types';
import { PERSONA_TRAITS, temperamentFrom } from '../shared/personality';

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
    // personality: the preset's type, traits and lenses, and the temperament the traits make
    ...(PERSONA_TRAITS[p.key] ? { mbti: PERSONA_TRAITS[p.key].mbti, big5: { ...PERSONA_TRAITS[p.key].big5 }, lenses: { ...PERSONA_TRAITS[p.key].lenses }, temperament: temperamentFrom(PERSONA_TRAITS[p.key].big5) } : {}),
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
    pet: 'corgi',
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
    search: { engine: 'off' },
  };
}

export function loadSettings(): Settings {
  const d = defaults();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null') as Partial<Settings> | null;
    if (!raw) return d;
    const s: Settings = { ...d, ...raw, audio: { ...d.audio, ...raw.audio }, news: { ...d.news, ...raw.news }, social: { ...d.social, ...raw.social }, search: { ...d.search, ...raw.search } };
    if (!s.providers.some((p) => p.id === 'demo')) s.providers.unshift({ ...DEMO_PROVIDER });
    s.agents = (s.agents || []).slice(0, 6).map((a) => ({ ...agentFromPersona(a.persona || 'dana'), ...a }));
    if (!s.agents.length) s.agents = d.agents;
    // once: breaking news joins the feed of anyone who set theirs up before it existed
    // (read from what was saved: the defaults already say it's been offered)
    if (!raw.social?.breakingAdded) {
      if (!s.social.sources.some((x) => x.type === 'breaking')) s.social.sources.unshift({ id: 'breaking', type: 'breaking', name: 'Breaking news', enabled: true });
      s.social.breakingAdded = true;
    }
    // once: the feed used to start with Bluesky Discover and Mastodon trending, which are mostly
    // strangers' personal posts; they're one click away in Settings for anyone who wants them back
    if (!raw.social?.oldDefaultsCleared) {
      s.social.sources = s.social.sources.filter((x) => x.id !== 'bsky-discover' && x.id !== 'masto-trends');
      s.social.oldDefaultsCleared = true;
    }
    // ABC's "top stories" feed stopped updating; its US headlines feed is the live one
    for (const src of s.news.sources || []) if (src.url === 'https://feeds.abcnews.com/abcnews/topstories') src.url = 'https://feeds.abcnews.com/abcnews/usheadlines';
    return s;
  } catch { return d; }
}

export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked */ }
}

export { PERSONAS };
