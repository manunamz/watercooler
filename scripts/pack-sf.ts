// Packs public/sf/city.bin (see src/shared/citypack.ts): an unpacked "SFC1" file becomes "SFC2",
// with its coordinate streams stored as differences and its body deflated. bake-sf.ts packs as
// it writes; run this on an older, unpacked file: node --import tsx scripts/pack-sf.ts [file]

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { CITY_DELTA, delta } from '../src/shared/citypack';

interface Section { name: string; type: string; offset: number; length: number }

export function packCity(buf: Buffer): Buffer {
  if (buf.toString('latin1', 0, 4) !== 'SFC1') throw new Error('not an unpacked city.bin');
  const hlen = buf.readUInt32LE(4);
  const header = JSON.parse(buf.toString('utf8', 8, hlen).replace(/\0+$/, '')) as { sections: Section[]; delta?: Record<string, number> };
  const body = new Uint8Array(buf.subarray(hlen)); // a copy, aligned
  for (const s of header.sections) {
    const stride = CITY_DELTA[s.name];
    if (stride && s.type === 'Int16Array') delta(new Int16Array(body.buffer, s.offset, s.length), stride);
  }
  header.delta = CITY_DELTA;
  const hjson = Buffer.from(JSON.stringify(header));
  const hlen2 = Math.ceil((hjson.length + 8) / 4) * 4;
  const head = Buffer.alloc(hlen2);
  head.write('SFC2', 0); head.writeUInt32LE(hlen2, 4); hjson.copy(head, 8);
  return Buffer.concat([head, deflateRawSync(body, { level: 9 })]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2] || 'public/sf/city.bin';
  const before = readFileSync(file);
  const packed = packCity(before);
  writeFileSync(file, packed);
  console.log(`packed ${file}: ${(before.length / 1e6).toFixed(2)} MB → ${(packed.length / 1e6).toFixed(2)} MB`);
}
