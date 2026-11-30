/**
 * Where the player is looking. On the title screen the camera circles the cooler; once you clock in
 * it stands where you do, turns as you drag or press the arrow keys, zooms with the wheel, and drifts
 * toward whoever's talking (`focus`) while you leave it alone.
 */
import * as THREE from 'three';
import { clamp, damp } from '../world/util';
import type { Ctx } from './context';
import type { Stage } from './scene';

/** Where you stand: a little off-centre, so the jug doesn't hide whoever stands across from you. */
export const PLAYER = new THREE.Vector3(-0.38, 1.64, 1.56);

const typingIn = (e: Event) => (e.target as Element).closest?.('input, textarea, select, [contenteditable]');

export class View {
  yaw = 0;
  pitch = -0.12;
  yawT = 0;
  pitchT = -0.12;
  fovT = 58;
  /** When the player last looked around themselves (game time). */
  lastInput = -10;
  /** What the view drifts toward: whoever's talking, when the player isn't looking around. */
  focus: THREE.Vector3 | null = null;

  constructor(private readonly ctx: Ctx, private readonly stage: Stage) {
    ctx.camera.position.copy(PLAYER);
  }

  /** Turns the view toward a point in the room (used when someone speaks). */
  lookAtPoint(p: THREE.Vector3, strength = 1) {
    const d = new THREE.Vector3().subVectors(p, PLAYER);
    const yaw = Math.atan2(-d.x, -d.z);
    const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    this.yawT = clamp(this.yawT + (yaw - this.yawT) * strength, -1.4, 1.4);
    this.pitchT = clamp(this.pitchT + (pitch - this.pitchT) * strength, -0.6, 0.5);
  }

  /** The pointer dragged by (dx, dy) pixels. */
  drag(dx: number, dy: number) {
    const k = 0.0042 * (this.ctx.camera.fov / 58);
    this.yawT = clamp(this.yawT - dx * k, -3.1, 3.1);
    this.pitchT = clamp(this.pitchT - dy * k, -0.75, 0.55);
    this.lastInput = this.ctx.time();
  }

  /** The wheel turned by `deltaY`. */
  zoom(deltaY: number) {
    this.fovT = clamp(this.fovT + deltaY * 0.03, 30, 75);
    this.lastInput = this.ctx.time();
  }

  /** The arrow keys (and WASD) turn the view, a step at a time. */
  key(e: KeyboardEvent) {
    const k = 0.12, t = this.ctx.time();
    if (e.key === 'ArrowLeft' || e.key === 'a') { this.yawT = clamp(this.yawT + k, -3.1, 3.1); this.lastInput = t; }
    if (e.key === 'ArrowRight' || e.key === 'd') { this.yawT = clamp(this.yawT - k, -3.1, 3.1); this.lastInput = t; }
    if (e.key === 'ArrowUp' || e.key === 'w') { this.pitchT = clamp(this.pitchT + k * 0.7, -0.75, 0.55); this.lastInput = t; }
    if (e.key === 'ArrowDown' || e.key === 's') { this.pitchT = clamp(this.pitchT - k * 0.7, -0.75, 0.55); this.lastInput = t; }
  }

  update(dt: number, t: number) {
    const camera = this.ctx.camera;
    const playing = this.ctx.mode() === 'play';
    if (!playing) {
      const a = t * 0.06 + 0.6;
      const orbit = new THREE.Vector3(Math.sin(a) * 3.4, 2.0 + Math.sin(t * 0.2) * 0.1, Math.cos(a) * 3.4);
      camera.position.lerp(orbit, 1 - Math.exp(-dt * 2));
      camera.lookAt(0, 1.35, 0);
    } else {
      // gently follow whoever is talking unless the player has looked around recently
      if (this.focus && t - this.lastInput > 4) this.lookAtPoint(this.focus, dt * 0.9);
      this.yaw = damp(this.yaw, this.yawT, 7, dt);
      this.pitch = damp(this.pitch, this.pitchT, 7, dt);
      const bob = Math.sin(t * 1.5) * 0.004;
      camera.position.lerp(new THREE.Vector3(PLAYER.x, PLAYER.y + bob, PLAYER.z), 1 - Math.exp(-dt * 2.5));
      const target = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
      camera.quaternion.slerp(target, 1 - Math.exp(-dt * (camera.position.distanceTo(PLAYER) > 0.05 ? 2.5 : 30)));
    }
    const fov = (playing ? this.fovT : 58) + (this.stage.fovBase - 58);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = damp(camera.fov, fov, 6, dt); camera.updateProjectionMatrix(); }
  }
}

export function installView(ctx: Ctx, stage: Stage): View {
  const view = new View(ctx, stage);
  ctx.ticks.add('camera', ({ dt, t }) => view.update(dt, t));
  // turning with the keys works whatever else is open; it never keeps a key from anything else
  ctx.keys.add('look', (e) => {
    if (ctx.mode() === 'play' && !typingIn(e)) view.key(e);
    return false;
  });
  return view;
}
