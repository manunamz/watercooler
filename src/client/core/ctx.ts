/**
 * Builds the context every part of the game plugs into (see context.ts), and the game's own state
 * behind it: the title screen or play, and the game clock.
 */
import type { Settings } from '../../shared/types';
import { Speech } from '../features/speech/speech';
import { saveSettings } from '../settings';
import { Audio } from '../sound/audio';
import type { Ctx, Mode } from './context';
import type { Parts } from './parts';
import { Hooks, Interactions, Keys, Ticks } from './registry';
import type { Stage } from './scene';

/** The game's own state: what the ctx hands out about where the game is. */
export interface CoreState {
  mode: Mode;
  /** Seconds of game time so far (see installLoop in loop.ts). */
  t: number;
}

/**
 * The context, and the game's own state behind it. The sound and the speech models come first (as
 * they did before there was a scene); the view and the room are in `parts` by the time anything asks.
 */
export function createCtx(settings: Settings, parts: Parts): { ctx: Ctx; core: CoreState } {
  const core: CoreState = { mode: 'title', t: 0 };
  const audio = new Audio();
  audio.configure(settings.audio);
  const speech = new Speech(audio);
  const stage = (): Stage => parts.stage;
  const ctx: Ctx = {
    get scene() { return stage().scene; },
    get camera() { return stage().camera; },
    get renderer() { return stage().renderer; },
    get canvas() { return stage().canvas; },
    audio,
    speech,
    settings,
    save: () => saveSettings(settings),
    mode: () => core.mode,
    play: () => { core.mode = 'play'; },
    time: () => core.t,
    quality: () => stage().quality,
    setQuality: (q) => stage().setQuality(q),
    get view() { return parts.view; },
    get rooms() { return parts.rooms; },
    project: (v, out) => stage().project(v, out),
    outline: (o) => stage().outline(o),
    ticks: new Ticks(),
    keys: new Keys<KeyboardEvent>(),
    interactions: new Interactions(),
    changes: new Hooks(),
    events: new Hooks(),
  };
  ctx.changes.on('audio', () => audio.configure(settings.audio));
  return { ctx, core };
}
