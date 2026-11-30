/**
 * The personality part of a coworker's card in Settings: an MBTI type (which sets the traits in one
 * go), the five traits as sliders, and the lenses they lean into, each chip cycling off, sometimes,
 * strongly. The traits also set their temperament (how they react), so it's kept in step here.
 */
import { LENSES } from '../../../shared/lenses';
import { big5FromMbti, MBTI_TYPES, PERSONA_TRAITS, TRAITS, temperamentFrom, type Big5 } from '../../../shared/personality';
import type { AgentSpec } from '../../../shared/types';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const NEUTRAL: Big5 = { o: 0.5, c: 0.5, e: 0.5, a: 0.5, n: 0.4 };

/** The editor's HTML for coworker `i`. */
export function personalityEditor(a: AgentSpec, i: number): string {
  const b = a.big5 || NEUTRAL;
  const level = (w?: number) => (w === 2 ? 'strongly' : w === 1 ? 'sometimes' : 'off');
  return `
          <div class="personality">
            <div class="row wrap"><span class="lbl">Personality</span>
              <label class="inline">Type<select data-a="${i}" data-mbti><option value="" ${!a.mbti ? 'selected' : ''}>—</option>${MBTI_TYPES.map((t) => `<option ${t === a.mbti ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
              <span class="muted small">A type sets the traits; tune them after.</span></div>
            <div class="traits">${TRAITS.map((t) => `<label class="trait" title="Low: ${esc(t.low)}. High: ${esc(t.high)}.">${t.name}<input type="range" min="0" max="100" step="5" data-a="${i}" data-trait="${t.key}" value="${Math.round(b[t.key] * 100)}"></label>`).join('')}</div>
            <div class="row wrap"><span class="lbl">Leans into</span>${LENSES.map((l) => `<button class="chip sm lens ${level(a.lenses?.[l.id])}" data-a="${i}" data-lens="${l.id}" title="${esc(l.blurb)} (click: off → sometimes → strongly)">${l.icon} ${esc(l.name)}${a.lenses?.[l.id] === 2 ? ' ●●' : a.lenses?.[l.id] === 1 ? ' ●' : ''}</button>`).join('')}</div>
          </div>`;
}

/** A click on a lens chip: cycles it off → sometimes → strongly. True if it was one. */
export function personalityClick(agents: AgentSpec[], t: HTMLElement): boolean {
  if (!t.dataset.lens) return false;
  const a = agents[+t.dataset.a!];
  const id = t.dataset.lens as keyof NonNullable<AgentSpec['lenses']>;
  const next = ((a.lenses?.[id] || 0) + 1) % 3;
  a.lenses = { ...a.lenses };
  if (next) a.lenses[id] = next as 1 | 2; else delete a.lenses[id];
  return true;
}

/** A change to the type or a trait slider. True if it was one. */
export function personalityInput(agents: AgentSpec[], t: HTMLInputElement | HTMLSelectElement, isChange: boolean): boolean {
  if (t.dataset.mbti !== undefined) {
    if (!isChange) return true;
    const a = agents[+t.dataset.a!];
    a.mbti = t.value || undefined;
    if (a.mbti) a.big5 = big5FromMbti(a.mbti, a.big5 || NEUTRAL);
    a.temperament = temperamentFrom(a.big5 || NEUTRAL);
    return true;
  }
  if (t.dataset.trait) {
    const a = agents[+t.dataset.a!];
    a.big5 = { ...(a.big5 || NEUTRAL), [t.dataset.trait]: +t.value / 100 };
    a.temperament = temperamentFrom(a.big5);
    return true;
  }
  return false;
}

/** A preset's personality, for when the persona changes. */
export function presetPersonality(key: string): Pick<AgentSpec, 'mbti' | 'big5' | 'lenses' | 'temperament'> | null {
  const p = PERSONA_TRAITS[key];
  return p ? { mbti: p.mbti, big5: { ...p.big5 }, lenses: { ...p.lenses }, temperament: temperamentFrom(p.big5) } : null;
}
