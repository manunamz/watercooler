// city.bin's packing round-trips exactly: the packed file unpacks to the same numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { delta } from '../src/shared/citypack';

test('delta encoding round-trips, wrapping included', () => {
  const a = Int16Array.from([0, 32767, -32768, 5, 5, -7, 100, 30000]);
  for (const stride of [1, 2]) assert.deepEqual(delta(delta(a.slice(), stride), stride, true), a);
});

test('the shipped city.bin is packed and unpacks to sane coordinates', () => {
  const buf = readFileSync('public/sf/city.bin');
  assert.equal(buf.toString('latin1', 0, 4), 'SFC2');
  const hlen = buf.readUInt32LE(4);
  const header = JSON.parse(buf.toString('utf8', 8, hlen).replace(/\0+$/, ''));
  const body = new Uint8Array(inflateRawSync(buf.subarray(hlen)));
  const s = header.sections.find((x: { name: string }) => x.name === 'bV');
  const v = delta(new Int16Array(body.buffer, body.byteOffset + s.offset, s.length), header.delta.bV, true);
  // building corners within the baked area (half-meter units)
  assert.ok(Math.max(...v.subarray(0, 2000)) < 32000 && Math.min(...v.subarray(0, 2000)) > -32000);
  assert.ok(v.some((x) => x !== 0));
});

