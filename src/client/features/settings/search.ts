// Settings → Models: whether coworkers may look up what you bring up that they don't know, and with
// which search engine (src/shared/search.ts; the conversation's side is conversation/lookup.ts).

import { SEARCH_ENGINES } from '../../../shared/search';
import type { SearchSettings } from '../../../shared/types';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

/** The card; its fields are `data-search="<field>"`, which the panel saves into `settings.search`. */
export function searchCard(q: SearchSettings) {
  const eng = SEARCH_ENGINES.find((e) => e.id === q.engine) || SEARCH_ENGINES[0];
  return `<section class="card">
      <h4>Looking things up</h4>
      <p class="muted small">When you bring up something a coworker on a model doesn’t recognize, they can look it up before answering, at most once for each thing you say. What they search for goes to the search engine below. Scripted coworkers never search.</p>
      <div class="grid2">
        <label>Search with<select data-search="engine">${SEARCH_ENGINES.map((e) => `<option value="${e.id}" ${e.id === q.engine ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>
        ${q.engine === 'brave' ? `<label>Brave Search API key <a href="https://brave.com/search/api/" target="_blank" rel="noopener noreferrer">get one ↗</a><input data-search="braveKey" type="password" value="${esc(q.braveKey || '')}" autocomplete="off" spellcheck="false"></label>` : ''}
        ${q.engine === 'searxng' ? `<label>SearXNG address<input data-search="searxUrl" value="${esc(q.searxUrl || '')}" placeholder="http://localhost:8888" spellcheck="false"></label>` : ''}
      </div>
      <p class="muted small">${esc(eng.blurb)}</p>
    </section>`;
}
