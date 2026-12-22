/** Writing the town kit's pictures to files, without a browser (scripts/kitpreview.ts). */
import { deflateSync } from 'node:zlib';
import type { Flat } from '../../src/render/kit2d';
import { paintTownGround, type TownGround } from '../../src/render/townsurface';

/** A picture as a PNG file, each pixel `up` pixels wide. */
export function png(f: Flat, up = 3): Buffer {
  const W = f.w * up, H = f.h * up, raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (Math.floor(y / up) * f.w + Math.floor(x / up)) * 4, q = y * (W * 3 + 1) + 1 + x * 3; raw[q] = f.data[o]; raw[q + 1] = f.data[o + 1]; raw[q + 2] = f.data[o + 2]; }
  const crc = (b: Buffer) => { let c = ~0; for (const v of b) { c ^= v; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
  const part = (t: string, d: Buffer) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), e = Buffer.alloc(4); l.writeUInt32BE(d.length); e.writeUInt32BE(crc(b)); return Buffer.concat([l, b, e]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(W); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]);
}
/** A picture of `tiles` x `tiles` of town ground, and the depths that go with it. */
export function ground(tiles: number, g: TownGround): [Flat, Float32Array] {
  const px = tiles * 16, data = new Uint8ClampedArray(px * px * 4).fill(90);
  paintTownGround(data, px, 0, 0, g);
  return [{ data, w: px, h: px, ox: 0, oy: 0 }, new Float32Array(px * px).fill(-Infinity)];
}
