/**
 * How public/sf/city.bin is packed to stay small: each Int16 coordinate stream is stored as the
 * difference from the value before it (neighbouring points and elevations are close, so the
 * differences are small and repetitive), and the whole body is deflate-compressed. That takes the
 * file from 4.2 MB to under 2. scripts/pack-sf.ts packs it; src/client/world/sf/data.ts unpacks it.
 */

/** The sections stored as differences, and the stride between a value and the one it's taken from. */
export const CITY_DELTA: Record<string, number> = { dem: 1, bV: 2, sV: 2, aV: 2, tV: 2 };

/** Turns values into differences (or, with `decode`, back), in place; Int16 arithmetic wraps, so it round-trips exactly. */
export function delta(a: Int16Array, stride: number, decode = false) {
  if (decode) for (let i = stride; i < a.length; i++) a[i] += a[i - stride];
  else for (let i = a.length - 1; i >= stride; i--) a[i] -= a[i - stride];
  return a;
}
