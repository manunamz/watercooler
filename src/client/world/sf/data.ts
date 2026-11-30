// Reads public/sf/city.bin, the city baked from OpenStreetMap and AWS Terrain Tiles by
// scripts/bake-sf.ts. Layout: 'SFC1', a u32 header length, a JSON header, then 4-byte-aligned typed
// arrays (listed in header.sections). Coordinates are meters around our tower, x east and z south.
//
// The data is © OpenStreetMap contributors, available under the ODbL (see THIRD_PARTY_NOTICES.md).

const TYPES = { Int16Array, Uint16Array, Uint8Array, Int32Array, Float32Array };
type ArrayType = keyof typeof TYPES;
type Typed = InstanceType<(typeof TYPES)[ArrayType]>;

/** The JSON header at the front of city.bin (written by scripts/bake-sf.ts). */
export interface CityHeader {
  version: number;
  origin: { lat: number; lon: number };
  mx: number;
  my: number;
  dem: { x0: number; z0: number; step: number; w: number; h: number; scale: number };
  quantum: { building: number; line: number; area: number; tree: number };
  classes: { building: string[]; street: string[]; area: string[] };
  sections: { name: string; type: ArrayType; offset: number; length: number }[];
}

/**
 * The baked city: the elevation grid, then buildings (b), street lines (s), areas (a) and trees (t),
 * each as N (vertex counts), C (classes), H (heights) and V (quantized x, z pairs), plus the
 * per-item offsets into V worked out on load (bO, sO, aO).
 */
export interface CityData {
  header: CityHeader;
  dem: Int16Array;
  bN: Uint8Array; bH: Uint16Array; bC: Uint8Array; bV: Int16Array;
  sN: Uint16Array; sC: Uint8Array; sV: Int16Array;
  aN: Uint16Array; aC: Uint8Array; aV: Int16Array;
  tV: Int16Array;
  bO: Uint32Array; sO: Uint32Array; aO: Uint32Array;
}

let pending: Promise<CityData> | null = null;

export function loadCityData(): Promise<CityData> {
  if (!pending) {
    const url = `${import.meta.env?.BASE_URL ?? '/'}sf/city.bin`;
    pending = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`city.bin: HTTP ${r.status}`);
      return r.arrayBuffer();
    }).then(parse).catch((e) => { pending = null; throw e; });
  }
  return pending;
}

function parse(buf: ArrayBuffer): CityData {
  const head = new DataView(buf);
  const magic = String.fromCharCode(...new Uint8Array(buf, 0, 4));
  if (magic !== 'SFC1') throw new Error('city.bin: bad magic');
  const hlen = head.getUint32(4, true);
  const header: CityHeader = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hlen - 8)).replace(/\0+$/, ''));
  const d: Record<string, Typed> = {};
  for (const s of header.sections) d[s.name] = new TYPES[s.type](buf, hlen + s.offset, s.length);
  // per-item offsets into the vertex arrays
  const offsets = (counts: ArrayLike<number>) => { const o = new Uint32Array(counts.length + 1); for (let i = 0; i < counts.length; i++) o[i + 1] = o[i] + counts[i]; return o; };
  const sections = d as unknown as Omit<CityData, 'header' | 'bO' | 'sO' | 'aO'>;
  return { header, ...sections, bO: offsets(sections.bN), sO: offsets(sections.sN), aO: offsets(sections.aN) };
}
