import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { MAT } from '../src/data/items';
import { SEASONS, SEASON_GOLD_MUL, SEASON_REWARD_MUL } from '../src/data/seasons';
import { addMat, countMat } from '../src/game/inventory';
import { bestBid } from '../src/game/market';
import { ensureChronicle } from '../src/game/chronicle';
import { TOWN_X, TOWN_Y } from '../src/game/world';
import {
  FEST_GOAL,
  FEST_LEN,
  FEST_MIN,
  SEASON_LEN,
  activeFestival,
  agentOffer,
  currentSeason,
  ensureSeason,
  festivalAt,
  festivalGoods,
  playerOffer,
  seasonDef,
  seasonRewardMul,
  seasonTonicWant,
} from '../src/game/seasons';

function chatLog(g: Game) {
  const said: { from: string; text: string; kind: string }[] = [];
  g.on('chat', (c: { from: string; text: string; kind: string }) => said.push(c));
  return said;
}

/** A lived-in realm with the clock set `lead` seconds before the start of season `idx`. */
function realmBefore(idx: number, lead = 5, seed = 4242): Game {
  const g = new Game(newGame('Tester', seed), seed);
  g.sim.catchUp(3 * 3600, { step: 600 });
  g.s.time = idx * SEASON_LEN - lead;
  ensureSeason(g.s).idx = idx - 1;
  delete ensureSeason(g.s).fest;
  return g;
}

/** Put the player on the town square (where the festival board is). */
function toTown(g: Game) {
  g.p.x = TOWN_X + 0.5;
  g.p.y = TOWN_Y + 0.5;
}

describe('festival schedule', () => {
  it('every season has an original festival, and festivals are a pure function of world time', () => {
    for (const s of SEASONS) {
      expect(s.fest.name.length).toBeGreaterThan(3);
      expect(s.fest.offerLines.length).toBeGreaterThan(1);
      expect(MAT[s.tonic]?.buff, s.tonic).toBeTruthy();
      expect(festivalGoods(s)).toContain(s.mat);
    }
    expect(new Set(SEASONS.map((s) => s.fest.name)).size).toBe(SEASONS.length);
    expect(festivalAt(3 * SEASON_LEN + 10)?.idx).toBe(3);
    expect(festivalAt(3 * SEASON_LEN + FEST_LEN - 1)?.idx).toBe(3);
    expect(festivalAt(3 * SEASON_LEN + FEST_LEN)).toBeNull();
  });

  it('opens live at the turn, takes offerings, closes on schedule and thanks contributors', () => {
    const g = realmBefore(1);
    const said = chatLog(g);
    const def = seasonDef(1);
    for (let i = 0; i < 20; i++) g.update(0.5);
    const f = activeFestival(g)!;
    expect(f).toBeTruthy();
    expect(f.idx).toBe(1);
    expect(said.some((c) => c.kind === 'event' && c.text.includes(def.fest.name))).toBe(true);
    // the player offers at the board
    toTown(g);
    addMat(g.p.inv, def.mat, 3);
    const r = playerOffer(g);
    expect(r.ok).toBe(true);
    expect(r.pts).toBeGreaterThanOrEqual(FEST_MIN);
    expect(countMat(g.p.inv, def.mat)).toBe(0);
    expect(f.by.player).toBe(r.pts);
    // nothing left to give
    expect(playerOffer(g).ok).toBe(false);
    // adventurers give too (real bag goods leave their bags)
    const a = g.s.agents[0];
    const good = festivalGoods(def)[0];
    a.bag[good] = 200;
    let gave = false;
    for (let i = 0; i < 40 && !gave; i++) {
      agentOffer(g, a);
      gave = (f.by[a.id] ?? 0) > 0;
    }
    expect(gave).toBe(true);
    expect(a.bag[good]).toBeLessThan(200);
    // make the goal and jump to the end of the festival
    f.pts = Math.max(f.pts, FEST_GOAL);
    const tonics = countMat(g.p.inv, def.tonic) + (g.s.market.mailbox.mats[def.tonic] ?? 0);
    const aTonic = a.bag[def.tonic] ?? 0;
    g.s.time = 1 * SEASON_LEN + FEST_LEN + 5;
    for (let i = 0; i < 4; i++) g.update(0.5);
    expect(f.done).toBe(true);
    expect(f.ok).toBe(true);
    expect(activeFestival(g)).toBeNull();
    expect(countMat(g.p.inv, def.tonic) + (g.s.market.mailbox.mats[def.tonic] ?? 0)).toBe(tonics + 2);
    expect(ensureSeason(g.s).keepsakes).toBe(1);
    if ((f.by[a.id] ?? 0) >= FEST_MIN) expect(a.bag[def.tonic] ?? 0).toBeGreaterThan(aTonic);
    expect(ensureChronicle(g.s).issues.some((i) => i.headline.includes(def.fest.name) && i.headline.includes('success'))).toBe(true);
    expect(said.some((c) => c.kind === 'event' && c.text.includes(`${def.fest.name} ends`))).toBe(true);
    // offering after the end is refused, and it never reopens this season
    addMat(g.p.inv, def.mat, 1);
    expect(playerOffer(g).ok).toBe(false);
    for (let i = 0; i < 4; i++) g.update(0.5);
    expect(ensureSeason(g.s).fest?.idx).toBe(1);
    expect(ensureSeason(g.s).fest?.done).toBe(true);
  });

  it('offerings are only taken in town', () => {
    const g = realmBefore(2);
    for (let i = 0; i < 6; i++) g.update(0.5);
    const def = currentSeason(g).def;
    g.p.x = TOWN_X + 60;
    addMat(g.p.inv, def.mat, 2);
    if (!g.vaultInReach()) expect(playerOffer(g).ok).toBe(false);
  });

  it('adventurers fill the offering live and chat only about real offerings', () => {
    const g = realmBefore(3, 5, 77);
    const said = chatLog(g);
    const def = seasonDef(3);
    for (let i = 0; i < 20 * 900; i++) g.update(0.1); // 30 minutes live
    const f = ensureSeason(g.s).fest!;
    expect(f.idx).toBe(3);
    const names = new Map(g.s.agents.map((a) => [a.name, a]));
    const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pats = def.fest.offerLines.map((l) => new RegExp('^' + l.split(/\{qty\}|\{mat\}|\{fest\}/).map(esc).join('.+') + '$'));
    const offerLines = said.filter((c) => names.has(c.from) && pats.some((p) => p.test(c.text)));
    // every speaker of an offering line has actually given something
    for (const c of offerLines) expect(f.by[names.get(c.from)!.id] ?? 0, c.text).toBeGreaterThan(0);
    expect(f.pts).toBeGreaterThan(0);
  }, 60_000);
});

describe('festival offline', () => {
  it('catch-up opens and resolves a festival quietly, recorded in the Chronicle', () => {
    const g = realmBefore(5, 600, 11);
    const said = chatLog(g);
    g.sim.catchUp(8 * 3600, { step: 600 });
    const f = ensureSeason(g.s).fest!;
    expect(f.idx).toBe(5);
    expect(f.done).toBe(true);
    expect(f.pts).toBeGreaterThan(0);
    expect(Object.keys(f.by).length).toBeGreaterThan(3);
    expect(ensureChronicle(g.s).issues.some((i) => i.away && i.headline.includes(seasonDef(5).fest.name))).toBe(true);
    expect(said.filter((c) => c.kind === 'event').length).toBe(0);
    for (const a of g.s.agents) for (const v of Object.values(a.bag)) expect(Number.isFinite(v) && v >= 0).toBe(true);
  });

  it('a long absence crossing several festivals leaves a single resolved one', () => {
    const g = realmBefore(1, 600, 5);
    for (let i = 0; i < 4; i++) g.sim.catchUp(2 * 86400, { maxSeconds: 2 * 86400, step: 1800 });
    const sv = ensureSeason(g.s);
    expect(sv.fest).toBeTruthy();
    expect(sv.fest!.idx).toBeLessThanOrEqual(sv.idx);
    if (sv.fest!.idx < sv.idx) expect(sv.fest!.done).toBe(true);
  }, 60000);
});

describe('seasonal tonics trade', () => {
  it('adventurers want the season tonic and post real buy orders for it', () => {
    const g = realmBefore(1, 5, 21);
    for (let i = 0; i < 4; i++) g.update(0.5);
    const def = currentSeason(g).def;
    const buff = MAT[def.tonic].buff!.stat;
    const fighter = g.s.agents.find((a) => a.personality === 'grinder' || a.personality === 'hunter')!;
    fighter.gold = Math.max(fighter.gold, 2000);
    delete fighter.bag[def.tonic];
    const want = seasonTonicWant(g, fighter, true);
    if (buff === 'gatherSpeed') expect(want).toBeNull();
    else expect(want?.id).toBe(def.tonic);
    // across all seasons someone wants each tonic
    for (let k = 0; k < SEASONS.length; k++) {
      g.s.time = k * SEASON_LEN + FEST_LEN + 100;
      const d = currentSeason(g).def;
      const wanters = g.s.agents.filter((a) => {
        const f = a.personality === 'grinder' || a.personality === 'hunter' || a.personality === 'casual';
        const old = a.gold;
        a.gold = Math.max(a.gold, 2000);
        const w = seasonTonicWant(g, a, f);
        a.gold = old;
        return w?.id === d.tonic;
      });
      expect(wanters.length, d.id).toBeGreaterThan(0);
    }
    // a wanting adventurer at the post bids for it on the order book
    g.s.time = 1 * SEASON_LEN + FEST_LEN + 100;
    const w = g.s.agents.find((a) => a.personality === 'grinder' || a.personality === 'hunter')!;
    w.gold = 3000;
    delete w.bag[def.tonic];
    const tonic = currentSeason(g).def.tonic;
    if (seasonTonicWant(g, w, true)) {
      g.s.market.orders = g.s.market.orders.filter((o) => o.mat !== tonic);
      g.sim.tradeAtPost(w);
      const bid = bestBid(g.s.market, tonic);
      const bought = (w.bag[tonic] ?? 0) > 0;
      expect(bought || (bid && bid.owner === w.id)).toBeTruthy();
    }
  });

  it('restless monsters pay a full xp bonus but only a small gold bonus', () => {
    const g = new Game(newGame('Tester', 3), 3);
    g.s.time = 10;
    const fam = currentSeason(g).def.family;
    const m = seasonRewardMul(g, fam);
    expect(m.xp).toBe(SEASON_REWARD_MUL);
    expect(m.gold).toBe(SEASON_GOLD_MUL);
    expect(SEASON_GOLD_MUL).toBeLessThanOrEqual(1.1);
    expect(seasonRewardMul(g, fam === 'beast' ? 'golem' : 'beast')).toEqual({ xp: 1, gold: 1 });
  });
});

describe('festival save', () => {
  it('round-trips; damaged festival data is dropped; old saves open the running festival', () => {
    const g = realmBefore(2, 5);
    for (let i = 0; i < 10; i++) g.update(0.5);
    const back = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(back.season).toEqual(g.s.season);
    const bad = JSON.parse(JSON.stringify(g.s));
    bad.season.fest = { idx: 'x', pts: 1 };
    expect(ensureSeason(migrate(bad)).fest).toBeUndefined();
    const old = JSON.parse(JSON.stringify(g.s));
    delete old.season;
    const g2 = new Game(migrate(old), 4242);
    for (let i = 0; i < 4; i++) g2.update(0.5);
    expect(activeFestival(g2)?.idx).toBe(2);
  });
});
