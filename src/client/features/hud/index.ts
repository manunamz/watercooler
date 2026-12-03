/**
 * The HUD: the bar along the top, the conversation log, toasts, the demo-mode note, and the chat box
 * with its suggestions. Enter jumps to the chat box, L opens the log and M mutes.
 */
import type { Ctx } from '../../core/context';
import type { Parts } from '../../core/parts';
import { Hud } from './ui';

export function installHud(ctx: Ctx, parts: Pick<Parts, 'conversation' | 'speech' | 'newspaper' | 'settings' | 'social' | 'news'>) {
  const s = ctx.settings;
  const hud = new Hud({
    root: document.querySelector<HTMLElement>('#hud')!,
    settings: () => s,
    onSend: (text) => parts.conversation.playerSays(text),
    onTyping: () => parts.conversation.playerTyping(),
    onMic: () => parts.speech.toggleListen(),
    onPaper: () => parts.newspaper.open(),
    onSettings: (tab) => parts.settings.open(tab),
    onMute: (m) => { ctx.audio.setMuted(m); s.audio.muted = m; ctx.save(); },
  });
  // muted last time, muted now
  if (s.audio.muted) { hud.setMuted(true); ctx.audio.setMuted(true); }
  // news mentions in the log link to the story in the paper
  hud.articles = () => parts.news.edition()?.articles || [];
  hud.onStory = (id) => parts.newspaper.openStory(id);
  hud.onFeed = () => parts.social.toggle();
  hud.setMode(s.playerMode);

  /** Whether every coworker is on scripted lines. */
  const usingDemo = () => s.agents.every((a) => (s.providers.find((p) => p.id === a.providerId) || { type: 'mock' }).type === 'mock');
  const demoHint = () => hud.setDemoHint(usingDemo());
  for (const kind of ['close', 'agents', 'agents-soft'] as const) ctx.changes.on(kind, demoHint);
  ctx.events.on('start', demoHint);
  ctx.changes.on('playerMode', () => hud.setMode(s.playerMode));

  ctx.keys.bind({ key: 'Enter', preventDefault: true, run: () => hud.focusInput() });
  ctx.keys.bind({ key: ['l', 'L'], run: () => hud.toggleLog() });
  ctx.keys.bind({ key: ['m', 'M'], run: () => document.querySelector<HTMLElement>('[data-mute]')!.click() });

  return hud;
}
