// The model hookups' data and request shapes: the providers on offer, and exactly what each
// provider and model family is sent. Sending them (through the local proxy, streaming the reply) is
// the page's job (src/client/llm/providers.ts).

import type { Provider, ProviderType } from './types.js';

/** A kind of provider the Models dropdown offers. */
export interface ProviderTemplate {
  key: string;
  type: ProviderType;
  name: string;
  baseUrl: string;
  model: string;
  keyHint?: string;
  keyUrl?: string;
  local?: boolean;
}

/** What a coworker's line is asked with. */
export interface ChatAsk {
  system: string;
  prompt: string;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
}

/** The JSON body of a Messages or chat-completions request (one or the other's fields). */
export interface ChatBody {
  model: string;
  system?: string;
  stream: boolean;
  messages: { role: string; content: string }[];
  max_tokens?: number;
  max_completion_tokens?: number;
  temperature?: number;
  top_p?: number;
  top_k?: number;
  output_config?: { effort: string };
  fallbacks?: string;
}

/** A request ready to send: where, with which headers, and its body. */
export interface ChatRequest {
  url: string;
  headers: Record<string, string>;
  body: ChatBody;
}

export const TEMPLATES: ProviderTemplate[] = [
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
export const KNOWN_MODELS: Partial<Record<ProviderType, string[]>> = {
  anthropic: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-1'],
};

/** A provider settings entry from a template, with a model picked from `models` if given. */
export function providerFrom(tpl: ProviderTemplate, models: string[] = []): Provider {
  const model = models.length && !models.includes(tpl.model) ? models[0] : tpl.model;
  return { id: `${tpl.key}-${Date.now().toString(36)}`, type: tpl.type, name: tpl.name, baseUrl: tpl.baseUrl, model, apiKey: '', keyHint: tpl.keyHint, keyUrl: tpl.keyUrl, local: tpl.local };
}

export const DEMO_PROVIDER: Provider = { id: 'demo', type: 'mock', name: 'Demo (offline, scripted)', builtin: true };

/** A base URL without its trailing slashes. */
export const trimSlash = (s: string | undefined) => String(s || '').replace(/\/+$/, '');

// --- what each model accepts ----------------------------------------------------------------------
// Current Claude models (Opus 5.5 / Sonnet 5.5 / Haiku 5.5 / Fable 5.1 and the 4.6+ line) think by
// default, reject temperature / top_p / top_k with a 400, and take output_config.effort to keep
// chat replies quick. Thinking tokens count toward max_tokens, so they need room for it.
const CLAUDE_EFFORT = /^claude-(fable|mythos|opus|sonnet|haiku)-(5|4-[6-9])/;
/** Models that can hand a declined request to a fallback model server-side (`fallbacks: "default"`). */
const CLAUDE_FALLBACK = /^claude-(fable-5-1|opus-5-5|opus-5$|sonnet-5-5)/;
/** OpenAI's reasoning models: no temperature, and max_completion_tokens instead of max_tokens. */
const OPENAI_REASONING = /^(o\d|gpt-5)/;

/** The Messages API request for an Anthropic model. */
export function anthropicRequest(provider: Provider, model: string, { system, prompt, maxTokens = 320, temperature }: ChatAsk): ChatRequest {
  const modern = CLAUDE_EFFORT.test(model) || !/^claude-/.test(model);
  const headers: Record<string, string> = { 'x-api-key': provider.apiKey || '', 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
  const body: ChatBody = { model, system, stream: true, messages: [{ role: 'user', content: prompt }] };
  if (modern) {
    // short lines in character: think a little, and leave room for it before the words
    body.max_tokens = Math.max(maxTokens * 4, 2048);
    body.output_config = { effort: 'low' };
  } else {
    body.max_tokens = maxTokens;
    if (temperature !== undefined) body.temperature = temperature;
  }
  if (CLAUDE_FALLBACK.test(model)) {
    // if the model declines (a safety classifier), the API retries it on a suitable model in the same call
    headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
    body.fallbacks = 'default';
  }
  return { url: `${trimSlash(provider.baseUrl || 'https://api.anthropic.com/v1')}/messages`, headers, body };
}

/** The chat-completions request for an OpenAI-compatible server. */
export function openaiRequest(provider: Provider, model: string, { system, prompt, maxTokens = 320, temperature }: ChatAsk): ChatRequest {
  const headers: Record<string, string> = {};
  if (provider.apiKey) headers.authorization = `Bearer ${provider.apiKey}`;
  if (/openrouter\.ai/.test(provider.baseUrl || '')) { headers['HTTP-Referer'] = (globalThis as { location?: { origin: string } }).location?.origin ?? 'https://watercooler.local'; headers['X-Title'] = 'Watercooler'; }
  const body: ChatBody = { model, stream: true, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] };
  const reasoning = OPENAI_REASONING.test(model.replace(/^openai\//, ''));
  if (reasoning) body.max_completion_tokens = Math.max(maxTokens * 4, 2048);
  else {
    body.max_tokens = maxTokens;
    if (temperature !== undefined) body.temperature = temperature;
  }
  return { url: `${trimSlash(provider.baseUrl)}/chat/completions`, headers, body };
}

/** A 400 that names a parameter the model won't take: drop it (and its kin) and try once more. */
export function withoutRejected(body: ChatBody, message: string): ChatBody | null {
  const m = String(message || '').toLowerCase();
  const out = { ...body };
  let changed = false;
  for (const k of ['temperature', 'top_p', 'top_k'] as const) if (k in out && m.includes(k)) { delete out[k]; changed = true; }
  if (m.includes('max_tokens') && 'max_tokens' in out && /max_completion_tokens/.test(m)) { out.max_completion_tokens = out.max_tokens; delete out.max_tokens; changed = true; }
  if ((m.includes('effort') || m.includes('output_config')) && out.output_config) { delete out.output_config; changed = true; }
  if (m.includes('fallbacks') && out.fallbacks) { delete out.fallbacks; changed = true; }
  return changed ? out : null;
}
