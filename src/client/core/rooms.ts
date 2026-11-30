/**
 * The rooms the cooler can stand in (Agent Office calls them maps), and the one it's in. A room is
 * built from the list below; going into one sets the scene's fog, background and light for it, and
 * tells everyone on `ctx.events` ('room') so the cooler and the coworkers are built again inside it.
 */
import * as THREE from 'three';
import type { Pet, Quality, SfPhase, SkinId } from '../../shared/types';
import type { CupKind } from '../features/coworkers/character';
import type { Ambience } from '../sound/audio';
import { buildOffice } from '../world/office/room';
import { buildSF } from '../world/sf/room';
import type { Staffing } from '../world/sf/openplan';
import { toonify } from '../world/toon';
import { disposeTree } from '../world/util';
import type { Ctx } from './context';
import type { Stage } from './scene';

/** What a room's builder hands back: its scenery, and how the scene around the cooler is set for it. */
export interface Room {
  group: THREE.Group;
  /** Props that open a page when clicked. */
  links: THREE.Object3D[];
  fog: THREE.Fog | THREE.FogExp2 | null;
  background: THREE.ColorRepresentation;
  envIntensity: number;
  exposure: number;
  /** What the coworkers hold. */
  cup: CupKind;
  ambience: Ambience;
  far?: number;
  phase?: string;
  /** Who's in on the floor around the lounge (the SF room): its staffing at the hour, and where the sleeper is. */
  crowd?: Staffing & { hour: number; headcount: number; sleeperAt: { x: number; z: number } | null };
  /** A line for the coworkers' prompt about where they are. */
  flavor: string;
  update(dt: number, t: number, camera?: THREE.Camera): void;
  /** Rooms with a pet show this one (instantly, no rebuild). */
  setPet?(pet: Pet): void;
}

/** A room on the list: what the title screen and Settings call it, and how it's built. */
export interface RoomKind {
  id: SkinId;
  name: string;
  blurb: string;
  build(opts: { quality: Quality; sfPhase: SfPhase }): Room;
}

/** Every room, in the order the title screen and Settings offer them. */
export const ROOMS: readonly RoomKind[] = [
  { id: 'office', name: 'Average office', blurb: 'Maple floors, a flickering light, a potluck sign-up.', build: ({ quality, sfPhase }) => buildOffice({ fine: false, quality, phase: sfPhase }) },
  { id: 'sf', name: 'SF high-rise', blurb: 'A corner office forty floors over San Francisco.', build: ({ quality, sfPhase }) => buildSF({ quality, phase: sfPhase }) },
  { id: 'fine', name: 'This is fine', blurb: 'The office is on fire. Everyone is fine.', build: ({ quality, sfPhase }) => buildOffice({ fine: true, quality, phase: sfPhase }) },
];

export class Rooms {
  /** The room the cooler's in; null until the first one goes up. */
  current: Room | null = null;
  id: SkinId = 'office';

  constructor(private readonly ctx: Ctx, private readonly stage: Stage) {}

  /** Takes down the room that's up and builds `id` in its place. */
  enter(id: SkinId, { sfPhase = 'live' }: { sfPhase?: SfPhase } = {}) {
    const { scene, camera } = this.stage;
    if (this.current) { scene.remove(this.current.group); disposeTree(this.current.group); }
    this.id = id;
    const room = (ROOMS.find((r) => r.id === id) ?? ROOMS[0]).build({ quality: this.stage.quality, sfPhase });
    this.current = room;
    room.setPet?.(this.ctx.settings.pet || 'corgi');
    toonify(room.group);
    scene.add(room.group);
    scene.fog = room.fog;
    scene.background = new THREE.Color(room.background);
    scene.environmentIntensity = room.envIntensity;
    this.stage.renderer.toneMappingExposure = room.exposure;
    camera.far = room.far || 400;
    camera.updateProjectionMatrix();
    this.ctx.events.emit('room');
    this.ctx.audio.setAmbience(room.ambience);
  }
}

export function installRooms(ctx: Ctx, stage: Stage): Rooms {
  const rooms = new Rooms(ctx, stage);
  const s = ctx.settings;
  stage.setQuality(s.quality);
  ctx.ticks.add('world', ({ dt, t }) => rooms.current?.update(dt, t, ctx.camera));
  const reenter = () => rooms.enter(s.skin, { sfPhase: s.sfPhase });
  // the page's colors follow the room
  const skin = () => { reenter(); document.body.dataset.skin = s.skin; };
  ctx.changes.on('skin', skin);
  ctx.changes.on('sfPhase', skin);
  ctx.changes.on('pet', () => rooms.current?.setPet?.(s.pet));
  ctx.changes.on('quality', () => { stage.setQuality(s.quality); reenter(); });
  return rooms;
}
