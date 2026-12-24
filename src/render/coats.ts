/**
 * What each creature is made of (coat.ts, docs/design/look2.md), by its look (sprites.ts `lookOfMonster`). The letters
 * are those of its matrix: c the body, C its shade, H its light, a and w the accent, l the legs, k r b s the own paints of
 * foes.ts. Eyes (e, n) stay flat.
 */
import type { Coat } from './coat';
import type { MatName } from './icons/materials';

const of = (body: MatName, accent: MatName, more: Record<string, MatName> = {}): Coat => ({ mats: { c: body, C: body, H: body, l: body, a: accent, w: accent, ...more } });
const FUR = of('fur', 'fur', { k: 'bone' }), STONE = of('stone', 'glow'), HIDE = of('leather', 'leather', { k: 'bone', b: 'cloth' }), CLOTH = of('cloth', 'leather', { k: 'bone', s: 'flesh', b: 'leather' });

const COATS: Readonly<Record<string, Coat>> = {
  boar: of('fur', 'bone'), wolf: FUR, whelp: FUR, beast: FUR, hound: of('fur', 'glow'), skulk: of('fur', 'glow'), heaver: FUR, stalker: FUR, ram: of('fur', 'bone'), stag: of('fur', 'bone'), bear: FUR, mole: of('fur', 'glow'), brute: FUR,
  golem: STONE, bulwark: STONE, colossus: STONE, treeling: of('bark', 'leaf'), troll: of('bark', 'leaf'), tender: of('leaf', 'glow'),
  slime: of('liquid', 'liquid'), toad: HIDE, gulper: HIDE, leaper: HIDE, newt: HIDE, salamander: of('leather', 'glow'), serpent: of('scale', 'scale'), pike: of('scale', 'scale'), snapper: of('scale', 'leather'), shell: of('scale', 'leather'), crab: of('scale', 'bone'), urchin: of('scale', 'bone'), crawler: of('scale', 'fur'),
  bandit: CLOTH, raider: CLOTH, captain: CLOTH, warlord: CLOTH, husk: CLOTH, bog: of('leaf', 'glow'), imp: of('leather', 'bone'), bird: of('fur', 'fur'), moth: of('cloth', 'cloth'),
};
/** Its coat, if it has one (wraiths and wisps are air). */
export const coatOf = (look: string): Coat | undefined => COATS[look];
