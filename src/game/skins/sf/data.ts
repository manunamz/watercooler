// Reads public/sf/city.bin, the city baked from OpenStreetMap and AWS Terrain Tiles by
// scripts/bake-sf.ts. Layout: 'SFC1', a u32 header length, a JSON header, then 4-byte-aligned typed
// arrays (listed in header.sections). Coordinates are meters around our tower, x east and z south.
//
// The data is © OpenStreetMap contributors, available under the ODbL (see THIRD_PARTY_NOTICES.md).

const TYPES = { Int16Array, Uint16Array, Uint8Array, Int32Array, Float32Array };
let pending = null;

export function loadCityData() {
  if (!pending) {
    const url = `${import.meta.env?.BASE_URL ?? '/'}sf/city.bin`;
    pending = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`city.bin: HTTP ${r.status}`);
      return r.arrayBuffer();
    }).then(parse).catch((e) => { pending = null; throw e; });
  }
  return pending;
}

function parse(buf) {
  const head = new DataView(buf);
  const magic = String.fromCharCode(...new Uint8Array(buf, 0, 4));
  if (magic !== 'SFC1') throw new Error('city.bin: bad magic');
  const hlen = head.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hlen - 8)).replace(/\0+$/, ''));
  const d: any = { header };
  for (const s of header.sections) d[s.name] = new TYPES[s.type](buf, hlen + s.offset, s.length);
  // per-item offsets into the vertex arrays
  const offsets = (counts) => { const o = new Uint32Array(counts.length + 1); for (let i = 0; i < counts.length; i++) o[i + 1] = o[i] + counts[i]; return o; };
  d.bO = offsets(d.bN); d.sO = offsets(d.sN); d.aO = offsets(d.aN);
  return d;
}
