import { llmFetch } from '../net.js';

export const TEMPLATES = [
  { key: 'anthropic', type: 'anthropic', name: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-haiku-5-5', keyHint: 'sk-ant-…', keyUrl: 'https://console.anthropic.com/settings/keys' },
  { key: 'openai', type: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: '', keyHint: 'sk-…', keyUrl: 'https://platform.openai.com/api-keys' },
  { key: 'openrouter', type: 'openai', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: '', keyHint: 'sk-or-…', keyUrl: 'https://openrouter.ai/keys' },
  { key: 'groq', type: 'openai', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: '', keyHint: 'gsk_…', keyUrl: 'https://console.groq.com/keys' },
  { key: 'gemini', type: 'openai', name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: '', keyHint: 'AIza…', keyUrl: 'https://aistudio.google.com/apikey' },
  { key: 'ollama', type: 'openai', name: 'Ollama (local)', baseUrl: 'http://localhost:11434/v1', model: 'llama3.2', local: true },
  { key: 'lmstudio', type: 'openai', name: 'LM Studio (local)', baseUrl: 'http://localhost:1234/v1', model: '', local: true },
  { key: 'llamacpp', type: 'openai', name: 'llama.cpp server (local)', baseUrl: 'http://localhost:8080/v1', model: '', local: true },
  { key: 'custom', type: 'openai', name: 'Custom (OpenAI-compatible)', baseUrl: '', model: '' },
];

/** Model ids to offer before a provider's own list can be fetched (no key yet). */
export const KNOWN_MODELS = {
  anthropic: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-1'],
};

/** A provider settings entry from a template, with a model picked from `models` if given. */
export function providerFrom(tpl, models = []) {
  const model = models.length && !models.includes(tpl.model) ? models[0] : tpl.model;
  return { id: `${tpl.key}-${Date.now().toString(36)}`, type: tpl.type, name: tpl.name, baseUrl: tpl.baseUrl, model, apiKey: '', keyHint: tpl.keyHint, keyUrl: tpl.keyUrl, local: tpl.local };
}

/** Which local model servers (Ollama, LM Studio, llama.cpp) are running here, and their models. */
export async function detectLocal() {
  const found = await Promise.all(TEMPLATES.filter((t) => t.local).map(async (tpl) => {
    try {
      const models = await Promise.race([listModels({ type: 'openai', baseUrl: tpl.baseUrl }), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 2500))]);
      return models.length ? { tpl, models } : null;
    } catch { return null; }
  }));
  return found.filter(Boolean);
}

export const DEMO_PROVIDER = { id: 'demo', type: 'mock', name: 'Demo (offline, scripted)', builtin: true };

async function* sse(res) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  }
  if (buf.trim().startsWith('data:')) yield buf.trim().slice(5).trim();
}

async function errorOf(res) {
  let msg = `${res.status} ${res.statusText || ''}`.trim();
  try {
    const t = await res.text();
    const j = JSON.parse(t);
    msg = `${res.status}: ${j.error?.message || j.error || j.message || t}`.slice(0, 240);
  } catch { /* keep status */ }
  const e = new Error(msg); e.status = res.status;
  return e;
}

const trimSlash = (s) => String(s || '').replace(/\/+$/, '');

export async function* streamChat(provider, model, { system, prompt, maxTokens = 320, temperature = 0.9, signal }) {
  if (provider.type === 'anthropic') {
    const res = await llmFetch(`${trimSlash(provider.baseUrl || 'https://api.anthropic.com/v1')}/messages`, {
      headers: { 'x-api-key': provider.apiKey || '', 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: { model, system, max_tokens: maxTokens, temperature, stream: true, messages: [{ role: 'user', content: prompt }] },
      signal,
    });
    if (!res.ok) throw await errorOf(res);
    for await (const data of sse(res)) {
      let j; try { j = JSON.parse(data); } catch { continue; }
      if (j.type === 'content_block_delta' && j.delta?.type === 'text_delta') yield j.delta.text;
      if (j.type === 'error') throw new Error(j.error?.message || 'stream error');
    }
    return;
  }
  // OpenAI-compatible
  const headers = {};
  if (provider.apiKey) headers.authorization = `Bearer ${provider.apiKey}`;
  if (/openrouter\.ai/.test(provider.baseUrl)) { headers['HTTP-Referer'] = location.origin; headers['X-Title'] = 'Watercooler'; }
  const res = await llmFetch(`${trimSlash(provider.baseUrl)}/chat/completions`, {
    headers,
    body: { model, stream: true, max_tokens: maxTokens, temperature, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] },
    signal,
  });
  if (!res.ok) throw await errorOf(res);
  if (!(res.headers.get('content-type') || '').includes('event-stream')) {
    const j = await res.json();
    yield j.choices?.[0]?.message?.content || '';
    return;
  }
  for await (const data of sse(res)) {
    if (data === '[DONE]') break;
    let j; try { j = JSON.parse(data); } catch { continue; }
    const piece = j.choices?.[0]?.delta?.content;
    if (piece) yield piece;
    if (j.error) throw new Error(j.error.message || 'stream error');
  }
}

export async function listModels(provider) {
  if (provider.type === 'mock') return [];
  const base = trimSlash(provider.baseUrl || (provider.type === 'anthropic' ? 'https://api.anthropic.com/v1' : ''));
  const headers = provider.type === 'anthropic'
    ? { 'x-api-key': provider.apiKey || '', 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }
    : provider.apiKey ? { authorization: `Bearer ${provider.apiKey}` } : {};
  const res = await llmFetch(`${base}/models${provider.type === 'anthropic' ? '?limit=100' : ''}`, { method: 'GET', headers });
  if (!res.ok) throw await errorOf(res);
  const j = await res.json();
  const list = (j.data || j.models || []).map((m) => m.id || m.name).filter(Boolean);
  return [...new Set(list)].sort();
}

export async function testProvider(provider, model) {
  let out = '';
  for await (const piece of streamChat(provider, model, { system: 'You are terse.', prompt: 'Reply with exactly: ok', maxTokens: 12, temperature: 0 })) out += piece;
  return out.trim() || '(empty reply)';
}
