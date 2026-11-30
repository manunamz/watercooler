// Live check of the model hookups against the real APIs: sends "Reply with exactly: ok" through
// each provider you have a key for (ANTHROPIC_API_KEY, OPENAI_API_KEY, OPENROUTER_API_KEY,
// GROQ_API_KEY, GEMINI_API_KEY) and each local server that's running (Ollama, LM Studio,
// llama.cpp). Costs a few tokens per model. Usage: yarn test:live [model …]
import { listModels, testProvider } from '../src/client/llm/providers.js';
import { KNOWN_MODELS, TEMPLATES } from '../src/shared/providers.js';

const KEYS: Record<string, string> = { anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY', openrouter: 'OPENROUTER_API_KEY', groq: 'GROQ_API_KEY', gemini: 'GEMINI_API_KEY' };
const PICK: Record<string, string[]> = { openai: ['gpt-4o-mini', 'gpt-5-mini'], openrouter: ['openai/gpt-4o-mini'], groq: ['llama-3.3-70b-versatile'], gemini: ['gemini-2.5-flash'] };
const only = process.argv.slice(2);
let failed = 0, ran = 0;

for (const t of TEMPLATES.filter((x) => x.key !== 'custom')) {
  const p = { ...t, id: t.key, apiKey: process.env[KEYS[t.key]] || '' };
  if (!t.local && !p.apiKey) { console.log(`- ${t.name}: skipped (no ${KEYS[t.key]})`); continue; }
  let models: string[];
  try {
    const listed = await listModels(p);
    models = t.local ? listed.slice(0, 2) : (KNOWN_MODELS[t.type] || PICK[t.key] || listed.slice(0, 1));
  } catch (e) {
    if (t.local) { console.log(`- ${t.name}: not running`); continue; }
    console.log(`✗ ${t.name}: listing models failed: ${(e as Error).message}`); failed++; continue;
  }
  for (const m of models.filter((x) => !only.length || only.includes(x))) {
    ran++;
    const t0 = Date.now();
    try {
      const out = await testProvider(p, m);
      const ok = /\bok\b/i.test(out);
      console.log(`${ok ? '✓' : '?'} ${t.name} ${m}: "${out.slice(0, 40)}" (${Date.now() - t0} ms)`);
    } catch (e) { failed++; console.log(`✗ ${t.name} ${m}: ${(e as Error).message}`); }
  }
}
console.log(`\n${ran} model${ran === 1 ? '' : 's'} checked, ${failed} failed`);
process.exit(failed ? 1 : 0);
