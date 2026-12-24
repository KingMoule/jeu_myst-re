// Monster lore, whole: the real record behind the real hooks (nothing of it mocked), on solo and on a realm server with its page
// (docs/design/monster-lore.md §2). The parts have their own tests (beastlore, beasthooks, beasthearsay, beastui).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { MONSTER } from '../src/data/monsters';
import { UNIQUE } from '../src/data/uniques';
import { SOLO_REF, charOf } from '../src/game/actor';
import { carryChance } from '../src/game/beastlore';
import { applyElite } from '../src/game/elites';
import { Game, type Monster } from '../src/game/game';
import { HARNESS_START, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { migrate, newGame, saveJson } from '../src/game/save';
import { makeUnique, rollSpecialDrop } from '../src/game/sets';
import { haulOf } from '../src/game/spoils';
import { article, sourcesOf } from '../src/game/wiki';
import { RealmView, bindGame } from '../src/net/realmview';
import { BRYN, WICK, as, layOut, open, v1, viewer } from './s36-kit';

// (the real roll, watched: one test hands it the carried unique)
vi.mock('../src/game/sets', async (original) => {
  const real = await original<typeof import('../src/game/sets')>();
  return { ...real, rollSpecialDrop: vi.fn(real.rollSpecialDrop) };
});

const UQ = 'u_hearthstride';
const undo: (() => unknown)[] = [];
afterEach(async () => {
  for (const f of undo.splice(0).reverse()) await f();
});

/** A kind that carries a unique, for one test (release B gives the real ones theirs). */
function carrier(kind: string) {
  MONSTER[kind].carry = UQ;
  undo.push(() => delete MONSTER[kind].carry);
}

/** A kind's beast beside the acting player, hit by them alone. */
function beside(g: Game, m: Monster): Monster {
  m.x = g.p.x;
  m.y = g.p.y;
  m.contrib.clear();
  m.contrib.set(g.actor.ref, m.maxHp);
  return m;
}

function slime(g: Game, elite = false): Monster {
  const m = g.monsters.find((o) => !o.dead && o.def.id === 'moss_slime' && !o.boss && !o.elite && !o.lurk && !o.leader)!;
  if (elite) applyElite(m, ['hardened'], 'X the Stubborn');
  m.def = MONSTER.moss_slime;
  m.level = 12;
  return beside(g, m);
}

const listen = (g: Game) => {
  const said: string[] = [];
  g.on('toast', (t: string) => said.push(t));
  g.on('chat', (c: { text: string }) => said.push(c.text));
  return said;
};

describe('monster lore, whole', () => {
  it('solo: a kill opens the page, what falls stands on it, and two players have their own pages', () => {
    const g = new Game(newGame('Wick', 4102), 4102);
    const said = listen(g);
    for (const k of ['beasts', 'beastSeen', 'beastDry']) expect(k in g.p, k).toBe(false);
    expect(saveJson(g.s)).not.toContain('"beast');

    // (every good for sure, so the first kill shows them all: the item book's part falls by dice of its own, and is sure at the end of its count)
    g.p.dry = Object.fromEntries(MONSTER.moss_slime.drops.filter((r) => r.late).map((r) => [r.id, 1e6]));
    const chance = vi.spyOn(g.r, 'chance').mockReturnValue(true);
    g.killMonster(slime(g), SOLO_REF);
    chance.mockRestore();
    expect(g.p.beasts).toEqual({ moss_slime: 1 });
    expect(said).toContain('📜 A new page in your notes: Moss Slime. Read it in the Marchbook.');
    const goods = article(g, 'beast.moss_slime')!.spoils![0].finds.filter((b) => b.what === 'good');
    expect(goods.map((b) => b.id).sort()).toEqual(MONSTER.moss_slime.drops.map((d) => d.id).sort());
    for (const b of goods) expect(b).toMatchObject({ times: 1, first: 1 });
    expect(g.p.beastSeen).toBeUndefined();
    expect(sourcesOf(g.p, MONSTER.moss_slime.drops[0].id)).toEqual(['Moss Slime']);

    // a second player and a shared kill: each a mark on a page of their own
    const ch = newGame('Bryn', 4102).player;
    ch.x = g.p.x;
    ch.y = g.p.y;
    const b = g.addActor('bryn', 'p:Bryn', ch);
    const m = slime(g);
    m.contrib.set(SOLO_REF, m.maxHp / 2);
    m.contrib.set(b.ref, m.maxHp / 2);
    g.killMonster(m, SOLO_REF);
    expect(g.p.beasts!.moss_slime).toBe(2);
    expect(charOf(g, b).beasts).toEqual({ moss_slime: 1 });
  });

  it('solo: the dry streak counts the elites able to hold the unique; it falls, by the carried roll or by today\'s, and the count starts over', () => {
    carrier('moss_slime');
    const g = new Game(newGame('Wick', 7), 7);
    const real = g.r.chance.bind(g.r);
    // (the carried roll, at 1% and a little: a miss)
    vi.spyOn(g.r, 'chance').mockImplementation((p) => (p < 0.05 ? false : real(p)));
    g.killMonster(slime(g, true), SOLO_REF);
    g.killMonster(slime(g, true), SOLO_REF);
    expect(g.p.beastDry).toEqual({ moss_slime: 2 });
    expect(carryChance(g.p, 'moss_slime')).toBeCloseTo(0.012);
    // (too low to hold it: not counted)
    const low = slime(g, true);
    low.level = 1;
    g.killMonster(low, SOLO_REF);
    expect(g.p.beastDry).toEqual({ moss_slime: 2 });

    // today's roll gives the carried unique
    vi.mocked(rollSpecialDrop).mockReturnValueOnce(makeUnique(new RNG(1), UNIQUE[UQ], 13));
    g.killMonster(slime(g, true), SOLO_REF);
    expect(g.p.beastDry).toEqual({ moss_slime: 0 });
    expect(g.p.spoils!['moss_slime*'][UQ]).toEqual([1, 1, 4]);

    // the carried roll itself, the streak long enough to be sure
    g.p.beastDry!.moss_slime = 1000;
    const from = g.loot.length;
    g.killMonster(slime(g, true), SOLO_REF);
    expect(g.loot.slice(from).some((l) => l.entry?.kind === 'item' && l.entry.item.uniqueId === UQ)).toBe(true);
    expect(g.p.beastDry).toEqual({ moss_slime: 0 });
    expect(article(g, 'beast.moss_slime')!.spoils![1].finds.find((x) => x.what === 'unique')).toMatchObject({ id: UQ, times: 2 });
  });

  it('an old save is credited once, and keeps its notes through a save', () => {
    const before = new Game(newGame('Wick', 9), 9);
    const m = slime(before);
    for (let i = 0; i < 80; i++) {
      // (the same beast, on its feet again)
      ((m.dead = false), (m.hp = m.maxHp), beside(before, m));
      before.killMonster(m, SOLO_REF);
    }
    const old = JSON.parse(saveJson(before.s));
    delete old.player.beasts;
    for (const k of ['beastSeen', 'beastDry', 'felled', 'spoils', 'got']) delete old.player[k];

    const lines = (g: Game) => g.chat.filter((c) => c.text.includes('keeping notes all along'));
    const g = new Game(migrate(old), 9);
    expect(g.p.beasts!.moss_slime).toBe(80);
    expect(lines(g)).toHaveLength(1);
    // (nothing says what those kills left: no guess from the table)
    expect(article(g, 'beast.moss_slime')).toMatchObject({ have: 80, spoils: undefined });
    const again = new Game(migrate(JSON.parse(saveJson(g.s))), 9);
    expect(again.p.beasts).toEqual(g.p.beasts);
    expect([again.p.beastSeen, again.p.felled, again.p.got]).toEqual([g.p.beastSeen, g.p.felled, g.p.got]);
    expect(lines(again)).toHaveLength(0);
  });

  it('a realm: the server writes the notes, both pages of the player show them and draw again; a page credits nothing itself', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hm-beast-'));
    undo.push(() => rmSync(dir, { recursive: true, force: true }));
    await layOut(dir, v1());
    const o = await open(dir, { folk: 0 });
    undo.push(() => o.close());
    await o.host.join(WICK, 'Wick');

    const page = () => {
      const socket = viewer(o.host, WICK);
      const view = new RealmView();
      view.apply({ t: 'snap', d: JSON.parse(JSON.stringify(socket.snap())) });
      const cfg = harnessRealm();
      const state = harnessState(view.player!.name);
      state.player = view.player!;
      state.time = view.time;
      const g = new Game(state, undefined, cfg, buildHarnessWorld(cfg, HARNESS_START, view.sites.plan as never));
      const said = listen(g);
      let drawn = 0;
      g.on('lore', () => drawn++);
      bindGame(g, view, { send: () => {} });
      const next = () => view.apply({ t: 'd', d: JSON.parse(JSON.stringify(socket.frame())) } as never);
      return { g, said, next, drawn: () => drawn };
    };
    const pages = [page(), page()];
    const at = pages.map((p) => p.drawn());

    // (a wolf of nobody's spawner, set beside the player: the realm town has none at hand)
    const donor = new Game(newGame('Donor', 1), 1).monsters.find((m) => m.def.id === 'wolf' && !m.elite && !m.leader)!;
    as(o.host, WICK, (g) => {
      delete g.p.beasts;
      delete g.p.beastSeen;
      const m: Monster = { ...donor, id: 999_999, spawner: -1, contrib: new Map() };
      g.monsters.push(m);
      g.killMonster(beside(g, m), g.actor.ref);
    });
    const kept = as(o.host, WICK, (g) => JSON.parse(JSON.stringify(g.p.beasts)) as Record<string, number>);
    const kind = 'wolf';
    expect(kept).toEqual({ wolf: 1 });
    pages.forEach((p, i) => {
      p.next();
      expect(p.g.p.beasts).toEqual(kept);
      expect(article(p.g, `beast.${kind}`)).toMatchObject({ key: kind, rank: 1, have: 1 });
      expect(haulOf(p.g.p, kind)).toMatchObject({ kills: 1 });
      expect(p.drawn()).toBeGreaterThan(at[i]);
      expect(p.said.join('\n')).not.toContain('keeping notes');
    });

    // a mate, a shared elite, what it leaves and its unique: the server counts, the page is told
    carrier('wolf');
    await o.host.join(BRYN, 'Bryn');
    const spot = as(o.host, WICK, (g) => [g.p.x, g.p.y]);
    const bryn = as(o.host, BRYN, (g) => (([g.p.x, g.p.y] = spot), delete g.p.beasts, delete g.p.beastSeen, g.actor.ref));
    const elite = (g: Game, id: number): Monster => {
      const m: Monster = { ...donor, id, level: 12, spawner: -1, contrib: new Map() };
      applyElite(m, ['hardened'], 'X the Stubborn');
      g.monsters.push(m);
      return beside(g, m);
    };
    const kill = (id: number, lucky: boolean) =>
      as(o.host, WICK, (g) => {
        const real = g.r.chance.bind(g.r);
        const chance = vi.spyOn(g.r, 'chance').mockImplementation((p) => (p < 0.05 ? false : lucky || real(p)));
        const m = elite(g, id);
        m.contrib.set(g.actor.ref, m.maxHp / 2);
        m.contrib.set(bryn, m.maxHp / 2);
        g.killMonster(m, g.actor.ref);
        chance.mockRestore();
      });
    kill(1_000_001, true);
    const [p] = pages;
    p.next();
    // (one for the wolf alone, five for the elite, and its hide)
    expect(p.g.p.beasts).toEqual({ wolf: 6 });
    expect(as(o.host, BRYN, (g) => g.p.beasts)).toEqual({ wolf: 5 });
    expect(p.g.p.beastDry).toEqual({ wolf: 1 });
    expect(as(o.host, BRYN, (g) => g.p.beastDry)).toEqual({ wolf: 1 });
    expect(haulOf(p.g.p, 'wolf*')!.finds.map((x) => x.id)).toContain('hide');
    as(o.host, WICK, (g) => (g.p.beastDry!.wolf = 1000));
    kill(1_000_002, false);
    p.next();
    expect(p.g.p.beastDry).toEqual({ wolf: 0 });
    expect(article(p.g, 'beast.wolf')!.spoils![1].finds.find((b) => b.what === 'unique')).toMatchObject({ id: UQ, times: 1 });
    expect(p.g.p.beastSeen).toBeUndefined();
    expect(o.errors).toEqual([]);
  }, 60_000);
});
