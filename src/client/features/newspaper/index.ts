/**
 * Today's paper, lying on the cooler: click it (or press N) to open it, flip through the front and
 * the section pages, read the originals, and bring a story up at the cooler.
 */
import type * as THREE from 'three';
import type { Article } from '../../../shared/types';
import type { Ctx } from '../../core/context';
import type { Parts } from '../../core/parts';
import { Newspaper } from './ui';

export function installNewspaper(ctx: Ctx, parts: Pick<Parts, 'conversation' | 'cooler' | 'hud' | 'news'>) {
  const paper = new Newspaper({
    root: document.querySelector<HTMLElement>('#paper')!,
    audio: ctx.audio,
    skin: ctx.settings.skin,
    onBringUp: (a) => { parts.news.noteInterest(a); parts.conversation.bringUp(a); },
    onClose: () => parts.conversation.pause(false),
    onRefresh: () => parts.news.refresh(true),
  });
  paper.setSkin(ctx.settings.skin);

  function open() {
    if (!parts.news.edition()) { parts.hud.toast('The paper hasn’t arrived yet.'); return; }
    parts.conversation.pause(true);
    paper.open();
  }

  /** Opens the paper at a story mentioned in what someone said. */
  function openStory(id: string) {
    const edition = parts.news.edition();
    if (!edition) return;
    parts.news.noteInterest(edition.articles.find((a: Article) => a.id === id));
    parts.conversation.pause(true);
    if (!paper.openStory(id)) paper.open();
  }

  ctx.events.on('edition', (edition) => paper.setEdition(edition));
  const reskin = () => paper.setSkin(ctx.settings.skin);
  ctx.changes.on('skin', reskin);
  ctx.changes.on('sfPhase', reskin);

  ctx.interactions.define<THREE.Object3D>('newspaper', {
    match: (o) => (o.name === 'newspaper' ? o : null),
    // the paper lifts a little while you point at it
    hover: (hit) => parts.cooler.current()?.hover(!!hit),
    use: () => open(),
  });

  ctx.keys.add('window', (e) => { paper.key(e); return false; });
  ctx.keys.add('guard', () => paper.isOpen);
  ctx.keys.bind({ key: ['n', 'N'], run: () => open() });

  return { paper, open, openStory };
}
