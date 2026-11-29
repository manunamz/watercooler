# Watercooler

[![underhood: model optional](https://underhood-badge.netlify.app/badges/model-optional.svg)](https://underhood-badge.netlify.app)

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

Both run a small local server next to the game (`server/api.js`). Browsers can't read most RSS feeds, article pages or LLM APIs cross-origin, so the server fetches them for the page. It binds to localhost; don't expose it to a network.

## Playing

- Drag (or arrow keys / WASD) to look around, scroll to zoom.
- Type and press Enter, or click 🎤 / hold <kbd>V</kbd> to talk. `@Name` talks to someone; "everyone" gets more of them going.
- Click the newspaper on the cooler (or press <kbd>N</kbd>) to read it. ← → turn pages, headlines open the original article in a new tab, and 💬 brings a story up at the cooler.
- Click the cooler for a refill. Keep an eye on the jug.
- <kbd>L</kbd> conversation log, <kbd>M</kbd> mute, <kbd>,</kbd> settings.

Each coworker answers in three parts: how they feel (drives their face and body), a private thought (shown in a thought bubble, if you want), and what they say. Everyone else reacts while they talk. Leave it alone for a bit and they'll chat among themselves.

## Settings

**Coworkers.** One to six, each with a name, a personality (eight presets, all editable), a model, a look, and whether they talk by text or speech.

**Models.** Anthropic, or anything OpenAI-compatible: OpenAI, OpenRouter, Groq, Gemini, Ollama, LM Studio, llama.cpp's server, or a custom URL. "List models" and "Test" check the connection. Keys are kept in this browser's localStorage and sent only to that provider. Different coworkers can use different models.

**News.** The default, "what most Americans hear today", blends NPR, CBS, NBC, ABC, Fox News and the New York Times. It groups the same story across outlets and ranks by how many outlets are running it, with Google News' US top stories as a tiebreak. Presets cover Hacker News, a tech mix and world news. You can also add any RSS / Atom / JSON Feed URL (your feed reader, daily.dev's RSS, a blog, a subreddit's `.rss`) or import OPML. Photos come from the feeds, or from each article's `og:image`.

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

## Layout

- `src/game/`: the world (`world.js`), the cooler with its bubbles and visitors (`cooler.js`), procedural coworkers with expressive faces (`character.js`, `emotions.js`), and the three skins (`skins/office.js`, `skins/sf.js`)
- `src/llm/`: providers, personas, demo lines, and the `director` that runs turn-taking, prompts, streaming, reactions and gaze
- `src/news/`: feed fetching, parsing, cross-outlet ranking, and the markdown export
- `src/speech/`: the Kokoro + Whisper worker, mic capture
- `src/ui/`: HUD, bubbles, newspaper, settings
- `server/api.js`: feed / page-meta / image / LLM proxy, shared by `vite` and `server.js`
- `scripts/check.js`: headless smoke test of every skin (`yarn dev`, then `yarn check`; `OLLAMA_MODEL=mistral SAY="…"` to run a real conversation); `scripts/speech-check.js` round-trips Kokoro → Whisper

Sound is all synthesized, and all art is procedural: there are no assets.
