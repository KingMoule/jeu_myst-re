import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { migrate, newGame } from '../src/game/save';
import { KIT_IDS, durability, kitFor, kitValue, maxDurability } from '../src/game/repair';

const SEED = 1234;
function game(name = 'Mender') {
  const g = new Game(newGame(name, SEED), SEED);
  g.p.goalsDone.push('chop', 'slime', 'post', 'fish', 'cook', 'mine', 'smelt', 'gear');
  return g;
}
function run(g: Game, secs = 100) {
  for (let i = 0; i < secs * 20 && g.action; i++) {
    for (const m of g.monsters) m.dead = true;
    g.update(0.05);
  }
}
function at(g: Game, station: Parameters<Game['world']['station']>[0]) {
  const st = g.world.station(station);
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 0.5;
  g.path = [];
}

describe('Mending kits (ML2)', () => {
  it('three kits, made at the Forge, the Tannery and the Yard', () => {
    for (const id of KIT_IDS) expect(MAT[id].mend).toBeTruthy();
    expect(RECIPE.forge_kit_mend.outMat!.id).toBe('kit_mend_1');
    expect(RECIPE.tan_kit_mend.station).toBe('tannery');
    expect(RECIPE.mason_kit_mend.station).toBe('yard');
    for (const id of ['forge_kit_mend', 'tan_kit_mend', 'mason_kit_mend']) for (const i of RECIPE[id].inputs) expect(MAT[i.id]).toBeTruthy();
  });

  it('a smith packs a rivet pouch at the Forge', () => {
    const g = game();
    at(g, 'forge');
    g.p.xp.smithing = xpForLevel(16);
    addMat(g.p.inv, 'bar_iron', 1);
    addMat(g.p.inv, 'hide', 2);
    g.craftStart('forge_kit_mend', 1);
    run(g);
    expect(countMat(g.p.inv, 'kit_mend_1')).toBe(1);
    expect(countMat(g.p.inv, 'bar_iron')).toBe(0);
  });

  it('using a kit in the wilds mends worn gear, uses the kit up and counts the sink', () => {
    const g = game();
    const helm = makeItem(g.r, 'helm', 2, 25, 1);
    const ring = makeItem(g.r, 'ring', 0, 25, 1);
    g.p.equip.head = helm;
    g.p.equip.ring = ring;
    helm.dur = maxDurability(helm) * 0.3;
    ring.dur = maxDurability(ring) * 0.9;
    g.recalc();
    addMat(g.p.inv, 'kit_mend_1', 2);
    const slot = g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === 'kit_mend_1');
    g.useConsumable(slot);
    // metal plate gets two fifths back, the ring a quarter capped at full
    expect(durability(helm)).toBeCloseTo(maxDurability(helm) * 0.7, 5);
    expect(ring.dur).toBeUndefined();
    expect(countMat(g.p.inv, 'kit_mend_1')).toBe(1);
    expect(g.s.ledger.matOut?.kits).toBe(MAT.kit_mend_1.baseValue);
    // whole gear: the kit is kept
    helm.dur = undefined;
    g.useConsumable(g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === 'kit_mend_1'));
    expect(countMat(g.p.inv, 'kit_mend_1')).toBe(1);
    // the mended durability survives a save round-trip
    helm.dur = 20;
    const back = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(back.player.equip.head!.dur).toBe(20);
  });

  it('the kit that suits the gear: leather for leather, rivets for plate', () => {
    const g = game();
    const gear = { head: makeItem(g.r, 'lth_hood', 2, 25, 1), hands: makeItem(g.r, 'lth_gloves', 2, 25, 1), chest: makeItem(g.r, 'cuirass', 2, 25, 1) };
    expect(kitFor(gear)).toBe('kit_mend_2');
    for (const it of Object.values(gear)) it.dur = 10;
    expect(kitValue(gear, 'kit_mend_2')).toBeGreaterThan(kitValue(gear, 'kit_mend_1'));
  });

  it('a simulated adventurer uses a kit out in the field when their gear runs low', () => {
    const g = game('Field');
    const a = g.s.agents.find((x) => x.gear.weapon)!;
    for (const it of Object.values(a.gear)) if (it) it.dur = maxDurability(it) * 0.2;
    a.bag.kit_mend_1 = 1;
    a.beliefs.kit_mend_1 = 1;
    const before = durability(a.gear.weapon!);
    g.sim.rewardAgentKill(a, 10, 10, 1, [], 'Slime');
    expect(a.bag.kit_mend_1).toBeUndefined();
    expect(durability(a.gear.weapon!)).toBeGreaterThan(before);
    expect(g.s.ledger.matOut?.kits).toBeGreaterThan(0);
  });

  it('offline, kits are crafted, bought on the post and used', () => {
    const g = game('Kits');
    g.sim.catchUp(48 * 3600);
    const traded = KIT_IDS.reduce((n, id) => n + (g.s.market.history[id]?.length ?? 0), 0);
    const asks = g.s.market.orders.filter((o) => o.side === 'sell' && KIT_IDS.includes(o.mat)).length;
    expect(traded + asks).toBeGreaterThan(0);
    expect(g.s.ledger.matOut?.kits ?? 0).toBeGreaterThan(0);
  });
});
