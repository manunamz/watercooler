/**
 * Settings (the , key, or ⚙): coworkers, models, news, voices and the game. The panel saves every
 * change as it's made and says what changed on `ctx.changes`, where each part listens for its own.
 */
import type { Ctx } from '../../core/context';
import type { Parts } from '../../core/parts';
import { SettingsPanel, type TabId } from './panel';

export function installSettings(ctx: Ctx, parts: Pick<Parts, 'conversation' | 'hud'>) {
  const panel = new SettingsPanel({
    root: document.querySelector<HTMLElement>('#settings')!,
    settings: () => ctx.settings,
    save: () => ctx.save(),
    speech: ctx.speech,
    audio: ctx.audio,
    toast: (m, k) => parts.hud.toast(m, k),
    onChange: (kind, arg) => ctx.changes.emit(kind, arg),
  });

  /** Opens Settings (at a tab), with the conversation holding still meanwhile. */
  function open(tab?: TabId) { parts.conversation.pause(true); panel.open(tab); }

  ctx.changes.on('reset', () => { ctx.save(); location.reload(); });

  ctx.keys.add('window', (e) => { if (panel.isOpen && e.key === 'Escape') panel.close(); return false; });
  ctx.keys.add('guard', () => panel.isOpen);
  ctx.keys.bind({ key: ',', run: () => open() });

  return { panel, open };
}
