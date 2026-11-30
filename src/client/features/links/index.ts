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
  window.addEventListener('pointermove', (e) => { tip.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 16}px)`; });
  let hovered: THREE.Object3D | null = null;

  ctx.interactions.targets(() => ctx.rooms.current?.links ?? []);
  ctx.interactions.define<LinkHit>('link', {
    match: (o) => (o.userData.link ? { object: o, link: o.userData.link as PropLink } : null),
    key: (h) => h.object,
    hover: (h) => {
      hovered = h?.object ?? null;
      tip.hidden = !h;
      if (h) tip.innerHTML = `<b>${h.link.label}</b><span>${h.link.hint || ''}</span>`;
    },
    use: (h) => window.open(h.link.url, '_blank', 'noopener,noreferrer'),
  });

  // a clickable prop gets an ink outline while you point at it
  ctx.ticks.add('render', () => { if (hovered && ctx.quality() !== 'low') ctx.outline(hovered); });
}
