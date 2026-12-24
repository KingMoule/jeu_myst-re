/**
 * The items audit: every good with where it comes from and what it is for, by level band and by skill; dead ends; beasts
 * with nothing of their own; skills with a long wait between two new things; recipes that keep to one skill; prices
 * against effort. Read off the game's own tables (scripts/lib/itemgraph.ts), so it is never out of date.
 *   npx vite-node scripts/items.ts [file.md]     the whole report (to the file, or to the screen)
 *   npx vite-node scripts/items.ts --good hide   one good's links
 */
import { writeFileSync } from 'fs';
import { MATERIALS, MAT, NODE_DEFS, NODE_DEF } from '../src/data/items';
import { NODE_AIMS } from '../src/data/aims';
import { PATTERNS, bossRows } from '../src/data/itembook';
import { BOOK_ROWS } from '../src/game/bookfolk';
import { pieceWorth } from '../src/game/bookgear';
import { RECIPE } from '../src/data/recipes';
import { PLAYER_RECIPES } from '../src/data/recipes';
import { WORLD_BOSSES } from '../src/data/worldbosses';
import { RIFT_BOSSES, CAMP_KINDS, ZONES } from '../src/data/monsters';
import { SETS } from '../src/data/uniques';
import { TRAP_TIERS } from '../src/data/trapping';
import { ENCHANT_OP } from '../src/game/enchanting';
import { ALL_KINDS, BANDS, CROPS, PLACE_BEASTS, SKILLS, UNIQUES, WARES, bandOf, breeders, build, coinCost, counterPrice, levelOf, levelOfKind, ownThings, realUses, skillOf, skillsTouched, type Links } from './lib/itemgraph';

const { links, unread } = build();
/** What the item book gives bosses of their own. */
const ownOf = (bosses: readonly (readonly [string, string])[]): string => {
  const has = bosses.filter(([, key]) => bossRows(key).length).map(([who, key]) => `${who}: ${bossRows(key).map((r) => name(r.id)).join(', ')}`);
  return has.length ? `of their own: ${has.join('; ')}` : '**none has anything of its own**';
};
const out: string[] = [];
const p = (s = '') => out.push(s);
const h = (s: string) => (p(), p(`## ${s}`), p());
const arg = process.argv.slice(2);
const name = (id: string) => MAT[id]?.name ?? id;
const bandName = (b: number) => `levels ${BANDS[b][0]}-${BANDS[b][1]}`;

const line = (id: string, l: Links) => {
  const s = l.sources.map((x) => `${x.what}${x.level && x.kind !== 'find' ? ` L${x.level}` : ''}${x.realm ? ' (realm)' : ''}`);
  const kinds = new Map<string, string[]>();
  for (const u of l.uses) (kinds.get(u.kind) ?? kinds.set(u.kind, []).get(u.kind)!).push(u.what);
  const u = [...kinds].map(([k, w]) => `${k}: ${w.slice(0, 6).join(', ')}${w.length > 6 ? ` +${w.length - 6}` : ''}`);
  return `- **${name(id)}** \`${id}\` T${MAT[id].tier} ${MAT[id].baseValue}g · from ${s.join('; ') || 'NOTHING'} · for ${u.join(' | ') || 'NOTHING'}`;
};

if (arg[0] === '--good') {
  for (const id of arg.slice(1)) console.log(links[id] ? line(id, links[id]) : `no such good: ${id}`);
  process.exit(0);
}

const ids = MATERIALS.map((m) => m.id);
p('# Items audit');
p();
p(`Made by \`npx vite-node scripts/items.ts <file>\` from the game's tables. ${ids.length} goods, ${PLAYER_RECIPES.length} recipes, ${ALL_KINDS.length} kinds of beast (${ALL_KINDS.filter((k) => k.realm).length} on the shared realm alone), ${UNIQUES.length} uniques, ${SETS.length} sets.`);

h('1. Dead ends');
const none = ids.filter((id) => !links[id].sources.length);
const noUse = ids.filter((id) => !links[id].uses.length);
const asked = ids.filter((id) => links[id].uses.length && !realUses(links[id]).length);
const shelf = ids.filter((id) => realUses(links[id]).length && realUses(links[id]).every((u) => u.kind === 'shelf'));
const thin = ids.filter((id) => new Set(realUses(links[id]).map((u) => u.what)).size === 1 && !shelf.includes(id));
const list = (x: string[]) => x.map((id) => `${name(id)} \`${id}\``).join(', ') || 'none';
p(`- No source: ${list(none)}`);
p(`- No use at all (sale only): ${list(noUse)}`);
p(`- Only ever asked for on a board, otherwise sale only: ${list(asked)}`);
p(`- Only for the curio shelf and the collector: ${shelf.length} curios`);
p(`- A single use (thin): ${thin.map((id) => `${name(id)} (${realUses(links[id])[0].what})`).join('; ')}`);
p(`- A single source: ${ids.filter((id) => links[id].sources.length === 1 && !shelf.includes(id)).map((id) => `${name(id)} (${links[id].sources[0].what})`).join('; ')}`);

h('2. Beasts and bosses');
p('Own: goods that only this kind gives, and uniques only it carries. Alone: no other beast leaves it, but a node, a bench or a shop gives it. (Elites of any kind add a Champion Fang, 35%.)');
p();
for (const d of [...ALL_KINDS].sort((a, b) => levelOfKind(a) - levelOfKind(b))) {
  const { own, alone } = ownThings(d, links);
  p(`- L${levelOfKind(d)} ${d.regional?.title ?? d.name} \`${d.id}\`${d.campOnly ? ' (camp)' : ''}${d.realm ? ' (realm)' : ''}: ${own.length ? `own ${own.map(name).join(', ')}` : '**NOTHING OF ITS OWN**'}${alone.length ? `, alone with ${alone.map(name).join(', ')}` : ''}; leaves ${d.drops.map((r) => `${name(r.id)} ${Math.round(r.chance * 100)}%`).join(', ')}${d.carry ? `; carries ${d.carry}` : ''}`);
}
p();
p(`- Named beasts of places: ${PLACE_BEASTS.map(([d, l]) => `L${l} ${d.name} (${d.drops.map((r) => name(r.id)).join(', ')}, nothing of its own)`).join('; ')}`);
p(`- World bosses: ${WORLD_BOSSES.map((b) => `${b.name} (${ZONES[b.zone].name})`).join(', ')}: all leave the same Colossus Heartstone; ${ownOf(WORLD_BOSSES.map((b) => [b.name, b.id]))}`);
p(`- Rift bosses: ${RIFT_BOSSES.map((b) => b.name).join(', ')}: all the same Rift Embers and horn; ${ownOf([...RIFT_BOSSES.map((b): [string, string] => [b.name, `rift:${b.name}`]), ['any of them', 'rift']])}`);
p(`- Camp leaders: ${CAMP_KINDS.map((k) => `${k.leaderName} (cache of ${name(k.cache.mat)}; unique ${UNIQUES.find((u) => u.campZone === k.zone)?.name ?? 'none'})`).join('; ')}; ${ownOf(CAMP_KINDS.map((k) => [k.leaderName, `camp:${k.zone}`]))}`);
p(`- Hollow Stair wardens: Warden's Splinters and the two cuttings, the same for every biome; ${ownOf([['wardens', 'warden']])}`);

h('3. New things by skill and level');
const unlocks: Record<string, { level: number; what: string }[]> = Object.fromEntries(SKILLS.map((s) => [s.id, []]));
for (const n of NODE_DEFS) unlocks[n.skill].push({ level: n.level, what: n.name });
for (const a of NODE_AIMS) unlocks[NODE_DEF[a.node].skill].push({ level: a.level, what: name(a.id) });
for (const c of CROPS) unlocks.cultivation.push({ level: c.level, what: c.name });
for (const id of ['crop_undercap', 'crop_gloomroot']) unlocks.cultivation.push({ level: levelOf(id, links[id]), what: name(id) });
for (const t of TRAP_TIERS) unlocks.trapping.push({ level: t.level, what: t.name });
for (const w of WARES) unlocks.kilncraft.push({ level: w.level, what: name(w.id) });
for (const r of PLAYER_RECIPES) unlocks[r.skill].push({ level: r.level, what: r.id });
for (const o of Object.values(ENCHANT_OP)) unlocks.enchanting.push({ level: o.level, what: o.name });
for (const d of ALL_KINDS) if (!d.realm) unlocks.combat.push({ level: levelOfKind(d), what: d.name });
const steps = [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60];
p(`| skill | ${steps.slice(0, -1).map((s, i) => `${s}-${steps[i + 1] - 1}`).join(' | ')} | longest waits (levels without a new thing, up to 60) |`);
p(`|---|${steps.map(() => '---').join('|')}|`);
for (const s of SKILLS) {
  const u = unlocks[s.id].sort((a, b) => a.level - b.level);
  const at = [...new Set(u.map((x) => x.level)), 60];
  const gaps: string[] = [];
  for (let i = 1; i < at.length; i++) if (at[i] - at[i - 1] >= 6) gaps.push(`${at[i - 1]} to ${at[i]}`);
  p(`| ${s.name} | ${steps.slice(0, -1).map((lo, i) => u.filter((x) => x.level >= lo && x.level < steps[i + 1]).length || '·').join(' | ')} | ${gaps.join(', ') || 'none'} |`);
}

h('4. Recipes that keep to themselves');
const lone = PLAYER_RECIPES.filter((r) => !skillsTouched(r, links).size);
const one = PLAYER_RECIPES.filter((r) => skillsTouched(r, links).size === 1);
const combat = PLAYER_RECIPES.filter((r) => r.inputs.some((i) => skillOf(links[i.id]) === 'combat'));
p(`- Take nothing from another skill (${lone.length}): ${lone.map((r) => r.id).join(', ') || 'none'}`);
p(`- Touch only one other skill (${one.length} of ${PLAYER_RECIPES.length}): ${one.map((r) => `${r.id} (${[...skillsTouched(r, links)][0]})`).join(', ')}`);
p(`- Take something that beasts mainly give: ${combat.length} of ${PLAYER_RECIPES.length}. By the beast's good: ${[...new Set(combat.flatMap((r) => r.inputs.map((i) => i.id)))].filter((id) => skillOf(links[id]) === 'combat').map((id) => `${name(id)} ${combat.filter((r) => r.inputs.some((i) => i.id === id)).length}`).join(', ')}`);
p();
p('Inputs that come mainly from each skill, by the crafting skill that takes them (recipes):');
p();
const makers = [...new Set(PLAYER_RECIPES.map((r) => r.skill))];
const givers = [...SKILLS.map((s) => s.id as string), 'seasons', 'croft', 'shop', 'finds'].filter((g) => ids.some((id) => skillOf(links[id]) === g));
p(`| takes from | ${makers.join(' | ')} |`);
p(`|---|${makers.map(() => '---').join('|')}|`);
for (const g of givers) p(`| ${g} | ${makers.map((m) => PLAYER_RECIPES.filter((r) => r.skill === m && r.inputs.some((i) => skillOf(links[i.id]) === g)).length || '·').join(' | ')} |`);

h('5. Quests');
p(`- Goods no quest ever names (${ids.filter((id) => !links[id].uses.some((u) => u.kind === 'quest')).length}): ${list(ids.filter((id) => !id.startsWith('cur_') && !links[id].uses.some((u) => u.kind === 'quest')))}`);

h('6. Prices and effort');
p('Coin a minute at base value (the shop counter pays 35%). Gathering: the plain work of the node. Crafting: what the recipe adds to its inputs, for each minute at the bench.');
p();
for (let b = 0; b < 4; b++) {
  const rows = ids.flatMap((id) => links[id].sources.filter((s) => (s.kind === 'node' || s.kind === 'dig') && s.secs && bandOf(s.level!) === b).map((s) => `${name(id)} ${Math.round((MAT[id].baseValue / s.secs!) * 60)}`));
  p(`- Gathered, ${bandName(b)}: ${rows.join(', ')}`);
}
p();
const margins = PLAYER_RECIPES.filter((r) => r.outMat).map((r) => {
  const inn = r.inputs.reduce((s, i) => s + i.qty * MAT[i.id].baseValue, 0);
  const got = r.outMat!.qty * MAT[r.outMat!.id].baseValue;
  return { r, inn, got, ratio: got / inn, min: ((got - inn) / r.time) * 60 };
});
p(`- Recipes that lose value: ${margins.filter((m) => m.ratio < 1).map((m) => `${m.r.id} (${m.inn}g in, ${m.got}g out)`).join(', ') || 'none'}`);
p(`- Recipes that more than double it: ${margins.filter((m) => m.ratio > 2).map((m) => `${m.r.id} (x${m.ratio.toFixed(1)})`).join(', ') || 'none'}`);
p(`- Value added, middle of each skill: ${makers.map((m) => { const x = margins.filter((q) => q.r.skill === m).map((q) => q.ratio).sort((a, b) => a - b); return x.length ? `${m} x${x[Math.floor(x.length / 2)].toFixed(2)}` : ''; }).filter(Boolean).join(', ')}`);
const cost = coinCost();
p(`- Bought at the shop, worked and sold back over the counter at a gain: ${ids.filter((id) => counterPrice(id) > cost[id]).map((id) => `${name(id)} (costs ${cost[id].toFixed(1)}g, sells for ${counterPrice(id)}g)`).join(', ') || 'none'}`);
p(`- Rows of the item book that adventurers leave to players (under 1.25 times what goes in): ${margins.filter((m) => BOOK_ROWS.has(m.r) && m.ratio < 1.25).map((m) => `${m.r.id} (x${m.ratio.toFixed(2)})`).join(', ') || 'none'}`);
const dear = PATTERNS.map((x) => {
  const inn = Object.entries(x.in).reduce((v, [id, n]) => v + n * MAT[id].baseValue, 0);
  return { x, inn, sells: pieceWorth(RECIPE[x.id], x.level + 12) };
}).filter((d) => d.inn > d.sells);
if (PATTERNS.length) p(`- Patterns whose goods are worth more than a plain piece a practised maker sells: ${dear.map((d) => `${d.x.name} (${d.inn}g in, ${d.sells}g out)`).join(', ') || 'none'}`);
p(`- Goods that breed by going round recipes: ${breeders().join(', ') || 'none'}`);

h('7. Every good, by level and skill');
for (let b = 0; b < 4; b++) {
  const here = ids.filter((id) => bandOf(levelOf(id, links[id])) === b);
  p(`### ${bandName(b)[0].toUpperCase()}${bandName(b).slice(1)} (${here.length})`);
  for (const g of [...new Set(here.map((id) => skillOf(links[id])))].sort()) {
    p();
    p(`**${g}**`);
    p();
    for (const id of here.filter((x) => skillOf(links[x]) === g)) p(line(id, links[id]));
  }
  p();
}
if (unread.length) (h('Tables that name goods and that this audit does not read (scripts/lib/itemgraph.ts WALKED)'), unread.forEach((u) => p(`- ${u}`)));

const text = out.join('\n') + '\n';
if (arg[0]) (writeFileSync(arg[0], text), console.log(`${arg[0]}: ${out.length} lines; no source ${none.length}, no use ${noUse.length}, board only ${asked.length}, unread ${unread.length}`));
else console.log(text);
