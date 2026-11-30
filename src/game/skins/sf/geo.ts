// Geography of the SF skin, backed by the baked elevation grid (see data.ts). City space is meters
// around our tower: x east, z south. The office floor is y = 0, the street at the tower's foot is
// y = GROUND, and sea level is y = SEA.

import type { CityData } from './data.js';

// --- composition: accurate, but cozy ----------------------------------------------------------------
export const COMPOSE = {
  /** How high the office floor is above the street (about forty floors). */
  elev: 150,
  /** Hills drawn this much taller than life, so Telegraph, Russian and Nob Hill read from up here. */
  hills: 1.3,
  /** The Golden Gate drawn this much bigger than life (towers, deck height and width; not its length). */
  bridge: 2.3,
  /** Within `capRange` of the window, in the view cone, buildings are squashed softly toward
   *  capBase + capSlope * distance meters (so near towers don't wall off the view; landmarks excepted). */
  capRange: 2800, capBase: 28, capSlope: 0.05,
  /** Buildings everywhere drawn this much taller than their data (a touch, for the diorama look). */
  heights: 1.08,
};

// The city is turned so the window looks north-west: the Golden Gate ahead-left with the Marin
// headlands behind it, Transamerica dead ahead, Coit Tower, Pier 39 and Alcatraz ahead-right.
export const CITY_YAW = -0.82;
const CY = Math.cos(CITY_YAW), SY = Math.sin(CITY_YAW);
/** City (x, z) to room-space (x, z): the room looks down -z. */
export const toWorld = (x: number, z: number): [number, number] => [x * CY + z * SY, -x * SY + z * CY];
/** Roughly whether a city point can be seen through the glass (front, or the left side). */
export function inView(x: number, z: number) {
  const [wx, wz] = toWorld(x, z);
  const d = Math.hypot(wx, wz) || 1;
  return wz < -0.05 * d || (wx < 0 && wz < 0.35 * d);
}

export let GROUND = -COMPOSE.elev;
export let SEA = GROUND - 4;
/** The elevation grid, in meters. */
interface DemGrid { x0: number; z0: number; step: number; w: number; h: number; dem: Float32Array }
let G: DemGrid | null = null;
let M: { lat0: number; lon0: number; mx: number; my: number } | null = null; // projection
let E0 = 0;

export function setGeo(data: CityData) {
  const h = data.header, g = h.dem;
  const dem = new Float32Array(data.dem.length);
  for (let i = 0; i < dem.length; i++) dem[i] = data.dem[i] * g.scale;
  G = { x0: g.x0, z0: g.z0, step: g.step, w: g.w, h: g.h, dem };
  M = { lat0: h.origin.lat, lon0: h.origin.lon, mx: h.mx, my: h.my };
  E0 = Math.max(0, rawElev(0, 0));
  GROUND = -COMPOSE.elev;
  SEA = GROUND - E0 * COMPOSE.hills;
}
export const geoReady = () => !!G;
/** The grid, which setGeo has loaded before anything asks for heights. */
const grid = () => G!;

/** Latitude/longitude to city (x, z). */
export const ll = (lat: number, lon: number): [number, number] => [(lon - M!.lon0) * M!.mx, -(lat - M!.lat0) * M!.my];

/** Elevation above sea level in meters (bathymetry is negative), bilinear from the grid. */
export function rawElev(x: number, z: number) {
  const G = grid();
  const fx = (x - G.x0) / G.step, fz = (z - G.z0) / G.step;
  const i = Math.max(0, Math.min(G.w - 2, Math.floor(fx))), j = Math.max(0, Math.min(G.h - 2, Math.floor(fz)));
  const u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fz - j));
  const d = G.dem, w = G.w;
  return (d[j * w + i] * (1 - u) + d[j * w + i + 1] * u) * (1 - v) + (d[(j + 1) * w + i] * (1 - u) + d[(j + 1) * w + i + 1] * u) * v;
}
/** y of the terrain surface (the sea floor where it's under water). */
export const surfaceY = (x: number, z: number) => SEA + rawElev(x, z) * COMPOSE.hills;
/** y to stand things on: the ground, or the water surface. */
export const groundY = (x: number, z: number) => Math.max(SEA, surfaceY(x, z));
export const isWater = (x: number, z: number) => rawElev(x, z) < 0.4;
/** Height above the street datum, negative under water (the old procedural API). */
export const terrain = (x: number, z: number) => (isWater(x, z) ? -10 : groundY(x, z) - GROUND);
/** Extent of the elevation grid, for the terrain mesh. */
export const demGrid = () => grid();
