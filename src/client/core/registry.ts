/**
 * The registries every part of the game plugs into, instead of being wired by hand into the middle
 * of main.ts: what runs each frame, who gets a key press, what each kind of thing you can click does,
 * and who hears about a change.
 *
 * Pure: nothing here touches the DOM or three.js, so it runs under node in the tests. The game's own
 * types (its key events, its 3D objects) come in as type parameters (see context.ts).
 *
 * Every list here is copied when it changes rather than while it's walked, so a handler that adds or
 * removes one (itself included) mid-dispatch changes the next dispatch, not the one under way.
 */

/** A registration's handle: call it to take the registration back out. */
export type Off = () => void;

/** A list that's copied when it changes, so walking `items` is never disturbed by an add or a removal. */
class List<T> {
  items: readonly T[] = [];

  /** Adds `x` at the end, and returns how to take it back out. */
  add(x: T): Off {
    this.items = [...this.items, x];
    return () => {
      this.items = this.items.filter((y) => y !== x);
    };
  }
}

/** The list at `key` of `map`, made the first time it's wanted. */
function listAt<K, T>(map: Map<K, List<T>>, key: K): List<T> {
  let list = map.get(key);
  if (!list) map.set(key, (list = new List<T>()));
  return list;
}

// ---- The frame ------------------------------------------------------------------------------------

/**
 * The phases of a frame, in the order they run (see installLoop in core/loop.ts). Within a phase,
 * callbacks run in the order they were registered.
 *
 * - camera: where you're looking (the title screen's orbit, or your view at the cooler)
 * - aim: what the pointer is over
 * - world: the room and the cooler
 * - people: the coworkers' bodies and faces
 * - hud: what's drawn over the scene (bubbles and name tags)
 * - talk: the conversation (turns, voices, gaze), which the faces and bubbles show next frame
 * - render: drawing the frame, then the ink outlines
 */
export const TICK_PHASES = ['camera', 'aim', 'world', 'people', 'hud', 'talk', 'render'] as const;
export type TickPhase = (typeof TICK_PHASES)[number];

/** What each tick gets about the frame it's in. */
export interface Frame {
  /** Seconds since the last frame, at most 0.1 (after a stall, the world doesn't leap). */
  readonly dt: number;
  /** Seconds of game time so far: the sum of every frame's `dt`. */
  readonly t: number;
}

/** What runs each frame, phase by phase (see TICK_PHASES). */
export class Ticks {
  private readonly phases = new Map<TickPhase, List<(f: Frame) => void>>();

  add(phase: TickPhase, fn: (f: Frame) => void): Off {
    if (!TICK_PHASES.includes(phase)) throw new Error(`No such frame phase: ${phase}`);
    return listAt(this.phases, phase).add(fn);
  }

  run(f: Frame): void {
    for (const phase of TICK_PHASES) for (const fn of this.phases.get(phase)?.items ?? []) fn(f);
  }
}

// ---- Keys -----------------------------------------------------------------------------------------

/** The part of a key press the registry looks at (a KeyboardEvent is one). */
export interface KeyPress {
  readonly key: string;
  readonly repeat: boolean;
  preventDefault(): void;
}

/**
 * The stages a key press goes through before the bindings, in order:
 *
 * - look: turning your view with the arrow keys, which never stops a key going further
 * - window: an open window's own keys (the paper's page turns, Escape to close)
 * - guard: what keeps the game's keys from firing (the title screen, typing, a window being open)
 *
 * A handler returns true when it took the key, which ends it there.
 */
export type KeyStage = 'look' | 'window' | 'guard';
export const KEY_STAGES: readonly KeyStage[] = ['look', 'window', 'guard'];

/** A key of the game's own, once no stage has taken it. */
export interface KeyBinding<E extends KeyPress = KeyPress> {
  /** The key(s) this is, by KeyboardEvent.key: the character, so `n` and `N` are both listed. */
  key: string | readonly string[];
  /** False: while the key's held down, its repeats are taken without running it again. */
  repeat?: boolean;
  /** Stop the browser doing its own thing with the key, whenever this binding takes it. */
  preventDefault?: boolean;
  /** Does what the key's for. */
  run(e: E): void;
}

/** Who took a key press: a stage, a binding ('bound'), or nobody (null). */
export type KeyResult = KeyStage | 'bound' | null;

const hasKey = <E extends KeyPress>(b: KeyBinding<E>, key: string) => (typeof b.key === 'string' ? b.key === key : b.key.includes(key));

/** Who gets a key press: the stages in order (see KeyStage), then the game's own key bindings. */
export class Keys<E extends KeyPress = KeyPress> {
  private readonly stages = new Map<KeyStage, List<(e: E) => boolean>>();
  private readonly bindings = new List<KeyBinding<E>>();
  private readonly ups = new List<(e: E) => void>();

  /** `fn` gets each key press at `stage` (after the handlers registered there before it), and returns true when it took it. */
  add(stage: KeyStage, fn: (e: E) => boolean): Off {
    return listAt(this.stages, stage).add(fn);
  }

  bind(b: KeyBinding<E>): Off {
    return this.bindings.add(b);
  }

  /** `fn` hears every key being let go. */
  onUp(fn: (e: E) => void): Off {
    return this.ups.add(fn);
  }

  /** Hands a key press down the chain; see KeyResult for what comes back. */
  handle(e: E): KeyResult {
    for (const stage of KEY_STAGES) for (const fn of this.stages.get(stage)?.items ?? []) if (fn(e)) return stage;
    const b = this.bindings.items.find((x) => hasKey(x, e.key));
    if (!b) return null;
    if (b.preventDefault) e.preventDefault();
    if (e.repeat && b.repeat === false) return 'bound';
    b.run(e);
    return 'bound';
  }

  /** Hands a key being let go to everyone listening, in order. */
  release(e: E): void {
    for (const fn of this.ups.items) fn(e);
  }
}

// ---- What you can click --------------------------------------------------------------------------

/**
 * One kind of thing you can point at and click (the newspaper, a coworker, the cooler, a prop with a
 * page). `O` is what the pointer lands on (a three.js object), `H` what this kind makes of it.
 */
export interface InteractionSpec<O, H, E> {
  /** What `o` is, if it's this kind of thing (it's asked of each object the pointer is over, then its parents). */
  match(o: O): H | null;
  /** What tells one of these from another while you hover (a coworker, a prop); by default they're all one. */
  key?(hit: H): unknown;
  /** The pointer moved onto something else: `hit` is what it's over now, if it's this kind, else null. */
  hover?(hit: H | null): void;
  /** It was clicked. */
  use(hit: H, e: E): void;
}

/** What the pointer is over: the kind it is, and what that kind made of it. */
export interface Hit {
  readonly kind: string;
  readonly hit: unknown;
}

interface Kind<O, E> {
  readonly name: string;
  readonly spec: InteractionSpec<O, unknown, E>;
}

/**
 * What each kind of thing you can click does: `define(kind, spec)`, once per kind. `targets` is where
 * the pointer looks for them, as roots to search (the cooler, the coworkers, the room's props).
 */
export class Interactions<O, E = unknown> {
  private readonly kinds = new List<Kind<O, E>>();
  private readonly roots = new List<() => readonly O[]>();

  define<H>(kind: string, spec: InteractionSpec<O, H, E>): Off {
    if (this.kinds.items.some((k) => k.name === kind)) throw new Error(`Interaction ${kind} is already defined`);
    return this.kinds.add({ name: kind, spec: spec as InteractionSpec<O, unknown, E> });
  }

  /** `fn` gives objects (and their children) the pointer can land on; asked every time it looks. */
  targets(fn: () => readonly O[]): Off {
    return this.roots.add(fn);
  }

  /** Every object to look among, in the order their roots were added. */
  allTargets(): O[] {
    return this.roots.items.flatMap((fn) => fn());
  }

  /** What `o` is: the first kind, in the order they were defined, that says it's one of its. */
  match(o: O): Hit | null {
    for (const k of this.kinds.items) {
      const hit = k.spec.match(o);
      if (hit !== null) return { kind: k.name, hit };
    }
    return null;
  }

  /** Tells one thing you could be hovering from another (see InteractionSpec.key). */
  keyOf(h: Hit | null): unknown {
    if (!h) return null;
    const k = this.kinds.items.find((x) => x.name === h.kind);
    return k?.spec.key ? k.spec.key(h.hit) : h.kind;
  }

  /** The pointer moved onto `h` (or nothing): every kind hears, so the one it left can let go. */
  hover(h: Hit | null): void {
    for (const k of this.kinds.items) k.spec.hover?.(h?.kind === k.name ? h.hit : null);
  }

  use(h: Hit, e: E): void {
    this.kinds.items.find((k) => k.name === h.kind)?.spec.use(h.hit, e);
  }
}

// ---- Who hears about what ------------------------------------------------------------------------

/**
 * Named events with listeners, run in the order they were added: `on(name, fn)`, `emit(name, arg)`.
 * `M` maps each name to what its listeners get.
 */
export class Hooks<M extends Record<string, unknown>> {
  private readonly lists = new Map<keyof M, List<(arg: never) => void>>();

  on<K extends keyof M>(name: K, fn: (arg: M[K]) => void): Off {
    return listAt(this.lists, name).add(fn as (arg: never) => void);
  }

  emit<K extends keyof M>(name: K, ...[arg]: undefined extends M[K] ? [M[K]?] : [M[K]]): void {
    for (const fn of this.lists.get(name)?.items ?? []) (fn as (arg: M[K]) => void)(arg as M[K]);
  }
}
