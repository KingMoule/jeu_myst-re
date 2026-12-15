import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { PLAYER_FOUND_FEE } from '../src/game/guilds';
import { CHARTER_BANK_CUT, CHARTER_TIME, charterName, RACE_BONUS, sealPurse, stepPurse, stepText, type GuildCharter } from '../src/game/charters';
import { CHARTER_THEMES } from '../src/data/guilds';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { addMat, countMat } from '../src/game/inventory';
import { charterHtml } from '../src/ui/guildui';

const SEED = 5151;
const unaccounted = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
let warmSave: string | null = null;
/** A realm one day in (simulated once, then cloned through a save round-trip). */
function warmed() {
  if (!warmSave) {
    const g = new Game(newGame('Charterer', SEED), SEED);
    g.sim.catchUp(86400, { maxSeconds: 86400, step: 600 });
    warmSave = JSON.stringify(g.s);
  }
  return new Game(migrate(JSON.parse(warmSave)), SEED);
}
/** The player founds a guild with one adventurer in it, and the hall posts a charter right away. */
function withCharter(g: Game) {
  const G = g.sim.guilds;
  g.p.gold = PLAYER_FOUND_FEE;
  expect(G.found('Brass Ledgers')).toBeNull();
  const gd = G.playerGuild!;
  const mate = g.s.agents.find((a) => !G.guildOf(a.id))!;
  G.join(gd, mate);
  const c = G.charters.post(gd);
  return { G, gd, mate, c };
}
/** Replace the steps with hand-made ones. */
function setSteps(c: GuildCharter, steps: GuildCharter['steps']) {
  c.steps = steps;
  for (const sd of c.sides) Object.assign(sd, { step: 0, have: 0, by: {} });
}

describe('guilds 4.0: guild charters', () => {
  it('only exist around the player guild: a realm without the player in a guild never gets one', () => {
    const g = warmed();
    const G = g.sim.guilds;
    g.s.time += 3600;
    G.tick(20);
    expect(G.playerGuild).toBeNull();
    expect(g.s.guilds!.charter).toBeUndefined();
    expect(G.charters.cur).toBeNull();
  });

  it('a new member gets a charter shortly after joining: three tasks, raced by another guild', () => {
    const g = warmed();
    const G = g.sim.guilds;
    g.p.gold = PLAYER_FOUND_FEE;
    expect(G.found('Brass Ledgers')).toBeNull();
    G.tick(20);
    expect(G.charters.cur?.state).toBe('rest');
    g.s.time += 700;
    G.tick(20);
    const c = G.charters.cur!;
    expect(c.state).toBe('open');
    expect(c.steps).toHaveLength(3);
    expect(c.steps.map((s) => s.kind)).toEqual(CHARTER_THEMES[c.theme].kinds);
    expect(c.sides[0].guild).toBe(G.playerGuild!.id);
    expect(c.sides).toHaveLength(2);
    expect(c.sides[1].guild).not.toBe(G.playerGuild!.id);
    expect(c.ends - c.posted).toBe(CHARTER_TIME);
    for (const st of c.steps) {
      expect(st.need).toBeGreaterThanOrEqual(8);
      expect(stepText(st)).not.toMatch(/undefined|NaN/);
      expect(stepPurse(st)).toBeGreaterThan(0);
    }
    expect(g.chat.some((m) => m.kind === 'event' && m.text.includes('race for the same guild charter'))).toBe(true);
    // every theme makes valid steps
    for (let i = 0; i < 40; i++) for (const st of G.charters.post(G.playerGuild!).steps) expect(stepText(st)).not.toMatch(/undefined|NaN/);
  });

  it('deeds move the chain step by step, each step pays its purse and the seal pays more; the ledger stays consistent', () => {
    const g = warmed();
    const { G, gd, mate, c } = withCharter(g);
    setSteps(c, [
      { kind: 'gather', skill: 'mining', need: 4 },
      { kind: 'craft', need: 3 },
      { kind: 'deliver', skill: 'logging', mat: 'log_pine', need: 5 },
    ]);
    c.sides.length = 1; // no race here
    const u0 = unaccounted(g);
    const gold0 = g.p.gold;
    const bank0 = gd.bank;
    const me = c.sides[0];
    g.addXp('logging', 10); // wrong skill
    expect(me.have).toBe(0);
    for (let i = 0; i < 3; i++) g.addXp('mining', 10);
    G.xpBoost(mate.id, 'mining', 10);
    expect(me.step).toBe(1);
    const p0 = stepPurse(c.steps[0]);
    expect(gd.bank - bank0).toBe(Math.round(p0 * CHARTER_BANK_CUT));
    expect(g.p.gold - gold0).toBe(Math.floor(((p0 - Math.round(p0 * CHARTER_BANK_CUT)) * 3) / 4));
    // any crafting counts for a craft task
    g.addXp('smithing', 10);
    g.addXp('cooking', 10);
    G.xpBoost(mate.id, 'alchemy', 10);
    expect(me.step).toBe(2);
    // delivery: the mate's loads count, the player hands in from the bags
    G.xpBoost(mate.id, 'logging', 10);
    expect(me.have).toBe(1);
    g.addXp('logging', 10); // the player's own chopping is not a delivery
    expect(me.have).toBe(1);
    addMat(g.p.inv, 'log_pine', 2);
    expect(G.charters.canDeliver()).toEqual({ mat: 'log_pine', have: 2, want: 4 });
    expect(G.charters.deliver()).toBe(2);
    expect(countMat(g.p.inv, 'log_pine')).toBe(0);
    expect(me.have).toBe(3);
    addMat(g.p.inv, 'log_pine', 10);
    expect(G.charters.deliver()).toBe(2);
    expect(countMat(g.p.inv, 'log_pine')).toBe(8);
    expect(me.step).toBe(3);
    expect(c.state).toBe('rest');
    expect(c.last).toBe('sealed');
    expect(gd.charters).toBe(1);
    expect(gd.chartersWon ?? 0).toBe(0);
    expect(g.chat.some((m) => m.kind === 'event' && m.text.includes('sealed the charter'))).toBe(true);
    expect(unaccounted(g)).toBeCloseTo(u0, 3);
    expect(g.s.ledger.goldIn.charter).toBeGreaterThan(sealPurse(c));
    // a new charter after the rest
    g.s.time = c.next! + 1;
    G.tick(20);
    expect(G.charters.cur!.state).toBe('open');
    expect(G.charters.cur).not.toBe(c);
  });

  it('slay tasks count kills in their zone only', () => {
    const g = warmed();
    const { G, c } = withCharter(g);
    setSteps(c, [
      { kind: 'slay', zone: 1, need: 5 },
      { kind: 'craft', need: 3 },
      { kind: 'craft', need: 3 },
    ]);
    const z1 = g.world.spawners.find((sp) => g.world.zoneAt(sp.x, sp.y) === 1)!;
    const z2 = g.world.spawners.find((sp) => g.world.zoneAt(sp.x, sp.y) === 2)!;
    g.p.x = z2.x + 0.5;
    g.p.y = z2.y + 0.5;
    g.addXp('combat', 10);
    expect(c.sides[0].have).toBe(0);
    g.p.x = z1.x + 0.5;
    g.p.y = z1.y + 0.5;
    g.addXp('combat', 10);
    expect(c.sides[0].have).toBe(1);
    expect(G.charters.canDeliver()).toBeNull();
  });

  it('the rival can seal first: the realm hears it, the rival wins the race bonus, the player can still finish', () => {
    const g = warmed();
    const { G, gd, c } = withCharter(g);
    setSteps(c, [
      { kind: 'gather', skill: 'mining', need: 2 },
      { kind: 'gather', skill: 'mining', need: 2 },
      { kind: 'gather', skill: 'mining', need: 2 },
    ]);
    const rival = G.list.find((x) => x.id === c.sides[1].guild)!;
    const ra = rival.members.map((m) => g.sim.byId(m)!).find((a) => a)!;
    const u0 = unaccounted(g);
    const won0 = rival.chartersWon ?? 0;
    const bank0 = rival.bank;
    for (let i = 0; i < 6; i++) G.xpBoost(ra.id, 'mining', 10);
    expect(c.sides[1].step).toBe(3);
    expect(c.winner).toBe(rival.tag);
    expect(rival.chartersWon).toBe(won0 + 1);
    expect(rival.bank).toBeGreaterThan(bank0);
    expect(c.state).toBe('open'); // the player's guild can still finish its chain
    expect(g.chat.some((m) => m.kind === 'event' && m.text.includes('🏁') && m.text.includes(rival.tag))).toBe(true);
    // the rival no longer progresses
    G.xpBoost(ra.id, 'mining', 10);
    expect(c.sides[1].step).toBe(3);
    // the player seals second: no race bonus, the charter rests
    const in0 = g.s.ledger.goldIn.charter ?? 0;
    for (let i = 0; i < 6; i++) g.addXp('mining', 10);
    expect(c.state).toBe('rest');
    expect(c.last).toBe('lost');
    expect(gd.charters).toBe(1);
    expect(gd.chartersWon ?? 0).toBe(0);
    const paid = (g.s.ledger.goldIn.charter ?? 0) - in0;
    expect(paid).toBeLessThanOrEqual(3 * stepPurse(c.steps[0]) + sealPurse(c));
    expect(unaccounted(g)).toBeCloseTo(u0, 3);
  });

  it('sealing first wins the race: bonus on the seal and the rival stops', () => {
    const g = warmed();
    const { G, gd, c } = withCharter(g);
    setSteps(c, [
      { kind: 'gather', skill: 'fishing', need: 1 },
      { kind: 'gather', skill: 'fishing', need: 1 },
      { kind: 'gather', skill: 'fishing', need: 1 },
    ]);
    const bank0 = gd.bank;
    for (let i = 0; i < 3; i++) g.addXp('fishing', 10);
    expect(c.winner).toBe(gd.tag);
    expect(c.last).toBe('won');
    expect(gd.chartersWon).toBe(1);
    const seal = Math.round(sealPurse(c) * (1 + RACE_BONUS));
    const steps = c.steps.reduce((t, s) => t + Math.round(stepPurse(s) * CHARTER_BANK_CUT), 0);
    expect(gd.bank - bank0).toBe(steps + Math.round(seal * CHARTER_BANK_CUT));
    expect(g.chat.some((m) => m.kind === 'event' && m.text.includes('🏁') && m.text.includes(gd.tag))).toBe(true);
    // the rival stops: its deeds no longer count
    const ra = G.list.find((x) => x.id === c.sides[1].guild)!.members.find((m) => m !== 'player')!;
    const have = c.sides[1].have;
    G.xpBoost(ra, 'fishing', 10);
    expect(c.sides[1].have).toBe(have);
  });

  it('runs out of time, then the next one is posted; leaving the guild drops it', () => {
    const g = warmed();
    const { G, c } = withCharter(g);
    g.s.time = c.ends + 1;
    G.tick(20);
    expect(c.state).toBe('rest');
    expect(c.last).toBe('lapsed');
    g.s.time = c.next! + 1;
    G.tick(20);
    expect(G.charters.cur!.state).toBe('open');
    G.leave();
    G.tick(20);
    expect(g.s.guilds!.charter).toBeUndefined();
  });

  it('guildmates and the rival make progress offline; the ledger stays consistent', () => {
    const g = warmed();
    const { G, gd } = withCharter(g);
    for (const a of g.s.agents.filter((x) => !G.guildOf(x.id)).slice(0, 5)) G.join(gd, a);
    const u0 = unaccounted(g);
    const t0 = g.now;
    g.sim.catchUp(6 * 3600, { maxSeconds: 6 * 3600, step: 600 });
    const c = G.charters.cur!;
    expect(c).not.toBeNull();
    // done and rested, under way, or already finished and replaced by a fresh one during the absence
    const moved = c.state === 'rest' || c.posted > t0 || c.sides.some((s) => s.step > 0 || s.have > 0);
    expect(moved).toBe(true);
    for (const s of c.sides) expect(Number.isFinite(s.have)).toBe(true);
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1);
  });

  it('survives a save round-trip, damaged charters are dropped, and the panel shows the chain', () => {
    const g = warmed();
    const { G, gd, c } = withCharter(g);
    const html = charterHtml(g, gd);
    expect(html).toContain(charterName(c).replace(/'/g, '&#39;').slice(0, 4));
    expect(html).toContain('Racing');
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    expect(g2.sim.guilds.charters.cur?.theme).toBe(c.theme);
    expect(g2.sim.guilds.charters.cur?.steps).toHaveLength(3);
    (g2.s.guilds!.charter as unknown as { steps: unknown }).steps = 'garbage';
    expect(g2.sim.guilds.charters.cur).toBeNull();
    g2.s.guilds!.charter = { ...c, sides: [{ ...c.sides[0], have: NaN, by: { x: '12' as unknown as number } }] };
    const r = g2.sim.guilds.charters.cur!;
    expect(r.sides[0].have).toBe(0);
    expect(r.sides[0].by).toEqual({});
    g2.sim.guilds.tick(20);
    expect(G.charters.cur).not.toBeNull();
  });
});
