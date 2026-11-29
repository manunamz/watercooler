// Geography of the procedural San Francisco: coastlines, hills, islands, and height lookups.
// Units are meters in city space (before CITY_YAW); the street datum is GROUND.
import { clamp, noise2 } from '../../util.js';

export const ELEV = 150;
export const GROUND = -ELEV;
export const SEA = GROUND - 2;


// --- geography -------------------------------------------------------------
export const SF = [[900, 3200], [900, 400], [760, 0], [640, -600], [560, -950], [300, -1380], [-150, -1620], [-800, -1700], [-1500, -1760], [-2400, -1820], [-3200, -1900], [-4000, -1980], [-4550, -2120], [-5100, -1700], [-6000, -800], [-6800, 0], [-6800, 3200]];
export const MARIN = [[-4600, -3350], [-3700, -3600], [-2700, -4100], [-2100, -4800], [-1900, -6000], [-2200, -11000], [-12000, -11000], [-12000, -2600], [-6200, -2700], [-5200, -3050]];
export const EAST = [[5200, 3200], [5000, -800], [5600, -3500], [6400, -11000], [14000, -11000], [14000, 3200]];
export const ISLANDS = [
  { x: -700, z: -3150, r: 130, h: 30 },   // Alcatraz
  { x: 2900, z: -650, r: 420, h: 110 },  // Yerba Buena
  { x: -1500, z: -5700, r: 950, h: 240 }, // Angel Island
];
export const TREASURE = { x0: 2550, x1: 3450, z0: -1750, z1: -1080 };

export function inPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export const HILLS = [
  [-280, -1360, 80, 230], [-1100, -1300, 85, 300], [-700, -700, 95, 360], [-2300, -1150, 105, 520],
  [-2900, 700, 260, 800], [-4200, -1450, 90, 600], [-1700, -200, 70, 600], [-3600, 0, 120, 900],
];
export const n2 = noise2(21);

export function landHeight(x, z) {
  let h = 4;
  for (const [hx, hz, hh, hr] of HILLS) h += hh * Math.exp(-((x - hx) ** 2 + (z - hz) ** 2) / (hr * hr));
  return h + n2(x / 400, z / 400) * 10;
}

// height above the street datum (GROUND), or negative for sea floor
export function terrain(x, z) {
  if (inPoly(x, z, SF)) {
    const edge = distToPoly(x, z, SF);
    return Math.min(landHeight(x, z), 2 + edge * 0.6);
  }
  if (inPoly(x, z, MARIN)) {
    const edge = distToPoly(x, z, MARIN);
    return Math.min(140 + n2(x / 900, z / 900) * 380 + n2(x / 300, z / 300) * 60, 3 + edge * 1.4);
  }
  if (inPoly(x, z, EAST)) {
    const edge = distToPoly(x, z, EAST);
    return Math.min(10 + Math.max(0, x - 7500) * 0.12 + n2(x / 700, z / 700) * 60, 2 + edge * 0.4);
  }
  if (x > TREASURE.x0 && x < TREASURE.x1 && z > TREASURE.z0 && z < TREASURE.z1) return 4;
  for (const is of ISLANDS) {
    const d = Math.hypot(x - is.x, z - is.z);
    if (d < is.r) return is.h * Math.cos((d / is.r) * Math.PI / 2) ** 0.8 + 2 + n2(x / 120, z / 120) * is.h * 0.2;
  }
  return -18;
}

export function distToPoly(x, z, poly) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
  }
  return best;
}

export const groundY = (x, z) => GROUND + Math.max(0, terrain(x, z));


// The city is turned so we look roughly north-west: the Golden Gate ahead-left with Marin behind it,
// Coit Tower, Transamerica and Alcatraz ahead-right.
export const CITY_YAW = -0.62;
const CY = Math.cos(CITY_YAW), SY = Math.sin(CITY_YAW);
/** City (x, z) to room-space (x, z): the room looks down -z. */
export const toWorld = (x, z) => [x * CY + z * SY, -x * SY + z * CY];
/** Roughly whether a city point can be seen through the glass (front, or the left side). */
export function inView(x, z) {
  const [wx, wz] = toWorld(x, z);
  const d = Math.hypot(wx, wz) || 1;
  return wz < -0.05 * d || (wx < 0 && wz < 0.35 * d);
}
