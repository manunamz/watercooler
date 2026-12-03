/**
 * What every part of the game gets to work with: the scene, the sound and the settings, where the
 * player is looking, the room, and the registries to plug into (see registry.ts). Types only: a
 * feature takes a `Ctx` (`import type { Ctx }`) and never imports main.ts; core/ctx.ts builds the one
 * there is.
 */
import type * as THREE from 'three';
import type { AgentSpec, Edition, Quality, Settings } from '../../shared/types';
import type { Speech } from '../features/speech/speech';
import type { Audio } from '../sound/audio';
import type { Hooks, Interactions, Keys, Ticks } from './registry';
import type { Rooms } from './rooms';
import type { View } from './view';

/** The title screen, or standing at the cooler. */
export type Mode = 'title' | 'play';

/**
 * What changed in Settings (the panel has saved it already). Each part listens for the ones it cares
 * about on `ctx.changes`; `preview` comes with the coworker whose voice to play.
 */
export type SettingsChange =
  | 'close' | 'agents' | 'agents-names' | 'agents-soft' | 'providers' | 'news' | 'social' | 'skin'
  | 'sfPhase' | 'pet' | 'quality' | 'audio' | 'playerMode' | 'ttsEngine' | 'sttEngine' | 'player' | 'display'
  | 'refresh-news' | 'preview' | 'reset' | 'search';

export type Changes = { [K in SettingsChange]: AgentSpec | undefined };

/** What happens in the game that other parts hear about, on `ctx.events`. */
export type GameEvents = {
  /** A room went up (at boot, and when the skin or the graphics change): what stands in it is built again. */
  room: undefined;
  /** Today's paper arrived, or the stand-in when it couldn't be fetched. */
  edition: Edition;
  /** Something turned up in the water cooler's jug. */
  surprise: { kind: string; label: string };
  /** The player clocked in: the title screen is going. */
  start: undefined;
};

/** Where a point in the room lands on the screen, in CSS pixels. */
export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
  behind?: boolean;
}

export interface Ctx {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  /** What the game is drawn on, where the pointer aims and clicks. */
  readonly canvas: HTMLCanvasElement;
  readonly audio: Audio;
  readonly speech: Speech;
  /** Everything in Settings: one object, edited in place, and written to the browser by save(). */
  readonly settings: Settings;
  save(): void;

  mode(): Mode;
  /** Off the title screen, into the game. */
  play(): void;
  /** Seconds of game time so far (see Frame.t). */
  time(): number;
  /** The graphics setting the renderer is on. */
  quality(): Quality;
  setQuality(q: Quality): void;

  /** Where the player is looking, and what the view follows (see core/view.ts). */
  readonly view: View;
  /** The room around the cooler (see core/rooms.ts). */
  readonly rooms: Rooms;
  /** Where `v` lands on the screen. */
  project(v: THREE.Vector3, out?: ScreenPoint): ScreenPoint;
  /** Draws ink outlines around `o` over the frame just rendered (in the render phase). */
  outline(o: THREE.Object3D): void;

  readonly ticks: Ticks;
  readonly keys: Keys<KeyboardEvent>;
  readonly interactions: Interactions<THREE.Object3D, PointerEvent>;
  readonly changes: Hooks<Changes>;
  readonly events: Hooks<GameEvents>;
}
