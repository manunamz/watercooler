/**
 * The coworkers standing round the cooler: built again with each room (they hold its cup) and
 * whenever Settings changes who they are, with their speech and thought bubbles and name tags over
 * their heads. Click one (or their tag) to talk to them; shift+click adds them to who you're asking.
 */
import * as THREE from 'three';
import type { AgentSpec } from '../../../shared/types';
import type { Ctx } from '../../core/context';
import type { Parts } from '../../core/parts';
import { PLAYER } from '../../core/view';
import { outlineSafe } from '../../world/toon';
import { disposeTree, hashString } from '../../world/util';
import { Bubbles } from './bubbles';
import { Character } from './character';
import { distinctColor, randomLook } from './look';

export function installCoworkers(ctx: Ctx, parts: Pick<Parts, 'conversation' | 'news' | 'newspaper'>) {
  const root = new THREE.Group();
  ctx.scene.add(root);
  let characters: Character[] = [];

  /** Everyone in `specs`, in a circle round the cooler that leaves the spot behind the jug open. */
  function place(specs: AgentSpec[]) {
    for (const c of characters) { root.remove(c.root); disposeTree(c.root); }
    const n = specs.length;
    const step = Math.min(62, 250 / Math.max(1, n));
    // the jug hides whoever stands straight across from you, so turn the circle to leave that spot open
    const hidden = Math.atan2(-PLAYER.x, -PLAYER.z) * 180 / Math.PI + 360;
    const gap = (shift: number) => Math.min(...specs.map((_, i) => { const d = Math.abs(((180 + (i - (n - 1) / 2) * step + shift - hidden) % 360 + 540) % 360 - 180); return d; }));
    let shift = 0;
    for (let k = -step / 2; k <= step / 2; k += 1) if (gap(k) > gap(shift) + 0.5 || (Math.abs(gap(k) - gap(shift)) <= 0.5 && Math.abs(k) < Math.abs(shift))) shift = k;
    const taken: string[] = [];
    characters = specs.map((spec, i) => {
      const look = randomLook(spec.lookSeed ?? hashString(spec.id || spec.name), spec.look);
      // no two beans the same color, unless the player picked it
      if (!spec.look?.color) look.color = distinctColor(look.color, taken);
      taken.push(look.color);
      const c = new Character({ name: spec.name, look, cup: ctx.rooms.current?.cup || 'paper', voicePitch: spec.voicePitch || 1 });
      c.spec = spec;
      outlineSafe(c.root);
      const theta = THREE.MathUtils.degToRad(180 + (i - (n - 1) / 2) * step + shift);
      const R = (n > 4 ? 1.32 : 1.22) + (i % 2) * 0.08;
      c.root.position.set(Math.sin(theta) * R, 0, Math.cos(theta) * R);
      c.root.rotation.y = Math.atan2(-c.root.position.x, -c.root.position.z);
      c.homeYaw = c.root.rotation.y;
      c.root.traverse((o) => { o.userData.character = c; });
      root.add(c.root);
      return c;
    });
  }

  const bubbles = new Bubbles(ctx, document.querySelector<HTMLElement>('#bubbles')!, () => ctx.settings);
  bubbles.onTag = (c, stack) => parts.conversation.addressAgent(c, stack);
  // news mentions in what's said link to the story in the paper
  bubbles.articles = () => parts.news.edition()?.articles || [];
  bubbles.onStory = (id) => parts.newspaper.openStory(id);

  ctx.events.on('room', () => place(ctx.settings.agents));
  ctx.changes.on('agents', () => place(ctx.settings.agents));
  ctx.changes.on('agents-names', () => bubbles.setAgents(characters));

  ctx.interactions.targets(() => [root]);
  ctx.interactions.define<Character>('agent', {
    match: (o) => (o.userData.character as Character | undefined) ?? null,
    key: (c) => c,
    hover: (c) => bubbles.hover(c),
    use: (c, e) => { parts.conversation.addressAgent(c, !!e?.shiftKey); c.react('happy', 0.4, 2); },
  });

  ctx.ticks.add('people', ({ dt }) => { for (const c of characters) c.update(dt); });
  ctx.ticks.add('hud', () => bubbles.update());
  ctx.ticks.add('render', () => { if (ctx.quality() !== 'low') ctx.outline(root); });

  return {
    /** Everyone at the cooler, in Settings' order. */
    characters: () => characters,
    bubbles,
  };
}
