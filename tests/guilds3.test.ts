import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { migrate, newGame, WORLD_SEED } from '../src/game/save';
import { PLAYER_FOUND_FEE, QUEST_BANK_CUT, QUEST_TIME, questPurse, questText, shortGuildName, type GuildQuest } from '../src/game/guilds';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { TOWN_R, TOWN_X, TOWN_Y, World } from '../src/game/world';
import { guildsTabHtml } from '../src/ui/guildui';
import { delveEntrance } from '../src/game/dungeon';

const SEED = 4242;
const unaccounted = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
let warmSave: string | null = null;
/** A realm one day in (simulated once, then cloned through a save round-trip). */
function warmed() {
  if (!warmSave) {
    const g = new Game(newGame('Questor', SEED), SEED);
    g.sim.catchUp(86400, { maxSeconds: 86400, step: 600 });
    warmSave = JSON.stringify(g.s);
  }
  return new Game(migrate(JSON.parse(warmSave)), SEED);
}
/** The player founds a guild and gets a hand-made open quest. */
function withQuest(g: Game, q: Partial<GuildQuest>) {
  const G = g.sim.guilds;
  g.p.gold = PLAYER_FOUND_FEE;
  expect(G.found('Brass Lanterns')).toBeNull();
  const gd = G.playerGuild!;
  const quest: GuildQuest = { kind: 'skill', skill: 'mining', need: 10, have: 0, posted: g.now, ends: g.now + QUEST_TIME, by: {}, state: 'open', ...q };
  G.quests[gd.id] = quest;
  return { G, gd, q: quest };
}

describe('guilds 3.0: the Guild Hall', () => {
  it('stands just outside the walls: solid, its doorstep reachable from the square, clear of other buildings and nodes', () => {
    for (const seed of [WORLD_SEED, 7, 99]) {
      const w = new World(seed);
      const st = w.stations.find((s) => s.id === 'guildhall');
      expect(st, `seed ${seed}`).toBeTruthy();
      const h = st!;
      for (let y = h.by; y < h.by + h.h; y++)
        for (let x = h.bx; x < h.bx + h.w; x++) {
          expect(w.walkable(x, y)).toBe(false);
          expect(w.nodeAt.has(w.idx(x, y))).toBe(false);
          expect(Math.abs(x - TOWN_X) <= TOWN_R && Math.abs(y - TOWN_Y) <= TOWN_R).toBe(false);
        }
      expect(w.walkable(h.x, h.y)).toBe(true);
      expect(w.findPath(TOWN_X, TOWN_Y, h.x, h.y)).not.toBeNull();
      expect(Math.hypot(h.x - TOWN_X, h.y - TOWN_Y)).toBeLessThan(30);
      // the Hollow Stair entrance keeps its open ground
      const [ex, ey] = delveEntrance(w);
      expect(ex < h.bx - 2 || ex > h.bx + h.w + 1 || ey < h.by - 2 || ey > h.by + h.h + 1).toBe(true);
      for (const o of w.stations) {
        if (o === h) continue;
        const overlap = o.bx < h.bx + h.w && h.bx < o.bx + o.w && o.by < h.by + h.h && h.by < o.by + o.h;
        expect(overlap).toBe(false);
      }
    }
  });
});

describe('guilds 3.0: guild quests', () => {
  it('every guild gets a quest board entry and quests go up over time', () => {
    const g = warmed();
    const G = g.sim.guilds;
    expect(G.list.length).toBeGreaterThan(0);
    g.s.time += 3600;
    G.tick(20);
    // quests that just lapsed repost after QUEST_GAP (≤ 2400s): wait past it instead of relying on one being due
    g.s.time += 2401;
    G.tick(20);
    for (const gd of G.list) expect(G.questOf(gd)).not.toBeNull();
    const open = G.list.map((gd) => G.questOf(gd)!).filter((q) => q.state === 'open');
    expect(open.length).toBeGreaterThan(0);
    for (const q of open) {
      expect(q.need).toBeGreaterThanOrEqual(10);
      expect(q.need).toBeLessThanOrEqual(400);
      expect(questText(q)).toMatch(/\d+/);
    }
  });

  it('makeQuest suits the guild: slay quests name a real zone, skill quests a gathering skill', () => {
    const g = warmed();
    const G = g.sim.guilds;
    const kinds = new Set<string>();
    for (let i = 0; i < 60; i++)
      for (const gd of G.list) {
        const q = G.makeQuest(gd);
        kinds.add(q.kind);
        if (q.kind === 'slay') expect(q.zone).toBeGreaterThanOrEqual(1);
        if (q.kind === 'skill') expect(['logging', 'mining', 'fishing', 'herbalism']).toContain(q.skill);
        expect(questText(q)).not.toMatch(/undefined|NaN/);
      }
    expect(kinds.size).toBe(3);
  });

  it('the player contributes, completes it and gets a share of the ledgered purse; money supply stays consistent', () => {
    const g = warmed();
    const { G, gd, q } = withQuest(g, { kind: 'skill', skill: 'mining', need: 10 });
    const mate = g.s.agents.find((a) => !G.guildOf(a.id))!;
    G.join(gd, mate);
    q.by[mate.id] = 0;
    const u0 = unaccounted(g);
    const in0 = g.s.ledger.goldIn.guildquest ?? 0;
    const gold0 = g.p.gold;
    const bank0 = gd.bank;
    const renown0 = gd.renown;
    g.addXp('logging', 50); // wrong skill: no progress
    expect(q.have).toBe(0);
    for (let i = 0; i < 7; i++) g.addXp('mining', 20);
    expect(q.have).toBe(7);
    expect(q.half).toBe(true);
    for (let i = 0; i < 3; i++) G.xpBoost(mate.id, 'mining', 20);
    expect(q.state).toBe('done');
    expect(gd.questsDone).toBe(1);
    expect(gd.renown).toBe(renown0 + 3);
    const purse = questPurse(q);
    expect(gd.bank - bank0).toBe(Math.round(purse * QUEST_BANK_CUT));
    const myShare = g.p.gold - gold0;
    expect(myShare).toBe(Math.floor(((purse - Math.round(purse * QUEST_BANK_CUT)) * 7) / 10));
    expect((g.s.ledger.goldIn.guildquest ?? 0) - in0).toBeGreaterThan(0);
    expect((g.s.ledger.goldIn.guildquest ?? 0) - in0).toBeLessThanOrEqual(purse);
    expect(unaccounted(g)).toBeCloseTo(u0, 3);
    expect(g.chat.some((m) => m.kind === 'event' && m.text.includes('completed a guild quest'))).toBe(true);
    // further deeds do nothing until the next quest goes up
    g.addXp('mining', 20);
    expect(q.have).toBe(q.need);
    g.s.time = q.next! + 1;
    G.tick(20);
    expect(G.questOf(gd)!.state).toBe('open');
    expect(G.questOf(gd)).not.toBe(q);
  });

  it('slay quests count kills in their zone only; craft quests count any crafting', () => {
    const g = warmed();
    const { G, gd, q } = withQuest(g, { kind: 'slay', zone: 1, need: 50 });
    g.p.x = TOWN_X + 0.5;
    g.p.y = TOWN_Y + 0.5;
    g.addXp('combat', 10);
    expect(q.have).toBe(0);
    const t = g.world.randomTileInZone(new RNG(3), 1)!;
    g.p.x = t[0] + 0.5;
    g.p.y = t[1] + 0.5;
    g.addXp('combat', 10);
    g.addXp('mining', 10);
    expect(q.have).toBe(1);
    expect(G.questZone('player')).toBe(1);
    const c: GuildQuest = { kind: 'craft', need: 30, have: 0, posted: g.now, ends: g.now + QUEST_TIME, by: {}, state: 'open' };
    G.quests[gd.id] = c;
    g.addXp('smithing', 5);
    g.addXp('cooking', 5);
    g.addXp('fishing', 5);
    expect(c.have).toBe(2);
    expect(questText(c)).toMatch(/Craft 30/);
  });

  it('an unfinished quest lapses when time runs out, then a new one is posted', () => {
    const g = warmed();
    const { G, gd, q } = withQuest(g, { need: 100, have: 12 });
    g.s.time = q.ends + 1;
    G.tick(20);
    expect(q.state).toBe('lapsed');
    expect(gd.questsDone ?? 0).toBe(0);
    g.addXp('mining', 10);
    expect(q.have).toBe(12);
    g.s.time = q.next! + 1;
    G.tick(20);
    expect(G.questOf(gd)!.state).toBe('open');
  });

  it('adventurer guilds finish quests offline too, with the ledger consistent', () => {
    const g = new Game(newGame('Away', SEED), SEED);
    const u0 = unaccounted(g);
    g.sim.catchUp(3 * 86400, { maxSeconds: 3 * 86400, step: 600 });
    const G = g.sim.guilds;
    const done = G.list.reduce((t, gd) => t + (gd.questsDone ?? 0), 0);
    expect(done).toBeGreaterThan(0);
    expect(g.s.ledger.goldIn.guildquest ?? 0).toBeGreaterThan(0);
    expect(unaccounted(g)).toBeCloseTo(u0, 0);
  });

  it('members lean towards their guild quest', () => {
    const g = warmed();
    const G = g.sim.guilds;
    const gd = G.list.find((x) => x.members.some((m) => m !== 'player'))!;
    const a = g.sim.byId(gd.members.find((m) => m !== 'player')!)!;
    G.quests[gd.id] = { kind: 'skill', skill: 'fishing', need: 50, have: 0, posted: g.now, ends: g.now + QUEST_TIME, by: {}, state: 'open' };
    expect(G.questSkill(a.id)).toBe('fishing');
    expect(G.questZone(a.id)).toBeNull();
    G.quests[gd.id].state = 'done';
    expect(G.questSkill(a.id)).toBeNull();
  });
});

describe('guilds 3.0: world boss crowns, saves and long names', () => {
  it('the guild with the most damage on a world boss earns a crown', () => {
    const g = warmed();
    const G = g.sim.guilds;
    const [g1, g2] = G.list;
    expect(g2).toBeTruthy();
    const m1 = g1.members.filter((m) => m !== 'player');
    const m2 = g2.members.filter((m) => m !== 'player');
    const contrib: [string, number][] = [[m2[0], 500], ...m1.map((m) => [m, 300] as [string, number]), ['nobody', 9999]];
    const winner = m1.length * 300 > 500 ? g1 : g2;
    const c0 = winner.crowns ?? 0;
    G.onWorldBoss('The Test Colossus', contrib);
    expect(winner.crowns).toBe(c0 + 1);
    expect(g.chat.some((m) => m.text.includes('dealt the most damage to The Test Colossus'))).toBe(true);
    G.onWorldBoss('Nobody', [['ghost', 10]]); // no guild involved: nothing happens
    expect(winner.crowns).toBe(c0 + 1);
  });

  it('old saves without quests load and tick; damaged quests are dropped and replaced', () => {
    const g = warmed();
    const raw = JSON.parse(JSON.stringify(g.s));
    delete raw.guilds.quests;
    for (const gd of raw.guilds.list) (delete gd.questsDone, delete gd.crowns);
    const s = migrate(raw);
    const g2 = new Game(s, SEED);
    const G = g2.sim.guilds;
    expect(() => G.tick(20)).not.toThrow();
    const gd = G.list[0];
    (G.quests as any)[gd.id] = { kind: 'bogus', need: 'x', have: NaN };
    expect(G.questOf(gd)).toBeNull();
    (G.quests as any)[gd.id] = { kind: 'skill', skill: 'mining', need: 20, have: 3, ends: g2.now + 100, state: 'open' };
    expect(G.questOf(gd)!.by).toEqual({});
    g2.s.guilds!.quests = [] as any;
    expect(() => G.tick(20)).not.toThrow();
    expect(Array.isArray(g2.s.guilds!.quests)).toBe(false);
  });

  it('long guild names are shortened for tight spots and wrapped with an ellipsis style in the panel', () => {
    expect(shortGuildName('Consortium of the Sleepless Driftwood', 24)).toHaveLength(24);
    expect(shortGuildName('Consortium of the Sleepless Driftwood', 24).endsWith('…')).toBe(true);
    expect(shortGuildName('Short Name')).toBe('Short Name');
    const g = warmed();
    const gd = g.sim.guilds.list[0];
    gd.name = 'Consortium of the Sleepless Driftwood Keystones';
    const html = guildsTabHtml(g);
    expect(html).toContain('class="gname"');
    expect(html).toContain(`title="${gd.name}"`);
  });
});
