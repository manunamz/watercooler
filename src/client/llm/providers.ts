// Sends the model hookups' requests (src/shared/providers.ts) and streams the replies back, through
// the local proxy when it's running; lists a provider's models and finds local servers.

import { llmFetch } from '../net';
import { TEMPLATES, anthropicRequest, openaiRequest, trimSlash, withoutRejected, type ChatAsk, type ChatRequest, type ProviderTemplate } from '../../shared/providers';
import type { Provider } from '../../shared/types';

/** Which local model servers (Ollama, LM Studio, llama.cpp) are running here, and their models. */
export async function detectLocal(): Promise<{ tpl: ProviderTemplate; models: string[] }[]> {
  const found = await Promise.all(TEMPLATES.filter((t) => t.local).map(async (tpl) => {
    try {
      const models = await Promise.race([listModels({ type: 'openai', baseUrl: tpl.baseUrl }), new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), 2500))]);
      return models.length ? { tpl, models } : null;
    } catch { return null; }
  }));
  return found.filter((f) => f !== null);
}

async function* sse(res: Response): AsyncGenerator<string> {
  const reader = res.body!.getReader();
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

async function errorOf(res: Response) {
  let msg = `${res.status} ${res.statusText || ''}`.trim();
  try {
    const t = await res.text();
    const j = JSON.parse(t);
    msg = `${res.status}: ${j.error?.message || j.error || j.message || t}`.slice(0, 240);
  } catch { /* keep status */ }
  const e = new Error(msg) as Error & { status?: number }; e.status = res.status;
  return e;
}

async function send(req: ChatRequest, signal?: AbortSignal) {
  let res = await llmFetch(req.url, { headers: req.headers, body: req.body, signal });
  if (res.status === 400) {
    const err = await errorOf(res);
    const retry = withoutRejected(req.body, err.message);
    if (!retry) throw err;
    const headers = { ...req.headers };
    if (!retry.fallbacks) delete headers['anthropic-beta'];
    res = await llmFetch(req.url, { headers, body: retry, signal });
  }
  if (!res.ok) throw await errorOf(res);
  return res;
}

// the streamed events read: Anthropic's Messages events, and OpenAI-style chunks (or a whole reply)
interface AnthropicEvent { type?: string; delta?: { type?: string; text?: string; stop_reason?: string }; error?: { message?: string } }
interface OpenAIChunk { choices?: { delta?: { content?: string }; message?: { content?: string } }[]; error?: { message?: string } }

export async function* streamChat(provider: Provider, model: string, { system, prompt, maxTokens = 320, temperature, signal }: ChatAsk): AsyncGenerator<string> {
  if (provider.type === 'anthropic') {
    const res = await send(anthropicRequest(provider, model, { system, prompt, maxTokens, temperature }), signal);
    let said = false;
    for await (const data of sse(res)) {
      let j: AnthropicEvent; try { j = JSON.parse(data); } catch { continue; }
      // thinking blocks stream too; only the text is the line
      if (j.type === 'content_block_delta' && j.delta?.type === 'text_delta') { said = true; yield j.delta.text!; }
      if (j.type === 'message_delta' && j.delta?.stop_reason === 'refusal' && !said) throw new Error('the model declined to answer this one');
      if (j.type === 'error') throw new Error(j.error?.message || 'stream error');
    }
    return;
  }
  // OpenAI-compatible
  const res = await send(openaiRequest(provider, model, { system, prompt, maxTokens, temperature }), signal);
  if (!(res.headers.get('content-type') || '').includes('event-stream')) {
    const j = await res.json() as OpenAIChunk;
    yield j.choices?.[0]?.message?.content || '';
    return;
  }
  for await (const data of sse(res)) {
    if (data === '[DONE]') break;
    let j: OpenAIChunk; try { j = JSON.parse(data); } catch { continue; }
    const piece = j.choices?.[0]?.delta?.content;
    if (piece) yield piece;
    if (j.error) throw new Error(j.error.message || 'stream error');
  }
}

export async function listModels(provider: Pick<Provider, 'type' | 'baseUrl' | 'apiKey'>): Promise<string[]> {
  if (provider.type === 'mock') return [];
  const base = trimSlash(provider.baseUrl || (provider.type === 'anthropic' ? 'https://api.anthropic.com/v1' : ''));
  const headers: Record<string, string> = provider.type === 'anthropic'
    ? { 'x-api-key': provider.apiKey || '', 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }
    : provider.apiKey ? { authorization: `Bearer ${provider.apiKey}` } : {};
  const res = await llmFetch(`${base}/models${provider.type === 'anthropic' ? '?limit=100' : ''}`, { method: 'GET', headers });
  if (!res.ok) throw await errorOf(res);
  const j = await res.json() as { data?: { id?: string; name?: string }[]; models?: { id?: string; name?: string }[] };
  const list = (j.data || j.models || []).map((m) => m.id || m.name).filter((x): x is string => !!x);
  return [...new Set(list)].sort();
}

export async function testProvider(provider: Provider, model: string) {
  let out = '';
  for await (const piece of streamChat(provider, model, { system: 'You are terse.', prompt: 'Reply with exactly: ok', maxTokens: 40 })) out += piece;
  return out.trim() || '(empty reply)';
}
