/**
 * The pointer over the game: dragging turns the view, the wheel zooms, and a click (a press that
 * barely moved) uses whatever's under it. Each frame it looks for what the pointer is over among
 * `ctx.interactions`' targets, and tells every kind when that changes (the newspaper lifts, a
 * coworker's tag lights up, a prop shows its link).
 */
import * as THREE from 'three';
import type { Ctx } from '../core/context';
import type { Hit } from '../core/registry';
import type { View } from '../core/view';

/** How far off the pointer can reach something, in meters. */
const REACH = 6;

export function installPointer(ctx: Ctx, view: View) {
  const el = ctx.canvas;
  const raycaster = new THREE.Raycaster();
  // off the screen until the pointer's been over the canvas
  const pointer = new THREE.Vector2(-10, -10);
  let hovered: unknown = null;
  let drag: { x: number; y: number; moved: number; id: number } | null = null;

  /** What the pointer is over: the nearest thing within reach that some kind of interaction claims. */
  function pick(): Hit | null {
    if (pointer.x < -2) return null;
    raycaster.setFromCamera(pointer, ctx.camera);
    const hits = raycaster.intersectObjects(ctx.interactions.allTargets(), true);
    for (const h of hits) {
      if (h.distance > REACH) break;
      let o: THREE.Object3D | null = h.object;
      while (o) {
        const hit = ctx.interactions.match(o);
        if (hit) return hit;
        o = o.parent;
      }
    }
    return null;
  }

  function click(e: PointerEvent) {
    if (ctx.mode() !== 'play') return;
    const p = pick();
    if (p) ctx.interactions.use(p, e);
  }

  /** Aims at where the event happened (a tap on a touch screen has no move before it). */
  function aimAt(e: PointerEvent) {
    const rect = el.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  }

  el.addEventListener('pointerdown', (e) => {
    aimAt(e);
    drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    aimAt(e);
    if (drag && ctx.mode() === 'play') {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      drag.x = e.clientX; drag.y = e.clientY;
      view.drag(dx, dy);
    }
  });
  el.addEventListener('pointerup', (e) => {
    aimAt(e);
    if (drag && drag.moved < 6) click(e);
    drag = null;
    try { el.releasePointerCapture(e.pointerId); } catch { /* fine */ }
  });
  el.addEventListener('pointerleave', () => pointer.set(-10, -10));
  el.addEventListener('wheel', (e) => {
    if (ctx.mode() !== 'play') return;
    view.zoom(e.deltaY);
    e.preventDefault();
  }, { passive: false });

  ctx.ticks.add('aim', () => {
    if (ctx.mode() !== 'play') return;
    const p = pick();
    const key = ctx.interactions.keyOf(p);
    if (key === hovered) return;
    hovered = key;
    el.style.cursor = p ? 'pointer' : 'grab';
    ctx.interactions.hover(p);
  });
}
