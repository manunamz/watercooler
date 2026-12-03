/**
 * The title screen over the orbiting room: pick a room, open Settings, or clock in. Clocking in
 * starts the sound, hands the controls to the player and tells everyone (`start` on ctx.events).
 * After the first time, later visits skip it and clock straight in (Settings → Game, or ?title).
 */
import type { SkinId } from '../../../shared/types';
import type { Ctx } from '../../core/context';
import type { Parts } from '../../core/parts';
import { ROOMS } from '../../core/rooms';

export function installTitle(ctx: Ctx, parts: Pick<Parts, 'settings'>) {
  const s = ctx.settings;
  const title = document.querySelector<HTMLElement>('#title')!;

  /** The line under the button: how the paper's coming along. */
  function status(t: string, done?: boolean) {
    const el = document.querySelector('#title .status');
    if (el) { el.textContent = t; el.classList.toggle('done', !!done); }
  }

  title.innerHTML = `
    <div class="title-card">
      <div class="logo"><img class="mark" src="${import.meta.env.BASE_URL}favicon.svg" alt=""><h1>Watercooler</h1></div>
      <p class="tag">Stand around the water cooler and chat about current events with ${s.agents.length === 1 ? 'an AI colleague' : `${s.agents.length} AI colleagues`}.</p>
      <div class="skins">${ROOMS.map((r) => `<button class="skin ${s.skin === r.id ? 'on' : ''}" data-skin="${r.id}"><span class="sw sw-${r.id}"></span><b>${r.name}</b></button>`).join('')}</div>
      <button class="primary big" data-start>Clock in</button>
      <div class="row"><button class="link" data-title-settings>Coworkers, models & news…</button></div>
      <p class="status">Getting the paper…</p>
      <p class="fine">Runs in your browser. Models are yours to choose: hosted, local, or none.</p>
      <p class="fine">SF skyline: map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL); elevation from USGS 3DEP via AWS Terrain Tiles.</p>
    </div>`;
  document.body.dataset.skin = s.skin;

  function start() {
    ctx.audio.unlock();
    ctx.audio.setAmbience(ctx.rooms.current!.ambience);
    // clocked in once, clocked in from now on (Settings → Game turns it off)
    if (!s.autoClockIn) { s.autoClockIn = true; ctx.save(); }
    title.classList.add('gone');
    setTimeout(() => title.remove(), 900);
    ctx.play();
    document.body.classList.add('playing');
    ctx.events.emit('start');
  }

  title.addEventListener('click', (e) => {
    const t = (e.target as Element).closest('button');
    if (!t) return;
    if (t.dataset.skin) {
      s.skin = t.dataset.skin as SkinId; ctx.save(); ctx.changes.emit('skin');
      for (const b of title.querySelectorAll<HTMLElement>('[data-skin]')) b.classList.toggle('on', b.dataset.skin === s.skin);
    }
    if (t.hasAttribute('data-title-settings')) parts.settings.panel.open('agents');
    if (t.hasAttribute('data-start')) start();
  });

  // back again: straight into the room you were last in. ?title brings the title screen back for a visit.
  if (s.autoClockIn && !new URLSearchParams(location.search).has('title')) {
    title.hidden = true;
    // once everything's installed (parts installed after this one hear `start` too)
    setTimeout(start, 0);
    // the browser keeps sound off until you touch the page
    const wake = () => { ctx.audio.unlock(); ctx.audio.setAmbience(ctx.rooms.current!.ambience); };
    for (const ev of ['pointerdown', 'keydown'] as const) addEventListener(ev, wake, { once: true, capture: true });
  }

  return { status };
}
