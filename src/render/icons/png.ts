/** A small picture as a PNG in a data address, without a canvas: at most 256 colours, `-1` for nothing. */
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const be = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

function part(name: string, body: readonly number[]): number[] {
  const all = [...name].map((c) => c.charCodeAt(0)).concat(body as number[]);
  let c = ~0;
  for (const v of all) c = CRC[(c ^ v) & 255] ^ (c >>> 8);
  return [...be(body.length), ...all, ...be(~c >>> 0)];
}

export function pngUrl(px: Int32Array, w: number): string {
  const h = px.length / w, seen = new Map<number, number>([[-1, 0]]);
  for (const c of px) if (!seen.has(c)) seen.set(c, seen.size);
  const small = seen.size <= 16, raw: number[] = [];
  for (let y = 0; y < h; y++) {
    raw.push(0);
    for (let x = 0; x < w; x += small ? 2 : 1) {
      const a = seen.get(px[y * w + x])!;
      raw.push(small ? (a << 4) | (x + 1 < w ? seen.get(px[y * w + x + 1])! : 0) : a);
    }
  }
  let a = 1, b = 0;
  for (const v of raw) { a = (a + v) % 65521; b = (b + a) % 65521; }
  const len = raw.length, plte = [...seen.keys()].flatMap((c) => (c < 0 ? [0, 0, 0] : [(c >> 16) & 255, (c >> 8) & 255, c & 255]));
  const bytes = [
    137, 80, 78, 71, 13, 10, 26, 10,
    ...part('IHDR', [...be(w), ...be(h), small ? 4 : 8, 3, 0, 0, 0]),
    ...part('PLTE', plte),
    ...part('tRNS', [0]),
    ...part('IDAT', [0x78, 1, 1, len & 255, len >> 8, ~len & 255, (~len >> 8) & 255, ...raw, ...be(((b << 16) | a) >>> 0)]),
    ...part('IEND', []),
  ];
  return `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`;
}
