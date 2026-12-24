/**
 * What each creature is made of (coat.ts, docs/design/look2.md), by its look (sprites.ts `lookOfMonster`). The letters
 * are those of its matrix: c the body, C its shade, H its light, a and w the accent, l the legs, k r b s the own paints of
 * foes.ts. Eyes (e, n) stay flat. Those that melted into their own ground have an edge (`rim`).
 */
import type { Coat } from './coat';
import type { AccentName } from './icons/marks';
import type { MatName } from './icons/materials';

const of = (body: MatName, accent: MatName, more: Record<string, MatName> = {}): Coat => ({ mats: { c: body, C: body, H: body, l: body, a: accent, w: accent, ...more } });
const FUR = of('fur', 'fur', { k: 'bone' }), STONE = of('stone', 'glow'), HIDE = of('leather', 'leather', { k: 'bone', b: 'cloth' }), CLOTH = of('cloth', 'leather', { k: 'bone', s: 'flesh', b: 'leather' });
// on snow a dark blue edge (air, and pale wool); on mud a pale one, and an accent that shines
const onSnow = (coat: Coat): Coat => ({ ...coat, rim: -2.4 }), onMud = (coat: Coat): Coat => ({ mats: { ...coat.mats, a: 'glow' }, rim: 1.6 });
const AIR: Coat = { mats: { c: 'glow', C: 'glow', H: 'glow' } };

const COATS: Readonly<Record<string, Coat>> = {
  boar: of('fur', 'bone'), wolf: FUR, whelp: FUR, beast: FUR, hound: of('fur', 'glow'), skulk: of('fur', 'glow'), heaver: FUR, stalker: onSnow(FUR), ram: onSnow(of('fur', 'bone')), stag: of('fur', 'bone'), bear: FUR, mole: of('fur', 'glow'), brute: FUR,
  golem: STONE, bulwark: STONE, colossus: STONE, treeling: of('bark', 'leaf'), troll: of('bark', 'leaf'), tender: onMud(of('leaf', 'glow')),
  slime: of('liquid', 'liquid'), toad: onMud(HIDE), gulper: onMud(HIDE), leaper: onMud(HIDE), newt: onMud(HIDE), salamander: of('leather', 'glow'), serpent: of('scale', 'scale'), pike: of('scale', 'scale'), snapper: of('scale', 'leather'), shell: of('scale', 'leather'), crab: of('scale', 'bone'), urchin: of('scale', 'bone'), crawler: of('scale', 'fur'),
  bandit: CLOTH, raider: CLOTH, captain: CLOTH, warlord: CLOTH, husk: CLOTH, bog: { ...onMud(of('leaf', 'glow')), rim: 3 }, imp: of('leather', 'bone'), bird: of('fur', 'fur'), moth: of('cloth', 'cloth'),
  wraith: onSnow(AIR), wisp: onSnow(AIR),
};
/** What a champion's first nature (data/elites.ts ids) lays on its coat. The swift wear nothing: size and aura tell them. */
export const MARK: Readonly<Record<string, AccentName>> = { hardened: 'gilt', vampiric: 'blood', frenzied: 'soot', volatile: 'ember', warded: 'glow' };
/** Its coat, if it has one; with a champion's `mark`, that accent over it (a look with no coat takes fur to carry it). */
export function coatOf(look: string, mark = ''): Coat | undefined {
  const coat = COATS[look], accent = MARK[mark];
  return accent ? { ...(coat ?? FUR), accents: [accent] } : coat;
}
