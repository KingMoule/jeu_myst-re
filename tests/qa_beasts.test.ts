// QA of monster lore, release A (docs/design/monster-lore.md): what the pages claim against the worlds as they are, the record against a
// long hunt counted apart, what each of two clients is sent, a restart, a player away, an old save. Release B (the rows, the gear, the uniques, the tellings): by rank here, the rest in qa_beasts_b.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { beastAt, ELITE_MARKS } from '../src/data/beastlore';
import { BEHAVIOR_HINTS, MONSTER } from '../src/data/monsters';
import { REALM2_REGIONS } from '../src/data/realm2';
import { UNIQUES } from '../src/data/uniques';
import { SOLO_REF, mine } from '../src/game/actor';
import { applyElite } from '../src/game/elites';
import { Game, type Monster } from '../src/game/game';
import { buildHarnessWorld, harnessRealm, type RealmGameWorld } from '../src/game/realm/harness';
import { realm2Level, spawnRealm2 } from '../src/game/regionals';
import { migrate, newGame, saveJson } from '../src/game/save';
import { haulOf } from '../src/game/spoils';
import { tele } from '../src/game/telemetry';
import { article, sourcesOf } from '../src/game/wiki';
import { prepareTown } from '../src/game/realm/townview';
import { townWire } from '../src/game/townkit';
import { BRYN, WICK, as, layOut, open, v1, viewer } from './s36-kit';

const undo: (() => unknown)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const f of undo.splice(0).reverse()) await f();
});

const KINDS = Object.values(MONSTER);
/** The page of `kind` at `rank` for a player who has met nothing else: its levels, its lands and camps, its nearest hunt. */
function pageAt(g: Game, kind: string, rank: number) {
  g.p.beasts = { [kind]: beastAt(MONSTER[kind])[rank] };
  const v = article(g, `beast.${kind}`)!;
  const ground = v.notes.find((n) => n.title === 'Its ground')?.lines ?? [];
  return {
    v,
    levels: ground.find((l) => /^Level \d/.test(l.text))?.text ?? '',
    where: ground.filter((l) => !l.mark && !/^Level \d/.test(l.text)).map((l) => l.text).join('; '),
    at: ground.find((l) => l.mark),
  };
}
/** "Level 7 and up", "Level 2-8", "Level 14". */
function claimed(levels: string): [number, number] {
  const m = /^Level (\d+)(?:-(\d+))?( and up)?$/.exec(levels)!;
  return [+m[1], m[3] ? Infinity : +(m[2] ?? m[1])];
}

describe('monster lore, QA of release A', () => {
  it('the solo map: no beast stands outside the levels its page gives', () => {
    const g = new Game(newGame('Wick', 3), 3);
    const said = new Map(KINDS.map((d) => [d.id, claimed(pageAt(g, d.id, 2).levels)]));
    for (const m of g.monsters) {
      if (!MONSTER[m.def.id] || m.boss) continue;
      const [lo, hi] = said.get(m.def.id)!;
      expect(m.level >= lo && m.level <= hi, `${m.def.id} of ${m.level}, page ${lo} to ${hi}`).toBe(true);
    }
  });

  it("the shared realm: the levels are its own lands', and the land named is where the kind stands", () => {
    const world = buildHarnessWorld(harnessRealm()) as RealmGameWorld;
    const g = new Game(newGame('Wick', 3), 3);
    Object.defineProperty(g, 'chunked', { value: true });
    const page = new Map(KINDS.map((d) => [d.id, pageAt(g, d.id, 2)]));
    const wrong = new Set<string>();
    const met = new Set<string>();
    for (let y = 0; y < 4096; y += 256)
      for (let x = 0; x < 4096; x += 256) {
        for (const s of world.big.spawnersIn(x, y, x + 256, y + 256)) {
          const p = page.get(s.def.id)!;
          met.add(s.def.id);
          const [lo, hi] = claimed(p.levels);
          if (s.level < lo || s.level > hi) wrong.add(`${s.def.id} of ${s.level}: ${p.levels}`);
          const land = REALM2_REGIONS.find((r) => p.where.split('; ').includes(r.name));
          if (land && land !== REALM2_REGIONS[s.region]) wrong.add(`${s.def.id} in ${REALM2_REGIONS[s.region].name}: ${p.where}`);
        }
      }
    expect([...wrong]).toEqual([]);
    expect(met.size).toBeGreaterThan(30);
    // (the named beasts have no hunting ground to show: their land is all the page can say, and it was the wrong one)
    expect(page.get('hackthorn')!.where).toBe('Briarholt');
    expect(page.get('gristlejaw')!.where).toBe('Sallowmere Levels');
    expect(page.get('toad')!.where).toBe('');
    expect(page.get('mud_gulper')!.where).toBe('Gulper Wallow');
  }, 60_000);

  it("the creatures of v0.222.0 have their trick and their land", () => {
    const g = new Game(newGame('Wick', 3), 3);
    Object.defineProperty(g, 'chunked', { value: true });
    const lands = { lampmoth: 'Mirefen', thrumgill: 'Mirefen', ashrunner: 'Ashen Reach', ashbanner_vell: 'Ashen Reach' };
    for (const [id, land] of Object.entries(lands)) {
      const p = pageAt(g, id, 2);
      expect(p.v.notes[0].lines[0].text, id).toBe(BEHAVIOR_HINTS[MONSTER[id].behavior!]);
      expect(p.where, id).toBe(land);
    }
  });

  it('a signature unique is on its kind\'s page: never before it falls, and from then on', () => {
    for (const u of UNIQUES.filter((x) => x.regional)) {
      const g = new Game(newGame('Wick', 3), 3);
      const def = MONSTER[u.regional!];
      expect(def.carry).toBe(u.id);
      const page = () => JSON.stringify(pageAt(g, def.id, 4).v);
      expect(page()).not.toContain(u.name);
      const m = spawnRealm2(g, def.id, g.p.x, g.p.y);
      g.r.chance = () => true;
      // (the whole kill: its record is open while its spoils fall)
      m.contrib.set(g.actor.ref, m.maxHp);
      g.killMonster(m, g.actor.ref);
      expect(g.loot.some((l) => l.entry?.kind === 'item' && l.entry.item.uniqueId === u.id)).toBe(true);
      expect(haulOf(g.p, def.id)!.finds.find((x) => x.id === u.id)).toMatchObject({ what: 'unique', times: 1, first: 1 });
      expect(g.p.beastDry).toBeUndefined();
      expect(page()).toContain(u.name);
    }
  });

  it('a long hunt, counted apart: every mark, and every thing with the kill that first left it, is what really happened', () => {
    const g = new Game(newGame('Wick', 11), 11);
    const donor = g.monsters.find((m) => !m.dead && !m.boss && !m.elite && !m.leader)!;
    const pool = KINDS.filter((d) => d.behavior !== 'split');
    const kills: Record<string, number> = {};
    const marks: Record<string, number> = {};
    const first: Record<string, Record<string, number>> = {};
    const steps = 2500;
    for (let i = 0; i < steps; i++) {
      const def = pool[(i * 7 + (i >> 4)) % pool.length];
      const m: Monster = { ...donor, id: 900_000 + i, def, level: 20, xp: 1, gold: 1, spawner: -1, contrib: new Map([[SOLO_REF, donor.maxHp]]), x: g.p.x, y: g.p.y, dead: false };
      const elite = !def.regional && i % 9 === 0;
      if (elite) applyElite(m, ['hardened'], 'X the Stubborn');
      const paid = i % 11 !== 0;
      if (!paid) m.contrib = new Map();
      g.monsters.push(m);
      const before = new Set(g.loot);
      g.killMonster(m, paid ? SOLO_REF : 'nobody');
      if (paid) {
        const key = elite ? `${def.id}*` : def.id;
        kills[key] = (kills[key] ?? 0) + 1;
        marks[def.id] = (marks[def.id] ?? 0) + (elite ? ELITE_MARKS : 1);
        for (const l of g.loot) {
          if (before.has(l) || !l.entry) continue;
          // (a unique is noted as itself, never as the plain piece it is made on)
          const id = l.entry.kind === 'mat' ? l.entry.id : (l.entry.item.uniqueId ?? l.entry.item.setId ?? l.entry.item.base);
          (first[key] ??= {})[id] ??= kills[key];
        }
      }
      g.monsters.pop();
      g.loot.length = 0;
      g.floaters.length = 0;
    }
    for (const k of Object.keys(marks)) marks[k] = Math.min(marks[k], beastAt(MONSTER[k]).at(-1)!);
    expect(g.p.beasts).toEqual(marks);
    expect(g.p.beastSeen).toBeUndefined();
    expect(Object.fromEntries(Object.entries(g.p.felled!).map(([k, [n]]) => [k, n]))).toEqual(kills);
    expect(Object.fromEntries(Object.entries(g.p.spoils!).map(([k, own]) => [k, Object.fromEntries(Object.entries(own).map(([id, row]) => [id, row[2]]))]))).toEqual(first);
    // the good's own tip names the beasts it fell from
    for (const [k, seen] of Object.entries(first)) for (const id of Object.keys(seen)) expect(sourcesOf(g.p, id)).toContain(MONSTER[k.replace('*', '')].regional?.title ?? MONSTER[k.replace('*', '')].name);
  }, 60_000);

  it('a player who has met everything: the notes weigh what the tables allow and no more, and load as they were', () => {
    const g = new Game(newGame('Wick', 3), 3);
    const bare = saveJson(g.s).length;
    const boxes = (d: (typeof KINDS)[number]) => [...d.drops.map((r) => r.id), ...(d.lean ?? []), ...(d.carry ? [d.carry] : [])];
    const weigh = () => saveJson(g.s).length - bare;
    g.p.beasts = Object.fromEntries(KINDS.map((d) => [d.id, beastAt(d).at(-1)!]));
    g.p.beastSeen = Object.fromEntries(KINDS.map((d) => [d.id, Object.fromEntries(boxes(d).map((id) => [id, 1234]))]));
    g.p.beastDry = Object.fromEntries(KINDS.filter((d) => d.carry).map((d) => [d.id, 1000]));
    // One number a kind and one a box, never one a kill: only a new kind or a new row moves this. 42 kinds hold some 190 boxes since
    // release B: a number of five characters and its name for each, three of the kinds' own beside. (Counted by the tables, which the item
    // book adds a row a wave to.)
    const chars = (id: string) => id.length + 9;
    expect(weigh()).toBeLessThan(60 + KINDS.reduce((s, d) => s + 3 * chars(d.id) + boxes(d).reduce((t, id) => t + chars(id), 0), 0));
    const back = migrate(JSON.parse(saveJson(g.s))).player;
    expect([back.beasts, back.beastSeen, back.beastDry]).toEqual([g.p.beasts, g.p.beastSeen, g.p.beastDry]);
  });

  it("the realm: each client is sent its own notes alone; a restart keeps them; one away gains nothing; an old character is told once", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hm-qabeast-'));
    undo.push(() => rmSync(dir, { recursive: true, force: true }));
    const docs = v1();
    await layOut(dir, docs);
    let o = await open(dir, { folk: 0 });
    let closed = false;
    undo.push(() => (closed ? undefined : o.close()));
    await o.host.join(WICK, 'Wick');
    await o.host.join(BRYN, 'Bryn');
    // Wick played before the notes were kept: his kills are credited as he comes, and he is told so where he can read it
    as(o.host, WICK, (g) => {
      for (const k of ['beasts', 'beastSeen', 'beastDry'] as const) delete g.p[k];
      Object.assign(tele(mine(g)).p.kills, { wolf: 40, 'wolf*': 1 });
    });
    await o.host.leave(WICK);
    await o.host.join(WICK, 'Wick');
    expect(as(o.host, WICK, (g) => [g.p.beasts!.wolf, g.p.beastSeen])).toEqual([45, undefined]);
    // "You know where it lives now": every kind of the open lands has a land, a camp or a nearest ground on its page
    // (a server does this as it boots; a test's host skips it)
    prepareTown(o.host.game);
    expect(townWire(o.host.game).hunts).toBeDefined();
    as(o.host, WICK, (g) => {
      const kept = g.p.beasts;
      const sealed = REALM2_REGIONS.filter((r) => r.seal).map((r) => r.id as string);
      const lost = KINDS.filter((d) => d.zone < 4 && !sealed.includes(d.region ?? '')).filter((d) => ((p) => !p.where && !p.at)(pageAt(g, d.id, 2)));
      expect(lost.map((d) => d.id)).toEqual([]);
      g.p.beasts = kept;
    });
    const wick = viewer(o.host, WICK);
    expect(JSON.stringify(wick.snap()) + JSON.stringify(o.host.takeEvents(WICK))).toContain('keeping notes all along');
    const bryn = viewer(o.host, BRYN);
    expect(JSON.stringify(bryn.snap())).not.toContain('keeping notes all along');
    wick.frame();
    bryn.frame();

    // a Lampmoth beside both, Wick's alone: its page and first drop are his to read, not Bryn's
    const spot = as(o.host, WICK, (g) => [g.p.x, g.p.y]);
    as(o.host, BRYN, (g) => ([g.p.x, g.p.y] = spot));
    const hunt = (pids: string[]) =>
      as(o.host, pids[0], (g) => {
        const m = spawnRealm2(g, 'lampmoth', g.p.x, g.p.y, realm2Level(MONSTER.lampmoth));
        m.contrib.clear();
        for (const pid of pids) m.contrib.set(as(o.host, pid, (h) => h.actor.ref), m.maxHp / pids.length);
        const roll = vi.spyOn(g.r, 'chance').mockReturnValue(true);
        g.killMonster(m, g.actor.ref);
        roll.mockRestore();
      });
    const before = as(o.host, BRYN, (g) => JSON.stringify([g.p.beasts, g.p.spoils]));
    hunt([WICK]);
    const his = JSON.stringify(wick.frame());
    const hers = JSON.stringify(bryn.frame());
    expect(his).toContain('A new page in your notes: Lampmoth');
    expect(his).toContain('"pk"');
    expect(hers).not.toMatch(/in your notes|"pk"|"beasts":\{[^}]*lampmoth/);
    expect(as(o.host, BRYN, (g) => JSON.stringify([g.p.beasts, g.p.spoils]))).toBe(before);

    // shared, then Bryn goes and Wick hunts on
    hunt([WICK, BRYN]);
    const bryns = as(o.host, BRYN, (g) => JSON.parse(JSON.stringify([g.p.beasts, g.p.spoils])));
    expect(bryns[0].lampmoth).toBe(1);
    await o.host.leave(BRYN);
    hunt([WICK]);
    const wicks = as(o.host, WICK, (g) => JSON.parse(JSON.stringify([g.p.beasts, g.p.spoils])));
    expect(wicks[0].lampmoth).toBe(3);
    await o.close();
    closed = true;

    o = await open(dir, { folk: 0 });
    closed = false;
    await o.host.join(WICK, 'Wick');
    await o.host.join(BRYN, 'Bryn');
    expect(as(o.host, WICK, (g) => [g.p.beasts, g.p.spoils])).toEqual(wicks);
    expect(as(o.host, BRYN, (g) => [g.p.beasts, g.p.spoils])).toEqual(bryns);
    const again = JSON.stringify(o.host.takeEvents(WICK));
    expect(again).not.toContain('keeping notes');
    expect(o.errors).toEqual([]);
  }, 60_000);

  it('a kill costs next to nothing once the page is open', () => {
    const g = new Game(newGame('Wick', 3), 3);
    g.p.beasts = Object.fromEntries(KINDS.map((d) => [d.id, 200]));
    const wrote = JSON.stringify(g.p.beasts);
    const m = g.monsters.find((o) => o.def.id === 'moss_slime')!;
    const kept = g.p.beasts;
    for (let i = 0; i < 50; i++) (m.contrib.set(SOLO_REF, 1), (m.dead = false), g.killMonster(m, SOLO_REF));
    expect(g.p.beasts).toBe(kept);
    expect(JSON.stringify(g.p.beasts)).toBe(wrote);
  });
});
