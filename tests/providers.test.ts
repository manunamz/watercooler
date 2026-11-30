// The model hookups: what each provider and model family is sent, and how replies are read.
// No network and no keys: fetch is stubbed. `yarn test:live` checks the real APIs.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES, type ChatBody } from '../src/shared/providers.js';
import type { Provider } from '../src/shared/types.js';

/** A request the stubbed fetch saw. */
interface Call { url: string; method: string; headers: Record<string, string>; body: ChatBody }
const calls: Call[] = [];
let replies: Response[] = [];
globalThis.fetch = (async (url: string | URL, opts: RequestInit = {}) => {
  if (String(url).startsWith('/api/')) throw new TypeError('no local server in tests');
  calls.push({ url: String(url), method: opts.method || 'GET', headers: (opts.headers || {}) as Record<string, string>, body: opts.body ? JSON.parse(String(opts.body)) : null });
  const r = replies.shift() || sse([]);
  return r;
}) as typeof fetch;

function sse(events: unknown[], status = 200) {
  const text = events.map((e) => `data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`).join('');
  return new Response(text, { status, headers: { 'content-type': 'text/event-stream' } });
}
const json = (obj: unknown, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
const anthropicText = (...parts: string[]) => sse([
  { type: 'message_start', message: { id: 'm' } },
  { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'hmm' } },
  { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
  ...parts.map((t) => ({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: t } })),
  { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
  { type: 'message_stop' },
]);
const openaiText = (...parts: string[]) => sse([...parts.map((t) => ({ choices: [{ delta: { content: t } }] })), '[DONE]']);

const { streamChat, listModels, testProvider } = await import('../src/client/llm/providers.js');
const read = async (gen: AsyncIterable<string>) => { let s = ''; for await (const p of gen) s += p; return s; };
const tpl = (key: string, extra: Partial<Provider> = {}): Provider => ({ id: key, ...TEMPLATES.find((t) => t.key === key)!, apiKey: 'k', ...extra });
const ask = { system: 'sys', prompt: 'hi', temperature: 0.95 };

beforeEach(() => { calls.length = 0; replies = []; });

const CURRENT_CLAUDE = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-1', 'claude-opus-4-8'];

for (const model of CURRENT_CLAUDE) {
  test(`anthropic ${model}: no sampling params, low effort, room to think`, async () => {
    replies.push(anthropicText('Hello', ' there'));
    const out = await read(streamChat(tpl('anthropic'), model, ask));
    assert.equal(out, 'Hello there', 'only text deltas, not thinking');
    const { url, headers, body } = calls[0];
    assert.equal(url, 'https://api.anthropic.com/v1/messages');
    assert.equal(headers['x-api-key'], 'k');
    assert.equal(headers['anthropic-version'], '2023-06-01');
    assert.equal(headers['anthropic-dangerous-direct-browser-access'], 'true');
    for (const k of ['temperature', 'top_p', 'top_k', 'thinking']) assert.ok(!(k in body), `${k} must not be sent`);
    assert.deepEqual(body.output_config, { effort: 'low' });
    assert.ok(body.max_tokens! >= 2048, 'thinking needs room in max_tokens');
    assert.equal(body.stream, true);
    assert.equal(body.system, 'sys');
    assert.deepEqual(body.messages, [{ role: 'user', content: 'hi' }]);
  });
}

test('anthropic: server-side refusal fallback only where it exists', async () => {
  for (const [model, has] of <[string, boolean][]>[['claude-opus-5-5', true], ['claude-sonnet-5-5', true], ['claude-fable-5-1', true], ['claude-haiku-5-5', false], ['claude-opus-4-8', false]]) {
    replies.push(anthropicText('ok'));
    await read(streamChat(tpl('anthropic'), model, ask));
    const { headers, body } = calls.at(-1)!;
    assert.equal(body.fallbacks === 'default', has, model);
    assert.equal(headers['anthropic-beta'] === 'server-side-fallback-2026-07-01', has, model);
  }
});

test('anthropic: an older model keeps temperature and gets no effort', async () => {
  replies.push(anthropicText('ok'));
  await read(streamChat(tpl('anthropic'), 'claude-3-5-haiku-latest', ask));
  const { body } = calls[0];
  assert.equal(body.temperature, 0.95);
  assert.ok(!body.output_config);
  assert.equal(body.max_tokens, 320);
});

test('anthropic: a refusal before any text is an error (so the demo line steps in)', async () => {
  replies.push(sse([{ type: 'message_start', message: {} }, { type: 'message_delta', delta: { stop_reason: 'refusal' } }]));
  await assert.rejects(read(streamChat(tpl('anthropic'), 'claude-haiku-5-5', ask)), /declined/);
});

test('anthropic: a 400 over a parameter is retried once without it', async () => {
  replies.push(json({ type: 'error', error: { type: 'invalid_request_error', message: '`temperature` is deprecated for this model.' } }, 400));
  replies.push(anthropicText('fine'));
  const out = await read(streamChat(tpl('anthropic'), 'claude-3-5-haiku-latest', ask));
  assert.equal(out, 'fine');
  assert.equal(calls.length, 2);
  assert.ok('temperature' in calls[0].body);
  assert.ok(!('temperature' in calls[1].body));
});

test('anthropic: an unrelated 400 is reported, not retried', async () => {
  replies.push(json({ type: 'error', error: { message: 'invalid x-api-key' } }, 400));
  await assert.rejects(read(streamChat(tpl('anthropic'), 'claude-opus-5-5', ask)), /invalid x-api-key/);
  assert.equal(calls.length, 1);
});

test('anthropic: stream errors surface', async () => {
  replies.push(sse([{ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }]));
  await assert.rejects(read(streamChat(tpl('anthropic'), 'claude-opus-5-5', ask)), /Overloaded/);
});

test('anthropic: listing models', async () => {
  replies.push(json({ data: [{ id: 'claude-opus-5-5' }, { id: 'claude-haiku-5-5' }] }));
  const ids = await listModels(tpl('anthropic'));
  assert.deepEqual(ids, ['claude-haiku-5-5', 'claude-opus-5-5']);
  const { url, method, headers } = calls[0];
  assert.equal(url, 'https://api.anthropic.com/v1/models?limit=100');
  assert.equal(method, 'GET');
  assert.equal(headers['x-api-key'], 'k');
});

test('anthropic: Test button allows a thinking model room to answer', async () => {
  replies.push(anthropicText('ok'));
  assert.equal(await testProvider(tpl('anthropic'), 'claude-opus-5-5'), 'ok');
  assert.ok(calls[0].body.max_tokens! >= 2048);
});

const OPENAI_COMPATIBLE = [
  ['openai', 'gpt-4o-mini', 'https://api.openai.com/v1/chat/completions'],
  ['openrouter', 'meta-llama/llama-3.3-70b-instruct', 'https://openrouter.ai/api/v1/chat/completions'],
  ['groq', 'llama-3.3-70b-versatile', 'https://api.groq.com/openai/v1/chat/completions'],
  ['gemini', 'gemini-2.5-flash', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'],
  ['ollama', 'mistral', 'http://localhost:11434/v1/chat/completions'],
  ['lmstudio', 'qwen2.5-7b-instruct', 'http://localhost:1234/v1/chat/completions'],
  ['llamacpp', 'local', 'http://localhost:8080/v1/chat/completions'],
];
for (const [key, model, url] of OPENAI_COMPATIBLE) {
  test(`${key}: chat completions request`, async () => {
    replies.push(openaiText('Hey', '!'));
    const local = TEMPLATES.find((t) => t.key === key)!.local;
    const out = await read(streamChat(tpl(key, local ? { apiKey: '' } : {}), model, ask));
    assert.equal(out, 'Hey!');
    const c = calls[0];
    assert.equal(c.url, url);
    assert.equal(c.method, 'POST');
    assert.equal(c.body.model, model);
    assert.equal(c.body.stream, true);
    assert.deepEqual(c.body.messages, [{ role: 'system', content: 'sys' }, { role: 'user', content: 'hi' }]);
    assert.equal(c.body.max_tokens, 320);
    assert.equal(c.body.temperature, 0.95);
    if (local) assert.ok(!c.headers.authorization, 'no auth header for a local server');
    else assert.equal(c.headers.authorization, 'Bearer k');
    if (key === 'openrouter') { assert.ok(c.headers['HTTP-Referer']); assert.equal(c.headers['X-Title'], 'Watercooler'); }
  });
}

for (const model of ['o3-mini', 'o4-mini', 'gpt-5', 'gpt-5-mini', 'openai/gpt-5']) {
  test(`openai reasoning model ${model}: no temperature, max_completion_tokens`, async () => {
    replies.push(openaiText('ok'));
    await read(streamChat(tpl(model.startsWith('openai/') ? 'openrouter' : 'openai'), model, ask));
    const { body } = calls[0];
    assert.ok(!('temperature' in body));
    assert.ok(!('max_tokens' in body));
    assert.ok(body.max_completion_tokens! >= 2048);
  });
}

test('openai-compatible: a 400 asking for max_completion_tokens is retried', async () => {
  replies.push(json({ error: { message: "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead." } }, 400));
  replies.push(openaiText('ok'));
  assert.equal(await read(streamChat(tpl('openai'), 'some-new-model', ask)), 'ok');
  assert.ok(calls[1].body.max_completion_tokens && !('max_tokens' in calls[1].body));
});

test('openai-compatible: a server that ignores stream still works', async () => {
  replies.push(json({ choices: [{ message: { content: 'whole reply' } }] }));
  assert.equal(await read(streamChat(tpl('ollama', { apiKey: '' }), 'mistral', ask)), 'whole reply');
});

test('openai-compatible: listing models', async () => {
  replies.push(json({ data: [{ id: 'mistral:latest' }, { id: 'llama3.2' }] }));
  assert.deepEqual(await listModels(tpl('ollama', { apiKey: '' })), ['llama3.2', 'mistral:latest']);
  assert.equal(calls[0].url, 'http://localhost:11434/v1/models');
});

test('every template has a model list URL and a chat URL', () => {
  for (const t of TEMPLATES.filter((x) => x.key !== 'custom')) assert.match(t.baseUrl, /^https?:\/\//, t.key);
});
