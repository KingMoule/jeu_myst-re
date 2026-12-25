// Quests Q5: reward chests rolled as an upgrade, the chase item and its shared pity, keepsakes on the trophy wall
// (the fourth stage, swapping), worn titles, and the ledger lines (docs/design/quests.md §3b "Rewards", §6).
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame, saveJson } from '../src/game/save';
import { addMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { GOAL_ORDER } from '../src/game/goals';
import { makeItem } from '../src/game/loot';
import { RNG } from '../src/core/rng';
import { BASE, SLOTS, type Item, type Rarity, type Slot } from '../src/data/items';
import { QUEST, type QuestDef } from '../src/data/quests';
import { KEEPSAKE, STRUCT, TROPHY_SLOTS, structMax } from '../src/data/homestead';
import { accept, claim, shownTitle, wearTitle } from '../src/game/quests';
import { PITY_CAP, PITY_STEP, chaseOdds, chestIlvl, chestSpec, rollChest } from '../src/game/questrewards';
import { aTrophy, build, buildBlock, claimCroft, keepsakeEarned, mountedTrophies, swapMount } from '../src/game/homestead';
import { setPlayerTitle, PATRONS } from '../src/game/contracts';
import { questbookModel } from '../src/ui/questbook';
import { rewardBits } from '../src/game/questgives';

const SEED = 4242;
const C1 = 'q_palisade';

function hero(cl = 20): Game {
  const g = new Game(newGame('Q', SEED), SEED);
  g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
  g.p.xp.combat = xpForLevel(cl);
  return g;
}

/** Wear a piece of `base` at `rarity` in its slot. */
function wear(g: Game, base: string, rarity: Rarity, ilvl = 20): Item {
  const b = BASE[base];
  const it = makeItem(new RNG(ilvl * 7 + rarity), base, b.slot === 'ring' || b.slot === 'amulet' ? 0 : 2, ilvl, rarity);
  g.p.equip[b.slot] = it;
  return it;
}
const SLOT_BASE: Record<Slot, string> = { weapon: 'sword', offhand: 'shield', head: 'helm', chest: 'cuirass', legs: 'greaves', hands: 'gauntlets', feet: 'boots', ring: 'ring', amulet: 'amulet' };

/** Take a quest straight to its reward (the steps are played in tests/questroles.test.ts). */
function finish(g: Game, id: string) {
  if (!g.p.quests?.a[id]) expect(accept(g, id)).toBe(true);
  g.p.quests!.a[id].s = QUEST[id].steps.length;
}

/** A plain full chest (no chase item) for a quest written for Level 14-24. */
const PLAIN: QuestDef = { ...QUEST[C1], id: 'q_test_chest', reward: { chest: true } };

describe('Q5: reward chests roll as an upgrade', () => {
  it('never below the rarity worn in the slot it fills, and rare at least', () => {
    for (const r0 of [0, 2, 3, 4] as Rarity[]) {
      const g = hero(20);
      for (const s of SLOTS) wear(g, SLOT_BASE[s], r0);
      g.recalc();
      for (let k = 0; k < 120; k++) {
        const q = { pity: 0 } as never;
        const { item } = rollChest(g, new RNG(1000 + k), PLAIN, {}, q);
        expect(item.rarity).toBeGreaterThanOrEqual(Math.max(2, r0));
        expect(item.rarity).toBeGreaterThanOrEqual(g.p.equip[BASE[item.base].slot]!.rarity);
      }
    }
  });

  it('fills the weakest slot, at the top of the band, epic from item level 30', () => {
    const g = hero(20);
    for (const s of SLOTS) wear(g, SLOT_BASE[s], 3);
    wear(g, 'helm', 1);
    const { item } = rollChest(g, new RNG(5), PLAIN, {}, { pity: 0 } as never);
    expect(BASE[item.base].slot).toBe('head');
    expect(item.ilvl).toBe(24);
    // a player past the band gets a little more, never far more
    g.p.xp.combat = xpForLevel(60);
    expect(chestIlvl(g, PLAIN)).toBe(30);
    delete g.p.equip.head;
    for (let k = 0; k < 40; k++) expect(rollChest(g, new RNG(k), PLAIN, {}, { pity: 0 } as never).item.rarity).toBeGreaterThanOrEqual(3);
    // a small chest stays rare-floored
    for (let k = 0; k < 40; k++) expect(rollChest(g, new RNG(k), PLAIN, { small: true }, { pity: 0 } as never).item.rarity).toBeGreaterThanOrEqual(2);
  });

  it('keeps the worn weapon family and the worn armour kind (leather stays leather, with its grain)', () => {
    const g = hero(20);
    for (const s of SLOTS) wear(g, SLOT_BASE[s], 4);
    wear(g, 'bow', 2);
    for (let k = 0; k < 30; k++) expect(rollChest(g, new RNG(k), PLAIN, {}, { pity: 0 } as never).item.base).toBe('bow');
    wear(g, 'staff', 2);
    for (let k = 0; k < 30; k++) expect(rollChest(g, new RNG(k), PLAIN, {}, { pity: 0 } as never).item.base).toBe('staff');
    wear(g, 'staff', 4);
    wear(g, 'lth_jerkin', 2);
    for (let k = 0; k < 30; k++) {
      const it = rollChest(g, new RNG(k), PLAIN, {}, { pity: 0 } as never).item;
      expect(it.base).toBe('lth_jerkin');
      expect(it.grain).toBeTruthy();
      expect(it.affixes[0].stat).toBe(it.grain);
    }
    // R2's chest: an amulet or a ring, nothing else
    const r2 = chestSpec(QUEST.q_drowned_asks.reward.chest)!;
    for (let k = 0; k < 30; k++) expect(['amulet', 'ring']).toContain(BASE[rollChest(g, new RNG(k), QUEST.q_drowned_asks, { ...r2, chase: undefined }, { pity: 0 } as never).item.base].slot);
  });

  it('rerolls once when it would be the worn piece again (same base, same affixes)', () => {
    let tried = 0;
    for (let seed = 1; seed < 400 && tried < 5; seed++) {
      const g = hero(20);
      for (const s of SLOTS) wear(g, SLOT_BASE[s], 4);
      wear(g, 'ring', 2);
      // what the chest rolls first
      const first = rollChest(g, new RNG(seed), PLAIN, { slots: ['ring'] }, { pity: 0 } as never).item;
      if (first.rarity !== 2) continue;
      // wear that very roll: the same dice now land on the worn piece, and roll again
      g.p.equip.ring = { ...first, uid: 'worn' };
      const again = rollChest(g, new RNG(seed), PLAIN, { slots: ['ring'] }, { pity: 0 } as never).item;
      const stats = (it: Item) => it.affixes.map((a) => a.stat).sort().join(',');
      expect(again.base === first.base && stats(again) === stats(first) && again.name === first.name).toBe(false);
      tried++;
    }
    expect(tried).toBeGreaterThan(0);
  });
});

describe('Q5: the chase item and the shared pity', () => {
  it('odds are the base plus 5% per chase chest opened without a unique, capped at 30%', () => {
    const spec = chestSpec(QUEST[C1].reward.chest)!;
    expect(spec.chase).toBe('u_bramblecoat');
    expect(chaseOdds(spec, 0)).toBeCloseTo(0.03);
    expect(chaseOdds(spec, 2)).toBeCloseTo(0.03 + 2 * PITY_STEP);
    expect(chaseOdds(spec, 100)).toBe(PITY_CAP);
    expect(chaseOdds({ small: true }, 5)).toBe(0);
  });

  it('a miss raises the pity, a unique resets it; plain chests leave it alone', () => {
    const g = hero(20);
    const q = { pity: 0 } as { pity: number };
    rollChest(g, new RNG(1), PLAIN, { chase: 'u_bramblecoat', odds: 0 }, q as never);
    rollChest(g, new RNG(2), PLAIN, { chase: 'u_bramblecoat', odds: 0 }, q as never);
    expect(q.pity).toBe(2);
    rollChest(g, new RNG(3), PLAIN, {}, q as never);
    expect(q.pity).toBe(2);
    // at the cap (30%) a unique turns up within a few chests, and settles the realm
    q.pity = 99;
    let hit = rollChest(g, new RNG(4), PLAIN, { chase: 'u_bramblecoat', odds: 0.03 }, q as never);
    for (let k = 5; !hit.unique && k < 60; k++) {
      expect(q.pity).toBe(99);
      hit = rollChest(g, new RNG(k), PLAIN, { chase: 'u_bramblecoat', odds: 0.03 }, q as never);
    }
    expect(hit.unique).toBe(true);
    expect(hit.item.uniqueId).toBe('u_bramblecoat');
    expect(hit.item.ilvl).toBeGreaterThanOrEqual(20);
    expect(q.pity).toBe(0);
  });

  it('claim rolls on its own stream: the game\'s dice are untouched, the same claim rolls the same chest', () => {
    const roll = () => {
      const g = hero(20);
      finish(g, C1);
      const r0 = g.r.state;
      expect(claim(g, C1)).toBe(true);
      expect(g.r.state).toBe(r0);
      const items = g.p.inv.filter((e) => e && 'item' in e).map((e) => (e as { item: Item }).item);
      expect(items.length).toBe(1);
      return { g, it: items[0] };
    };
    const a = roll();
    const b = roll();
    expect(a.it.name).toBe(b.it.name);
    expect(a.it.affixes).toEqual(b.it.affixes);
    // the Journal says how far the realm stirs (a miss) or nothing (a hit)
    const m = questbookModel(a.g);
    expect(m.journal.stirs).toBe(a.it.uniqueId ? 0 : 5);
    expect(a.g.p.quests!.pity).toBe(a.it.uniqueId ? 0 : 1);
    // the card says that a unique may be in it: not which, nor how likely
    expect(rewardBits(QUEST.q_drowned_asks.reward)).toEqual(['260g', 'a reward chest (it may hold a unique)']);
    expect(rewardBits(QUEST.q_red_hour.reward)).toEqual(['80g', 'a small reward chest', 'the title Roadfriend']);
  });
});

describe('Q5: ledger lines for every quest faucet', () => {
  it('gold in `goldIn.quest`, chest gear at its value in `gearIn.quest`, taken goods in `matOut.quest`', () => {
    const g = hero(20);
    finish(g, C1);
    claim(g, C1);
    expect(g.s.ledger.goldIn.quest).toBe(450);
    expect(g.s.ledger.gearIn?.quest).toBeGreaterThan(0);
    const v1 = g.s.ledger.gearIn!.quest;
    // R2 takes its three goods at Night (questroles.test.ts plays it through the shrine); here its reward
    finish(g, 'q_drowned_asks');
    claim(g, 'q_drowned_asks');
    expect(g.s.ledger.goldIn.quest).toBe(710);
    expect(g.s.ledger.gearIn!.quest).toBeGreaterThan(v1);
    // the ledger line survives a save
    const back = migrate(JSON.parse(saveJson(g.s)));
    expect(back.ledger.gearIn!.quest).toBe(g.s.ledger.gearIn!.quest);
  });
});

describe('Q5: keepsakes on the trophy wall', () => {
  function croftHero() {
    const g = hero(20);
    const c = g.world.croft!;
    g.p.x = c.bx + 4.5;
    g.p.y = c.by + 4.5;
    g.path = [];
    g.p.gold = 100_000;
    claimCroft(g);
    // nine trophies earned
    Object.assign(g.p.stats, { kills: 2000, rifts: 1, worldBosses: 1, eliteKills: 12, camps: 3, bestDrop: 3 });
    g.p.deepest = 12;
    g.p.xp.talismanry = xpForLevel(12);
    g.s.places = { ...(g.s.places ?? { found: [] }), found: [...(g.s.places?.found ?? []), 'gw_den'] } as never;
    return g;
  }
  const raise = (g: Game, n: number) => {
    for (let l = 0; l < n; l++) {
      for (const m of STRUCT.trophywall.levels[g.s.homestead!.lv.trophywall ?? 0].mats) addMat(g.p.inv, m.id, m.qty);
      expect(build(g, 'trophywall')).toBe(true);
    }
  };

  it('the wall has a fourth stage, the Keepsake Gallery, with ten hooks', () => {
    expect(structMax('trophywall')).toBe(4);
    expect(structMax('cottage')).toBe(3);
    expect(TROPHY_SLOTS[4]).toBe(10);
    const g = croftHero();
    raise(g, 3);
    expect(mountedTrophies(g.s).length).toBe(8);
    raise(g, 1);
    expect(g.s.homestead!.lv.trophywall).toBe(4);
    expect(buildBlock(g, 'trophywall')).toBe('Fully built.');
    expect(mountedTrophies(g.s).length).toBe(9);
    // C1's keepsake takes the tenth hook at once, +1% xp
    const xp0 = g.stats.xpGain;
    finish(g, C1);
    claim(g, C1);
    expect(keepsakeEarned(g.s, 'ks_palisade_nail')).toBe(true);
    expect(mountedTrophies(g.s).map((t) => t.id)).toContain('ks_palisade_nail');
    expect(g.stats.xpGain).toBe(xp0 + 1);
  });

  it('a full wall swaps a trophy for the keepsake; the choice survives a save and a bigger wall hangs both', () => {
    const g = croftHero();
    raise(g, 2);
    finish(g, C1);
    claim(g, C1);
    const before = mountedTrophies(g.s).map((t) => t.id);
    expect(before.length).toBe(5);
    expect(before).not.toContain('ks_palisade_nail');
    // not earned / not hung / already hung: refused
    expect(swapMount(g, 'tusk', 'nope')).toBe(false);
    expect(swapMount(g, 'skulls', 'ks_palisade_nail')).toBe(false);
    expect(swapMount(g, before[0], before[1])).toBe(false);
    const xp0 = g.stats.xpGain;
    expect(swapMount(g, before[2], 'ks_palisade_nail')).toBe(true);
    const after = mountedTrophies(g.s).map((t) => t.id);
    expect(after[2]).toBe('ks_palisade_nail');
    expect(after).not.toContain(before[2]);
    expect(after.length).toBe(5);
    expect(g.stats.xpGain).toBe(xp0);
    // the Journal lists it as hung
    expect(questbookModel(g).journal.keepsakes).toEqual([{ name: KEEPSAKE.ks_palisade_nail.name, icon: KEEPSAKE.ks_palisade_nail.icon, hung: true, wall: true }]);
    // swap it back down: the Journal still lists it, not hung
    expect(swapMount(g, 'ks_palisade_nail', before[2])).toBe(true);
    expect(questbookModel(g).journal.keepsakes[0].hung).toBe(false);
    expect(swapMount(g, before[2], 'ks_palisade_nail')).toBe(true);
    // save round trip
    const back = migrate(JSON.parse(saveJson(g.s)));
    expect(back.homestead!.wall!.slice(0, 5)).toEqual(after);
    const g2 = new Game(back, SEED);
    expect(mountedTrophies(g2.s).map((t) => t.id)).toEqual(after);
    // a bigger wall hangs what was taken down again
    raise(g, 1);
    expect(mountedTrophies(g.s).map((t) => t.id)).toContain(before[2]);
    expect(mountedTrophies(g.s).map((t) => t.id)).toContain('ks_palisade_nail');
    // junk in the saved wall is dropped
    const raw = JSON.parse(saveJson(g.s));
    raw.homestead.wall = ['tusk', 'tusk', 42, 'bogus', 'ks_palisade_nail'];
    expect(migrate(raw).homestead!.wall).toEqual(['tusk', 'ks_palisade_nail']);
  });

  it('swapping needs the player at the croft', () => {
    const g = croftHero();
    raise(g, 1);
    finish(g, C1);
    claim(g, C1);
    const on = mountedTrophies(g.s).map((t) => t.id);
    g.p.x -= 40;
    expect(swapMount(g, on[0], 'ks_palisade_nail')).toBe(false);
  });
});

describe('Q5: titles worn', () => {
  it('a quest title shows under the name; one title at a time with the patrons\'', () => {
    const g = hero(10);
    finish(g, 'q_red_hour');
    claim(g, 'q_red_hour');
    expect(shownTitle(g.s)).toBeNull();
    expect(wearTitle(g, 'Roadfriend')).toBe(true);
    expect(shownTitle(g.s)).toBe('Roadfriend');
    // a patron title earned and worn takes the quest title off
    const p = PATRONS[0];
    g.s.contracts.rep = { ...(g.s.contracts.rep ?? {}), [p.id]: 1e6 } as never;
    expect(setPlayerTitle(g, p.id)).toBe(true);
    expect(g.p.quests!.title).toBeUndefined();
    expect(shownTitle(g.s)).toBe(p.title);
    // and the other way round
    expect(wearTitle(g, 'Roadfriend')).toBe(true);
    expect(g.s.contracts.title).toBe('');
    expect(shownTitle(g.s)).toBe('Roadfriend');
  });
});

describe('a visitor names what hangs on the wall', () => {
  it('with the right article, or none', () => {
    expect(['Rift Shard', 'Old Hinge', 'The Fourth Rubbing', 'A Closed Line', "Tib's Pencil", 'Elite Pelts'].map(aTrophy)).toEqual(['a Rift Shard', 'an Old Hinge', 'The Fourth Rubbing', 'A Closed Line', "Tib's Pencil", 'Elite Pelts']);
  });
});
