// Bakes the SF skin's city from open data into public/sf/city.bin. Run once (it caches every download
// in tmp/), commit the output, and the game never touches the network for it.
//
//   node --import tsx scripts/bake-sf.ts            # fetch (or reuse the cache) and bake
//   node --import tsx scripts/bake-sf.ts --refetch  # ignore the cache
//
// Sources:
//   - Buildings, streets, parks, water, piers, trees, cable car tracks: OpenStreetMap via Overpass
//     (© OpenStreetMap contributors, ODbL). The baked file is a Derivative Database under the ODbL.
//   - Elevation: AWS Terrain Tiles (Tilezen/Mapzen "terrarium" encoding), which in this area come from
//     USGS 3DEP (public domain), with NOAA bathymetry for the bay.
//
// Everything is projected to meters around our tower (city space: x east, z south) and quantized.
// See src/client/world/sf/data.ts for the reader and the file layout.

import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { packCity } from './pack-sf';

/** What we read of Overpass's JSON. */
type OsmTags = Record<string, string | undefined>;
interface LatLon { lat: number; lon: number }
interface OsmElement { type: 'node' | 'way' | 'relation'; id: number; lat?: number; lon?: number; tags?: OsmTags; geometry?: LatLon[]; members?: { type: string; role: string; geometry?: LatLon[] }[] }
interface Overpass { elements: OsmElement[]; remark?: string }
/** A point in city space, [x, z]; or a [lat, lon] pair. */
type Pt = [number, number];

const REFETCH = process.argv.includes('--refetch');
const CACHE = 'tmp/osm';
const OUT = 'public/sf/city.bin';
mkdirSync(CACHE, { recursive: true });
mkdirSync('tmp/dem', { recursive: true });
mkdirSync('public/sf', { recursive: true });

// Our tower: Fremont just off Market, a block north-east of Salesforce Tower (Mission & Fremont).
export const ORIGIN = { lat: 37.7912, lon: -122.3952 };
// What the window can see: the north waterfront and the Presidio out to the Golden Gate and the Marin
// headlands, Alcatraz, Treasure Island and the Bay Bridge, and the western hills on the left.
const BBOX = { s: 37.762, w: -122.515, n: 37.865, e: -122.355 };
// elevation reaches further, out to Mount Tamalpais and the ocean, so the skyline has real hills
const DEM_BBOX = { s: 37.735, w: -122.64, n: 37.935, e: -122.33 };
const DEM_ZOOM = 12, DEM_STEP = 30; // meters per elevation sample

const OVERPASS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter'];
const UA = 'watercooler-bake/0.1 (one-off build script for a small game)';

// --- projection -----------------------------------------------------------------------------------
const rad = Math.PI / 180, phi = ORIGIN.lat * rad;
const MY = 111132.92 - 559.82 * Math.cos(2 * phi) + 1.175 * Math.cos(4 * phi);
const MX = 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi);
const proj = (lat: number, lon: number): Pt => [(lon - ORIGIN.lon) * MX, -(lat - ORIGIN.lat) * MY];
const unproj = (x: number, z: number): Pt => [ORIGIN.lat - z / MY, ORIGIN.lon + x / MX];

// --- fetching -------------------------------------------------------------------------------------
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function overpass(name: string, body: string): Promise<Overpass> {
  const file = `${CACHE}/${name}.json`;
  if (!REFETCH && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const b = `${BBOX.s},${BBOX.w},${BBOX.n},${BBOX.e}`;
  const q = `[out:json][timeout:600][bbox:${b}];${body}`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const url = OVERPASS[attempt % OVERPASS.length];
    try {
      console.log(`overpass ${name} (${url.split('/')[2]})...`);
      const res = await fetch(url, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(700000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const json = JSON.parse(text);
      if (json.remark && /error|timed out/i.test(json.remark)) throw new Error(json.remark);
      writeFileSync(file, text);
      console.log(`  ${json.elements.length} elements`);
      await sleep(3000); // be polite between layers
      return json;
    } catch (e) {
      console.log(`  failed: ${(e as Error).message}; retrying`);
      await sleep(10000 * (attempt + 1));
    }
  }
  throw new Error(`overpass ${name} failed`);
}

async function demTile(z: number, x: number, y: number) {
  const file = `tmp/dem/${z}-${x}-${y}.png`;
  if (REFETCH || !existsSync(file)) {
    const res = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`dem ${z}/${x}/${y}: HTTP ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    await sleep(150);
  }
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const h = new Float32Array(info.width * info.height);
  for (let i = 0; i < h.length; i++) h[i] = data[i * 3] * 256 + data[i * 3 + 1] + data[i * 3 + 2] / 256 - 32768;
  return h;
}

// --- geometry helpers ------------------------------------------------------------------------------
function simplify(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack: Pt[] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, az] = pts[a], [bx, bz] = pts[b];
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1e-9;
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * dz - (pts[i][1] - az) * dx) / L;
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
// a closed ring (no repeated end point), simplified in two halves so the fixed ends aren't the same point
function simplifyRing(ring: Pt[], tol: number) {
  if (ring.length < 4) return ring;
  let k = 1, best = -1;
  for (let i = 1; i < ring.length; i++) { const d = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]); if (d > best) { best = d; k = i; } }
  const a = simplify(ring.slice(0, k + 1), tol), b = simplify([...ring.slice(k), ring[0]], tol);
  return a.concat(b.slice(1, -1));
}
const area = (ring: Pt[]) => { let s = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]); return s / 2; };
function ringFrom(geom: LatLon[]) {
  let pts = geom.map((g) => proj(g.lat, g.lon));
  if (pts.length > 2 && pts[0][0] === pts.at(-1)![0] && pts[0][1] === pts.at(-1)![1]) pts.pop();
  return pts;
}
// closed rings out of a multipolygon's outer member ways (joined end to end)
function outerRings(rel: OsmElement) {
  const ways = (rel.members || []).filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).map((m) => m.geometry!.map((g): Pt => [g.lat, g.lon]));
  const rings: Pt[][] = [];
  // ways always have points, so their ends are there
  const key = (p?: Pt) => `${p![0].toFixed(7)},${p![1].toFixed(7)}`;
  while (ways.length) {
    let cur = ways.shift()!;
    let guard = 0;
    while (key(cur[0]) !== key(cur.at(-1)) && guard++ < 500) {
      const i = ways.findIndex((w) => key(w[0]) === key(cur.at(-1)) || key(w.at(-1)) === key(cur.at(-1)));
      if (i < 0) break;
      const w = ways.splice(i, 1)[0];
      cur = cur.concat(key(w[0]) === key(cur.at(-1)) ? w.slice(1) : w.reverse().slice(1));
    }
    if (key(cur[0]) === key(cur.at(-1))) rings.push(ringFrom(cur.map(([lat, lon]) => ({ lat, lon }))));
  }
  return rings;
}

function parseLen(v: string | undefined) {
  if (!v) return NaN;
  const s = String(v).trim().replace(',', '.');
  const ft = s.match(/^([\d.]+)\s*(ft|')/i);
  if (ft) return +ft[1] * 0.3048;
  const m = s.match(/^([\d.]+)/);
  return m ? +m[1] : NaN;
}
const hash = (n: number) => { let h = n | 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); return ((h ^ (h >>> 16)) >>> 0); };

// --- classes --------------------------------------------------------------------------------------
export const BUILDING = ['house', 'apartments', 'commercial', 'office', 'civic', 'church', 'industrial', 'small', 'other'];
export const STREET = ['motorway', 'primary', 'secondary', 'residential', 'service', 'pedestrian', 'footway', 'steps', 'cable', 'pier'];
export const AREA = ['park', 'wood', 'scrub', 'grass', 'beach', 'water', 'pier', 'golf', 'cemetery', 'pitch', 'rock', 'parking'];

function buildingClass(t: OsmTags, h: number) {
  const b = String(t.building);
  if (t.amenity === 'place_of_worship' || /church|cathedral|chapel|temple|mosque|synagogue/.test(b)) return 'church';
  if (/house|detached|semidetached|terrace|bungalow|residential/.test(b)) return h > 18 ? 'apartments' : 'house';
  if (/apartments|dormitory|hotel/.test(b)) return 'apartments';
  if (/office/.test(b) || h > 40) return 'office';
  if (/commercial|retail|supermarket|kiosk/.test(b)) return 'commercial';
  if (/school|university|college|hospital|public|civic|government|museum|fire_station|train_station|transportation|stadium/.test(b)) return 'civic';
  if (/industrial|warehouse|hangar|manufacture|storage/.test(b)) return 'industrial';
  if (/garage|garages|shed|roof|carport|hut|cabin|toilets|service/.test(b)) return 'small';
  return 'other';
}
function guessHeight(t: OsmTags, cls: string, a: number, id: number) {
  let h = parseLen(t.height);
  if (!(h > 0)) {
    const lv = parseFloat(t['building:levels'] ?? '');
    if (lv > 0) h = lv * 3.2 + (lv > 2 ? 1.5 : 1);
  }
  if (!(h > 0)) {
    const j = (hash(id) % 1000) / 1000;
    h = cls === 'house' ? 8.5 + j * 4 : cls === 'apartments' ? 12 + j * 9 : cls === 'commercial' ? 7 + j * 8 : cls === 'office' ? 25 + j * 30
      : cls === 'civic' ? 10 + j * 8 : cls === 'church' ? 14 + j * 6 : cls === 'industrial' ? 8 + j * 5 : cls === 'small' ? 3 + j * 1.5 : a > 600 ? 10 + j * 8 : 8 + j * 5;
  }
  return Math.min(h, 330);
}
function streetClass(t: OsmTags) {
  const h = t.highway;
  if (!h) return null;
  if (/^(motorway|trunk)(_link)?$/.test(h)) return 'motorway';
  if (/^primary(_link)?$/.test(h)) return 'primary';
  if (/^(secondary|tertiary)(_link)?$/.test(h)) return 'secondary';
  if (/^(residential|unclassified|living_street|road)$/.test(h)) return 'residential';
  if (h === 'service') return t.service && /parking_aisle|drive-through/.test(t.service) ? null : 'service';
  if (h === 'pedestrian') return 'pedestrian';
  if (h === 'steps') return 'steps';
  if (/^(footway|path|cycleway|track|bridleway)$/.test(h)) return t.footway === 'sidewalk' || t.footway === 'crossing' ? null : 'footway';
  return null;
}
function areaClass(t: OsmTags) {
  if (t.man_made === 'pier' || t.man_made === 'breakwater') return 'pier';
  if (t.natural === 'water' || t.waterway === 'riverbank' || t.landuse === 'reservoir' || t.landuse === 'basin') return 'water';
  if (t.leisure === 'golf_course' || t.golf) return 'golf';
  if (t.landuse === 'cemetery' || t.amenity === 'grave_yard') return 'cemetery';
  if (t.leisure === 'pitch' || t.leisure === 'track' || t.leisure === 'playground') return 'pitch';
  if (t.natural === 'wood' || t.landuse === 'forest') return 'wood';
  if (t.natural === 'scrub' || t.natural === 'heath') return 'scrub';
  if (t.natural === 'beach' || t.natural === 'sand') return 'beach';
  if (t.natural === 'bare_rock' || t.natural === 'cliff') return 'rock';
  if (t.amenity === 'parking' && !t.parking?.match(/underground|multi-storey/)) return 'parking';
  if (/park|garden|nature_reserve|dog_park|common/.test(t.leisure || '')) return 'park';
  if (/grass|recreation_ground|meadow|village_green|greenfield/.test(t.landuse || '') || t.natural === 'grassland') return 'grass';
  return null;
}

// --- main ----------------------------------------------------------------------------------------------
const LAYERS = {
  buildings: 'way["building"];out tags geom;relation["building"]["type"="multipolygon"];out tags geom;',
  streets: 'way["highway"];out tags geom;way["railway"~"^(tram|cable_car|funicular)$"];out tags geom;',
  areas: '(way["leisure"~"park|garden|golf_course|pitch|playground|nature_reserve|dog_park|track|common"];way["landuse"~"grass|forest|recreation_ground|cemetery|meadow|village_green|reservoir|basin"];way["natural"~"^(wood|scrub|grassland|beach|sand|heath|bare_rock|water)$"];way["man_made"~"^(pier|breakwater)$"];way["amenity"="parking"];);out tags geom;(relation["leisure"~"park|garden|golf_course|nature_reserve"];relation["landuse"~"grass|forest|recreation_ground|cemetery|meadow"];relation["natural"~"^(wood|scrub|grassland|beach|sand|water|heath)$"];);out tags geom;',
  trees: 'node["natural"="tree"];out skel;',
};

const data = {} as Record<keyof typeof LAYERS, Overpass>;
for (const [name, body] of Object.entries(LAYERS)) data[name as keyof typeof LAYERS] = await overpass(name, body);

// elevation: terrarium tiles, resampled onto a regular meter grid
const tileXY = (lat: number, lon: number, z: number) => [((lon + 180) / 360) * 2 ** z, ((1 - Math.log(Math.tan(lat * rad) + 1 / Math.cos(lat * rad)) / Math.PI) / 2) * 2 ** z];
const [tx0, ty0] = tileXY(DEM_BBOX.n, DEM_BBOX.w, DEM_ZOOM), [tx1, ty1] = tileXY(DEM_BBOX.s, DEM_BBOX.e, DEM_ZOOM);
const tiles = new Map<string, Float32Array>();
for (let ty = Math.floor(ty0); ty <= Math.floor(ty1); ty++) for (let tx = Math.floor(tx0); tx <= Math.floor(tx1); tx++) tiles.set(`${tx},${ty}`, await demTile(DEM_ZOOM, tx, ty));
console.log(`dem: ${tiles.size} tiles`);
const demAt = (lat: number, lon: number) => {
  const [fx, fy] = tileXY(lat, lon, DEM_ZOOM);
  const px = (fx - Math.floor(fx)) * 256, py = (fy - Math.floor(fy)) * 256;
  const sample = (tx: number, ty: number, x: number, y: number) => {
    // step across tile edges
    if (x > 255) { tx++; x -= 256; } if (y > 255) { ty++; y -= 256; }
    const t = tiles.get(`${tx},${ty}`); return t ? t[y * 256 + x] : 0;
  };
  const tx = Math.floor(fx), ty = Math.floor(fy), x0 = Math.floor(px - 0.5), y0 = Math.floor(py - 0.5);
  const u = px - 0.5 - x0, v = py - 0.5 - y0;
  const g = (dx: number, dy: number) => sample(tx, ty, Math.max(0, x0 + dx), Math.max(0, y0 + dy));
  return (g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v;
};
const [gx0, gz0] = proj(DEM_BBOX.n, DEM_BBOX.w), [gx1, gz1] = proj(DEM_BBOX.s, DEM_BBOX.e);
const DW = Math.ceil((gx1 - gx0) / DEM_STEP) + 1, DH = Math.ceil((gz1 - gz0) / DEM_STEP) + 1;
const dem = new Int16Array(DW * DH);
for (let j = 0; j < DH; j++) for (let i = 0; i < DW; i++) {
  const [lat, lon] = unproj(gx0 + i * DEM_STEP, gz0 + j * DEM_STEP);
  dem[j * DW + i] = Math.round(Math.max(-3000, Math.min(3000, demAt(lat, lon))) * 10);
}
const [ox, oz] = [0, 0];
void ox; void oz;

// buildings
const Q = 0.5; // building vertex quantum, meters
const bN: number[] = [], bH: number[] = [], bC: number[] = [], bV: number[] = [];
let skipped = 0;
const addBuilding = (ring: Pt[], t: OsmTags, id: number) => {
  ring = simplifyRing(ring, 0.6);
  let a = area(ring);
  if (Math.abs(a) < 14 || ring.length < 3) { skipped++; return; }
  if (a < 0) ring.reverse(); // counter-clockwise seen from above (x east, z south)
  for (let tol = 1.5; ring.length > 255; tol *= 2) ring = simplifyRing(ring, tol);
  const cls = buildingClass(t, parseLen(t.height) || 0);
  const h = guessHeight(t, cls, Math.abs(a), id);
  if (ring.some(([x, z]) => Math.abs(x / Q) > 32000 || Math.abs(z / Q) > 32000)) return;
  bN.push(ring.length); bH.push(Math.round(h * 10)); bC.push(BUILDING.indexOf(cls) | ((hash(id) & 15) << 4));
  for (const [x, z] of ring) bV.push(Math.round(x / Q), Math.round(z / Q));
};
for (const el of data.buildings.elements) {
  const t = el.tags || {};
  if (t['building'] === 'no' || t.location === 'underground' || t.layer && +t.layer < 0) continue;
  if (el.type === 'way' && el.geometry) addBuilding(ringFrom(el.geometry), t, el.id);
  else if (el.type === 'relation') for (const ring of outerRings(el)) addBuilding(ring, t, el.id);
}
console.log(`buildings: ${bN.length} (skipped ${skipped} tiny)`);

// streets and cable car tracks (1 m quantum), and line-shaped piers
const sN: number[] = [], sC: number[] = [], sV: number[] = [];
const addLine = (pts: Pt[], cls: string, tol: number) => {
  pts = simplify(pts, tol);
  if (pts.length < 2) return;
  for (let i = 0; i < pts.length; i += 1000) {
    const part = pts.slice(Math.max(0, i - 1), i + 1000);
    sN.push(part.length); sC.push(STREET.indexOf(cls));
    for (const [x, z] of part) sV.push(Math.round(x), Math.round(z));
  }
};
for (const el of data.streets.elements) {
  if (el.type !== 'way' || !el.geometry) continue;
  const t = el.tags || {};
  if (t.tunnel === 'yes' || t.tunnel === 'building_passage') continue;
  // the cable car tracks are the unnamed tram lines (the streetcars are tagged Muni E and F)
  const cls = t.railway === 'cable_car' || (t.railway === 'tram' && !t.name && !t.service) ? 'cable' : t.railway ? null : streetClass(t);
  if (!cls) continue;
  addLine(el.geometry.map((g) => proj(g.lat, g.lon)), cls, cls === 'footway' ? 2.5 : 1.2);
}
// areas (2 m quantum is plenty; 1 m to share the street encoding)
const aN: number[] = [], aC: number[] = [], aV: number[] = [];
const addArea = (ring: Pt[], cls: string, close = true) => {
  ring = close ? simplifyRing(ring, cls === 'pier' ? 0.8 : 2.0) : simplify(ring, 0.8);
  if (ring.length < 3 || Math.abs(area(ring)) < 40) return;
  if (ring.length > 65000) return;
  aN.push(ring.length); aC.push(AREA.indexOf(cls));
  for (const [x, z] of ring) aV.push(Math.round(x), Math.round(z));
};
for (const el of data.areas.elements) {
  const t = el.tags || {};
  const cls = areaClass(t);
  if (!cls) continue;
  if (el.type === 'way' && el.geometry) {
    const ring = ringFrom(el.geometry);
    const closed = el.geometry.length > 3 && el.geometry[0].lat === el.geometry.at(-1)!.lat && el.geometry[0].lon === el.geometry.at(-1)!.lon;
    if (closed) addArea(ring, cls);
    else if (cls === 'pier') addLine(el.geometry.map((g) => proj(g.lat, g.lon)), 'pier', 0.8);
  } else if (el.type === 'relation') for (const ring of outerRings(el)) addArea(ring, cls);
}
// trees (1 m)
const tV: number[] = [];
// trees are nodes, which have a place
for (const el of data.trees.elements) { const [x, z] = proj(el.lat!, el.lon!); tV.push(Math.round(x), Math.round(z)); }
console.log(`streets: ${sN.length}, areas: ${aN.length}, trees: ${tV.length / 2}`);

// --- write ----------------------------------------------------------------------------------------
const sections: [string, Int16Array | Uint16Array | Uint8Array][] = [
  ['dem', new Int16Array(dem)],
  ['bN', new Uint8Array(bN)], ['bH', new Uint16Array(bH)], ['bC', new Uint8Array(bC)], ['bV', new Int16Array(bV)],
  ['sN', new Uint16Array(sN)], ['sC', new Uint8Array(sC)], ['sV', new Int16Array(sV)],
  ['aN', new Uint16Array(aN)], ['aC', new Uint8Array(aC)], ['aV', new Int16Array(aV)],
  ['tV', new Int16Array(tV)],
];
const header = {
  version: 1, origin: ORIGIN, bbox: BBOX, demBbox: DEM_BBOX, mx: MX, my: MY,
  dem: { x0: gx0, z0: gz0, step: DEM_STEP, w: DW, h: DH, scale: 0.1 },
  quantum: { building: Q, line: 1, area: 1, tree: 1 },
  classes: { building: BUILDING, street: STREET, area: AREA },
  credits: 'Map data © OpenStreetMap contributors (ODbL). Elevation: AWS Terrain Tiles (Tilezen), from USGS 3DEP.',
  sections: [] as { name: string; type: string; offset: number; length: number }[],
};
let off = 0;
for (const [name, arr] of sections) { off = Math.ceil(off / 4) * 4; header.sections.push({ name, type: arr.constructor.name, offset: off, length: arr.length }); off += arr.byteLength; }
const hjson = Buffer.from(JSON.stringify(header));
const hlen = Math.ceil((hjson.length + 8) / 4) * 4;
const buf = Buffer.alloc(hlen + off);
buf.write('SFC1', 0); buf.writeUInt32LE(hlen, 4); hjson.copy(buf, 8);
for (let i = 0; i < sections.length; i++) {
  const arr = sections[i][1];
  Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength).copy(buf, hlen + header.sections[i].offset);
}
writeFileSync(OUT, packCity(buf));
console.log(`wrote ${OUT}: ${(statSync(OUT).size / 1e6).toFixed(2)} MB packed (${(buf.length / 1e6).toFixed(2)} MB unpacked)`);
