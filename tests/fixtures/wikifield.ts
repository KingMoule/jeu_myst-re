import { RNG } from '../../src/core/rng';
import { MAT } from '../../src/data/items';
import { MONSTER, type MonsterDef } from '../../src/data/monsters';
import { SKILLS, xpForLevel } from '../../src/data/skills';
import { QUEST } from '../../src/data/quests';
import { PERSON } from '../../src/data/townsfolk';
import { SETS, UNIQUES } from '../../src/data/uniques';
import { SOLO_REF } from '../../src/game/actor';
import { applyElite } from '../../src/game/elites';
import { Game } from '../../src/game/game';
import { newGame } from '../../src/game/save';
import type { Known } from '../../src/game/wikiknown';
import type { Cell, ListPage, Page, Ref, Table } from '../../src/game/wikitypes';

/** Characters for the tests of the Marchbook's second edition. */

/** A new character's game with an empty field: nothing happens in it by itself. */
export function field(seed = 4102, state = newGame('Wick', seed)): Game {
  const g = new Game(state, seed);
  g.monsters = [];
  g.checkGoals = () => {};
  for (const a of g.s.agents) a.online = false;
  g.r = new RNG(seed);
  return g;
}

/** The same game as the shared realm's core sees it. */
export const inRealm = (g: Game): Game => Object.assign(Object.create(g), { chunked: true }) as Game;

export function levels(g: Game, level: number): Game {
  for (const s of SKILLS) g.p.xp[s.id] = xpForLevel(level);
  return g;
}

/** One kill of the player's own. */
export function fell(g: Game, def: MonsterDef, elite = false): void {
  const m = g.spawnLoose(def, 30, g.p.x, g.p.y);
  if (elite && !m.elite) applyElite(m, ['hardened'], 'X the Stubborn');
  m.contrib.set(SOLO_REF, m.maxHp);
  g.killMonster(m, SOLO_REF);
  g.floaters.length = 0;
}

/** Level 45 in every trade, `kills` of every kind behind them. */
export function veteran(kills = 30, seed = 4102): Game {
  const g = levels(field(seed), 45);
  for (const def of Object.values(MONSTER)) {
    for (let i = 0; i < kills; i++) fell(g, def, i % 10 === 9);
    g.loot = [];
    g.monsters = [];
  }
  return g;
}

// ------------------------------------------------------------------ what holds for every page

/** A list as a page, for the checks below (a station's lead names it in bold; the others need not). */
export const asPage = (l: ListPage): Page => ({
  ...l, lead: l.lead.includes('**') ? l.lead : `**${l.entry.title}** ${l.lead}`,
  sections: l.table.rows.length ? [{ id: 't', title: '', table: l.table }] : [], nav: [], see: [], cats: [],
});

const refsIn = (c: Cell): Ref[] => (Array.isArray(c) ? c : c && typeof c === 'object' && 'id' in c ? [c] : []);
const cellText = (c: Cell): string => (c === null ? '' : typeof c !== 'object' ? String(c) : Array.isArray(c) ? c.map((r) => r.text).join(', ') : 'chips' in c ? c.chips.map((n) => MAT[n.id].name).join(', ') : 'line' in c ? c.line : c.text);
const tablesOf = (p: Page): Table[] => p.sections.flatMap((s) => (s.table ? [s.table] : []));

/** Every link of a page. */
export function linksOf(p: Page): Ref[] {
  const cells = [...p.facts.map((f) => f.value), ...tablesOf(p).flatMap((t) => t.rows.flatMap((r) => r.cells)), ...p.sections.flatMap((s) => (s.boxes ?? []).flatMap((b) => b.facts.map((f) => f.value)))];
  const said = [p.lead, ...p.sections.map((s) => s.text ?? ''), ...cells.flatMap((c) => (c && typeof c === 'object' && 'line' in c ? [c.line] : []))].flatMap((t) => [...t.matchAll(/\[\[([^|\]]+)\|([^\]]+)\]\]/g)].map(([, id, text]) => ({ id, text })));
  return [...p.crumbs, ...p.see, ...p.cats, ...p.nav.flatMap((n) => n.rows.flatMap((r) => r.refs)), ...cells.flatMap(refsIn), ...said].filter((r) => r.id);
}
/** All a page says, a line for each cell, but for the game's own description (`desc`). */
export function textOf(p: Page): string {
  return [
    p.entry.title, p.entry.under, p.lead, p.stub, ...p.crumbs.map((r) => r.text), ...p.see.map((r) => r.text), ...p.cats.map((r) => r.text),
    ...p.facts.flatMap((f) => [f.label, cellText(f.value)]),
    ...p.sections.flatMap((s) => [s.title, s.text, s.stub, ...(s.boxes ?? []).flatMap((b) => [b.title, ...b.facts.flatMap((f) => [f.label, cellText(f.value)])]), ...[s.table?.note ?? []].flat(), ...(s.table?.cols ?? []).map((c) => c.title), ...(s.table?.rows ?? []).flatMap((r) => r.cells.map(cellText))]),
    ...p.nav.flatMap((n) => [n.title, ...n.rows.flatMap((r) => [r.label, ...r.refs.map((x) => x.text)])]),
  ].filter(Boolean).join('\n').replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, '$1').replace(/\*\*/g, '');
}
/** What is wrong with a page, whatever its kind: nothing, or a line for each. */
export function faultsOf(k: Known, p: Page): string[] {
  const out: string[] = [];
  const text = textOf(p);
  if (/undefined|NaN|\[object|Infinity/.test(text)) out.push('a word that is none');
  for (const r of linksOf(p)) if (r.id !== 'home' && !k.entries.has(r.id)) out.push(`dead link ${r.id}`);
  if (!p.lead.includes(`**${p.entry.title}**`)) out.push('the lead has no title');
  if (new Set(p.sections.map((s) => s.id)).size !== p.sections.length) out.push('two sections of one id');
  for (const s of p.sections) if (!s.words && !s.text && !s.stub && !s.boxes?.length && !s.table?.rows.length) out.push(`empty section ${s.id}`);
  for (const t of tablesOf(p)) {
    for (const r of t.rows) if (r.cells.length !== t.cols.length) out.push(`${t.id}: ${r.cells.length} cells for ${t.cols.length} columns`);
    if (t.sort && !t.cols.some((c) => c.key === t.sort!.replace('-', ''))) out.push(`${t.id} sorts by no column`);
    const ids = t.rows.flatMap((r) => (r.id ? [r.id] : []));
    if (new Set(ids).size !== ids.length) out.push(`${t.id} has two rows of one id`);
  }
  return out;
}
/** Names a page must not hold: of goods, beasts, great ones, uniques, sets and their pieces, people and quests that are neither known nor in the player's own record. */
export function strangersIn(g: Game, k: Known, p: Page): string[] {
  const p0 = g.p;
  const had = new Set(Object.values(p0.spoils ?? {}).flatMap((s) => Object.keys(s)));
  const names = [
    ...Object.values(MAT).filter((m) => !k.entries.has(`item.${m.id}`) && !had.has(m.id)).map((m) => m.name),
    ...Object.values(MONSTER).filter((m) => !k.entries.has(`beast.${m.id}`)).map((m) => m.name),
    ...UNIQUES.filter((u) => !had.has(u.id) && !k.entries.has(`unique.${u.id}`)).map((u) => u.name),
    ...SETS.flatMap((s) => [...(k.entries.has(`set.${s.id}`) || had.has(s.id) ? [] : [s.name]), ...s.pieces.filter((x) => !k.had.has(`${s.id}.${x.base}`)).map((x) => x.name)]),
    // (the archivist signs the notes: every reader has his name from the first page)
    ...Object.entries(PERSON).filter(([id]) => id !== 'registrar' && !k.entries.has(`person.${id}`)).map(([, x]) => x.name),
    ...Object.values(QUEST).filter((q) => !k.entries.has(`quest.${q.id}`)).map((q) => q.title),
  ];
  // (a known name may hold a strange one: "Wolf" in "Wolf Pelt")
  let text = textOf(p);
  for (const t of [...k.entries.values()].map((e) => e.title).sort((a, b) => b.length - a.length)) text = text.split(t).join('~');
  return names.filter((n) => new RegExp(`(^|[^\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'u').test(text));
}
