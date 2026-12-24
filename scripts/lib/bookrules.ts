/**
 * What a shelf of the item book must keep to (docs/design/items2.md, "How items are managed"): each fault in words, none
 * for a sound one. tests/itemrules.test.ts holds the game's shelves to it.
 */
import { BASES, MAT, NODE_DEF, AFFIXES } from '../../src/data/items';
import { BOOK_HEADINGS, type ItemEntry, type PatternEntry, type RowEntry, type Shelf } from '../../src/data/itembook';
import { ALL_LORES } from '../../src/data/lore';
import { CAMP_KINDS, MONSTER, RIFT_BOSSES } from '../../src/data/monsters';
import { RECIPES } from '../../src/data/recipes';
import { SKILL_BY_ID } from '../../src/data/skills';
import { WORLD_BOSSES } from '../../src/data/worldbosses';
import { PATRON_BY_ID } from '../../src/game/contracts';
import { shutHere } from '../../src/game/bookfolk';
import { readLook } from '../../src/render/icons/kit';
import { MARKET_GROUPS } from '../../src/ui/marketgroups';

/** What a row's work is worth against what goes in: under the first it is a loss, over the second a gift (adventurers want 1.25: the audit lists what they leave). */
export const RATIO = [1.05, 1.9] as const;
/** Gold a tier an ordinary beast's part may be worth a kill, its odds counted. */
const PART_GOLD = 2;
/** The same for a kind met only in camps: a dozen kills an hour, not hundreds. */
const CAMP_GOLD = 9;
const PLACES_OWN = ['gw_rootgrubber', 'mf_peatmaw'];
const BOSSES = new Set([...WORLD_BOSSES.map((b) => b.id), 'rift', ...RIFT_BOSSES.map((b) => `rift:${b.name}`), 'warden', ...CAMP_KINDS.map((k) => `camp:${k.zone}`)]);
const FIND_SPOTS = new Set([...Object.keys(NODE_DEF), ...ALL_LORES.map((l) => l.node)]);
const HEADINGS = new Set([...MARKET_GROUPS.map(([t]) => t), ...BOOK_HEADINGS]);
const IDS = /^[a-z]+_[a-z0-9_]+$/;
const chance = (x: number | undefined) => x === undefined || (x > 0 && x <= 1);

function takes(at: string, goods: Readonly<Record<string, number>>): string[] {
  return Object.entries(goods).flatMap(([id, n]) => (!MAT[id] ? [`${at}: takes ${id}, which is no good`] : !(Number.isInteger(n) && n > 0) ? [`${at}: takes ${n} ${id}`] : []));
}
const cost = (goods: Readonly<Record<string, number>>): number => Object.entries(goods).reduce((s, [id, n]) => s + (MAT[id]?.baseValue ?? 0) * n, 0);

export function rowFaults(r: RowEntry): string[] {
  const out = takes(r.id, r.in);
  if (!MAT[r.out]) return [...out, `${r.id}: makes ${r.out}, which is no good`];
  if (r.in[r.out]) out.push(`${r.id}: takes what it makes`);
  const ratio = (MAT[r.out].baseValue * (r.n ?? 1)) / cost(r.in);
  if (ratio < RATIO[0] || ratio > RATIO[1]) out.push(`${r.id}: ${cost(r.in)} g of goods make ${MAT[r.out].baseValue * (r.n ?? 1)} g (${ratio.toFixed(2)} times; ${RATIO.join(' to ')})`);
  return [...out, ...benchFaults(r)];
}
function benchFaults(r: { id: string; skill: string; level: number; xp: number; time: number; name: string }): string[] {
  const out: string[] = [];
  if (!RECIPES.find((x) => x.id === r.id)?.station) out.push(`${r.id}: no bench for ${r.skill}`);
  if (RECIPES.filter((x) => x.id === r.id).length !== 1) out.push(`${r.id}: ${RECIPES.filter((x) => x.id === r.id).length} rows of that id`);
  if (!(r.level >= 1 && r.level <= 60 && r.xp > 0 && r.time >= 1 && r.time <= 6.4)) out.push(`${r.id}: level 1 to 60, xp over 0, 1 to 6.4 seconds`);
  if (!r.name) out.push(`${r.id}: no name`);
  return out;
}

export function patternFaults(p: PatternEntry): string[] {
  const out = [...takes(p.id, p.in), ...benchFaults(p)];
  const base = BASES.find((b) => b.id === p.base);
  if (!base) out.push(`${p.id}: no base ${p.base}`);
  const def = AFFIXES.find((a) => a.stat === p.stat);
  if (!def) out.push(`${p.id}: no stat ${p.stat}`);
  if (!Object.keys(p.in).some((id) => !RECIPES.some((r) => r.outMat?.id === id))) out.push(`${p.id}: takes nothing that is found or fought for`);
  return out;
}

export function entryFaults(e: ItemEntry): string[] {
  const out: string[] = [];
  const say = (bad: unknown, what: string) => bad && out.push(`${e.id}: ${what}`);
  say(!IDS.test(e.id), 'an id is kind_name, in small letters');
  say(![1, 2, 3, 4].includes(e.tier), `tier ${e.tier}`);
  say(!(Number.isInteger(e.worth) && e.worth > 0), `worth ${e.worth}`);
  say(!e.icon || !/^#[0-9a-f]{6}$/i.test(e.color), 'an icon and a #rrggbb colour');
  say(!readLook(e.look), `the icon kit cannot draw "${e.look}"`);
  say(e.desc.length < 20 || e.desc.length > 220, `desc of ${e.desc.length} letters (20 to 220)`);
  say(!HEADINGS.has(e.group), `no heading "${e.group}" at the Trading Post`);
  const from = e.from ?? [];
  say(!from.length && !e.made?.length && !e.fired && !RECIPES.some((r) => r.outMat?.id === e.id), 'no source');
  say(shutHere(false).has(e.id) && shutHere(true).has(e.id), 'nobody can come by it, solo or on the realm');
  for (const f of from) {
    // (what it adds to a plain kill or harvest, on average: a seasoning, never the meal)
    if ('beast' in f && MONSTER[f.beast] && !MONSTER[f.beast].regional) {
      const most = MONSTER[f.beast].campOnly ? CAMP_GOLD : PART_GOLD;
      say(f.odds * e.worth > most * e.tier, `${(f.odds * e.worth).toFixed(1)} g a kill at ${f.beast} (${most} a tier at most)`);
    }
    if ('beast' in f) say(!MONSTER[f.beast] && !PLACES_OWN.includes(f.beast), `no beast ${f.beast}`);
    if ('find' in f) say(!FIND_SPOTS.has(f.find), `nothing is harvested at ${f.find}`);
    if ('find' in f) say(f.level !== undefined && !(f.level >= 1 && f.level <= 60), `a find at level ${f.level}`);
    if ('boss' in f) say(!BOSSES.has(f.boss), `no boss ${f.boss}`);
    if ('node' in f) say(!NODE_DEF[f.node] || f.level <= NODE_DEF[f.node].level || !(f.xp > 0 && f.time > 0), `an aim at ${f.node} opens after its plain good`);
    if ('shop' in f) say(f.shop < e.worth, `the shop sells it under its worth (${f.shop} for ${e.worth})`);
    if ('beast' in f || 'find' in f || 'boss' in f) {
      say(!chance(f.odds) || !chance(f.agents) || (f.dry !== undefined && !(f.dry >= 1)), 'odds from 0 to 1, dry at least 1');
      say(!e.hint || e.hint.length < 15 || e.hint.length > 90, 'a hint of 15 to 90 letters');
    }
  }
  say(e.buff && !(e.buff.value > 0 && e.buff.dur >= 60), 'a buff over 0, of a minute at least');
  say(e.verb && !e.buff, 'a verb is for a good with a buff');
  say(e.ask && (!PATRON_BY_ID[e.ask.patron] || !SKILL_BY_ID[e.ask.skill] || !e.ask.why || /^[A-Z]|\.$/.test(e.ask.why)), 'an ask names a patron, a skill, and a reason in small letters without a full stop');
  say(e.recarve !== undefined && !(e.recarve > 0 && e.recarve < 0.4), 're-carves by more than 0 and less than the horn (0.4)');
  const w = e.wanted;
  say(w && ((w.skill !== 'total' && !SKILL_BY_ID[w.skill]) || (w.to ?? Infinity) < w.from || !(w.purse > 0) || (w.instead && !MAT[w.instead])), 'a want: a skill, from below to, a purse, an older good in `instead`');
  const usedUp = e.heal || e.buff || e.mend || e.edge || e.tool || e.lure || e.snare || e.bait;
  say(usedUp && !w, 'nobody wants it: a thing that is used up says who buys it (`wanted`)');
  return out;
}

export const shelfFaults = (s: Shelf): string[] => [
  ...(s.goods ?? []).flatMap((e) => [...entryFaults(e), ...(e.made ?? []).flatMap((m) => rowFaults({ ...m, out: e.id }))]),
  ...(s.patterns ?? []).flatMap(patternFaults),
  ...(s.talismans ?? []).flatMap((t) => takes(t.id, Object.fromEntries(t.inputs.map((i) => [i.id, i.qty])))),
  ...(s.rows ?? []).flatMap(rowFaults),
];
