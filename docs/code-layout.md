# Code layout

Back to the [README](../README.md).

Where the code lives, and where a new feature's pieces go. The game used to grow by adding to the middle of a few big files: `main.js`'s wiring and key handler, the world's frame and its click handling, and a `changed()` switch for every setting. Each of those is a registry now, and a feature is a folder of its own plus one line in `main.ts`. If a change has you editing the middle of `main.ts` or another feature's files, it probably belongs somewhere else.

The layout follows [Agent Office](https://github.com/AgentSystemLabs/agent-office)'s, so Watercooler can become a feature of a fork of it. There are three parts: `src/client` (the page, built by Vite, with three.js), `src/server` (Node: the local proxy and the news pipeline) and `src/shared` (types and pure code both use, with no DOM and no three.js).

## Client

### `main.ts` and the context

`src/client/main.ts` is the install list: it makes the context, installs the game's own parts, then each feature's `install…(ctx, parts)` in turn. The order is the order everything registers in (ticks, keys, what you can click, listeners), and it's kept on purpose, so a new feature's line goes at the end unless it has to come before something. The room goes up right after the cooler and the coworkers are installed, so it's built before anything else rolls dice.

Every part gets `ctx`: the `Ctx` type in `core/context.ts`, built by `createCtx` in `core/ctx.ts`. It has the scene, the camera and the renderer, the sound (`audio`), the speech models (`speech`), the settings (one object, edited in place, written out by `save()`), whether you're on the title screen (`mode()`), the game clock (`time()`), the view (`view`), the room (`rooms`), and the registries. A feature imports `Ctx` as a type and never imports `main.ts` (a test checks). When a part needs another one, it takes a `Pick` of `Parts` (`core/parts.ts`, every part `main.ts` makes, by name). Parts are only read when something happens, never while installing, so a part can reach one installed after it.

### The registries

They're in `core/registry.ts`, and each is a field of `ctx`. Every registration hands back an `Off` that takes it out again.

| Registry | What it's for |
| --- | --- |
| `ctx.ticks` | What runs each frame. `add(phase, fn)`, where the phases run in `TICK_PHASES` order: `camera`, `aim`, `world`, `people`, `hud`, `talk`, `render`. Within a phase, ticks run in install order; `render` starts with drawing the scene, and the ink outlines go over it. |
| `ctx.keys` | Key presses. `add(stage, fn)` for the stages before the game's own keys (`look`: the arrow keys turning the view; `window`: an open window's own keys; `guard`: the title screen, typing, a window being open), `bind({ key, run })` for a key of the game's own, and `onUp(fn)` for keys being let go. |
| `ctx.interactions` | What each kind of thing you can click does: `define(kind, { match, key, hover, use })`, once per kind, and `targets(fn)` for where the pointer looks. Every kind hears when what the pointer's over changes. |
| `ctx.changes` | What changed in Settings: the panel saves a change, then says which part changed (`skin`, `agents`, `news`…), and each feature listens for its own. |
| `ctx.events` | What happens in the game: a room went up (`room`), today's paper arrived (`edition`), something turned up in the jug (`surprise`), you clocked in (`start`). |

`tests/client-registry.test.ts` pins how each one orders and dispatches.

### Folders

- **`features/<name>/`** is the home of a feature. `index.ts` has its `install<Name>(ctx, parts)`, and beside it is whatever it needs: `world.ts` (its 3D things), `ui.ts` (its window or panel), `sound.ts` (its sound recipes). `tests/client-structure.test.ts` checks `main.ts` calls every feature's install function once.
  - `cooler`: the water cooler, the front page on top (`paper.ts`), what turns up in the jug (`surprises.ts`), the glug and the pour.
  - `coworkers`: the beans round the cooler (`character.ts`, their looks in `look.ts`) and their bubbles and name tags (`bubbles.ts`).
  - `conversation`: the director (who talks next), what they're asked (`prompts.ts`), reading the story on the table (`reading.ts`), looking things up (`lookup.ts`), how a line is said (`voice.ts`), where everyone looks (`gaze.ts`), the demo lines (`mock.ts`).
  - `newspaper`, `news` (fetching today's paper, `edition.ts`), `social` (the feed rail), `speech` (Kokoro and Whisper in a worker, the mic), `settings` (the panel), `hud`, `title`, and `links` (props that open a page).
- **`core/`** is the game's own parts that aren't a feature: the renderer and scene (`scene.ts`), the frame loop (`loop.ts`), the view (`view.ts`), and the rooms (`rooms.ts`).
- **`input/`** is the keyboard (`keyboard.ts`, which hands every press to `ctx.keys`) and the pointer (`pointer.ts`: dragging, the wheel, and what's under the pointer).
- **`world/`** is the scenery: toon materials (`toon.ts`), three.js helpers (`util.ts`), the props, and the rooms' builders, `world/office/` and `world/sf/`.
- **`sound/`** is the synthesized sound's core (`audio.ts`: the buses, tones and noise, the ambience and music). Each sound recipe is a function in its feature's `sound.ts` that takes the `Audio`.
- **`llm/`** sends the model requests (`src/shared/providers.ts` says what they are) and streams the replies back. `net.ts` is the way to the local proxy, and `demo.ts` what the hosted demo does differently.

### Rooms

A room (Agent Office calls them maps) is an entry in `ROOMS` in `core/rooms.ts`: its id (the `skin` in Settings), its name, and how it's built. A builder returns a `Room`: its scenery, the fog, background and light around it, what the coworkers hold, its ambience, a line about it for the prompts, and its per-frame update. Going into a room fires `room` on `ctx.events`, and the cooler and the coworkers are built again in it.

## Server

- **`server.ts`** is `yarn start`: it serves the built game from `dist/` and the API.
- **`api.ts`** is the local proxy (feeds, article pages, images, the model passthrough, and the demo's prebuilt paper), shared by Vite's dev server and `server.ts`.
- **`article.ts`** reads a story's page for its text (`/api/article`), so the coworkers can talk about what it says: `conversation/reading.ts` asks for it.
- **`pipeline.ts`** puts the paper and the social feed together on a server, with the same shared code the page uses: the Netlify function (`netlify/functions/refresh.ts`) runs it.

## Shared

Pure code and types the page and the server both use: `types.ts` (the settings, the paper, the feed), the news (`feeds.ts`, `rank.ts`, `mentions.ts`, `markdown.ts`), the social sources (`social.ts`), the providers' request shapes (`providers.ts`), web search (`search.ts`), the personas and the emotions. It loads no three.js, no DOM and nothing of either side; where it needs the network (`http.ts`), XML or HTML entities, the page and the server each hand it theirs. `tests/client-structure.test.ts` checks, and the server's typecheck (no DOM library) does too. Shared modules name their imports as Node does, with `.js` for `.ts`.

## Adding a feature

A new feature adds files of its own and one line in `main.ts`:

1. **`src/client/features/<name>/`** with its `install<Name>(ctx, parts)` in `index.ts`, and its line in `main.ts`. If another part needs what it returns, a line in `Parts` (`core/parts.ts`) too.
2. **What it does each frame**: `ctx.ticks.add(phase, fn)` in the phase it belongs to.
3. **Its keys**: `ctx.keys.bind({ key, run })`, or a stage handler if it's a window with keys of its own.
4. **What you can click**: `ctx.interactions.define('<kind>', …)` in the feature it's for, and `ctx.interactions.targets(fn)` for where it is. `tests/client-structure.test.ts` checks every kind is defined once.
5. **Its settings**: a field in `Settings` (`src/shared/types.ts`, which is also the saved format), and `ctx.changes.on(kind, fn)` for what to do when it changes.
6. **A sound recipe** in its `sound.ts`, a function that takes the `Audio`.

Its tests go in `tests/`.

## The size guard

`tests/size.test.ts` holds every `.ts` and `.css` file under `src/` to 600 lines. It asks `git ls-files` for them (tracked, and new ones that aren't ignored) rather than walking the folder, so a worktree checked out inside the repo can't trip it. `CEILINGS` lists files that may stay over the budget, each with the length it may not grow past; it's empty, and should stay that way.

When it fails, split the file along its seams: a feature's code goes in its folder, a builder's parts in files beside it (the office's fire is `world/office/fire.ts`), and a big class's helpers in functions of their own (the director's prompts, voices and gaze). Raising the budget only hands the problem to the next person.
