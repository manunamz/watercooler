/**
 * The water cooler in the middle of the room: built again with each room, the paper on top showing
 * today's front page. Click it for a refill (and now and then something swims by).
 */
import type * as THREE from 'three';
import type { Article } from '../../../shared/types';
import type { Ctx } from '../../core/context';
import { outlineSafe, toonify } from '../../world/toon';
import { disposeTree } from '../../world/util';
import { pour } from './sound';
import { Cooler } from './world';

export function installCooler(ctx: Ctx) {
  let cooler: Cooler | null = null;
  let articles: Article[] | null = null;

  ctx.events.on('room', () => {
    if (cooler) { ctx.scene.remove(cooler.group); disposeTree(cooler.group); }
    const c = (cooler = new Cooler({ skin: ctx.rooms.id, audio: ctx.audio }));
    toonify(c.group);
    outlineSafe(c.group);
    c.onSurprise = (kind, label) => ctx.events.emit('surprise', { kind, label });
    ctx.scene.add(c.group);
    if (articles) c.setArticles(articles);
  });
  ctx.events.on('edition', (edition) => { articles = edition.articles; cooler?.setArticles(edition.articles); });

  ctx.interactions.targets(() => (cooler ? [cooler.group] : []));
  ctx.interactions.define<THREE.Object3D>('cooler', {
    match: (o) => (o.name === 'cooler' ? o : null),
    use: () => {
      pour(ctx.audio);
      cooler?.glug(1.2);
      if (Math.random() < 0.22) setTimeout(() => cooler?.triggerSurprise(), 900);
    },
  });

  ctx.ticks.add('world', ({ dt }) => cooler?.update(dt, ctx.camera.position));
  ctx.ticks.add('render', () => { if (cooler && ctx.quality() !== 'low') ctx.outline(cooler.group); });

  return {
    /** The cooler standing in the room now. */
    current: () => cooler,
  };
}
