// Looking things up: when you bring up something a coworker on a model doesn't recognize, the first
// of them to answer may reply "SEARCH: <query>" instead (prompts.ts), and the director looks it up
// with the search engine in Settings, then asks them again with what turned up. Once per thing you
// say; what's found is shared with everyone (Director.lookups).

import { pageHttp } from '../../net';
import { canSearch, resultsText, search } from '../../../shared/search';
import type { Director } from './director';
import type { Turn } from './turn';

/** How many lookups everyone keeps in mind. */
const KEEP = 4;
/** The kinds of turn that answer you. */
const ANSWERS = new Set(['reply', 'answer']);

/** Whether `turn` may look something up first: it answers something you just said that nobody's looked up for yet. */
export function mayLookUp(d: Director, turn: Turn): boolean {
  if (!canSearch(d.s.search) || !ANSWERS.has(turn.kind)) return false;
  let i = d.history.length - 1;
  while (i >= 0 && d.history[i].who !== 'player') i--;
  // your line, and not long ago: no more than a couple of coworkers have answered it
  return i >= 0 && i >= d.history.length - 3 && d.searchedFor < i;
}

/** Looks `q` up for `turn`'s coworker, and keeps what's found for everyone. */
export async function lookUp(d: Director, turn: Turn, q: string) {
  let i = d.history.length - 1;
  while (i >= 0 && d.history[i].who !== 'player') i--;
  d.searchedFor = i;
  const name = turn.agent.spec.name;
  d.bubbles.thought(turn.agent, `Looking up “${q}”…`, true);
  let text: string;
  try {
    text = resultsText(q, await search(d.s.search, q, pageHttp));
    d.ui.toast(`${name} looked up “${q}”`);
  } catch (e) {
    text = `You tried to look up "${q}", but your phone couldn't get it to load.`;
    d.ui.toast(`${name} couldn’t look up “${q}”: ${(e as Error).message}`, 'error');
  }
  d.lookups.push({ by: name, q, text });
  if (d.lookups.length > KEEP) d.lookups.shift();
}
