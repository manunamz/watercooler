/**
 * "Everyone on": one dropdown above the coworkers that puts all of them on the same model, with
 * each provider's models grouped under it. It shows the shared model when they're all on one, and
 * "Mixed" when they aren't.
 */
import { KNOWN_MODELS } from '../../../shared/providers';
import type { Settings } from '../../../shared/types';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** The dropdown; `models` is what each provider has listed so far (by provider id). */
export function everyonePicker(s: Settings, models: Record<string, string[]>): string {
  const first = s.agents[0];
  const same = s.agents.every((a) => a.providerId === first?.providerId && (a.model || '') === (first?.model || ''));
  const cur = same && first ? `${first.providerId}|${first.model || ''}` : '';
  const groups = s.providers.map((p) => {
    const list = p.type === 'mock' ? [] : (models[p.id]?.length ? models[p.id] : KNOWN_MODELS[p.type] || []);
    const opt = (m: string, label: string) => `<option value="${esc(`${p.id}|${m}`)}" ${`${p.id}|${m}` === cur ? 'selected' : ''}>${esc(label)}</option>`;
    return `<optgroup label="${esc(p.name)}">${opt('', p.type === 'mock' ? 'Scripted lines' : `Default${p.model ? ` (${p.model})` : ''}`)}${list.map((m) => opt(m, m)).join('')}</optgroup>`;
  }).join('');
  return `<select data-everyone>${cur ? '' : '<option value="" selected>Mixed: pick one for all…</option>'}${groups}</select>`;
}

/** A pick from it: everyone onto that provider and model. True if the input was the dropdown. */
export function everyoneInput(s: Settings, t: HTMLInputElement | HTMLSelectElement, isChange: boolean, done: () => void): boolean {
  if (t.dataset.everyone === undefined) return false;
  if (isChange && t.value) {
    const [providerId, model] = t.value.split('|');
    for (const a of s.agents) { a.providerId = providerId; a.model = model; }
    done();
  }
  return true;
}
