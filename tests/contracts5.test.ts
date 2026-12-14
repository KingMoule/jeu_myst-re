import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { addMat, countMat } from '../src/game/inventory';
import { placeOrder } from '../src/game/market';
import { PATRON_BY_ID, PATRONS, REP_TIERS, TITLE_PERKS, TITLE_TIER, hasPerk, perkText, playerHandIn, playerReward, playerXp, repOf, rivalCost, type Contract } from '../src/game/contracts';
import {
  GATHER_ATTEND_REP,
  GATHER_KINDS,
  GATHER_LEAD,
  GATHER_PLAYER_CAP,
  GATHER_REF,
  agentArrives,
  currentGathering,
  gatheringStories,
  openGathering,
  playerGive,
  tickGatherings,
  type Gathering,
} from '../src/game/gatherings';
import { printIssue } from '../src/game/chronicle';

const SEED = 6262;

/** Fast-forward to the next gathering's opening (live ticks) and return it. */
function openNext(g: Game): Gathering {
  tickGatherings(g, 5, false);
  g.s.time = Math.max(g.s.time, g.s.contracts.gatherNextAt! - GATHER_LEAD);
  tickGatherings(g, 5, false);
  const G = currentGathering(g.s)!;
  g.s.time = G.at;
  tickGatherings(g, 5, false);
  return G;
}

function nearSpot(g: Game, G: Gathering) {
  g.p.x = G.x + 0.5;
  g.p.y = G.y + 0.5;
}

describe('contracts 5.0: patron gatherings and title perks', () => {
  it('every patron has a gathering and a title perk', () => {
    for (const p of PATRONS) {
      expect(GATHER_KINDS[p.id]).toBeTruthy();
      expect(TITLE_PERKS[p.id]).toBeTruthy();
      expect(perkText(p.id).length).toBeGreaterThan(10);
      expect(GATHER_KINDS[p.id].wants.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('schedules a gathering, announces it, opens it in a walkable spot and closes it into the log', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const G = openNext(g);
    expect(PATRON_BY_ID[G.patron]).toBeTruthy();
    expect(g.world.walkable(G.x, G.y)).toBe(true);
    expect(openGathering(g.s)).toBe(G);
    expect(g.chat.some((c) => c.text.includes(GATHER_KINDS[G.patron].name))).toBe(true);
    g.s.time = G.ends;
    tickGatherings(g, 5, false);
    expect(currentGathering(g.s)).toBeNull();
    expect(g.s.contracts.gatherLog![0].patron).toBe(G.patron);
    expect(g.s.contracts.gatherings).toBe(1);
    expect(g.s.contracts.gatherNextAt!).toBeGreaterThan(G.ends);
  });

  it('adventurers walk over, attend and bring gifts (from bags or bought at the post)', () => {
    const g = new Game(newGame('T', SEED), SEED);
    for (let i = 0; i < 40; i++) g.update(0.05);
    const G = openNext(g);
    const k = GATHER_KINDS[G.patron];
    const P = PATRON_BY_ID[G.patron];
    const [a, b] = g.s.agents;
    // a, with goods in the bag
    a.bag[k.wants[0]] = 5;
    agentArrives(g, a, G, true);
    expect(G.came).toContain(a.id);
    expect(G.by[a.id]).toBeGreaterThan(0);
    expect(a.patronRep?.[P.id]).toBeGreaterThan(0);
    expect((a.deeds ?? []).some((d) => d.text.includes(k.name))).toBe(true);
    // b, empty-handed but with coin, buys a gift on the order book
    for (const m of k.wants) delete b.bag[m];
    b.gold = 5000;
    g.s.market.orders = [];
    const seller = g.s.agents[2];
    placeOrder(g.s.market, g.settlement, g.now, seller.id, 'sell', k.wants[1], 1, 10);
    let tries = 0;
    while (!G.by[b.id] && tries++ < 20) {
      G.came = G.came.filter((x) => x !== b.id);
      agentArrives(g, b, G, false);
    }
    expect(G.by[b.id]).toBeGreaterThan(0);
    expect(b.gold).toBeLessThan(5000);
    // live: a keen guest gets the gathering task and walks there
    const c = g.s.agents.find((x) => !G.came.includes(x.id))!;
    c.online = true;
    c.toggleAt = g.now + 99999;
    c.quitAt = g.now + 999999;
    c.patronRep = { [P.id]: 200 };
    c.x = G.x + 8.5;
    c.y = G.y + 0.5;
    let walked = false;
    for (let i = 0; i < 3000 && !G.came.includes(c.id); i++) {
      if (c.task.ref !== GATHER_REF) c.task = { kind: 'idle', until: 0 };
      g.update(0.05);
      if (c.task.ref === GATHER_REF) walked = true;
    }
    expect(walked).toBe(true);
    expect(G.came).toContain(c.id);
  });

  it('the player attends and gives for standing and a small thank-you, within a cap and only nearby', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const G = openNext(g);
    const k = GATHER_KINDS[G.patron];
    const P = PATRON_BY_ID[G.patron];
    const mat = k.wants[0];
    addMat(g.p.inv, mat, 30);
    g.p.x = G.x + 40;
    expect(playerGive(g, mat).ok).toBe(false);
    nearSpot(g, G);
    tickGatherings(g, 5, false);
    expect(G.came).toContain('player');
    const rep0 = repOf(g.s, P.id);
    expect(rep0).toBe(GATHER_ATTEND_REP);
    const gold0 = g.p.gold;
    const r = playerGive(g, mat);
    expect(r.ok).toBe(true);
    expect(G.by.player).toBe(GATHER_PLAYER_CAP);
    expect(countMat(g.p.inv, mat)).toBe(30 - GATHER_PLAYER_CAP);
    expect(repOf(g.s, P.id)).toBe(rep0 + r.rep!);
    expect(g.p.gold).toBe(gold0 + r.gold!);
    expect(playerGive(g, mat).ok).toBe(false);
    // the player is the most generous guest: toasted at the end
    g.s.time = G.ends;
    tickGatherings(g, 5, false);
    expect(g.s.contracts.gatherLog![0].top).toBe(g.p.name);
    expect(g.s.contracts.gatherLog![0].you).toBe(true);
    // and the Chronicle reports it
    const st = gatheringStories(g.s, 0);
    expect(st.stories[0]).toContain(k.name);
    expect(st.lead?.kind).toBe('gathering');
    const iss = printIssue(g, false);
    expect(iss.stories.some((x) => x.includes(k.name))).toBe(true);
  });

  it('title perks apply only once the title is held', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const honoured = REP_TIERS[TITLE_TIER].at;
    const c: Contract = { id: 900, patron: PATRON_BY_ID.quartermaster.name, mat: 'hide', qty: 1, gold: 100, skill: 'combat', xp: 50, postedAt: 0, expiresAt: 1e9 };
    g.s.contracts.rep = { quartermaster: REP_TIERS[2].at };
    expect(hasPerk(g.s, 'quartermaster', 'reward')).toBe(false);
    const before = playerReward(g.s, c);
    g.s.contracts.rep.quartermaster = honoured;
    expect(hasPerk(g.s, 'quartermaster', 'reward')).toBe(true);
    expect(playerReward(g.s, c)).toBe(Math.round(100 * (1 + REP_TIERS[TITLE_TIER].bonus + 0.1)));
    expect(playerReward(g.s, c)).toBeGreaterThan(before);
    // xp perk
    expect(playerXp(g.s, PATRON_BY_ID.pell.name, 100)).toBe(100);
    g.s.contracts.rep.pell = honoured;
    expect(playerXp(g.s, PATRON_BY_ID.pell.name, 100)).toBe(120);
    // calm perk: Haldric's rival no longer cools
    const rival = PATRON_BY_ID.haldric.rival;
    g.s.contracts.rep[rival] = 60;
    expect(rivalCost(g.s, PATRON_BY_ID.haldric.name, 10)!.pts).toBeGreaterThan(0);
    g.s.contracts.rep.haldric = honoured;
    expect(rivalCost(g.s, PATRON_BY_ID.haldric.name, 10)!.pts).toBe(0);
    addMat(g.p.inv, 'hide', 2);
    g.s.contracts.open.push({ ...c, id: 901, patron: PATRON_BY_ID.haldric.name });
    expect(playerHandIn(g, 901)).toBe('ok');
    expect(repOf(g.s, rival)).toBe(60);
    // host perk (Mother Ressa's title) doubles gift standing at her gatherings
    expect(TITLE_PERKS.ressa).toBe('host');
    const give = (rep: number) => {
      const h = new Game(newGame('T', SEED), SEED);
      const G = openNext(h);
      G.patron = 'ressa';
      h.s.contracts.rep = { ressa: rep };
      nearSpot(h, G);
      addMat(h.p.inv, 'fish_minnow', 2);
      return playerGive(h, 'fish_minnow');
    };
    const plain = give(0);
    const perk = give(honoured);
    expect(perk.rep).toBe(plain.rep! * 2);
    expect(perk.gold!).toBeGreaterThan(plain.gold!);
  });

  it('survives save/load, offline catch-up and damaged fields', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const G = openNext(g);
    G.by.player = 3;
    const s = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(s.contracts.gathering!.id).toBe(G.id);
    expect(s.contracts.gathering!.by.player).toBe(3);
    const g2 = new Game(s, SEED);
    g2.sim.catchUp(8 * 3600);
    expect(g2.s.contracts.gatherings!).toBeGreaterThanOrEqual(2);
    const log = g2.s.contracts.gatherLog!;
    expect(log.length).toBeGreaterThan(0);
    expect(log.some((l) => l.guests > 0)).toBe(true);
    for (const a of g2.s.agents) for (const v of Object.values(a.patronRep ?? {})) expect(Number.isFinite(v)).toBe(true);
    for (let i = 0; i < 100; i++) g2.update(0.05);

    const bad: any = JSON.parse(JSON.stringify(g.s));
    bad.contracts.gathering = { id: 'x', patron: 'nobody' };
    bad.contracts.gatherNextAt = 'soon';
    bad.contracts.gatherLog = [{ t: 1, patron: 'nobody', guests: 1, gifts: 1 }, null];
    bad.contracts.gatherings = -4;
    const s3 = migrate(bad);
    expect(s3.contracts.gathering).toBeUndefined();
    expect(s3.contracts.gatherNextAt).toBeUndefined();
    expect(s3.contracts.gatherLog).toEqual([]);
    expect(s3.contracts.gatherings).toBe(0);
    const g3 = new Game(s3, SEED);
    for (let i = 0; i < 200; i++) g3.update(0.05);
    tickGatherings(g3, 5, false);
    expect(Number.isFinite(g3.s.contracts.gatherNextAt)).toBe(true);

    // an old save without any Contracts 5.0 field
    const old: any = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    for (const f of ['gathering', 'gatherNextAt', 'gatherNextId', 'gatherLog', 'gatherings', 'gatherGifts']) delete old.contracts[f];
    const g4 = new Game(migrate(old), SEED);
    expect(openNext(g4)).toBeTruthy();
  });
});
