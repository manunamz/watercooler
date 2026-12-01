# Third-party notices

Watercooler itself is MIT-licensed (see LICENSE). It builds on the work below; each part keeps its
own license.

---

Watercooler's look borrows from Agent Office (https://github.com/AgentSystemLabs/agent-office):
its palette, toon-shading ramp, UI styling and the proportions of its bean-shaped agent.
Those parts are used under its MIT license:

MIT License

Copyright (c) 2026 AgentSystemLabs

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

---

San Francisco map data (public/sf/city.bin, used by the SF high-rise skin)

Map data © OpenStreetMap contributors, https://www.openstreetmap.org/copyright
The data is available under the Open Database License (ODbL) 1.0,
https://opendatacommons.org/licenses/odbl/1-0/. public/sf/city.bin is a Derivative
Database of OpenStreetMap data (building footprints and heights, streets, parks,
water, piers, trees and cable car tracks, projected and simplified by
scripts/bake-sf.ts) and is made available under the same license. The bake script
is the means to reproduce it.

Elevation in the same file comes from AWS Terrain Tiles (Tilezen / Mapzen),
https://registry.opendata.aws/terrain-tiles/ . In this area they are derived from
USGS 3D Elevation Program (3DEP) data, which is in the public domain (U.S. Geological
Survey), with NOAA coastal relief / ETOPO1 bathymetry for the bay (public domain).

---

Speech models (downloaded by the browser from Hugging Face the first time speech is turned on; not
included in this repository or the build)

- Kokoro-82M (text to speech), https://huggingface.co/hexgrad/Kokoro-82M , ONNX conversion
  https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX : Apache License 2.0.
- Whisper base.en (speech to text) by OpenAI, https://github.com/openai/whisper , ONNX conversion
  https://huggingface.co/Xenova/whisper-base.en : MIT License.

---

Fonts (loaded from Google Fonts, not included): Nunito, Playfair Display, Source Serif 4 and
UnifrakturMaguntia, all under the SIL Open Font License 1.1, https://openfontlicense.org .

---

Libraries bundled into the page or used by the server (full texts ship in each package under
node_modules):

- three.js 0.180 (MIT), https://github.com/mrdoob/three.js , including the OutlineEffect and
  BufferGeometryUtils add-ons
- @huggingface/transformers 3.8 (Apache 2.0), https://github.com/huggingface/transformers.js
- kokoro-js 1.2 (Apache 2.0), https://github.com/hexgrad/kokoro
- linkedom 0.18 (ISC), https://github.com/WebReflection/linkedom , server side only
- @netlify/blobs 11 (MIT), https://github.com/netlify/blobs , demo site only

---

News and posts

Headlines, summaries and images belong to their publishers and authors. Watercooler shows
headlines and short summaries from public RSS / Atom feeds (the outlets listed in
src/shared/social.ts and src/shared/feeds.ts) and public APIs (Hacker News through Algolia's HN
Search API, Lobsters, and Bluesky, Mastodon or X when a player adds them), always linked to the
original, and loads images from the publishers' own sites. Sound effects are synthesized in
the browser; there are no audio files.
