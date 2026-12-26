/**
 * What each creature is made of (coat.ts, docs/design/look2.md), by its look (sprites.ts `lookOfMonster`). The letters
 * are those of its matrix: c the body, C its shade, H its light, a and w the accent, l the legs, k r b s the own paints of
 * foes.ts. Eyes (e, n) stay flat. Those that melted into their own ground have an edge (`rim`, and `pale` for the dark).
 * `look:frame` is the coat of that one frame: a cairnback has its pale edge once it is up, and none while it passes for stones.
 */
import type { Coat } from './coat';
import { ACCENT, roll, solidAt } from './icons/accents';
import type { AccentName } from './icons/marks';
import { luma, type MatName } from './icons/materials';

const of = (body: MatName, accent: MatName, more: Record<string, MatName> = {}): Coat => ({ mats: { c: body, C: body, H: body, l: body, a: accent, w: accent, ...more } });
const FUR = of('fur', 'fur', { k: 'bone' }), STONE = of('stone', 'glow'), HIDE = of('leather', 'leather', { k: 'bone', b: 'cloth' }), CLOTH = of('cloth', 'leather', { k: 'bone', s: 'flesh', b: 'leather' }), CAIRN: Coat = { ...of('stone', 'leaf'), rim: 1.4 };
// on snow a dark blue edge (air, and pale wool); on mud a pale one, and an accent that shines
const onSnow = (coat: Coat): Coat => ({ ...coat, rim: -2.4 }), onMud = (coat: Coat): Coat => ({ mats: { ...coat.mats, a: 'glow' }, rim: 1.6 });
const AIR: Coat = { mats: { c: 'glow', C: 'glow', H: 'glow' } };

const COATS: Readonly<Record<string, Coat>> = {
  boar: of('fur', 'bone'), wolf: FUR, whelp: FUR, hare: FUR, brock: { ...FUR, rim: 1.6 }, cairn: { ...CAIRN, pale: 0.34 }, 'cairn:2': CAIRN, yoke: { ...of('fur', 'fur', { k: 'bone', i: 'metal' }), rim: 1.7, pale: 0.3 }, beast: FUR, hound: of('fur', 'glow'), skulk: of('fur', 'glow'), heaver: FUR, stalker: onSnow(FUR), ram: onSnow(of('fur', 'bone')), stag: of('fur', 'bone'), bear: FUR, mole: of('fur', 'glow'), brute: FUR,
  golem: { ...STONE, rim: -2.4, depth: 1.4 }, bulwark: STONE, colossus: STONE, treeling: of('bark', 'leaf'), troll: of('bark', 'leaf'), tender: onMud(of('leaf', 'glow')),
  slime: of('liquid', 'liquid'), toad: onMud(HIDE), gulper: onMud(HIDE), leaper: onMud(HIDE), newt: onMud(HIDE), salamander: of('leather', 'glow'), serpent: of('scale', 'scale'), pike: of('scale', 'scale'), snapper: of('scale', 'leather'), shell: of('scale', 'leather'), crab: of('scale', 'bone'), urchin: of('scale', 'bone'), crawler: of('scale', 'fur'),
  bandit: CLOTH, raider: CLOTH, captain: CLOTH, warlord: CLOTH, husk: CLOTH, bog: { ...onMud(of('leaf', 'glow')), rim: 3 }, imp: of('leather', 'bone'), bird: of('fur', 'fur'), moth: of('cloth', 'cloth'),
  wraith: { ...AIR, rim: -3.2, depth: 1.7 }, wisp: onSnow(AIR),
};
// The champions' own marks, put in the accent table from here (an item's words name only marks.ts ACCENTS).
type Paint = (typeof ACCENT)[AccentName];
/** Vampiric: a bright wet crest, long dark runs under it. */
const gore: Paint = (e, sd) => {
  for (let x = 0; x < e.w; x++) for (let y = 0; y < e.h; y++) {
    if (!solidAt(e, x, y) || solidAt(e, x, y - 1) || roll(x, 9, sd) > 0.75) continue;
    for (let k = 0, long = 2 + Math.floor(roll(x, 13, sd) * 4); k < long && solidAt(e, x, y + k); k++) e.out[(y + k) * e.w + x] = k ? 0x5c0a16 : 0xff5a48;
  }
};
/** Swift: light about its feet, deeper where they meet the ground (so that it shows on snow too). */
const wake: Paint = (e) => {
  let foot = 0;
  for (let y = 0; y < e.h; y++) for (let x = 0; x < e.w; x++) if (solidAt(e, x, y)) foot = y;
  for (let y = foot - 2; y <= foot; y++) for (let x = 0; x < e.w; x++)
    if (solidAt(e, x, y) && (y > foot - 2 || !solidAt(e, x, y + 1))) e.out[y * e.w + x] = y === foot ? 0x4fc8e8 : 0xd8fbff;
};
/** Warded: a rounded plate of light on the body, corners cut, its lower edge in shade (3 wide where 4 find no room). On a
 * pale body the plate is a deeper violet, or it would show as its lower edge alone: a hole. */
const PLATES = [['.hh.', 'hlll', '.dd.'], ['.h.', 'hll', '.d.']];
const PLATE: Record<string, number> = { h: 0xf6f2ff, l: 0xc9b6ff, d: 0x4a3886 }, DEEP: Record<string, number> = { h: 0xc3b0ff, l: 0x8c70e0, d: 0x3c2a78 };
const ward: Paint = (e) => {
  let n = 0, cx = 0, cy = 0;
  for (let y = 0; y < e.h; y++) for (let x = 0; x < e.w; x++) if (solidAt(e, x, y)) (n++, (cx += x), (cy += y));
  for (const rows of PLATES) {
    let best = Infinity, bx = 0, by = 0;
    for (let oy = 0; oy + rows.length <= e.h; oy++) for (let ox = 0; ox + rows[0].length <= e.w; ox++) {
      // wholly on the body and off its eyes; the nearer the middle and the further from the outline, the better
      let open = 0, fits = true;
      rows.forEach((r, j) => [...r].forEach((ch, i) => {
        const x = ox + i, y = oy + j;
        if (ch === '.') return;
        if (!solidAt(e, x, y) || e.out[y * e.w + x] === 0x111111 || e.out[y * e.w + x] === 0x222222) fits = false;
        else open += +!solidAt(e, x - 1, y) + +!solidAt(e, x + 1, y) + +!solidAt(e, x, y - 1) + +!solidAt(e, x, y + 1);
      }));
      const far = Math.hypot(ox + (rows[0].length - 1) / 2 - cx / n, oy + 1 - cy / n) + open * 0.7;
      if (fits && far < best) (best = far), (bx = ox), (by = oy);
    }
    if (best === Infinity) continue;
    const tones = luma(e.out[(by + 1) * e.w + bx + 1]) > 0.65 ? DEEP : PLATE;
    rows.forEach((r, j) => [...r].forEach((ch, i) => ch !== '.' && (e.out[(by + j) * e.w + bx + i] = tones[ch])));
    return;
  }
};
Object.assign(ACCENT, { gore, wake, ward });
const own = (name: 'gore' | 'wake' | 'ward') => name as string as AccentName;
/** What a champion's first nature (data/elites.ts ids) lays on its coat. */
export const MARK: Readonly<Record<string, AccentName>> = { hardened: 'gilt', swift: own('wake'), vampiric: own('gore'), frenzied: 'soot', volatile: 'ember', warded: own('ward') };
/** Its coat, if it has one; with a champion's `mark`, that accent over it (a look with no coat takes fur to carry it). */
export function coatOf(look: string, mark = '', frame = 0): Coat | undefined {
  const coat = COATS[`${look}:${frame}`] ?? COATS[look], accent = MARK[mark];
  return accent ? { ...(coat ?? FUR), accents: [accent] } : coat;
}
