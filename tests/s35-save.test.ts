// S3.5a: solo works, rival contests, friends' loans and festivals never change (docs/design/server-s3.md "Build plan S3.5" §3). The
// v1 fixture (a real save) is loaded and played through every rule the step touches: blocks laid by the player and by
// adventurers (courses finished, the plaque topped, a finished work's stone, a benefactor), a rival's contest declined, lapsed,
// won, lost, drawn, called off by an absence and by the rival leaving; a friend's loan declined, lapsed, repaid in two parts, repaid
// late, let go, the lender leaving; four seasons turned with their festivals (short of the goal, met by the player, met by the
// adventurers, closed while away), generous offerings past the cap, every flourish rule. Pinned by what the script printed
// before the first S3.5 edit (de66350). LEDGER and SCRIPT (purse, bags, saves of the four systems, adventurers' gold, bags, bonds, duels and
// deeds, the Chronicle, every line and toast) are always checked; LIVE (S35_LIVE=1 only: any later ticket that touches the
// sim moves it) is the whole save, every line and the ledger after two hours away and three live minutes across a turn of the
// season. A failure on this branch means solo changed: never re-pin to pass. S35_LOG=<file> writes the lines: diff two of them.
import './before-works2'; // the pins are older than the season's work
import './before-book'; // the pins are older than the item book
import './before-ml3'; // the pins are older than ML3 slice 2
import './before-t4'; // and older than Bounties 4 and Chat 8
import './before-ml4'; // and older than ML4 (the works that take fittings)
import './before-beasts'; // and older than the beasts' revised tables
import './before-walks'; // and older than the first walks (haunts that changed places, a goal)
import './before-bossfix'; // the pins are older than the bosses that no longer hide
import './before-talk'; // and older than the talk's third round
import { oldGold } from './before-names'; // and than sums of gold said in every digit
import { createHash } from 'crypto';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { WORK, workTotal } from '../src/data/works';
import { adjustBond, affinity } from '../src/game/bonds';
import { FAVOR_DUE, FAVOR_FORGIVE, FAVOR_OFFER_TTL } from '../src/game/favors';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { addMat } from '../src/game/inventory';
import { placeOrder } from '../src/game/market';
import { migrate, saveJson, unpackSave } from '../src/game/save';
import {
  FEST_GOAL, FEST_LEN, SEASON_LEN, activeFestival, agentOffer, ensureSeason, festivalGoods, keepsakesFree, playerOffer, seasonDef, seasonIndex, wearFlourish, weaveFlourish,
  wornFlourish,
} from '../src/game/seasons';
import type { AgentState } from '../src/game/state';
import { CONTEST_LEN, OFFER_TTL } from '../src/game/ties';
import { agentLay, benefactorTick, deliverBlocks, laidOn, myShare, plaque, roadMul } from '../src/game/works';
import { TOWN_X, TOWN_Y } from '../src/game/world';
import { coarse, pinNumbers, pinZone } from './tzpin';

const FIXED = 1797000000000;
const packed: string = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'));
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');
const WAY = 'wk_brindle_way';
const FEN = 'wk_fen_footing';

/** A Game on `s` with seeded rolls, whose every line (queued ones too), toast and event of these systems goes to `log`. */
function start(s: Game['s'], log: string[]): Game {
  const g = new Game(s, 3513);
  g.r = new RNG(3513);
  g.wallClock = () => FIXED;
  g.invuln = 1e9;
  g.on('chat', (m: { from: string; text: string; kind: string; color?: string }) => log.push(`${m.kind}|${m.from}|${m.text}|${m.color ?? ''}`));
  g.on('toast', (t: string, c?: string) => log.push(`!${t}|${c ?? ''}`));
  for (const ev of ['challenge', 'works', 'season']) g.on(ev, (...a: unknown[]) => log.push(`<${ev} ${JSON.stringify(a)}>`));
  const q = g.sim.queueLine.bind(g.sim);
  g.sim.queueLine = ((...a: Parameters<typeof q>) => (log.push(`queue|${a[0]}|${a[1]}|${a[3] ?? ''}`), q(...a))) as typeof g.sim.queueLine;
  return g;
}

/** Adventurer `i`, online for good, with this purse and this opinion of the player. */
function pick(g: Game, i: number, gold: number, bond: number): AgentState {
  const a = g.s.agents[i];
  Object.assign(a, { online: true, hp: Math.max(1, a.hp), toggleAt: g.now + 9e7, quitAt: g.now + 9e8, gold, duelAt: undefined, debt: undefined });
  adjustBond(a, 'player', -affinity(a, 'player'));
  adjustBond(a, 'player', bond);
  return a;
}
/** The two upkeeps alone (every five seconds of play). */
function wait(g: Game, seconds: number) {
  for (let t = 0; t < seconds; t += 5) {
    g.s.time += 5;
    g.sim.ties.update();
  }
}
/** The clock is `lead` seconds before the turn into the next season; the realm has seen the one before it. */
function beforeTurn(g: Game, lead = 2): number {
  const idx = seasonIndex(g.now) + 1;
  g.s.time = idx * SEASON_LEN - lead;
  return idx;
}
const run = (g: Game, n: number, dt = 0.5) => {
  for (let i = 0; i < n; i++) g.update(dt);
};

/** The scripted solo session. */
function play(log: string[]): Game {
  let g = start(migrate(JSON.parse(unpackSave(packed))), log);
  const note = (what: string, v: unknown) => log.push(`${what}=${JSON.stringify(v)}`);
  const T = () => g.sim.ties;
  const F = () => g.sim.ties.favors;
  g.p.gold = 3000;

  // --- the works: laid from the Yard only, two courses, the plaque topped, a benefactor, a finished work's stone
  const works = () => note('works', [g.s.works, plaque(g.s, WAY, g.p.name), plaque(g.s, FEN, g.p.name, 5), myShare(g.s, WAY), g.s.ledger.matOut?.works, g.p.goalsDone.includes('firstcourse')]);
  addMat(g.p.inv, 'blk_field', 64);
  addMat(g.p.inv, 'blk_slate', 64);
  note('far', deliverBlocks(g, WAY, 5));
  const yard = g.world.station('yard');
  g.p.x = yard.x + 0.5;
  g.p.y = yard.y + 0.5;
  note('lay', [deliverBlocks(g, WAY, 39), deliverBlocks(g, WAY, 11), deliverBlocks(g, WAY, 999), deliverBlocks(g, WAY, 1), deliverBlocks(g, 'nowhere', 1)]);
  works();
  const [m1, m2] = g.s.agents;
  const say = (t: string) => log.push(`mason|${t}`);
  for (let i = 0; i < 24; i++) {
    const a = i % 3 ? m1 : m2;
    a.bag.blk_field = 40;
    note('mason', agentLay(g, a, 'blk_field', 7 + i, say));
  }
  works();
  g.s.works!.laid[FEN] = workTotal(WORK[FEN]) - 6;
  placeOrder(g.s.market, g.settlement, g.now, m2.id, 'sell', 'blk_slate', MAT.blk_slate.baseValue, 4);
  m1.gold += 9000;
  note('gift', benefactorTick(g, m1, null, say));
  note('crown', [deliverBlocks(g, FEN, 9), deliverBlocks(g, FEN, 40), laidOn(g.s, FEN)]);
  works();
  let road = 0;
  for (let y = 60; y < 140; y++) for (let x = 60; x < 140; x++) road += roadMul(g, x + 0.5, y + 0.5) > 1 ? 1 : 0;
  note('road', road);

  // --- a rival's contest: refused offers, declined, lapsed, won, lost, drawn, called off
  const duel = () => note('duel', [g.s.rivalry, Math.round(g.p.gold * 100)]);
  let a = pick(g, 2, 4000, -30);
  const calm = pick(g, 3, 4000, 5);
  note('offers', [T().offerPlayer(calm, true), T().offerPlayer(a), T().offerPlayer(a, true), T().offerPlayer(a, true), T().contestScore(), T().declineChallenge(), T().declineChallenge(), T().acceptChallenge()]);
  duel();
  note('waits', T().offerPlayer(a)); // (their own rest, and the player's)
  T().offerPlayer(a, true);
  wait(g, OFFER_TTL + 5);
  duel();
  for (const [mine, theirs] of [[5, 2], [1, 4], [3, 3]]) {
    T().offerPlayer(a, true);
    note('accept', [T().acceptChallenge(), T().acceptChallenge(), T().declineChallenge()]);
    g.p.stats.kills += mine;
    a.kills += theirs;
    note('score', T().contestScore());
    wait(g, CONTEST_LEN + 5);
    duel();
  }
  g.p.gold = 12;
  T().offerPlayer(a, true);
  duel();
  T().acceptChallenge();
  g.sim.catchUp(CONTEST_LEN * 2, { step: 300 }); // away past its end: called off
  duel();
  a = pick(g, 2, 4000, -30);
  T().offerPlayer(a, true);
  T().acceptChallenge();
  g.sim.catchUp(600, { step: 300 }); // away for a part of it: still on
  duel();
  (g.sim as unknown as { removeAgent(a: AgentState): void }).removeAgent(g.sim.byId(a.id) ?? g.s.agents[2]);
  T().update();
  duel();

  // --- a friend's loan
  const loan = () => note('loan', [g.s.favor, Math.round(g.p.gold * 100)]);
  const friend = (i: number) => {
    g.p.gold = 5;
    if (g.s.favor) g.s.favor.next = 0;
    return pick(g, i, 4000, 45);
  };
  let f = friend(4);
  note('none', [F().accept(), F().decline(), F().repay()]);
  note('offered', [F().maybeOffer(calm, true), F().maybeOffer(f, true), F().maybeOffer(f, true), F().decline()]);
  friend(4);
  F().maybeOffer(f, true);
  wait(g, FAVOR_OFFER_TTL + 5);
  loan();
  F().maybeOffer(f, true);
  note('taken', [F().accept(), F().accept()]);
  wait(g, 600);
  g.p.gold = 20;
  note('part', F().repay());
  g.p.gold = 900;
  note('rest', F().repay());
  loan();
  f = friend(5);
  F().maybeOffer(f, true);
  F().accept();
  wait(g, 300);
  g.sim.catchUp(3 * 3600, { step: 600 });
  loan(); // (the clock stood still)
  f = friend(6);
  delete g.s.favor!.cur;
  F().maybeOffer(f, true);
  F().accept();
  wait(g, FAVOR_DUE + 20);
  loan();
  g.p.gold = 900;
  note('late', F().repay());
  f = friend(6);
  F().maybeOffer(f, true);
  F().accept();
  wait(g, FAVOR_DUE + FAVOR_FORGIVE + 60);
  loan();
  f = friend(7);
  F().maybeOffer(f, true);
  F().accept();
  (g.sim as unknown as { removeAgent(a: AgentState): void }).removeAgent(f);
  loan();
  // the realm's own dice: whoever holds a grudge or is fond of the player, a few thousand upkeeps
  g.p.gold = 5;
  for (let i = 8; i < 14; i++) pick(g, i, 3000, i % 2 ? 60 : -60);
  g.s.rivalry!.next = g.s.favor!.next = 0;
  for (let k = 0; k < 700; k++) {
    g.s.time += 5;
    for (let i = 8; i < 14; i++) T().tick(g.s.agents[i]);
    T().update();
  }
  duel();
  loan();

  // --- the seasons: a festival short of its goal, one the player meets, one the adventurers meet, one closed while away
  const fest = (what: string) => note(what, [g.s.season, g.p.inv.filter((e) => e?.kind === 'mat').map((e) => [(e as { id: string }).id, (e as { qty: number }).qty]), wornFlourish(g.s)?.id ?? null, keepsakesFree(g.s)]);
  const town = () => ((g.p.x = TOWN_X + 0.5), (g.p.y = TOWN_Y + 0.5), (g.path = []));
  const givers = (n: number) => {
    const goods = festivalGoods(seasonDef(ensureSeason(g.s).idx));
    for (let i = 0; i < n; i++) {
      const x = g.s.agents[i];
      x.online = true;
      x.bag[goods[0]] = 60;
      agentOffer(g, x);
    }
  };
  g.p.inv = g.p.inv.map(() => null);
  beforeTurn(g);
  ensureSeason(g.s);
  note('shut', playerOffer(g));
  run(g, 8);
  let def = seasonDef(ensureSeason(g.s).idx);
  g.p.x = TOWN_X + 60;
  note('away', playerOffer(g));
  town();
  note('empty', [playerOffer(g), weaveFlourish(g), wearFlourish(g, def.id), wearFlourish(g, null)]);
  addMat(g.p.inv, def.mat, 1);
  note('crumb', playerOffer(g));
  givers(12);
  fest('short');
  g.s.time = seasonIndex(g.now) * SEASON_LEN + FEST_LEN + 1;
  run(g, 3);
  fest('closed short');

  beforeTurn(g);
  run(g, 8);
  def = seasonDef(ensureSeason(g.s).idx);
  givers(14);
  for (let i = 0; i < 5; i++) {
    town();
    if (i === 3) activeFestival(g)!.pts = FEST_GOAL - 10;
    addMat(g.p.inv, def.mat, 9 + i * 3);
    playerOffer(g, i % 2 ? def.mat : undefined);
  }
  fest('generous');
  g.s.time = seasonIndex(g.now) * SEASON_LEN + FEST_LEN + 1;
  run(g, 3);
  fest('closed ok');
  note('weave', [weaveFlourish(g), weaveFlourish(g), wearFlourish(g, null), wearFlourish(g, 'nothing'), wearFlourish(g, def.id)]);
  fest('woven');

  beforeTurn(g);
  run(g, 8);
  def = seasonDef(ensureSeason(g.s).idx);
  town();
  addMat(g.p.inv, def.mat, 2);
  playerOffer(g);
  activeFestival(g)!.pts = FEST_GOAL - 5;
  givers(16);
  g.s.time = seasonIndex(g.now) * SEASON_LEN + FEST_LEN + 1;
  run(g, 3);
  fest('closed by them');

  const idx = beforeTurn(g);
  run(g, 8);
  def = seasonDef(idx);
  town();
  addMat(g.p.inv, def.mat, 6);
  playerOffer(g);
  activeFestival(g)!.pts = FEST_GOAL + 50;
  g.sim.catchUp(FEST_LEN + 1800, { step: 900 });
  fest('closed away');
  g = start(migrate(JSON.parse(saveJson(g.s))), log);
  run(g, 4);
  beforeTurn(g, 1200);
  g.sim.catchUp(2400, { step: 600 });
  run(g, 4); // the turn, told once back
  fest('reloaded');
  return g;
}

/** Two hours away, then three live minutes across a turn of the season (rivals and friends about, the player at the board). */
function live(g: Game) {
  g.sim.catchUp(2 * 3600);
  beforeTurn(g, 60);
  g.p.gold = 5;
  for (let i = 0; i < 6; i++) pick(g, i, 3000, i % 2 ? 60 : -60);
  g.s.rivalry!.next = g.s.favor!.next = 0;
  for (let i = 0; i < 1800; i++) {
    if (i === 900) {
      g.p.x = TOWN_X + 0.5;
      g.p.y = TOWN_Y + 0.5;
      addMat(g.p.inv, seasonDef(seasonIndex(g.now)).mat, 8);
      playerOffer(g);
    }
    g.update(0.1);
  }
}

let rnd = 12345;
beforeAll(() => {
  vi.useFakeTimers({ now: FIXED, toFake: ['Date'] });
  pinZone();
  pinNumbers();
  vi.spyOn(Math, 'random').mockImplementation(() => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x80000000));
});
afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/**
 * The two wordings the QA hunt after v0.210 changed (tests/qa_q13.test.ts), put back as they were pinned: the season's
 * "<mat> can be found while <skill>", and no word of a contest called off by an absence. So the pins stay as recorded.
 */
const asPinned = (j: string) => j.replace(/(\w+) can also turn up ([A-Z][\w' ]*\w)/g, (_, skill: string, mat: string) => `${mat} can be found while ${skill.toLowerCase()}`);
/** And (QA of v0.217, tests/qa0431.test.ts) a rival who leaves the realm in mid-contest is told: that line and the event after it. */
const leftLine = (l: string) => /^system\|\|.* has left the realm: your hunting contest is called off\./.test(l);
const newLine = (l: string) => /\|Your hunting contest with .* was called off while you were away\./.test(l);

describe('S3.5a solo works, contests, loans and festivals keep their bytes', () => {
  it('a scripted session over the works, a rival, a friend and five festivals: the same ledger, the same state, the same lines as before', () => {
    rnd = 12345;
    const log: string[] = [];
    const g = play(log);
    expect(log.filter(newLine).length).toBe(1); // (the one contest of the session an absence outlasts)
    expect(log.filter(leftLine).length).toBe(1);
    expect(log.splice(log.findIndex(leftLine), 2)[1]).toBe('<challenge []>');
    log.splice(0, log.length, ...log.filter((l) => !newLine(l)).map(asPinned));
    if (process.env.S35_LOG) writeFileSync(process.env.S35_LOG, log.join('\n'));
    const L = ledgerTotals(g.s);
    const round = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 100) / 100]));
    const p = g.p;
    const state = [
      p.gold, p.inv, p.xp, p.stats, p.goalsDone, p.tonics, g.s.market.mailbox, g.s.works, g.s.rivalry, g.s.favor, g.s.season, g.s.chronicle,
      g.s.agents.map((x) => [x.gold, x.bag, x.bonds, x.duels, x.duelAt, x.deeds]), log,
    ];
    const parts = {
      player: [p.gold, p.inv, p.xp, p.stats, p.goalsDone, p.tonics], mail: g.s.market.mailbox, works: g.s.works, ties: [g.s.rivalry, g.s.favor], season: g.s.season, chronicle: JSON.parse(oldGold(JSON.stringify(g.s.chronicle))),
      agents: g.s.agents.map((x) => [x.gold, x.bag, x.bonds, x.duels, x.duelAt, x.deeds]), log,
    };
    const got = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, sha1(asPinned(coarse(v))).slice(0, 12)]));
    if (process.env.S35_PARTS) console.log(JSON.stringify(got), sha1(asPinned(JSON.stringify(state))));
    // every machine: fractions to 9 digits, one hash per part so a failure names it
    expect([{ in: round(g.s.ledger.goldIn), out: round(g.s.ledger.goldOut), gin: L.gin, gout: L.gout, supply: moneySupply(g.s) }, got]).toEqual([LEDGER, PARTS]);
    if (!process.env.S35_LIVE) return;
    // the recording machine (Windows, Node 24): the exact bytes
    expect(sha1(asPinned(JSON.stringify(state)))).toBe(SCRIPT);
    live(g);
    if (process.env.S35_LOG) writeFileSync(`${process.env.S35_LOG}.live`, log.join('\n'));
    expect([sha1(asPinned(saveJson(g.s))), sha1(asPinned(log.join('\n'))), sha1(JSON.stringify(g.s.ledger))]).toEqual(LIVE);
  }, 240000);
});

// pinned before the first S3.5 edit (de66350)
const LEDGER = {
  in: {
    bounty: 14256, 'camp cache': 9264, caravan: 93296, collector: 70, contracts: 18834, granary: 7501, guildquest: 2635, 'monster gold': 810961,
    'new players': 5696, 'outpost float': 4000, vendor: 128212.37,
  },
  out: { 'caravan goods': 148.13, commissions: 21440, death: 27486, 'players leaving': 129078.93, recarve: 5845, repair: 3670, upkeep: 75133.31 },
  gin: 1094725.3732036895,
  gout: 286741.3856211928,
  supply: 1022144.3371672651,
};
const SCRIPT = '5a9451c0984b0eb0e0099bb40298e030c89a10f3'; // (with numbers written in English: pinNumbers; '55e96edc...' on a French PC before it)
// the same session's parts with fractions to 9 digits, recorded in a run where SCRIPT held
const PARTS = { player: 'af2a190555e5', mail: '9869bc976ef4', works: 'c69ea7801a82', ties: '551532592e0c', season: '3500e2386ee2', chronicle: '70d7f413ba91', agents: '47511065fbc4', log: '8644206c98ca' };
const LIVE = ['99f8260607a4c0df99af416cb6d9acce51e4580c', '271a8c61a60cf3d1687b47b4de4c7934a2d31f3b', 'f2855fa9a846b7c7d6cf8f1cc08bf846600f5bf1'];
