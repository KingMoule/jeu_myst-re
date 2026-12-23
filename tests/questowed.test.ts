// Q11b: uniques owed (src/game/questrewards.ts `owedUniques`) and the chest that pays them. docs/design/quests3b-build.md §3 and §5.
import { describe, expect, it } from 'vitest';
import { BASE } from '../src/data/items';
import { QUEST, QUESTS, type QuestDef } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import { UNIQUE } from '../src/data/uniques';
import { Game } from '../src/game/game';
import { migrate, newGame, saveJson } from '../src/game/save';
import { BOUNTY_SLOT } from '../src/data/questboard';
import { bountySlot, bountyTarget } from '../src/game/questboard';
import { SOLO_REF } from '../src/game/actor';
import { mailboxOf } from '../src/game/mail';
import { listItem } from '../src/game/market';
import { isSpecial, makeUnique } from '../src/game/sets';
import { WEEK_ID } from '../src/game/notices';
import { accept, questStatus, type QuestSave } from '../src/game/quests';
import { RNG } from '../src/core/rng';
import { FOLLOW_FLOOR, OWED_ODDS, PITY_CAP, PITY_STEP, chaseOdds, chestIlvl, chestRng, chestSpec, bountyOwedRng, claimedUniques, openChest, owedUniques, rollChest, rollOwed } from '../src/game/questrewards';
import { ROUND_CHEST, ROUND_COMBAT, ROUND_ID, roundDef } from '../src/game/longround';
import type { RoundRow } from '../src/data/questround';
import { SEED, hear, hero, reload } from './questkit';

/** A character who has claimed these quests. */
function claimed(...d: string[]): Game {
  const g = hero(60);
  g.p.quests = { v: 1, a: {}, d, j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
  return g;
}
const item = (id: string) => makeUnique(new RNG(3), UNIQUE[id], 50);
const owed = (g: Game) => owedUniques(g).map((u) => u.id);
/** A round with no words (the chest is the same whatever the week). */
const bare: RoundRow = { id: 'x', label: 'x', clue: '', gloss: [], steps: [], journal: '' };
const ROUND = roundDef({ ...bare, skill: 'smithing' }, bare, 1500);

/** The 11 of docs/design/quests3b-text.md §4b. */
const ELEVEN = ['u_grieving_lantern', 'u_bramblecoat', 'u_mournspike', 'u_whisperwillow', 'u_cobaltbough', 'u_fenn_tally', 'u_tallow_crown', 'u_pale_sliver', 'u_old_wren', 'u_hearthstride', 'u_cairnward'];
/** The ends of a chest's loot line when its unique came up. */
const PAID = '. The realm pays what it owed you.';
const STIRS = '. The realm stirs, and settles.';

/** Chests opened into empty bags, one at a time: the one piece each paid and its loot line. */
function opener(g: Game) {
  const heard = hear(g);
  return (def: QuestDef, cycle: number) => {
    g.p.inv.fill(null);
    g.s.market.mailbox.items.length = 0;
    heard.length = 0;
    const item = openChest(g, def, cycle)!;
    expect(g.p.inv.flatMap((e) => (e?.kind === 'item' ? [e.item] : []))).toEqual([item]);
    const lines = heard.filter((l) => /^Reward chest: .*\[/.test(l));
    expect(lines).toHaveLength(1);
    return { item, line: lines[0] };
  };
}

describe('what is owed', () => {
  it('the uniques of the claimed quests that the player does not have: worn, in the bags, in the vault, in the mailbox', () => {
    const g = claimed('q_bread_bristles', 'q_threefold', 'q_kiln_letters');
    expect(owed(g)).toEqual(['u_mournspike', 'u_whisperwillow', 'u_cobaltbough', 'u_tallow_crown']);
    g.p.equip.weapon = item('u_mournspike');
    g.p.inv[0] = { kind: 'item', item: item('u_whisperwillow') };
    g.p.stash[0] = { kind: 'item', item: item('u_cobaltbough') };
    g.s.market.mailbox.items.push(item('u_tallow_crown'));
    expect(owed(g)).toEqual([]);
    // sold or salvaged later: owed again
    g.p.inv[0] = null;
    expect(owed(g)).toEqual(['u_whisperwillow']);
  });

  it('nothing before a quest with a chase item is claimed: a book with no quest, with q_red_hour (small chest) and with q_ring_company (no chase) give claimedUniques size 0 and owedUniques []; a running or ready quest owes nothing yet', () => {
    for (const g of [claimed(), claimed('q_red_hour'), claimed('q_ring_company')]) {
      expect(claimedUniques(g).size).toBe(0);
      expect(owed(g)).toEqual([]);
    }
    const g = claimed();
    expect(accept(g, 'q_palisade')).toBe(true);
    expect(questStatus(g, 'q_palisade')).toBe('active');
    expect(owed(g)).toEqual([]);
    g.p.quests!.a.q_palisade.s = QUEST.q_palisade.steps.length;
    expect(questStatus(g, 'q_palisade')).toBe('ready');
    expect(claimedUniques(g).size).toBe(0);
    expect(owed(g)).toEqual([]);
  });

  it('over every quest of QUESTS claimed at once, exactly the 11 of docs/design/quests3b-text.md §4b, each once, each with a name and a lore line', () => {
    const g = claimed(...QUESTS.map((q) => q.id));
    const due = owedUniques(g);
    expect(due.map((u) => u.id).sort()).toEqual([...ELEVEN].sort());
    for (const u of due) {
      expect(u.name).toBeTruthy();
      expect(u.lore).toBeTruthy();
    }
  });

  it('a damaged book (`d` with "constructor", an unknown id, a notice id) owes nothing for them and does not throw; `g.p.quests` undefined gives []', () => {
    const bad = ['constructor', 'no_such_quest', WEEK_ID, ROUND_ID, 'rt_sapwake'];
    expect(owed(claimed(...bad))).toEqual([]);
    expect(owed(claimed(...bad, 'q_palisade'))).toEqual(['u_bramblecoat']);
    const g = claimed();
    g.p.quests = undefined;
    expect(owed(g)).toEqual([]);
  });

  it('two players of one Game (g.addActor, as tests/s32-rift.test.ts `second`): each is owed by their own claims and their own bags; nothing about it is in the save (reload(g) gives the same list; JSON.stringify(g.s) is the same before and after the call)', () => {
    const g = claimed('q_threefold');
    const ch = newGame('Bryn', SEED).player;
    const b = g.addActor('bryn', 'p:Bryn', ch);
    ch.quests = { v: 1, a: {}, d: ['q_palisade', 'q_kiln_letters'], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
    g.p.inv[0] = { kind: 'item', item: item('u_mournspike') };
    ch.inv[0] = { kind: 'item', item: item('u_tallow_crown') };
    const mine = ['u_whisperwillow', 'u_cobaltbough'];
    const before = JSON.stringify(g.s);
    expect(owed(g)).toEqual(mine);
    expect(g.withActor(b, () => owed(g))).toEqual(['u_bramblecoat']);
    expect(JSON.stringify(g.s)).toBe(before);
    expect(owed(reload(g))).toEqual(mine);
  });

  it('one listed for sale is still theirs; sold, it is owed again; another\'s listing holds nothing for the player', () => {
    const g = claimed('q_palisade');
    const sell = (who: string) => listItem(g.s.market, g.now, who, who, item('u_bramblecoat'), 100);
    const other = sell(g.s.agents[0].id);
    expect(owed(g)).toEqual(['u_bramblecoat']);
    const own = sell(SOLO_REF);
    expect(owed(g)).toEqual([]);
    expect(owed(reload(g))).toEqual([]);
    g.s.market.listings = g.s.market.listings.filter((l) => l !== own);
    expect(g.s.market.listings).toContain(other);
    expect(owed(g)).toEqual(['u_bramblecoat']);
  });

  it('two players: a piece in one\'s own mailbox, or listed by them, is held by that player alone', () => {
    const g = claimed('q_palisade');
    const ch = newGame('Bryn', SEED).player;
    const b = g.addActor('bryn', 'p:Bryn', ch);
    ch.quests = { v: 1, a: {}, d: ['q_palisade'], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
    const both = () => [owed(g), g.withActor(b, () => owed(g))];
    expect(both()).toEqual([['u_bramblecoat'], ['u_bramblecoat']]);
    g.withActor(b, () => mailboxOf(g).items.push(item('u_bramblecoat')));
    expect(both()).toEqual([['u_bramblecoat'], []]);
    g.withActor(b, () => (mailboxOf(g).items.length = 0));
    listItem(g.s.market, g.now, b.ref, 'Bryn', item('u_bramblecoat'), 100);
    expect(both()).toEqual([['u_bramblecoat'], []]);
  });
});

describe('a chest that pays what is owed', () => {
  it('odds: its own, plus the shared pity, capped; none with nothing owed', () => {
    expect(chaseOdds(ROUND_CHEST, 0, 3)).toBe(OWED_ODDS);
    expect(chaseOdds(ROUND_CHEST, 2, 1)).toBeCloseTo(OWED_ODDS + 2 * PITY_STEP);
    expect(chaseOdds(ROUND_CHEST, 99, 1)).toBe(PITY_CAP);
    expect(chaseOdds(ROUND_CHEST, 99, 0)).toBe(0);
  });

  it('openChest(g, ROUND) with q_palisade claimed and pity 5, over cycles (claims) until it hits: the item is u_bramblecoat, pity goes back to 0, and the loot line ends ". The realm pays what it owed you."; a miss is one plain piece, pity +1, and its line has neither ending', () => {
    const g = claimed('q_palisade');
    const open = opener(g);
    let hit = false;
    let miss = false;
    for (let cycle = 0; cycle < 200 && !(hit && miss); cycle++) {
      // (a hit's piece is cleared from the bags by the next open: owed again)
      g.p.inv.fill(null);
      g.p.quests!.pity = 5;
      const { item: got, line } = open(ROUND, cycle);
      if (got.uniqueId) {
        hit = true;
        expect(got.uniqueId).toBe('u_bramblecoat');
        expect(g.p.quests!.pity).toBe(0);
        expect(line.endsWith(PAID)).toBe(true);
      } else {
        miss = true;
        expect(isSpecial(got)).toBe(false);
        expect(g.p.quests!.pity).toBe(5 + 1);
        expect(line.endsWith(PAID)).toBe(false);
        expect(line.endsWith(STIRS)).toBe(false);
      }
    }
    expect([hit, miss]).toEqual([true, true]);
  });

  it('with nothing owed: over 200 cycles never a unique with a `quest` or of the 11, always one item, and the pity never moves (start it at 3)', () => {
    const holds = claimed('q_palisade');
    holds.p.equip[BASE[UNIQUE.u_bramblecoat.base].slot] = item('u_bramblecoat');
    for (const g of [claimed(), holds]) {
      expect(owed(g)).toEqual([]);
      g.p.quests!.pity = 3;
      const open = opener(g);
      for (let cycle = 0; cycle < 200; cycle++) {
        const { item: got, line } = open(ROUND, cycle);
        // no unique at all: none with a `quest`, none of the 11
        expect(got.uniqueId).toBeUndefined();
        expect(line.endsWith(PAID) || line.endsWith(STIRS)).toBe(false);
        expect(g.p.quests!.pity).toBe(3);
      }
    }
  });

  it('with several owed, each is paid at some cycle over many (its own rng picks), and never one the player has', () => {
    const g = claimed('q_bread_bristles', 'q_threefold', 'q_kiln_letters');
    g.p.equip.weapon = item('u_cobaltbough');
    const due = ['u_mournspike', 'u_tallow_crown', 'u_whisperwillow'];
    expect(owed(g).sort()).toEqual(due);
    const open = opener(g);
    const paid = new Set<string>();
    for (let cycle = 0; cycle < 400; cycle++) {
      const { item: got } = open(ROUND, cycle);
      if (got.uniqueId) paid.add(got.uniqueId);
    }
    expect([...paid].sort()).toEqual(due);
  });

  it('the item level (`chestIlvl(g, ROUND)`) follows the player: Combat 60 with deepest 0 gives FOLLOW_FLOOR; deepest 200 gives 60; Combat 46 with deepest 200 gives FOLLOW_FLOOR; the band\'s 99 is never used', () => {
    const CL = 60;
    const g = hero(CL);
    const rolled = () => rollChest(g, new RNG(7), ROUND, ROUND_CHEST, { pity: 0 } as QuestSave).item.ilvl;
    const gives = (n: number) => {
      expect(chestIlvl(g, ROUND)).toBe(n);
      expect(rolled()).toBe(n);
    };
    g.p.deepest = 0;
    gives(FOLLOW_FLOOR);
    g.p.deepest = 200;
    gives(CL);
    g.p.xp.combat = xpForLevel(ROUND_COMBAT);
    gives(FOLLOW_FLOOR);
    g.p.xp.combat = xpForLevel(ROUND.band[1]);
    g.p.deepest = 0;
    gives(FOLLOW_FLOOR);
  });

  it('the chase chests of chapters 1 to 3 keep theirs: rollChest and openChest of q_drowned_asks and q_smoke_first with pity 0 and 3 give the same item name, item level and pity as before (chaseOdds(spec, pity) with no third argument, the ending ". The realm stirs, and settles.")', () => {
    for (const id of ['q_drowned_asks', 'q_smoke_first']) {
      const def = QUEST[id];
      const spec = chestSpec(def.reward.chest)!;
      const chase = UNIQUE[spec.chase!];
      for (const pity of [0, 3]) {
        expect(chaseOdds(spec, pity)).toBeCloseTo(Math.min(PITY_CAP, spec.odds! + PITY_STEP * pity));
        const g = claimed();
        const open = opener(g);
        let hit = false;
        let miss = false;
        for (let cycle = 0; cycle < 2000 && !(hit && miss); cycle++) {
          // as before: one draw of the chest's dice against its own odds, then the unique or a plain piece from the same stream
          const dice = () => chestRng(g, def, cycle, g.p.quests!.d.length);
          const r = dice();
          const due = r.next() < chaseOdds(spec, pity);
          const want = due
            ? makeUnique(r, chase, Math.max(chase.minIlvl, chestIlvl(g, def)))
            : rollChest(g, r, def, { ...spec, chase: undefined }, { pity } as QuestSave).item;
          const after = due ? 0 : pity + 1;
          const q = { pity } as QuestSave;
          const rolled = rollChest(g, dice(), def, spec, q).item;
          g.p.quests!.pity = pity;
          const { item: got, line } = open(def, cycle);
          for (const x of [rolled, got]) expect([x.name, x.ilvl, x.uniqueId]).toEqual([want.name, want.ilvl, want.uniqueId]);
          expect([q.pity, g.p.quests!.pity]).toEqual([after, after]);
          expect(line.endsWith(STIRS)).toBe(due);
          expect(line.endsWith(PAID)).toBe(false);
          if (due) hit = true;
          else miss = true;
        }
        expect([hit, miss]).toEqual([true, true]);
      }
    }
  });
});

describe('a missed unique may turn up later, from any chase chest or bounty', () => {
  it('a chapter chest that misses its own unique may pay another owed one: the pity settles and the line says so; its own is only ever its own hit', () => {
    const g = claimed('q_palisade', 'q_drowned_asks');
    const open = opener(g);
    const def = QUEST.q_drowned_asks;
    const n = { late: 0, own: 0, miss: 0 };
    for (let cycle = 0; cycle < 1500; cycle++) {
      g.p.quests!.pity = 0;
      const { item: got, line } = open(def, cycle);
      const kind = got.uniqueId === 'u_bramblecoat' ? 'late' : got.uniqueId ? 'own' : 'miss';
      n[kind]++;
      if (kind === 'own') expect(got.uniqueId).toBe('u_grieving_lantern');
      expect(line.endsWith(PAID)).toBe(kind === 'late');
      expect(line.endsWith(STIRS)).toBe(kind === 'own');
      expect(g.p.quests!.pity).toBe(kind === 'miss' ? 1 : 0);
    }
    expect(n.late).toBeGreaterThan(30);
    expect(n.own).toBeGreaterThan(10);
  });

  it('rollOwed: only what the item level allows, never what is held or left out, about OWED_ODDS of the time, and no draw when none qualifies', () => {
    const g = claimed('q_palisade', 'q_kiln_letters', 'q_drowned_asks');
    const r = new RNG(9);
    const got = new Map<string, number>();
    for (let k = 0; k < 6000; k++) {
      const it = rollOwed(g, r, 25, ['u_grieving_lantern']);
      if (it) got.set(it.uniqueId!, (got.get(it.uniqueId!) ?? 0) + 1);
    }
    expect([...got.keys()]).toEqual(['u_bramblecoat']);
    expect(got.get('u_bramblecoat')! / 6000).toBeCloseTo(OWED_ODDS, 1);
    g.p.inv[0] = { kind: 'item', item: item('u_bramblecoat') };
    const a = new RNG(5);
    expect(rollOwed(g, a, 25, ['u_grieving_lantern'])).toBeNull();
    expect(a.next()).toBe(new RNG(5).next());
  });

  /** The t1 bounty of the first slot whose owed roll hits (or misses), slain; what fell and what was said. */
  function slay(quests: string[], hit: boolean) {
    const g = claimed(...quests);
    for (const a of g.s.agents) a.online = false;
    const first = bountySlot(g.now) + 1;
    const probe = claimed('q_smoke_first');
    let slot = first;
    while (!!rollOwed(probe, bountyOwedRng(g, 't1', slot), 60) !== hit) slot++;
    g.s.time = slot * BOUNTY_SLOT + 5;
    g.update(0.05);
    const m = bountyTarget(g, 't1')!;
    const heard = hear(g);
    g.loot = [];
    g.hitMonster(m, m.hp + 1e6, 'player');
    const uniques = g.loot.flatMap((l) => (l.entry?.kind === 'item' && l.entry.item.uniqueId ? [l.entry.item.uniqueId] : []));
    return { g, uniques, said: heard.filter((l) => l.endsWith(PAID)) };
  }

  it('a bounty may pay one, on dice of its own; with nothing owed, or on a miss, it pays as before', () => {
    const paid = slay(['q_smoke_first'], true);
    expect(paid.uniques).toContain('u_old_wren');
    expect(paid.said).toHaveLength(1);
    expect(slay(['q_smoke_first'], false).said).toEqual([]);
    expect(slay([], true).said).toEqual([]);
    // the pity is the chests' own
    expect(paid.g.p.quests!.pity).toBe(0);
  });

  it('an old save (version 1 or 2, no `pity` in its book) loads with what its claimed quests still owe, once each, and the pity at 0', () => {
    for (const version of [1, 2]) {
      const raw = JSON.parse(saveJson(claimed('q_palisade', 'q_threefold').s));
      raw.version = version;
      raw.player.quests = { v: 1, d: ['q_palisade', 'q_threefold', 'q_palisade'] };
      const g = new Game(migrate(raw), SEED);
      expect(g.p.quests!.pity).toBe(0);
      expect(owed(g)).toEqual(['u_bramblecoat', 'u_mournspike', 'u_whisperwillow', 'u_cobaltbough']);
      g.p.equip[BASE[UNIQUE.u_bramblecoat.base].slot] = item('u_bramblecoat');
      expect(owed(reload(g))).toEqual(['u_mournspike', 'u_whisperwillow', 'u_cobaltbough']);
    }
  });
});
