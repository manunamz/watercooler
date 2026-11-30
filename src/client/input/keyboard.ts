/**
 * The keyboard: every press goes to `ctx.keys` (see Keys in core/registry.ts), and every release too.
 * The guards here are the game's own: no game keys on the title screen, and none while you type
 * (Escape just leaves the field).
 */
import type { Ctx } from '../core/context';

const typingIn = (e: Event) => (e.target as Element).closest?.('input, textarea, select, [contenteditable]');

export function installKeyboard(ctx: Ctx) {
  ctx.keys.add('guard', () => ctx.mode() !== 'play');
  ctx.keys.add('guard', (e) => {
    if (!typingIn(e)) return false;
    if (e.key === 'Escape') (e.target as HTMLElement).blur();
    return true;
  });
  window.addEventListener('keydown', (e) => ctx.keys.handle(e));
  window.addEventListener('keyup', (e) => ctx.keys.release(e));
}
