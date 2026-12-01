/**
 * Props in the room that open a page when clicked (the bonsai). Pointing at one outlines it in ink
 * and shows a little label by the pointer.
 */
import type * as THREE from 'three';
import type { Ctx } from '../../core/context';

/** What a clickable prop links to, as it keeps it in its userData (see world/props/bonsai.ts). */
export interface PropLink {
  url: string;
  label: string;
  hint?: string;
}

interface LinkHit {
  object: THREE.Object3D;
  link: PropLink;
}

export function installLinks(ctx: Ctx) {
  // the label that follows the pointer over a clickable prop
  const tip = document.createElement('div');
  tip.className = 'link-tip';
  tip.hidden = true;
  document.body.appendChild(tip);
  const place = (e: PointerEvent) => { tip.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 16}px)`; };
  window.addEventListener('pointermove', place);
  window.addEventListener('pointerdown', place);
  let hovered: THREE.Object3D | null = null;
  // on a touch screen there's no pointing first: the first tap shows the label, the second opens it
  let armed: THREE.Object3D | null = null;

  ctx.interactions.targets(() => ctx.rooms.current?.links ?? []);
  ctx.interactions.define<LinkHit>('link', {
    match: (o) => (o.userData.link ? { object: o, link: o.userData.link as PropLink } : null),
    key: (h) => h.object,
    hover: (h) => {
      hovered = h?.object ?? null;
      if (armed !== hovered) armed = null;
      tip.hidden = !h;
      if (h) tip.innerHTML = `<b>${h.link.label}</b><span>${h.link.hint || ''}</span>`;
    },
    use: (h, e) => {
      const touch = (e as PointerEvent | undefined)?.pointerType && (e as PointerEvent).pointerType !== 'mouse';
      if (touch && armed !== h.object) { armed = h.object; return; }
      armed = null;
      window.open(h.link.url, '_blank', 'noopener,noreferrer');
    },
  });

  // a clickable prop gets an ink outline while you point at it
  ctx.ticks.add('render', () => { if (hovered && ctx.quality() !== 'low') ctx.outline(hovered); });
}
