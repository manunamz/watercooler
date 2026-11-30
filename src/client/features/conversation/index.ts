/**
 * The conversation at the cooler: who talks next, what they're asked, their lines streaming into
 * faces and bubbles, everyone else's reactions, and where they all look (see director.ts). It starts
 * once you clock in and the paper's arrived.
 */
import type { Ctx } from '../../core/context';
import type { Parts } from '../../core/parts';
import { Director } from './director';

export function installConversation(ctx: Ctx, parts: Pick<Parts, 'coworkers' | 'cooler' | 'hud' | 'social' | 'news'>) {
  const hud = () => parts.hud;
  const director = new Director({
    ctx,
    cooler: () => parts.cooler.current(),
    audio: ctx.audio,
    speech: ctx.speech,
    bubbles: parts.coworkers.bubbles,
    ui: {
      addLine: (e) => hud().addLine(e),
      toast: (m, k) => hud().toast(m, k),
      prefill: (t) => hud().prefill(t),
      address: (n, stack) => hud().address(n, stack),
      talkingAbout: (id, who) => parts.social.rail.talkingAbout(id, who),
    },
    settings: () => ctx.settings,
  });
  director.setAgents(parts.coworkers.characters());

  ctx.ticks.add('talk', ({ dt, t }) => director.update(dt, t));
  ctx.events.on('surprise', ({ kind, label }) => director.onSurprise(kind, label));
  ctx.events.on('edition', (edition) => director.setEdition(edition));
  // the first line waits for the paper
  ctx.events.on('start', () => {
    const go = () => director.start();
    if (parts.news.edition()) go(); else { const iv = setInterval(() => { if (parts.news.edition()) { clearInterval(iv); go(); } }, 300); }
  });

  ctx.changes.on('close', () => director.pause(false));
  // new bodies for the same people (the room, the graphics or who's there changed): the conversation goes on
  const rebind = () => director.rebind(parts.coworkers.characters());
  for (const kind of ['agents', 'skin', 'sfPhase', 'quality'] as const) ctx.changes.on(kind, rebind);

  return director;
}
