# <img src="public/favicon.svg" width="40" height="40" alt="" align="top"> Watercooler

[![underhood: model optional](https://underhood-badge.netlify.app/badges/model-optional.svg)](https://underhood-badge.netlify.app)

[![Demo: clocking in with red, blue and yellow coworkers who open on a (staged) Riemann hypothesis headline, clicking a name tag to talk to one and shift-clicking to talk to two, holding a speech bubble to read it, turning the paper's pages, bringing up a story from the feed, setting a coworker's personality, then looking around the office at golden hour, the San Francisco high-rise by day and by night, and the "This is fine" office on fire](media/demo.webp)](media/demo.mp4)

A Three.js game where you stand around the office water cooler and talk about today's news with one to six AI coworkers. They have faces, feelings, private thoughts and opinions. The paper on top of the cooler is today's actual news, and you can open it, flip through it, read the original articles, and download it as markdown.

Everything core runs with no model at all: coworkers fall back to scripted demo lines, and system voices fill in for the speech models. Hosted or local LLMs, Kokoro voices and Whisper listening add to that.

## Run it

```sh
yarn
yarn dev            # http://localhost:5333
```

or, for a production build:

```sh
yarn build && yarn start   # http://127.0.0.1:5333 (PORT / HOST override)
```

Both run a small local server next to the game (`src/server/api.ts`). Browsers can't read most RSS feeds, article pages or LLM APIs cross-origin, so the server fetches them for the page. It binds to localhost; don't expose it to a network.

## The online demo (Netlify)

`netlify.toml` builds a demo version (`VITE_DEMO=1`): coworkers use scripted lines, and a note points people here to hook up their own models. There's no proxy on the public site:

- `netlify/functions/refresh.ts` runs every half hour (and after each deploy, through `deploy-succeeded.ts`). It fetches only the built-in feed list, ranks it with the same code as the game (`src/server/pipeline.ts`), fills in photos from the articles, gathers the social feed with adult and graphic posts filtered out, and stores the results in Netlify Blobs.
- `netlify/edge-functions/data.ts` serves them from the CDN as `/api/edition` and `/api/social`. Images load straight from the publishers' sites; the demo doesn't copy or re-serve them.

Set `VITE_REPO_URL` in the site's environment to the GitHub repo for the note's link. To try the demo build locally: `VITE_DEMO=1 yarn build && yarn start` (the local server makes the same `/api/edition` and `/api/social`).

## Playing

- After your first clock-in, later visits go straight into the office you were last in. To get the title screen back, untick it in Settings → Game, or open the page with `?title`.
- Drag (or arrow keys / WASD) to look around, scroll to zoom.
- Type and press Enter, or click 🎤 / hold <kbd>V</kbd> to talk. `@Name` talks to someone, several `@Name`s talk to each of them, and `@all` gets everyone answering. Clicking a coworker (or their name tag) points your message at them; shift+click adds them to who you're talking to.
- Click the newspaper on the cooler (or press <kbd>N</kbd>) to read it. ← → turn pages, headlines open the original article in a new tab, and 💬 puts a story in the chat box, to add your own take before you send it. Coworkers on a model read the story they're talking about in full (through the local server; stories behind a paywall fall back to the headline and summary).
- Click the cooler for a refill. Keep an eye on the jug.
- <kbd>L</kbd> conversation log, <kbd>M</kbd> mute, <kbd>,</kbd> settings.

Each coworker answers in three parts: how they feel (drives their face and body), a private thought (shown in a thought bubble, if you want), and what they say. Everyone else reacts while they talk. Leave it alone for a bit and they'll chat among themselves.

## Settings

**Coworkers.** One to six, each with a name, a personality (eight presets, all editable), a model, whether they talk by text or speech, and a look: body color, eyes, pupils, mouth, hat, what they wear, an accent color and glasses (or 🎲 for a surprise).

**Personality.** Each coworker is a blend of their work role and bio, Big Five traits (openness, conscientiousness, extraversion, agreeableness, neuroticism; an MBTI type sets them in one go), and the lenses they read the news through, each sometimes or strongly: 📝 *The TL;DR* boils a story down; 🔍 *Fact-checker* sorts what's confirmed from what's assumed and who's reporting it, without inventing facts; 🧩 *Hole-poker* finds the hidden assumption or the missing comparison; 🎭 *Narrative & audience* reads the framing, who it serves and who it's written for; 🛸 *Tinfoil hat* is the office conspiracy guy, played for laughs with absurd, harmless theories (never real ones about real people, health or tragedies). Traits also set how they react and how readily they jump in; their main lens shows on their name tag. Presets come with their own (Priya fact-checks, Sam pokes holes, Walt wears the hat…). `src/shared/personality.ts`, `src/shared/lenses.ts`.

**Models.** Anthropic, or anything OpenAI-compatible: OpenAI, OpenRouter, Groq, Gemini, Ollama, LM Studio, llama.cpp's server, or a custom URL. "List models" and "Test" check the connection. Keys are kept in this browser's localStorage and sent only to that provider. Different coworkers can use different models.

**Looking things up.** Off to start. Under Settings → Models → *Looking things up*, coworkers on a model may look up something you bring up that they don't recognize, before answering: with Wikipedia (no key), Brave Search (your API key) or your own SearXNG. The first coworker to answer decides whether to search (at most once per thing you say), a toast says what they searched for, and everyone hears the results. Search code is in `src/shared/search.ts`.

**News.** The default, "what most Americans hear today", blends NPR, CBS, NBC, ABC, Fox News and the New York Times. It groups the same story across outlets and ranks by how many outlets are running it, with Google News' US top stories as a tiebreak. Presets cover Hacker News, a tech mix and world news. You can also add any RSS / Atom / JSON Feed URL (your feed reader, daily.dev's RSS, a blog, a subreddit's `.rss`) or import OPML. Photos come from the feeds, or from each article's `og:image`.

**Front page order.** Ranking is pluggable (`src/shared/rank.ts`): a *clusterer* groups the same story across outlets, then a *ranker* scores each group. Built in: *Coverage* (the default: outlet count, Google News order, freshness), *Hot* (Hacker News' gravity), *Latest*, *Reddit hot*, *Lobsters hotness*, *Wilson score* (how sure we are most of your sources ran it), *Bayesian average*, *Trending* (Mastodon-style: distinct sources, halving every six hours) and *EdgeRank (for you)* (affinity × weight × decay, where affinity is the sections you bring up and open).

**Write your own ranker.** Pick *Your own…* in Settings → News and write the body of `score(c, ctx, h)`: `c.items` is every outlet's version of a story, `ctx` has `now`, `sourceCount`, `affinity` and `sectionOf(c)`, and `h` has the helpers the built-ins use (`outlets`, `hoursOld`, `votes`, `comments`, `wilson`…). If it throws or returns something that isn't a number, the paper falls back to Coverage and says why. Or register one from a script or the console:

```js
window.watercooler.news.registerRanker({
  id: 'longreads', name: 'Long reads', blurb: 'Stories with the most to say.',
  score: (c) => Math.max(...c.items.map((i) => (i.summary || '').length)),
});
```

then pick it in Settings (`registerClusterer({ id, name, cluster(items) })` works the same way for grouping).

**The feed.** Along the bottom (📱, or <kbd>F</kbd>) runs **breaking news**: the newest stories from the major outlets' "latest" feeds (NBC, Fox, CBS, ABC, NPR, The New York Times, The Washington Post, The Wall Street Journal, BBC, PBS NewsHour and The Hill), with the same story from several outlets merged into one, credited to whoever had it first and counted. Coworkers sometimes bring a story up, as can you (💬 Bring up puts it in the chat box). Add more yourself under Settings → News: Hacker News (newest stories by default, or the front page, Show HN or Ask HN), Lobsters (newest or hottest), Bluesky (Discover, one account, or your timeline with an app password), Mastodon (trending, a hashtag, or your home timeline with a token), X (with your own API bearer token from developer.x.com: one account, a list or a search; reading needs a paid X plan, and the feed then refreshes every 30 minutes or more), or any RSS / Atom feed. CNN's and MSNBC's RSS feeds no longer update, and Facebook and Instagram have no API for reading a feed, so they aren't here. Sources are in `src/shared/social.ts`.

**You & voice.** Whether *you* type or speak, and separately for each coworker whether they use text or speech:

- Listening: [Whisper base.en](https://huggingface.co/Xenova/whisper-base.en) (~80 MB, runs in the browser via transformers.js), or the browser's own recognition.
- Voices: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (~90 MB, Apache 2.0, in the browser via kokoro-js; the same model Deskpet uses), with 24 English voices, or the system voices. Lip sync follows the audio.
- Both models download once on request and stay in the browser's cache. Audio never leaves the computer when you use them.

**Game.** Three offices: an average office; a fancy corner office forty floors over San Francisco, looking out at the Golden Gate (time of day follows your clock, or pick dawn / day / golden hour / dusk / night); and "This is fine" (the same office, on fire, everyone unbothered). There are also toggles for thoughts, emotion labels, idle chat, camera follow, sound and graphics quality.

## The markdown download

Stories are grouped by section, with links, summaries, images as wikiembeds and metadata as CAML attributes:

```markdown
### [Pakistan to send troops to Saudi Arabia](https://www.npr.org/...)

:source:: NPR
:published:: 2026-11-29T15:02:00.000Z
:section:: World
:coverage:: NPR, CBS News, Fox News
:url:: https://www.npr.org/...

![[https://media.npr.org/...jpg]]

Pakistan's military announced Sunday that it will send troops...
```

## Tests

- `yarn typecheck`: TypeScript, strict, over the page, the server and the scripts and tests (`tsconfig.client.json`, `tsconfig.server.json`, `tsconfig.tools.json`). There's no linter besides it and the structure tests.
- `yarn test`: unit tests (`node --import tsx --test`), no network or keys. They check the exact request every provider and model family is sent (current Claude models get no sampling parameters, low effort and room to think; OpenAI's reasoning models get `max_completion_tokens`; local servers no auth header), how replies, refusals and errors are read, and every news ranker. They also hold the code to its layout: no source file over 600 lines, every feature installed once, and the shared code free of three.js and the DOM (see [Code layout](docs/code-layout.md)).
- `yarn test:live`: sends "Reply with exactly: ok" through each provider you have a key for (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`) and each local server that's running. Costs a few tokens.
- `yarn check` (with `yarn dev` running): headless screenshots of every skin.

Claude Opus 5.5, Sonnet 5.5 and Fable 5.1 requests ask for server-side refusal fallback (`fallbacks: "default"`): if a safety classifier declines a line, the API reruns it on a suitable model in the same call. A refusal that still comes back is shown as a demo line, with a note.

## Layout

TypeScript throughout, laid out like [Agent Office](https://github.com/AgentSystemLabs/agent-office)'s: each feature is a folder of its own that plugs into a few registries, and `main.ts` is the list that installs them. [docs/code-layout.md](docs/code-layout.md) has the details, and where a new feature's pieces go.

- `src/client/`: the game in the page. `main.ts` installs everything; `core/` is the context, the registries, the frame loop, the view and the rooms (the skins, on one list in `core/rooms.ts`); `input/` is the keyboard and pointer.
- `src/client/features/`: the cooler (with its visitors and the front page on top), the coworkers (procedural beans with expressive faces, and their bubbles), the conversation (the director that runs turn-taking, prompts, streaming, voices and gaze), the newspaper, the news, the social feed rail, speech (the Kokoro + Whisper worker, mic capture), settings, the HUD, the title screen and clickable props.
- `src/client/world/`: the rooms' scenery (`office/`, `sf/`), toon materials and three.js helpers.
- `src/shared/`: what the page and the server both use, with no DOM: the settings and data types, feed parsing (`feeds.ts`), pluggable clustering and ranking (`rank.ts`), mentions, the markdown export, Bluesky / Mastodon / feed-as-posts sources (`social.ts`), the providers' requests, personas and emotions.
- `src/server/`: the feed / page-meta / image / LLM proxy (`api.ts`, shared by `vite` and `server.ts`) and the news pipeline the demo runs (`pipeline.ts`).
- `scripts/bake-sf.ts`: bakes the SF skin's city from OpenStreetMap and elevation data into `public/sf/city.bin` (run once with `node --import tsx scripts/bake-sf.ts`, cached in `tmp/`; the game never queries at runtime)
- `scripts/check.ts`: headless smoke test of every skin (`yarn dev`, then `yarn check [url] [outdir]`; `OLLAMA_MODEL=mistral SAY="…"` to run a real conversation); `scripts/speech-check.ts` round-trips Kokoro → Whisper

Sound is all synthesized, and all art is procedural. The one data asset is the SF skin's city, `public/sf/city.bin`.

## Credits & license

Watercooler is MIT-licensed ([LICENSE](LICENSE)). It stands on a lot of other people's work; the full notices and license texts are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

**Look.** The toon shading, ink outlines, bean-shaped coworkers with their headsets and antenna lights, and the cream-and-ink UI follow [Agent Office](https://github.com/AgentSystemLabs/agent-office) by AgentSystemLabs (MIT).

**The San Francisco skin.** Buildings, streets, parks, water, piers, trees and cable car tracks come from map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the [Open Database License](https://opendatacommons.org/licenses/odbl/); the baked `public/sf/city.bin` is a derived database under the same license, and `scripts/bake-sf.ts` regenerates it. Terrain is from [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Tilezen), here USGS 3DEP elevation (public domain) with NOAA bathymetry for the bay.

**Voices and listening.** [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) by hexgrad (Apache 2.0) through [kokoro-js](https://github.com/hexgrad/kokoro), and OpenAI's [Whisper](https://github.com/openai/whisper) (MIT) through [Transformers.js](https://github.com/huggingface/transformers.js) (Apache 2.0); the ONNX conversions are by [onnx-community](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) and [Xenova](https://huggingface.co/Xenova/whisper-base.en). Both download from Hugging Face the first time you turn them on.

**Code.** [three.js](https://threejs.org) (MIT) draws everything, including its OutlineEffect and BufferGeometryUtils add-ons. [linkedom](https://github.com/WebReflection/linkedom) (ISC) reads feeds on the server, and [@netlify/blobs](https://github.com/netlify/blobs) (MIT) stores the demo's paper.

**Type.** [Nunito](https://fonts.google.com/specimen/Nunito), [Playfair Display](https://fonts.google.com/specimen/Playfair+Display), [Source Serif 4](https://fonts.google.com/specimen/Source+Serif+4) and [UnifrakturMaguntia](https://fonts.google.com/specimen/UnifrakturMaguntia), all under the SIL Open Font License, from Google Fonts.

**News and posts.** The paper and the feed read public feeds and APIs: NBC News, Fox News, CBS News, ABC News, NPR, The New York Times, The Washington Post, The Wall Street Journal, BBC News, PBS NewsHour and The Hill; [Hacker News](https://news.ycombinator.com) through [Algolia's HN API](https://hn.algolia.com/api); [Lobsters](https://lobste.rs); and Bluesky, Mastodon and X when you add them. Headlines, summaries and images belong to their publishers and authors; everything links to the original, and images load from the publishers' own sites.

**Ranking.** The news rankers are open formulas, credited to where they come from: Hacker News' and Reddit's "hot" rankings, Lobsters' hotness, Evan Miller's [Wilson score](https://www.evanmiller.org/how-not-to-sort-by-average-rating.html) and Bayesian average ratings, Mastodon's trending, and Facebook's original EdgeRank.

**Sound.** Every sound effect is synthesized in the browser; there are no audio files.
