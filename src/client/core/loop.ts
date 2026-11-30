/**
 * The frame loop: each frame runs `ctx.ticks` phase by phase (see TICK_PHASES), and the render phase
 * starts with drawing the scene, before anything outlines over it.
 */
import * as THREE from 'three';
import type { Ctx } from './context';
import type { CoreState } from './ctx';
import type { Stage } from './scene';

export function installLoop(ctx: Ctx, core: CoreState, stage: Stage) {
  const clock = new THREE.Clock();
  ctx.ticks.add('render', () => stage.renderer.render(stage.scene, stage.camera));
  stage.resize();
  window.addEventListener('resize', () => stage.resize());
  stage.renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    core.t += dt;
    ctx.ticks.run({ dt, t: core.t });
  });
}
