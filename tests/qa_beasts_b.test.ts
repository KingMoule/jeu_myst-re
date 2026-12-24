// QA of monster lore, release B (docs/design/monster-lore.md §2.5, §2.7, §3): many paid kills counted apart against what the page
// says, on the solo map and on a realm; what only players get; carried uniques; hearsay; what an elite pays; old saves; the page a
// client of a server is shown; the two recipes. Release A's own scenarios are in qa_beasts.test.ts.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { beastAt, BEAST_TUNING, oddsWords } from '../src/data/beastlore';
import { ELITE_LOOT, ELITE_MIN_LEVEL } from '../src/data/elites';
import { DROP_BASES, MAT } from '../src/data/items';
import { MONSTER, type MonsterDef } from '../src/data/monsters';
import { RECIPE } from '../src/data/recipes';
import { UNIQUE } from '../src/data/uniques';
import { mine } from '../src/game/actor';
import { beastPage } from '../src/game/beastlore';
import { BEAST_FIND_GAP } from '../src/game/chatdirector';
import { applyElite } from '../src/game/elites';
import { Game, type Monster } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { LEAN } from '../src/game/loot';
import { HARNESS_START, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { spawnRealm2 } from '../src/game/regionals';
import { migrate, newGame, saveJson, unpackSave } from '../src/game/save';
import { itemRarityName } from '../src/game/sets';
import { tele } from '../src/game/telemetry';
import { RealmView, bindGame } from '../src/net/realmview';
import { ROWS_BEFORE } from './beast-rows-before';
import { WICK, as, layOut, open, v1, viewer } from './s36-kit';

const undo: (() => unknown)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const f of undo.splice(0).reverse()) await f();
});

const KINDS = Object.values(MONSTER);
const WILD = KINDS.filter((d) => !d.regional);
const NAMED = KINDS.filter((d) => d.regional);

/** A solo game with every roll seeded. */
function solo(seed: number): Game {
  const g = new Game(newGame('Wick', seed), seed);
  g.r = new RNG(seed);
  g.sim.r = new RNG(seed + 1);
  return g;
}

/** A beast beside the acting player, theirs alone; `elite`: with a mark and a name. */
function beast(g: Game, def: MonsterDef, level: number, elite = false): Monster {
  const m = def.regional ? spawnRealm2(g, def.id, g.p.x, g.p.y, level) : g.spawnLoose(def, level, g.p.x, g.p.y);
  if (elite && !m.elite) applyElite(m, ['hardened'], 'X the Stubborn');
  m.contrib.clear();
  m.contrib.set(g.actor.ref, m.maxHp);
  return m;
}

/** What one paid kill left: goods by id, gear by its base, uniques by their id. The world is left as it was. */
function slay(g: Game, m: Monster): { goods: Map<string, number>; gear: string[]; uniques: string[] } {
  const from = new Set(g.loot);
  g.killMonster(m, g.actor.ref);
  const out = { goods: new Map<string, number>(), gear: [] as string[], uniques: [] as string[] };
  for (const l of g.loot) {
    if (from.has(l) || !l.entry) continue;
    if (l.entry.kind === 'mat') out.goods.set(l.entry.id, (out.goods.get(l.entry.id) ?? 0) + l.entry.qty);
    else if (l.entry.item.uniqueId) out.uniques.push(l.entry.item.uniqueId);
    else if (!l.entry.item.setId) out.gear.push(l.entry.item.base);
  }
  const at = g.monsters.indexOf(m);
  if (at >= 0) g.monsters.splice(at, 1);
  g.loot = g.loot.filter((l) => from.has(l));
  g.floaters.length = 0;
  return out;
}

/** Within `s` standard errors of `p` over `n` tries. */
const near = (hits: number, n: number, p: number, what: string, s = 4.5) => expect(Math.abs(hits / n - p), `${what}: ${hits} of ${n}, ${p}`).toBeLessThan(s * Math.sqrt((p * (1 - p)) / n) + 1e-9);

/** A long hunt of each of `kinds`, `n` kills each: the goods against the page's odds, the gear against its favourites. */
function hunt(g: Game, kinds: MonsterDef[], n: number) {
  let [pieces, favoured, expected] = [0, 0, 0];
  for (const def of kinds) {
    const fell: Record<string, number> = {};
    const gear: string[] = [];
    for (let i = 0; i < n; i++) {
      const got = slay(g, beast(g, def, 20));
      for (const id of got.goods.keys()) fell[id] = (fell[id] ?? 0) + 1;
      gear.push(...got.gear);
      expect(got.uniques, `${def.id}: no plain beast leaves a unique`).toEqual([]);
    }
    (g.p.beasts ??= {})[def.id] = beastAt(def)[4];
    const page = beastPage(g, def.id)!;
    for (const box of page.boxes) {
      const row = def.drops.find((r) => r.id === box.id);
      if (box.what !== 'good' || !row) continue;
      expect(box.often, `${def.id} ${row.id}`).toBe(oddsWords(row.chance));
      near(fell[row.id] ?? 0, n, row.chance, `${def.id} ${row.id}`);
      if (fell[row.id]) expect(typeof g.p.beastSeen![def.id][row.id], `${def.id} ${row.id}`).toBe('number');
    }
    // the page's gear is the kind's lean, and nothing else it says it favours
    const said = page.boxes.filter((b) => b.what === 'gear').map((b) => b.id!);
    expect(said).toEqual(def.lean);
    const weight = (id: string) => (['ring', 'amulet'].includes(DROP_BASES.find((b) => b.id === id)!.slot) ? 0.5 : 1);
    const all = DROP_BASES.reduce((s, b) => s + weight(b.id) * (said.includes(b.id) ? LEAN : 1), 0);
    const share = said.reduce((s, id) => s + weight(id) * LEAN, 0) / all;
    pieces += gear.length;
    favoured += gear.filter((b) => said.includes(b)).length;
    expected += gear.length * share;
  }
  near(favoured, pieces, expected / pieces, 'favoured gear');
  // (three times the plain share: a favourite is felt)
  expect(favoured / pieces).toBeGreaterThan(0.25);
}

describe('monster lore, QA of release B', () => {
  it('solo: over 600 paid kills of every kind, each good falls as often as its page says, and the gear leans as it says', () => {
    // (a hoarwisp comes apart as it dies: its halves pay again, counted elsewhere)
    hunt(solo(21), WILD.filter((d) => d.behavior !== 'split'), 600);
  }, 60_000);

  it('a named beast: its goods as its page says, never two of its uniques at once, Gristlejaw\'s by its flat odds alone', () => {
    const g = solo(22);
    for (const def of NAMED) {
      const n = 400;
      const own = UNIQUE[def.carry!].regional === def.id;
      let [carried, twice] = [0, 0];
      for (let i = 0; i < n; i++) {
        const got = slay(g, beast(g, def, 30));
        for (const r of def.drops) expect(got.goods.has(r.id), `${def.id} ${r.id}`).toBe(true); // (as an elite: every row, sure)
        const k = got.uniques.filter((u) => u === def.carry).length;
        carried += k ? 1 : 0;
        twice += k > 1 ? 1 : 0;
        // nobody else's signature ever
        for (const u of got.uniques) expect(!UNIQUE[u].regional || u === def.carry, `${def.id} ${u}`).toBe(true);
      }
      if (own) {
        near(carried, n, 0.2, def.id);
        expect(twice, def.id).toBe(0);
        // (no count is kept of what has flat odds)
        expect(g.p.beastDry?.[def.id], def.id).toBeUndefined();
      } else {
        // 3%, and 1% more a kill since: one in 11 or so (and the elites' general roll besides)
        expect(carried / n, def.id).toBeGreaterThan(0.06);
        expect(carried / n, def.id).toBeLessThan(0.16);
        expect(twice, def.id).toBeLessThanOrEqual(1);
      }
    }
  }, 60_000);

  it('a carried unique comes to the elites of its kind: at their count\'s pace there, at the general roll\'s from any other elite, never from one too low', () => {
    const g = solo(23);
    const n = 1500;
    const carriers = WILD.filter((d) => d.carry);
    const others = WILD.filter((d) => !d.carry && d.behavior !== 'split').slice(0, 6);
    for (const def of carriers.filter((d) => d.behavior !== 'split')) {
      let got = 0;
      for (let i = 0; i < n; i++) got += slay(g, beast(g, def, 45, true)).uniques.includes(def.carry!) ? 1 : 0;
      expect(n / got, def.id).toBeGreaterThan(20);
      expect(n / got, def.id).toBeLessThan(45);
      expect(typeof g.p.beastSeen![def.id][def.carry!], def.id).toBe('number');
    }
    // no carrier: 1% of any of the general pool, and no count kept
    let any = 0;
    for (const def of others) for (let i = 0; i < n; i++) any += slay(g, beast(g, def, 45, true)).uniques.length;
    expect(any / (n * others.length)).toBeGreaterThan(0.006);
    expect(any / (n * others.length)).toBeLessThan(0.016);
    for (const def of others) expect(g.p.beastDry![def.id], def.id).toBeUndefined();
    // too low to hold it: no roll, no count
    const low = solo(24);
    for (const def of carriers) {
      const level = UNIQUE[def.carry!].minIlvl - 2;
      if (level < ELITE_MIN_LEVEL) continue;
      for (let i = 0; i < 60; i++) expect(slay(low, beast(low, def, level, true)).uniques, def.id).not.toContain(def.carry);
      expect(low.p.beastDry?.[def.id], def.id).toBeUndefined();
    }
  }, 60_000);

  it('elites do not overpay: the goods of one are worth no more than under the rule and rows of before, by much', () => {
    const g = solo(25);
    const n = 300;
    const rich: string[] = [];
    let [sum, sumBefore, parts] = [0, 0, 0];
    for (const def of WILD.filter((d) => d.behavior !== 'split')) {
      let [worth, part] = [0, 0];
      for (let i = 0; i < n; i++)
        for (const [id, q] of slay(g, beast(g, def, 30, true)).goods) {
          const row = def.drops.find((r) => r.id === id);
          if (row?.late) part += q * MAT[id].baseValue;
          else if (row) worth += q * MAT[id].baseValue;
        }
      worth /= n;
      parts += part / n;
      // before: the plain roll of every row, then every row sure at twice its most
      const before = ROWS_BEFORE[def.id].reduce((s, r) => s + (r.chance * ((r.min + r.max) / 2) + r.max * ELITE_LOOT.matMul) * MAT[r.id].baseValue, 0);
      sum += worth;
      sumBefore += before;
      // (a hedge bandit's goods were a few coppers, the worst of its land: §3.6 raises them on purpose, by 15 g an elite)
      if (worth > before * 1.25 && !(def.id === 'bandit' && worth < before + 20)) rich.push(`${def.id} ${before.toFixed(0)} > ${worth.toFixed(0)}`);
    }
    expect(rich).toEqual([]);
    expect(sum / sumBefore).toBeLessThan(1.05);
    // (the item book's part comes on top, by its own rule: three times the odds from an elite, items2.md §1.1; a few coins on the whole)
    expect(parts / sumBefore).toBeLessThan(0.05);
  }, 60_000);

  it('a player\'s own rows never reach an adventurer: last blows beside the player, elites, and a day offline', () => {
    const g = solo(26);
    const sim = g.sim as any;
    const OWN = new Set(WILD.flatMap((d) => d.drops.filter((r) => r.own).map((r) => r.id)));
    // (the item book's parts are theirs too, at a quarter of the player's odds, items2.md §1.1: too rare for every one to fall in this many kills)
    const theirs = new Set(WILD.flatMap((d) => d.drops.filter((r) => !r.own && !r.late).map((r) => r.id)));
    const parts = new Set(WILD.flatMap((d) => d.drops.filter((r) => r.late).map((r) => r.id)));
    let pays = 0;
    const leaks = new Set<string>();
    const got = new Set<string>();
    const pay = sim.rewardAgentKill.bind(sim);
    const give = g.giveMat.bind(g);
    let paying: MonsterDef | undefined;
    const check = (id: string) => (got.add(id), paying && !paying.drops.some((r) => r.id === id && !r.own) && OWN.has(id) && leaks.add(`${paying.id} ${id}`));
    g.giveMat = (who: string, id: string, q: number) => (paying && check(id), give(who, id, q));
    // (what a found piece gives when they break it down is theirs, and no row of the beast)
    const broken: Record<string, number> = {};
    const loot = sim.partyLoot.bind(sim);
    sim.partyLoot = (x: any, it: any) => {
      const [was, kind] = [{ ...x.bag }, paying];
      paying = undefined;
      const out = loot(x, it);
      paying = kind;
      for (const id of OWN) broken[id] = (broken[id] ?? 0) + (x.bag[id] ?? 0) - (was[id] ?? 0);
      return out;
    };
    sim.rewardAgentKill = (...a: any[]) => {
      const bag = { ...a[0].bag };
      for (const id of OWN) broken[id] = 0;
      paying = a[8];
      const out = pay(...a);
      if (paying) for (const [id, q] of Object.entries(a[0].bag as Record<string, number>)) if (q > (bag[id] ?? 0) + (broken[id] ?? 0)) check(id);
      paying = undefined;
      pays++;
      return out;
    };
    const [a, b] = g.s.agents;
    for (const x of [a, b]) sim.setOnline(x, true);
    for (const def of WILD)
      for (let i = 0; i < 40; i++) {
        const m = beast(g, def, 30, i % 4 === 0);
        m.contrib.clear();
        m.contrib.set(a.id, m.maxHp);
        const from = g.loot.length;
        g.killMonster(m, a.id);
        expect(g.loot.length, def.id).toBe(from); // (and nothing for the player who only watched)
        g.monsters = g.monsters.filter((o) => o !== m);
      }
    expect(pays).toBeGreaterThanOrEqual(WILD.length * 40);
    const live = pays;
    g.sim.catchUp(24 * 3600);
    expect(pays).toBeGreaterThan(live + 100);
    expect([...leaks]).toEqual([]);
    // (while their own part of the new rows does reach them)
    expect([...theirs].filter((id) => !got.has(id))).toEqual([]);
    expect([...parts].some((id) => got.has(id))).toBe(true);
  }, 60_000);

  it('hearsay: every name in the notes is of one who had just had the thing there, said once a while at most, and never of a kind not met', () => {
    const g = solo(27);
    const sim = g.sim as any;
    const agents = g.s.agents.slice(0, 6);
    for (const x of g.s.agents) sim.setOnline(x, agents.includes(x));
    for (const a of agents) [a.x, a.y] = [g.p.x + 2, g.p.y];
    const met = WILD.filter((_, i) => i % 4 !== 0);
    g.p.beasts = Object.fromEntries(met.map((d) => [d.id, 1]));
    const lines: { t: number; from: string; text: string }[] = [];
    const find = sim.director.beastFind.bind(sim.director);
    const truth: string[] = [];
    let asked = 0;
    sim.director.beastFind = (a: any, item: string, mob: string) => {
      asked++;
      const said = find(a, item, mob);
      if (said) lines.push({ t: g.now, from: a.name, text: `${item}|${mob}` });
      return said;
    };
    const seen = new Set<string>();
    g.on('chat', (c: { text: string }) => {
      for (const d of WILD) if (d.carry && c.text.includes(`[${UNIQUE[d.carry].name}]`)) truth.push(`${d.id} ${d.carry} ${c.text}`);
    });
    const span = 6000;
    for (let i = 0; i < span; i++) {
      g.s.time += 1;
      const a = agents[i % agents.length];
      const def = WILD[(i * 7) % WILD.length];
      const bag = { ...a.bag };
      const m = beast(g, def, 45, i % 5 === 0);
      m.contrib.clear();
      const was = JSON.stringify(g.p.beastSeen?.[def.id] ?? {});
      sim.onAgentKill(a.id, m);
      g.monsters = g.monsters.filter((o) => o !== m);
      const now = (g.p.beastSeen?.[def.id] ?? {}) as Record<string, string>;
      for (const [id, who] of Object.entries(now)) {
        if (JSON.parse(was)[id] !== undefined) continue;
        seen.add(`${def.id} ${id}`);
        expect(who, `${def.id} ${id}`).toBe(a.name);
        if (UNIQUE[id]) expect(truth.some((t) => t.startsWith(`${def.id} ${id} ${a.name} found ${itemRarityName({ uniqueId: id } as never)}`)), `${def.id} ${id}`).toBe(true);
        else {
          expect((a.bag[id] ?? 0) > (bag[id] ?? 0), `${def.id} ${id}: ${who} had none`).toBe(true);
          const r = def.drops.findIndex((x) => x.id === id);
          expect(r > 0 && !def.drops[r].own && def.drops[r].chance <= BEAST_TUNING.hearsay, `${def.id} ${id}`).toBe(true);
        }
      }
    }
    expect(lines.length).toBeGreaterThan(5);
    expect(asked).toBeGreaterThan(lines.length); // (most finds go untold)
    expect(lines.length).toBeLessThanOrEqual(span / BEAST_FIND_GAP + 1);
    for (let i = 1; i < lines.length; i++) expect(lines[i].t - lines[i - 1].t).toBeGreaterThanOrEqual(BEAST_FIND_GAP);
    expect(seen.size).toBeGreaterThan(2);
    for (const k of Object.keys(g.p.beastSeen ?? {})) expect(met.some((d) => d.id === k), k).toBe(true);
    // far away, or in a catch-up: nobody hears
    for (const a of agents) [a.x, a.y] = [g.p.x + 200, g.p.y];
    const n = lines.length;
    for (let i = 0; i < 400; i++) ((g.s.time += 1), sim.onAgentKill(agents[0].id, beast(g, MONSTER.boar, 10)));
    expect(lines.length).toBe(n);
  }, 60_000);

  it('an old save opens with its pages, and one of release A keeps its notes, gains the new boxes and numbers its next first', () => {
    const packed: string = JSON.parse(readFileSync(new URL('./fixtures/save-v1-quests.json', import.meta.url), 'utf8'));
    const old = () => migrate(JSON.parse(unpackSave(packed)));
    const g0 = new Game(old(), 3);
    const kills = mine(g0).tele?.p?.kills ?? {};
    for (const d of KINDS) expect(!!beastPage(g0, d.id), d.id).toBe((kills[d.id] ?? 0) + (kills[d.id + '*'] ?? 0) >= 1);
    // before the notes: its kills are its credit
    const s = old();
    for (const k of ['beasts', 'beastSeen', 'beastDry'] as const) delete s.player[k];
    const g1 = new Game(s, 3);
    delete g1.p.beasts;
    delete g1.p.beastSeen;
    Object.assign(tele(mine(g1)).p.kills, { golem: 90, 'golem*': 2 });
    const g2 = new Game(migrate(JSON.parse(saveJson(g1.s))), 3);
    expect(g2.p.beasts!.golem).toBe(100);
    expect(beastPage(g2, 'golem')!.boxes.map((b) => [b.what, b.dark])).toEqual([['good', false], ['good', false], ['gear', false], ['gear', false], ['unique', true]]);
    // release A: a mere list of goods, one of a row the kind does not have (let go on load)
    const a = old();
    a.player.beasts = { golem: 20, wolf: 60 };
    a.player.beastSeen = { golem: { cinder: 2, ore_star: 7 }, wolf: { hide: 0 } } as never;
    delete a.player.beastDry;
    Object.assign((a.tele!.p.kills as Record<string, number>), { golem: 20, wolf: 60 });
    const g = new Game(migrate(JSON.parse(saveJson(a))), 3);
    expect(g.p.beastSeen).toEqual({ golem: { cinder: 2 }, wolf: { hide: 0 } });
    expect(g.p.beasts).toEqual({ golem: 20, wolf: 60 });
    const page = beastPage(g, 'golem')!;
    expect(page.boxes[0]).toMatchObject({ id: 'cinder', from: 'Your 2nd ash golem', dark: false });
    expect(page.boxes.slice(1).every((b) => b.dark)).toBe(true);
    // the next first is its own number: the kill of the kind it is
    vi.spyOn(g.r, 'chance').mockReturnValue(true);
    slay(g, beast(g, MONSTER.golem, 40, true));
    vi.restoreAllMocks();
    const seen = g.p.beastSeen!.golem;
    expect([seen.cinder, seen.ore_cobalt, seen[MONSTER.golem.carry!]]).toEqual([2, 21, 21]);
    const back = new Game(migrate(JSON.parse(saveJson(g.s))), 3);
    expect([back.p.beasts, back.p.beastSeen, back.p.beastDry]).toEqual([g.p.beasts, g.p.beastSeen, g.p.beastDry]);
  });

  it('a realm: its goods fall as the page says; the client shown it reads the very page the server holds, hearsay and count and all', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hm-qabeastb-'));
    undo.push(() => rmSync(dir, { recursive: true, force: true }));
    await layOut(dir, v1());
    const o = await open(dir, { folk: 0 });
    undo.push(() => o.close());
    await o.host.join(WICK, 'Wick');
    const kinds = ['lampmoth', 'stonebrow_ram', 'siltcoil', 'bandit', 'golem', 'snowheaver'];
    as(o.host, WICK, (g) => {
      const kept = g.r;
      g.r = new RNG(28);
      for (const k of ['beasts', 'beastSeen', 'beastDry'] as const) delete g.p[k];
      hunt(g, kinds.map((k) => MONSTER[k]), 500);
      for (let i = 0; i < 40; i++) slay(g, beast(g, MONSTER.golem, 45, true));
      g.p.beasts = { ...g.p.beasts, wolf: 60, husk: 15, bandit: 1 };
      (g.p.beastSeen ??= {}).husk = { u_mournspike: 'Wren Tallow' };
      g.r = kept;
    });
    const socket = viewer(o.host, WICK);
    const view = new RealmView();
    view.apply({ t: 'snap', d: JSON.parse(JSON.stringify(socket.snap())) });
    const cfg = harnessRealm();
    const state = harnessState(view.player!.name);
    state.player = view.player!;
    state.time = view.time;
    const c = new Game(state, undefined, cfg, buildHarnessWorld(cfg, HARNESS_START, view.sites.plan as never));
    bindGame(c, view, { send: () => {} });
    const same = () => {
      for (const d of KINDS) {
        const theirs = as(o.host, WICK, (g) => JSON.stringify(beastPage(g, d.id)));
        expect(JSON.stringify(beastPage(c, d.id)), d.id).toBe(theirs);
      }
    };
    same();
    expect(beastPage(c, 'husk')!.boxes.find((b) => b.what === 'unique')).toMatchObject({ told: true, from: 'Wren Tallow had one' });
    // an elite more: its count and its first pieces come with the next frame
    as(o.host, WICK, (g) => slay(g, beast(g, MONSTER.troll, 45, true)));
    view.apply({ t: 'd', d: JSON.parse(JSON.stringify(socket.frame())) } as never);
    expect(c.p.beasts!.troll).toBe(5);
    same();
    expect(o.errors).toEqual([]);
  }, 60_000);

  it('the two recipes: known at their level and not before, made at their station, and no way to coin at a shop', () => {
    const g = solo(29);
    for (const [id, level] of [['tan_cure_coil', 15], ['brew_shardphilter', 45]] as const) {
      const r = RECIPE[id];
      expect([r.level, !!r.outMat], id).toEqual([level, true]);
      const at = g.world.stations.find((s) => s.id === r.station)!;
      [g.p.x, g.p.y] = [at.x + 0.5, at.y + 1.5];
      expect(g.nearStation(r.station), id).toBe(true);
      for (const i of r.inputs) addMat(g.p.inv, i.id, i.qty * 2);
      g.p.xp[r.skill] = 0;
      g.craftStart(id, 2);
      expect(g.action, id).toBeNull();
      const real = g.level.bind(g);
      const lv = vi.spyOn(g, 'level').mockImplementation((s) => (s === r.skill ? level : real(s)));
      g.craftStart(id, 2);
      expect(g.action?.type, id).toBe('craft');
      g.invuln = 1e9;
      for (let i = 0; i < 400 && g.action; i++) g.update(0.05);
      expect(countMat(g.p.inv, r.outMat!.id), id).toBeGreaterThanOrEqual(r.outMat!.qty * 2);
      lv.mockRestore();
      g.p.inv.fill(null);
      // the shop sells neither what goes in nor what comes out
      const shop = new Set(g.vendorStock().map((s) => s.id));
      for (const x of [...r.inputs.map((i) => i.id), r.outMat!.id]) expect(shop.has(x), `${id} ${x}`).toBe(false);
    }
  });
});
