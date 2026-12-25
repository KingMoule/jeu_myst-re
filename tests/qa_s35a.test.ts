// QA S3.5a (works, contests, loans and festivals by player): attacks beyond the swarm's tests.
// docs/design/server-s3.md "Build plan S3.5" §3, §9 "QA attacks". Solo saves in every shape those four systems leave them in (damaged
// ones too), pinned on the base; every moment of leaving and coming back round a contest and a festival's end, the realm restarted or not;
// a loan's whole term in ten second visits; three players at random against a plain model of the rules; odd refs, new names, damaged
// records; a keeper over ten minutes, twice; the S2 realm host over a restart.
// Staging: tests/s33b-kit.ts, tests/s34-kit.ts, tests/s35-kit.ts.
import './before-works2'; // the pins are older than the season's work
import './before-kiln'; // the solo pins are older than Kilncraft
import './before-ml4'; // the solo pins are older than ML4 (the works that take fittings); its own keeper test: tests/workingworks.test.ts
import './before-steel'; // and than the goal "Breaking It In"
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RealmHost } from '../server/realm';
import { openStorage } from '../server/storage';
import { RNG } from '../src/core/rng';
import { CHALLENGE_LEFT, CONTEST_LEFT, CONTEST_OFF, LOAN_GONE } from '../src/data/bonds';
import { MAT } from '../src/data/items';
import { FEST_SAID, SEASONS } from '../src/data/seasons';
import { COURSE_SAID, WORK, workTotal } from '../src/data/works';
import { charOf, type Actor } from '../src/game/actor';
import { adjustBond, affinity } from '../src/game/bonds';
import { FAVOR_DUE, FAVOR_FORGIVE, sanitizeFavors } from '../src/game/favors';
import { Game } from '../src/game/game';
import { GOALS } from '../src/game/goals';
import { croftSpot } from '../src/game/homestead';
import { addMat, countMat } from '../src/game/inventory';
import { setOnShelf } from '../src/game/lore';
import { migrate, newGame, saveJson, unpackSave } from '../src/game/save';
import {
  FEST_GENEROUS, FEST_GOAL, FEST_LEN, FEST_MIN, FEST_TONICS, FEST_WARM_MAX, SEASON_LEN, activeFestival, ensureOwnSeason, ensureSeason, festivalCoarse, festivalGoods, keepsakesFree, offerValue,
  playerOffer, seasonCoarse, seasonDef, seasonIndex, seasonTick, wearFlourish, weaveFlourish, wornFlourish,
} from '../src/game/seasons';
import type { AgentState } from '../src/game/state';
import { CONTEST_LEN, OFFER_TTL, sanitizeTies } from '../src/game/ties';
import { agentLay, deliverBlocks, ensureOwnWorks, ensureWorks, plaque } from '../src/game/works';
import { TOWN_X, TOWN_Y } from '../src/game/world';
import { pinZone } from './tzpin';
import { as, fresh, heard, SEED, second, withKeeper } from './s33b-kit';
import { type Away, drift, inRealm, leave, purse, rejoin } from './s34-kit';
import { noAgents } from './s34c-kit';
import { WAY, closeFest, feels, lays, offers, openFest, upkeep } from './s35-kit';
import { oneActs } from './s36-kit';
import { rest } from './rest';

// the wall clock and Math.random pinned: whole saves are compared
const FIXED = 1797000000000;
let rnd = 1;
beforeAll(() => {
  vi.useFakeTimers({ now: FIXED, toFake: ['Date'] });
  pinZone();
  vi.spyOn(Math, 'random').mockImplementation(() => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x80000000));
});
afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Said = { ref: string; text: string }[];
const load = (g: Game) => new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
/** Units of `mat` a player has, in bags and mailbox. */
const owned = (g: Game, a: Actor, mat: string) => countMat(charOf(g, a).inv, mat) + ((a.mine === g.s ? g.s.market.mailbox : a.mine.mailbox)?.mats[mat] ?? 0);
const gone = (g: Game, w: AgentState) => inRealm(g, () => (g.sim as unknown as { removeAgent(a: AgentState): void }).removeAgent(w));
const RESULT = /hunting contest (against|with)|won the hunting contest/;

// ---- solo: only what the base has too (the pins were printed there) ----
const packedV1: string = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'));
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 12);

function solo(s: Game['s'], log: string[]): Game {
  const g = new Game(s, 3535);
  g.r = new RNG(3535);
  g.wallClock = () => FIXED;
  g.invuln = 1e9;
  g.on('chat', (m: { from: string; text: string; kind: string; color?: string }) => log.push(`${m.kind}|${m.from}|${m.text}|${m.color ?? ''}`));
  g.on('toast', (t: string, c?: string) => log.push(`!${t}|${c ?? ''}`));
  return g;
}
const reloadOf = (g: Game, log: string[], edit: (raw: any) => void = () => {}) => {
  const raw = JSON.parse(saveJson(g.s));
  edit(raw);
  return solo(migrate(raw), log);
};
const about = (g: Game, i: number, bond: number): AgentState => {
  const w = g.s.agents[i];
  Object.assign(w, { online: true, hp: Math.max(1, w.hp), toggleAt: g.now + 9e7, quitAt: g.now + 9e8, gold: 4000, duelAt: undefined, debt: undefined });
  adjustBond(w, 'player', bond - affinity(w, 'player'));
  return w;
};
const atYard = (g: Game) => {
  const y = g.world.station('yard');
  Object.assign(g.p, { x: y.x + 0.5, y: y.y + 0.5 });
  g.path = [];
};
const atBoard = (g: Game) => {
  Object.assign(g.p, { x: TOWN_X + 0.5, y: TOWN_Y + 0.5 });
  g.path = [];
};
const soloLay = (g: Game, n: number) => (atYard(g), addMat(g.p.inv, 'blk_field', n), deliverBlocks(g, WAY, n));
const soloFest = (g: Game) => {
  ensureSeason(g.s);
  g.s.time = (seasonIndex(g.now) + 1) * SEASON_LEN - 0.5;
  for (let i = 0; i < 4; i++) g.update(0.5);
  return seasonDef(g.s.season!.idx);
};
const soloGive = (g: Game, pts: number) => {
  atBoard(g);
  const mat = festivalGoods(seasonDef(g.s.season!.idx))[0];
  addMat(g.p.inv, mat, Math.ceil(pts / offerValue(mat)));
  return playerOffer(g, mat);
};
const soloContest = (g: Game) => (g.sim.ties.offerPlayer(about(g, 2, -40), true), g.sim.ties.acceptChallenge());
const soloLoan = (g: Game) => ((g.p.gold = 5), g.sim.ties.favors.maybeOffer(about(g, 3, 50), true), g.sim.ties.favors.accept());
const soloClose = (g: Game) => {
  g.s.time = g.s.season!.fest!.idx * SEASON_LEN + FEST_LEN + 1;
  for (let i = 0; i < 4; i++) g.update(0.5);
};
const keepsake = (g: Game) => (soloFest(g), soloGive(g, 200), (activeFestival(g)!.pts = FEST_GOAL + 5), soloClose(g));

/** What a save made at that moment is, reloaded (with one part damaged by hand in the last ones). */
const SOLO_SHAPES: Record<string, (g: Game, log: string[]) => Game> = {
  untouched: (g, log) => reloadOf(g, log),
  'a work half laid': (g, log) => {
    soloLay(g, 9);
    g.s.agents[1].bag.blk_field = 30;
    agentLay(g, g.s.agents[1], 'blk_field', 20, null);
    return reloadOf(g, log);
  },
  'a course one block short': (g, log) => (soloLay(g, 5), (g.s.works!.laid[WAY] = WORK[WAY].courses[0] - 1), reloadOf(g, log)),
  'a finished work': (g, log) => (soloLay(g, 5), (g.s.works!.laid[WAY] = workTotal(WORK[WAY])), reloadOf(g, log)),
  'a contest offered': (g, log) => (g.sim.ties.offerPlayer(about(g, 2, -40), true), reloadOf(g, log)),
  'a contest running': (g, log) => (soloContest(g), (g.p.stats.kills += 2), reloadOf(g, log)),
  'a contest at its last second': (g, log) => (soloContest(g), (g.s.agents[2].kills += 9), (g.s.time += CONTEST_LEN - 1), reloadOf(g, log)),
  'a contest past its end': (g, log) => (soloContest(g), (g.p.stats.kills += 2), (g.s.time += CONTEST_LEN + 60), reloadOf(g, log)),
  'a loan offered': (g, log) => ((g.p.gold = 5), g.sim.ties.favors.maybeOffer(about(g, 3, 50), true), reloadOf(g, log)),
  'a loan running': (g, log) => (soloLoan(g), reloadOf(g, log)),
  'a loan late': (g, log) => (soloLoan(g), (g.s.favor!.cur!.left = 2), g.update(5), g.update(5), g.update(5), reloadOf(g, log)),
  'a loan about to be let go': (g, log) => (soloLoan(g), Object.assign(g.s.favor!.cur!, { left: 3 - FAVOR_FORGIVE, late: true }), reloadOf(g, log)),
  'a festival open': (g, log) => (soloFest(g), soloGive(g, 90), reloadOf(g, log)),
  'a festival met, still open': (g, log) => (soloFest(g), soloGive(g, 200), soloGive(g, 90), soloGive(g, 90), soloGive(g, 90), (activeFestival(g)!.pts = FEST_GOAL + 5), reloadOf(g, log)),
  'a festival just closed': (g, log) => (keepsake(g), reloadOf(g, log)),
  'a festival short, just closed': (g, log) => (soloFest(g), soloGive(g, 90), soloClose(g), reloadOf(g, log)),
  'a festival past its hours, not closed': (g, log) => (soloFest(g), soloGive(g, 90), (activeFestival(g)!.pts = FEST_GOAL), (g.s.time += FEST_LEN + 60), reloadOf(g, log)),
  'a flourish woven and worn': (g, log) => (keepsake(g), weaveFlourish(g), reloadOf(g, log)),
  'a flourish put away, a keepsake spare': (g, log) => (keepsake(g), weaveFlourish(g), wearFlourish(g, null), (g.s.season!.keepsakes = 3), reloadOf(g, log)),
  'a croft with its curio shelf': (g, log) => {
    keepsake(g), weaveFlourish(g), soloLay(g, 12);
    const h = reloadOf(g, log, (raw) => void (raw.homestead = { at: raw.time, lv: { trophywall: 3 }, store: {}, ready: {}, visits: 0, shelf: ['cur_sapbeetle'] }));
    const at = croftSpot(h)!;
    Object.assign(h.p, { x: at.x, y: at.y });
    addMat(h.p.inv, 'cur_holestone', 1);
    log.push(JSON.stringify([setOnShelf(h, 'cur_holestone'), setOnShelf(h, 'cur_holestone'), h.s.homestead!.shelf]));
    if (h.s.homestead!.shelf!.length !== 2) throw new Error('the shelf was not staged');
    return h;
  },
  ...Object.fromEntries(
    (
      [
        ['works null', (r) => (r.works = null)],
        ['works empty', (r) => (r.works = {})],
        ['works laid odd', (r) => (r.works = { laid: { [WAY]: '12', nowhere: 4, wk_fen_footing: -3 }, marks: 7, mine: null })],
        ['works rows odd', (r) => (r.works = { laid: { [WAY]: 30 }, marks: { [WAY]: [null, 'x', ['', 4], ['Bo', 'q'], ['Bo', 4], ['Bo', 9], ['Al', 4.7], [7, 7], ['Cy', 1e9]] }, mine: { [WAY]: 7.9 } })],
        ['works mine odd', (r) => (r.works = { laid: { [WAY]: 30 }, marks: {}, mine: { [WAY]: -4, wk_fen_footing: 'x' }, benef: ['a', 2] })],
        ['rivalry null', (r) => (r.rivalry = null)],
        ['rivalry next odd', (r) => (r.rivalry = { next: 'soon' })],
        ['contest of nobody', (r) => (r.rivalry = { next: 0, cur: { from: 'zz', name: 'Zed', wager: 5, expires: 1e12 } })],
        ['contest odd wager', (r) => (r.rivalry = { next: 0, cur: { from: r.agents[2].id, name: 'Zed', wager: 5.7, expires: 1e12 } })],
        ['contest without its end', (r) => (r.rivalry = { next: 0, cur: { from: r.agents[2].id, name: 'Zed', wager: 5, expires: r.time, start: r.time } })],
        ['favor odd', (r) => (r.favor = { next: null, onTime: -3, lateCount: 'x', cur: 7 })],
        ['loan of a stranger', (r) => (r.favor = { next: 0, cur: { from: 'zz', gold: 50, accepted: true, left: 10 } })],
        ['loan without its clock', (r) => (r.favor = { next: 0, cur: { from: r.agents[3].id, name: 'x', gold: 50, lent: 2, accepted: true } })],
        ['loan far ahead', (r) => (r.favor = { next: 1e15, cur: { from: r.agents[3].id, name: 'x', gold: 50.4, lent: 2, accepted: true, left: 1e9, t: 1e15, expires: 1e15 } })],
        ['season null', (r) => (r.season = null)],
        ['season odd', (r) => (r.season = { idx: 'x', turns: null, keepsakes: 'two', flair: [] })],
        ['keepsakes negative', (r) => (r.season = { ...r.season, keepsakes: -2, flair: { owned: ['nope', SEASONS[0].id, SEASONS[0].id, 4], worn: SEASONS[1].id } })],
        ['keepsakes null', (r) => (r.season = { ...r.season, keepsakes: null, flair: { owned: 'x' } })],
        ['festival odd', (r) => (r.season = { ...r.season, fest: { idx: 'x', pts: 4, by: 7 } })],
        ['festival tally odd', (r) => (r.season = { idx: seasonIndex(r.time), turns: 1, fest: { idx: seasonIndex(r.time), pts: FEST_GOAL, by: { player: 'x', zz: 90, [r.agents[1].id]: 80, [r.agents[2].id]: null }, warm: -1 } })],
      ] as [string, (raw: any) => unknown][]
    ).map(([k, edit]) => [k, (g: Game, log: string[]) => reloadOf(g, log, (raw) => void edit(raw))]),
  ),
};
/** One shape's checkpoints. `whole`: the entire save and every line (moved by any later change to the sim), else the four systems' own state and the player's. */
function soloRun(name: string, whole: boolean): string {
  let g = solo(migrate(JSON.parse(unpackSave(packedV1))), []);
  const log: string[] = [];
  g = SOLO_SHAPES[name](g, log);
  const marks: string[] = [];
  const mark = () => {
    const s = g.s;
    const part = [Math.round(s.player.gold * 100), s.player.inv, s.player.goalsDone, s.works ?? 0, s.rivalry ?? 0, s.favor ?? 0, s.season ?? 0, wornFlourish(s)?.id ?? 0, s.homestead?.shelf ?? 0, s.market.mailbox, plaque(s, WAY, s.player.name, 5), Object.keys(s).sort(), Object.keys(s.market).sort()];
    marks.push(sha1(whole ? saveJson(s) + log.join('\n') : JSON.stringify(part)));
  };
  const T = g.sim.ties;
  mark();
  g.update(0.1);
  mark();
  // each of the four systems' own steps, no matter which one the save was in (own state only: no minute of the whole sim)
  const steps = (h: Game) => {
    const t = h.sim.ties;
    soloLay(h, 11);
    GOALS.find((q) => q.id === 'firstcourse')!.check(h);
    t.acceptChallenge() || t.offerPlayer(about(h, 4, -50), true);
    t.favors.accept() || ((h.p.gold = Math.min(h.p.gold, 20)), t.favors.maybeOffer(about(h, 5, 60), true));
    log.push(JSON.stringify([soloGive(h, 70), weaveFlourish(h), wearFlourish(h, SEASONS[0].id), t.contestScore()]));
    for (let i = 0; i < 30; i++) (h.s.time += 5), t.update();
    log.push(JSON.stringify([t.favors.repay(), t.declineChallenge(), t.favors.decline()]));
  };
  steps(g);
  mark();
  for (let i = 0; i < (whole ? 100 : 3); i++) g.update(0.1);
  mark();
  // eight hours away, and back
  if (whole) g.sim.catchUp(8 * 3600);
  else {
    g.s.time += 8 * 3600;
    T.coarseStep();
  }
  mark();
  g = reloadOf(g, log);
  g.update(0.1);
  mark();
  steps(g);
  for (let i = 0; i < (whole ? 100 : 3); i++) g.update(0.1);
  mark();
  return marks.join(' ');
}
// printed on 031a18e (feat/s34c-caravans, before S3.5a): [the four systems' own state, the whole save]; never re-pin the first to pass
const SOLO_PINS: Record<string, [string, string]> = {
  "untouched": ['5c037dfb05be de809fa9e2b9 6e2de3a26918 6e2de3a26918 6e2de3a26918 bb3ba8f4355c bf61cb1b583e', 'bd9333c8d1af 5b7b6f7e9fea 76ec0fc3de8b 62ca45345a38 d7624d9c3aa5 ad100dd5f5b4 e7429dc94c71'],
  "a work half laid": ['d0081817d33c e2d2f2a02671 a72c05bb64a2 a72c05bb64a2 a72c05bb64a2 063b6675aac7 e660340e8b0c', '110beb49be57 88bd41033610 356be4113f55 ddbdf6e71cd2 5129c77f8eef 6843c10edb68 18d468d8abbb'],
  "a course one block short": ['c4d49279b99b a50878ee25ee c6f3668f5bfb c6f3668f5bfb c6f3668f5bfb 357bfe9bc6e8 2573b60dcd51', '55dc15851a21 85dc639aaf8a 58867c764366 a449f306c263 a26ef8dfbab6 676ed3f1c004 9d1298e85e12'],
  "a finished work": ['f3a3a1e02ca9 40ba0e7607d2 10ec96c175d7 10ec96c175d7 10ec96c175d7 01166850f823 7a296f480f0c', '49a8a78cbf91 44aa7af805b1 f66bdfa5955d a1d9ff43957b f93ea8b1b893 2683c3781ad5 0a6e336350a2'],
  "a contest offered": ['d28adc33b506 121d0ebde085 4e69d6fc828c 4e69d6fc828c 50a72db50007 4601ccd81ca1 bf61cb1b583e', 'f03aa9817502 fb27bb8d9800 db6fb4cf5696 2e25fffea51f 2cebe31fd797 c0d811ee66af 8cb8a95e63d7'],
  "a contest running": ['d2f6fcd109c3 b0f21a984071 70ee88a7950a 70ee88a7950a 50a72db50007 4601ccd81ca1 bf61cb1b583e', '465ca4da4b85 357c0131f05f 92bd170f7dfc bd3d2d47eb15 bc5fa64e1b25 5e0e30fb3587 6c0450c62058'],
  "a contest at its last second": ['d2f6fcd109c3 b0f21a984071 ab67314f955e ab67314f955e ab67314f955e f64ff71d08ff 855f1e92bd75', '3ba2b5e4d401 957f72b72445 e79425f357d3 cb94d041fe8c 691900f77505 59a618dfcc36 8ace2ca23060'],
  "a contest past its end": ['d2f6fcd109c3 2e57721cb331 2790779d2ea9 2790779d2ea9 2790779d2ea9 88f6987ff2ca 5107362c1307', 'dbaf22643ce7 72b254e87832 406d80b08e5e 1a8582cd3930 952b3b5233f3 72acdfdbfe8a 0ee69f96e8e1'],
  "a loan offered": ['b22732b0d779 e282ad97b9d0 297c80cec2a6 297c80cec2a6 297c80cec2a6 00073d11c0fc 3b7304335043', '6f084b61f087 a69495185e2b 101632e7c0f8 8c7dd78602dd 146695b83e24 a5e3e8366f7d dfd6e87fb350'],
  "a loan running": ['b0d7c6892a34 b4d1c2ca592a 66518fc5fdcc 66518fc5fdcc 66518fc5fdcc d207089a69f4 705fa9812a89', '7b116857a1c2 48f45576ae5e adaf7f57aa24 e9377845e9b4 a9363a208f29 008020c60796 0aefdcc66229'],
  "a loan late": ['34d2394e18f7 34d2394e18f7 4cee70cc4d13 4cee70cc4d13 4cee70cc4d13 4ce2c2cb32eb 6f2e750c86ed', '2407531090c9 c7b890440556 ca26dbfb4bc9 64a2eb8828c6 9e3c57b9645c 2959873168f9 a565c7339155'],
  "a loan about to be let go": ['69e8aa9caf93 e393657e7019 498814e9f554 498814e9f554 498814e9f554 4c02cd4858cb bf61cb1b583e', '2f633ac1f7f9 635b3cf24014 38bb111b25c5 bbd5b935045d 71373d3158fc 668586c95f60 8e1176b8c5c8'],
  "a festival open": ['25eb77beda8c 25eb77beda8c 06d3124ccb73 06d3124ccb73 06d3124ccb73 d1fc81541ea3 4da28d557fcc', '964f890d4ef3 249d82a659bf 55d5f4a02e50 1ad1eee47d62 eedae29b2404 cb70f26b5bc4 a70448e74043'],
  "a festival met, still open": ['26acd193921f 26acd193921f 0060e1b9778a 0060e1b9778a 0060e1b9778a 150a9b1af42f e54493adcf89', '2af184c077ed 153a3a222b43 a3099e1ff8d9 a9b20316522a 1f9884f9eb3c f837f8964b17 dbde4bccba14'],
  "a festival just closed": ['7f9d9a285972 7f9d9a285972 284ff40a17df 284ff40a17df 284ff40a17df 284ff40a17df fa08c62435e2', 'b580985fd0d6 2e5c6aa54a4a 8fefb77afac0 d44436b94fba 77bc02046bae 775b124fa511 8361ea31e1b6'],
  "a festival short, just closed": ['94dc8a51b0f8 94dc8a51b0f8 df97f1b810eb df97f1b810eb df97f1b810eb df97f1b810eb 2747867c2ec4', 'cf3b44315aee c74e04d7edab eaeedb62b372 c3c0810f4286 41fc16a908fd 6ef90d3f1ec8 a3cbe056b973'],
  "a festival past its hours, not closed": ['9e1d7bc2b99b 212ebfbecb65 f3f54ad84606 f3f54ad84606 f3f54ad84606 f3f54ad84606 20c7720bf459', 'f1875ef7f867 beabfe4185ef 4e13ea901188 d175b9374b4e e091d66ca909 784d591844cd 8fb573863611'],
  "a flourish woven and worn": ['db59fef353e4 db59fef353e4 284ff40a17df 284ff40a17df 284ff40a17df 284ff40a17df fa08c62435e2', '2ccc473ea872 488b58b3b2b1 df0f33b6536f 10571c2502d6 89b491677873 b5a9c1d6144d 86b178d14b88'],
  "a flourish put away, a keepsake spare": ['35f04a859c4d 35f04a859c4d 0a069cb163ef 0a069cb163ef 0a069cb163ef 0a069cb163ef e073c38c6f2a', '057459c8506c b0bc8295138b e65b524e0040 5d87af2e36b9 6f67c0462b16 a138ec1660df 7638824144f4'],
  "a croft with its curio shelf": ['e567e80bef81 e567e80bef81 3c94d801be5b 3c94d801be5b 3c94d801be5b 3c94d801be5b 7c6352cdc4a0', 'c58478f810e7 24da081a2b58 92cd2bee9ff4 117bef92f15a 5de02d28ef8a 154a528316c6 2ed237857141'],
  "works null": ['d76b2c441804 3820cc775a36 6e2de3a26918 6e2de3a26918 6e2de3a26918 bb3ba8f4355c bf61cb1b583e', '84875eae484f 9208c88f4400 989cf373f17d d5b7dda88344 5528c5d14545 65738b52c9b2 5b7e2bed2926'],
  "works empty": ['d76b2c441804 3820cc775a36 6e2de3a26918 6e2de3a26918 6e2de3a26918 bb3ba8f4355c bf61cb1b583e', '84875eae484f 9208c88f4400 989cf373f17d d5b7dda88344 5528c5d14545 65738b52c9b2 5b7e2bed2926'],
  "works laid odd": ['d76b2c441804 3820cc775a36 6e2de3a26918 6e2de3a26918 6e2de3a26918 bb3ba8f4355c bf61cb1b583e', '84875eae484f 9208c88f4400 989cf373f17d d5b7dda88344 5528c5d14545 65738b52c9b2 5b7e2bed2926'],
  "works rows odd": ['1c786a768020 92a2b588ab72 e4b907fed7c3 e4b907fed7c3 e4b907fed7c3 8e4c02ae17f0 e1411e05feb9', 'b18447a482c1 696f88ec753b d41efd51ac98 2b04b652f453 6a283327faee f77dc95e58b2 17670c414369'],
  "works mine odd": ['89976d8b0068 276b13b27152 794ca22db29e 794ca22db29e 794ca22db29e 95b310815949 b1c1cb963c22', '63a9fc4d0847 5097d6c990e8 cd9bb74c0b65 7aebd1b27330 46dffbe6e9ad 1a701d4efda8 cc9683699cf6'],
  "rivalry null": ['ae3d1ad05020 de809fa9e2b9 6e2de3a26918 6e2de3a26918 6e2de3a26918 bb3ba8f4355c bf61cb1b583e', '0cb50f645df2 b2f41245824d 316d554952bf 1cb47cfc939b 80300d6a470c 71ffa3064882 a6ce4879582c'],
  "rivalry next odd": ['5c037dfb05be de809fa9e2b9 6e2de3a26918 6e2de3a26918 6e2de3a26918 bb3ba8f4355c bf61cb1b583e', 'bd9333c8d1af 5b7b6f7e9fea 76ec0fc3de8b 62ca45345a38 d7624d9c3aa5 ad100dd5f5b4 e7429dc94c71'],
  "contest of nobody": ['5c037dfb05be de809fa9e2b9 6e2de3a26918 6e2de3a26918 6e2de3a26918 bb3ba8f4355c bf61cb1b583e', 'bd9333c8d1af 5b7b6f7e9fea 76ec0fc3de8b 62ca45345a38 d7624d9c3aa5 ad100dd5f5b4 e7429dc94c71'],
  "contest odd wager": ['55d37d808997 90617e5ed5e1 5df0fa650180 5df0fa650180 40ed54a160b2 e2235aaddbf0 bf61cb1b583e', '2326b16ffeee 011aef36e480 aefc92f3eea6 906596fea6b0 d6bf2e7813bd 7fc04505b40c 977abfaf8c6b'],
  "contest without its end": ['5c037dfb05be de809fa9e2b9 6e2de3a26918 6e2de3a26918 6e2de3a26918 bb3ba8f4355c bf61cb1b583e', 'bd9333c8d1af 5b7b6f7e9fea 76ec0fc3de8b 62ca45345a38 d7624d9c3aa5 ad100dd5f5b4 e7429dc94c71'],
  "favor odd": ['5c037dfb05be de809fa9e2b9 6e2de3a26918 6e2de3a26918 6e2de3a26918 bb3ba8f4355c bf61cb1b583e', 'bd9333c8d1af 5b7b6f7e9fea 76ec0fc3de8b 62ca45345a38 d7624d9c3aa5 ad100dd5f5b4 e7429dc94c71'],
  "loan of a stranger": ['5c037dfb05be de809fa9e2b9 6e2de3a26918 6e2de3a26918 6e2de3a26918 bb3ba8f4355c bf61cb1b583e', 'bd9333c8d1af 5b7b6f7e9fea 76ec0fc3de8b 62ca45345a38 d7624d9c3aa5 ad100dd5f5b4 e7429dc94c71'],
  "loan without its clock": ['5c037dfb05be de809fa9e2b9 6e2de3a26918 6e2de3a26918 6e2de3a26918 bb3ba8f4355c bf61cb1b583e', 'bd9333c8d1af 5b7b6f7e9fea 76ec0fc3de8b 62ca45345a38 d7624d9c3aa5 ad100dd5f5b4 e7429dc94c71'],
  "loan far ahead": ['04dc5abd7eed 4bda8a08be58 807a70c38922 807a70c38922 807a70c38922 d73926802df9 8e0b78b3f834', 'e9515f69b265 d406a14e5ca6 babd7a7fb3dd 2e6e758b1fde 20cb25caaddb 157ab6f4d363 eceb1229695d'],
  "season null": ['4e37d43f85d9 a2c270f62dd2 fa942c6772f5 fa942c6772f5 fa942c6772f5 fe952cf6a97a 78ad9419ef8c', '2dca7bb6529d 237833d3668e 979756981536 a900475a10a2 23f3a35f7719 5c774aa9b2cd 42fc22c8a3e7'],
  "season odd": ['4d0edad84180 bc973d1b2e5b 11617e388ff4 11617e388ff4 11617e388ff4 d89db86e18e5 5900eb41dbfb', '3e4994d3b1a1 519efc0f6623 88f3071d9324 b5fe28e5f677 a75d90701fac 438c12712bc9 bbef668f7b72'],
  "keepsakes negative": ['705cea9f3752 339d2be1733e 962880f9e073 962880f9e073 962880f9e073 fac7de452903 e31ae4bab2c9', '382eea62c5f0 3aa86528a6a2 9e1c80bb5400 9f332a8cc375 4783e40c5e5b 3cdcc24b7c5a 497ffe7d0b12'],
  "keepsakes null": ['4ab331d0b904 2f404cdd5663 59626de95d0a 59626de95d0a 59626de95d0a 8d7df9ec2e82 fc3be03ad013', 'ddd7c3a4bdaf a8d9c144fc38 72232efaca3b 97865b62d6a7 e81e1ad7d460 594ec712d383 d63ce83c50d5'],
  "festival odd": ['1ca153bcad4d a2c270f62dd2 fa942c6772f5 fa942c6772f5 fa942c6772f5 fe952cf6a97a 78ad9419ef8c', '55517577e759 237833d3668e 979756981536 a900475a10a2 23f3a35f7719 5c774aa9b2cd 42fc22c8a3e7'],
  "festival tally odd": ['caa3d3d9e6a4 e1616b76df19 cbb821bd430c cbb821bd430c cbb821bd430c a3e3100519f3 a93870805bca', '95b3247f92de 593fef7d394c 548b1034a9ad 9407dd411258 ba34df0b2e3f ced70fea706d af5bba97a9a9'],
};

describe('QA S3.5a: a solo save is the base\'s, whatever its works, contest, loan or festival were doing', () => {
  it('each shape loaded, played, eight hours away, saved and loaded, played again: the same state at each checkpoint (S35_LIVE=1: the same whole save and lines)', () => {
    const got: Record<string, string> = {};
    const want: Record<string, string> = {};
    for (const k of Object.keys(SOLO_SHAPES)) {
      rnd = 99;
      got[k] = soloRun(k, false);
      want[k] = SOLO_PINS[k]?.[0];
      if (!process.env.S35_LIVE) continue;
      rnd = 99;
      got[`${k}, whole`] = soloRun(k, true);
      want[`${k}, whole`] = SOLO_PINS[k]?.[1];
    }
    if (process.env.S35_PRINT) console.log(Object.keys(SOLO_SHAPES).map((k) => `  ${JSON.stringify(k)}: ['${got[k]}', '${got[`${k}, whole`]}'],`).join('\n'));
    expect(got).toEqual(want);
    expect(Object.keys(SOLO_PINS)).toEqual(Object.keys(SOLO_SHAPES));
  }, 600_000);
});
// ---- end of solo ----

// ---------------------------------------------------------------- every moment of leaving and coming back

/** What the contest's own lines said to each player. */
const contestLines = (said: Said) => said.filter((l) => RESULT.test(l.text) && !/most kills in/.test(l.text));

describe('QA S3.5a: every moment of leaving and coming back', () => {
  it('a contest: b out before, at or after its end and back before, at or after it, once or three times, the realm restarted or not: one end, one line, and the wager moves only when they were there for it', () => {
    let n = 0;
    const seen: Record<string, number> = {};
    for (const kills of [[4, 1], [1, 4], [2, 2]])
      for (const out of [-600, -5, 0])
        for (const back of [-595, -5, -0.5, 0, 3, 700])
          for (const how of ['once', 'thrice', 'restart']) {
            if (back < out) continue;
            const what = `${kills} out ${out} back ${back} ${how}`;
            let g = fresh();
            noAgents(g);
            let b = second(g);
            purse(g, g.actor, 1000), purse(g, b, 1000);
            const w = feels(g, 2, 4000, { player: 0, [b.ref]: -50 });
            expect(as(g, b, () => g.sim.ties.offerPlayer(w, true) && g.sim.ties.acceptChallenge())).toBe(true);
            const c = b.mine.rivalry!.cur!;
            expect(c.wager).toBe(100);
            const end = c.until!;
            const said = [heard(g)];
            const d0 = drift(g);
            charOf(g, b).stats.kills += kills[0];
            w.kills += kills[1];
            g.s.time = end + out;
            let doc = leave(g, b);
            expect(drift(g)).toBeCloseTo(d0 - 1000, 6);
            inRealm(g, () => g.sim.ties.update());
            g.s.time = end + back;
            if (how === 'restart') (g = load(g)), said.push(heard(g));
            b = rejoin(g, doc);
            if (how === 'thrice') for (let i = 0; i < 2; i++) (doc = leave(g, b)), (b = rejoin(g, doc));
            inRealm(g, () => g.sim.ties.update());
            g.s.time = Math.max(g.now, end + 1);
            for (let i = 0; i < 3; i++) inRealm(g, () => g.sim.ties.update());
            const there = back < 0;
            const res = !there || kills[0] === kills[1] ? 0 : kills[0] > kills[1] ? 1 : -1;
            const r2 = g.sim.byId(w.id)!;
            expect([charOf(g, b).gold, r2.gold], what).toEqual([1000 + 100 * res, 4000 - 100 * res]);
            expect(b.mine.rivalry!.cur, what).toBeUndefined();
            const lines = contestLines(said.flat());
            expect(lines.length, `${what} ${JSON.stringify(lines)}`).toBe(1);
            expect(lines[0].ref).toBe(b.ref);
            expect(lines[0].text === CONTEST_OFF(w.name), what).toBe(!there);
            expect(r2.duels?.filter((d) => d.vs === b.ref).length ?? 0, what).toBe(there ? 1 : 0);
            expect([g.s.rivalry?.cur, drift(g)], what).toEqual([undefined, expect.closeTo(d0, 5)]);
            seen[there ? `there ${res}` : 'off'] = (seen[there ? `there ${res}` : 'off'] ?? 0) + 1;
            n++;
          }
    expect(n).toBe(126);
    expect(Object.keys(seen).sort()).toEqual(['off', 'there -1', 'there 0', 'there 1']);
  }, 240_000);

  it('three players loathed by one adventurer, the challenged one gone before the whisper is spoken: nobody hears it, nobody else is asked, and the offer is theirs again if they are back in time', () => {
    const g = fresh();
    noAgents(g);
    const b = second(g);
    const c = second(g, 'Cade');
    const w = feels(g, 2, 4000, { player: -30, [b.ref]: -60, [c.ref]: -40 });
    const said: { ref: string; kind: string; text: string }[] = [];
    g.on('chat', (m: { text: string; kind: string; from: string }) => m.from === w.name && said.push({ ref: g.actor.ref, kind: m.kind, text: m.text }));
    const dice = vi.spyOn(g.sim.ties['r' as never] as RNG, 'chance').mockImplementation((p) => p === 0.002);
    inRealm(g, () => g.sim.ties.tick(w));
    dice.mockRestore();
    expect([g.s.rivalry?.cur, b.mine.rivalry?.cur?.from, c.mine.rivalry?.cur]).toEqual([undefined, w.id, undefined]);
    let doc = leave(g, b);
    for (let i = 0; i < 40; i++) g.update(0.1);
    expect(said.filter((l) => l.kind === 'whisper')).toEqual([]);
    const x = rejoin(g, doc);
    expect(as(g, x, () => g.sim.ties.challenge?.from)).toBe(w.id);
    expect(as(g, c, () => g.sim.ties.acceptChallenge())).toBe(false);
    // back again and gone past its time: the offer lapses, without a word
    doc = leave(g, x);
    g.s.time += OFFER_TTL + 1;
    const all = heard(g);
    const y = rejoin(g, doc);
    expect([y.mine.rivalry!.cur, all]).toEqual([undefined, []]);
  });

  it('a festival: b gave enough and leaves or comes back in the very tick it closes, the tick before or after, once or three times, live or in the hours away, the realm restarted or not: thanked once, told once', () => {
    let n = 0;
    for (const quiet of [false, true])
      for (const met of [true, false])
        for (const outAt of ['before', 'same tick', 'after', 'never'])
          for (const backs of [1, 3])
            for (const restart of [false, true]) {
              const what = `${quiet} ${met} ${outAt} ${backs} ${restart}`;
              let g = fresh();
              noAgents(g);
              let b = second(g);
              const def = openFest(g);
              offers(g, g.actor, met ? FEST_GOAL : FEST_MIN);
              offers(g, b, FEST_MIN);
              const said = [heard(g)];
              charOf(g, b).inv = charOf(g, b).inv.map(() => null);
              let doc: Away | null = null;
              const close = () => closeFest(g, quiet);
              if (outAt === 'before') (doc = leave(g, b)), inRealm(g, () => g.sim.ties.update()), close();
              else if (outAt === 'same tick') {
                g.s.time = g.s.season!.fest!.idx * SEASON_LEN + FEST_LEN + 1;
                doc = leave(g, b);
                close();
              } else {
                close();
                if (outAt === 'after') doc = leave(g, b);
              }
              close();
              if (restart) {
                doc ??= leave(g, b);
                g = load(g);
                said.push(heard(g));
              }
              for (let i = 0; i < backs; i++) {
                if (doc) b = rejoin(g, doc);
                if (i < backs - 1) doc = leave(g, b);
              }
              close();
              expect([b.mine.season?.keepsakes ?? 0, owned(g, b, def.tonic)], what).toEqual(met ? [1, FEST_TONICS] : [0, 0]);
              expect([g.s.season!.keepsakes ?? 0, g.s.market.away], what).toEqual([met ? 1 : 0, undefined]);
              const tonic = MAT[def.tonic].name;
              const mine = said.flat().filter((l) => l.ref === b.ref && (l.text === FEST_SAID.thanked(def.fest.keepsake, tonic) || l.text === FEST_SAID.thankedAway(def.fest.name, def.fest.keepsake, tonic)));
              const away = outAt === 'before' || outAt === 'same tick';
              // (closed in a catch-up, a player in the game reads it in the Chronicle, as in solo)
              expect(mine.map((l) => l.text === FEST_SAID.thankedAway(def.fest.name, def.fest.keepsake, tonic)), what).toEqual(!met ? [] : away ? [true] : quiet ? [] : [false]);
              expect(g.s.chronicle!.issues.filter((i) => i.headline.includes(def.fest.name)).length, what).toBe(1);
              n++;
            }
    expect(n).toBe(64);
  }, 240_000);

  it('a loan taken, then ten second visits for its whole term: the due clock still reaches its end, the nudge comes once, repaying late clears it once, coin agrees', () => {
    const g = fresh();
    noAgents(g);
    let b = second(g);
    purse(g, g.actor, 1000), purse(g, b, 5);
    const f = feels(g, 3, 4000, { player: 0, [b.ref]: 60 });
    const d0 = drift(g);
    expect(as(g, b, () => g.sim.ties.favors.offer(f, true) && g.sim.ties.favors.accept())).toBe(true);
    const lent = b.mine.favor!.cur!.lent;
    expect([charOf(g, b).gold, f.gold]).toEqual([5 + lent, 4000 - lent]);
    const said = heard(g);
    let visits = 0;
    while (!b.mine.favor!.cur!.late && visits < 2000) {
      upkeep(g, 10); // (two upkeeps: the first starts the clock)
      const left = b.mine.favor!.cur!.left;
      const doc = leave(g, b);
      upkeep(g, 30); // away: nothing runs
      b = rejoin(g, doc);
      expect(b.mine.favor!.cur!.left).toBe(left);
      visits++;
    }
    expect(visits).toBe(FAVOR_DUE / 5 - 1); // (the first visit's clock ran from the moment the loan was taken)
    const doc = leave(g, b);
    b = rejoin(g, doc);
    upkeep(g, 60);
    expect(said.filter((l) => l.text.startsWith(`Your loan from ${f.name} is due`)).map((l) => l.ref)).toEqual([b.ref]);
    expect(b.mine.favor!.cur!.late).toBe(true);
    // repaid late in two parts, one each side of another door
    charOf(g, b).gold = 20;
    const owe = drift(g);
    expect(as(g, b, () => g.sim.ties.favors.repay())).toBe(20);
    b = rejoin(g, leave(g, b));
    expect(as(g, b, () => g.sim.ties.favors.repay())).toBe(0);
    expect(drift(g)).toBeCloseTo(owe, 6);
    charOf(g, b).gold = 1000;
    expect(as(g, b, () => [g.sim.ties.favors.repay(), g.sim.ties.favors.repay()])).toEqual([lent - 20, 0]);
    expect([charOf(g, b).gold, f.gold, b.mine.favor!.cur, b.mine.favor!.lateCount, b.mine.favor!.onTime]).toEqual([1000 - lent + 20, 4000, undefined, 1, undefined]);
    // (the purses set by hand: 20 and 1000 instead of what was in them)
    expect(drift(g)).toBeCloseTo(d0 + 20 - (5 + lent) + 1000, 5);
    expect(g.s.favor?.cur).toBeUndefined();
  }, 60_000);
});

// ---------------------------------------------------------------- three players against a model of the rules

describe('QA S3.5a: three players at random against a plain model of the rules', () => {
  interface P {
    ref: string;
    a: Actor | null;
    doc: Away | null;
    gold: number;
    laid: number;
    keeps: number;
    tonics: Record<string, number>;
    contest?: { from: string; name: string; wager: number; expires: number; until?: number; kp: number; ka: number };
    loan?: { from: string; name: string; gold: number; expires: number; left?: number; late?: boolean };
    /** World time of the last upkeep in the game (the due clock). */
    clock?: number;
  }
  const TOLD = /^The hunting contest|^You won the hunting|won the hunting contest,|was called off while you were away|has left the realm; the|has left the realm: your hunting|has written off|^You receive a|while you were away: the town kept/;

  for (const seed of [1, 2, 3])
    it(`4,000 steps (seed ${seed}): stone, festivals, contests, loans, rivals leaving the realm, doors and restarts: every purse, count, keepsake, tonic and line is the model's; coin follows the ledger`, () => {
      const r = new RNG(seed * 1009);
      let g = fresh();
      noAgents(g);
      ensureWorks(g.s);
      const wick = g.actor;
      const [b, c] = [second(g), second(g, 'Cade')];
      const ps: P[] = [wick, b, c].map((a) => ({ ref: a.ref, a, doc: null, gold: 25, laid: 0, keeps: 0, tonics: {} }));
      for (const p of ps) purse(g, p.a!, 25);
      for (const w of g.s.agents) w.gold = 3000;
      openFest(g);
      let fest = { by: {} as Record<string, number>, warm: {} as Record<string, number>, pts: 0, done: false, def: seasonDef(g.s.season!.idx) };
      let told: Said = [];
      const listen = () => (told = heard(g));
      listen();
      let want: Said = [];
      const say = (p: P, text: string) => want.push({ ref: p.ref, text });
      let coin = drift(g);
      const inDocs = () => ps.reduce((n, p) => n + (p.doc?.ch.gold ?? 0), 0);
      const done: Record<string, number> = {};
      const did = (k: string) => (done[k] = (done[k] ?? 0) + 1);
      const agent = (id: string) => g.sim.byId(id);
      const over = (p: P) => !agent(p.contest!.from) || g.now >= (p.contest!.until ?? p.contest!.expires);

      const join = (p: P) => {
        p.a = rejoin(g, p.doc!);
        p.doc = null;
        p.clock = undefined;
        if (p.contest && over(p)) {
          if (p.contest.until !== undefined) say(p, CONTEST_OFF(p.contest.name)), did('called off');
          p.contest = undefined;
        }
      };
      const out = (p: P) => ((p.doc = leave(g, p.a!)), (p.a = null));
      /** Each player here, in join order: their loan, then their contest. */
      const modelUpkeep = () => {
        for (const x of g.roster) {
          const p = ps.find((q) => q.ref === x.ref)!;
          const dt = p.clock === undefined ? 0 : Math.max(0, Math.min(30, g.now - p.clock));
          p.clock = g.now;
          const l = p.loan;
          if (l) {
            if (!agent(l.from)) {
              if (l.left !== undefined) say(p, LOAN_GONE(l.name, l.gold)), did('lender gone');
              p.loan = undefined;
            } else if (l.left === undefined) {
              if (g.now >= l.expires) p.loan = undefined;
            } else {
              l.left -= dt;
              if (!l.late && l.left <= 0) (l.late = true), did('late');
              else if (l.left <= -FAVOR_FORGIVE) say(p, `${l.name} has written off the ${l.gold}g you owed.`), (p.loan = undefined), did('let go');
            }
          }
          const c = p.contest;
          if (!c || !over(p)) continue;
          p.contest = undefined;
          const w = agent(c.from);
          if (!w || c.until === undefined) continue;
          const [k, v] = [charOf(g, x).stats.kills - c.kp, w.kills - c.ka];
          const paid = k === v ? 0 : Math.min(c.wager, Math.floor(k > v ? w.gold + (owedTo[w.id] ?? 0) : p.gold));
          p.gold += k > v ? paid : -paid;
          owedTo[w.id] = (owedTo[w.id] ?? 0) + (k > v ? -paid : paid);
          say(p, k > v ? `You won the hunting contest against ${w.name}, ${k} to ${v}${paid ? ` (+${paid}g)` : ''}.` : k < v ? `${w.name} won the hunting contest, ${v} to ${k}${paid ? ` (−${paid}g)` : ''}.` : `The hunting contest with ${w.name} ends in a draw, ${k} to ${v}.`);
          did(k > v ? 'won' : k < v ? 'lost' : 'drawn');
        }
      };
      /** Within one upkeep: what an adventurer's purse has gained in the contests before. */
      let owedTo: Record<string, number> = {};
      const settleFest = (quiet: boolean) => {
        if (fest.done) return;
        fest.done = true;
        if (fest.pts < FEST_GOAL) return void did('fell short');
        const givers = ps.filter((p) => (fest.by[p.ref] ?? 0) >= FEST_MIN);
        const tonic = MAT[fest.def.tonic].name;
        const alone = g.roster.length === 1;
        for (const p of givers) {
          p.keeps++;
          p.tonics[fest.def.tonic] = (p.tonics[fest.def.tonic] ?? 0) + FEST_TONICS;
          if (!p.a) (late[p.ref] ??= []).push(FEST_SAID.thankedAway(fest.def.fest.name, fest.def.fest.keepsake, tonic)), did('thanked away');
          else if (!quiet && !alone) say(p, FEST_SAID.thanked(fest.def.fest.keepsake, tonic));
          did('thanked');
        }
      };
      /** Lines the mail holds for a player until they join. */
      const late: Record<string, string[]> = {};

      for (let step = 0; step < 4000; step++) {
        const p = r.pick(ps);
        const k = r.pick(['lay', 'mason', 'give', 'give', 'fest', 'ask', 'ask', 'take', 'take', 'take', 'refuse', 'kills', 'kills', 'lend', 'lend', 'borrow', 'borrow', 'repay', 'wait', 'wait', 'wait', 'long', 'door', 'door', 'purse', 'gone', 'weave', ...(step % 60 === 0 ? ['restart', 'restart', 'restart', 'restart'] : [])]);
        want = [];
        told.length = 0;
        const x = p.a;
        const T = g.sim.ties;
        if (k === 'lay' && x) {
          const n = r.int(1, 5);
          const y = g.world.station('yard');
          Object.assign(charOf(g, x), { x: y.x + 0.5, y: y.y + 0.5 });
          addMat(charOf(g, x).inv, 'blk_field', n);
          const total = workTotal(WORK[WAY]);
          const got = as(g, x, () => deliverBlocks(g, WAY, n));
          expect(got, `${step}`).toBeGreaterThan(0);
          p.laid = Math.min(total, p.laid + got);
          as(g, x, () => (g.p.inv = g.p.inv.map((e) => (e?.kind === 'mat' && e.id === 'blk_field' ? null : e))));
          did('lay');
        } else if (k === 'mason') {
          const w = r.pick(g.s.agents.slice(0, 30));
          w.bag.blk_field = 8;
          inRealm(g, () => agentLay(g, w, 'blk_field', 8, () => {}));
          delete w.bag.blk_field;
        } else if (k === 'give' && x) {
          const mat = festivalGoods(fest.def)[0];
          const units = Math.ceil(r.pick([10, 30, 70, 900, 2500]) / offerValue(mat));
          Object.assign(charOf(g, x), { x: TOWN_X + 0.5, y: TOWN_Y + 0.5 });
          addMat(charOf(g, x).inv, mat, units);
          const got = as(g, x, () => playerOffer(g, mat));
          expect(got.ok, `${step}`).toBe(!fest.done && g.now < g.s.season!.fest!.idx * SEASON_LEN + FEST_LEN);
          as(g, x, () => (g.p.inv = g.p.inv.map((e) => (e?.kind === 'mat' && e.id === mat ? null : e))));
          if (got.ok) {
            fest.by[p.ref] = (fest.by[p.ref] ?? 0) + got.pts;
            fest.pts += got.pts;
            if (got.pts >= FEST_GENEROUS) fest.warm[p.ref] = Math.min(FEST_WARM_MAX, (fest.warm[p.ref] ?? 0) + 1);
            did('give');
          }
        } else if (k === 'fest') {
          if (r.chance(0.7)) continue;
          const quiet = r.chance(0.3);
          settleFest(quiet);
          const idx = g.s.season!.fest!.idx;
          g.s.time = Math.max(g.now, idx * SEASON_LEN + FEST_LEN + 1);
          inRealm(g, () => (quiet ? (seasonCoarse(g), festivalCoarse(g)) : seasonTick(g)));
          if (seasonIndex(g.now) !== idx || r.chance(0.8)) {
            const def = openFest(g);
            fest = { by: {}, warm: {}, pts: 0, done: false, def };
          }
          did('fest');
        } else if (k === 'ask' && x) {
          const w = r.pick(g.s.agents.slice(0, 12));
          w.online = true;
          adjustBond(w, p.ref, -50 - affinity(w, p.ref));
          const wager0 = Math.min(Math.round(w.gold * 0.05) < 10 ? 0 : Math.min(200, Math.round(w.gold * 0.05)), Math.floor(p.gold * 0.1));
          const ok = as(g, x, () => T.offerPlayer(w, true));
          expect(ok, `${step}`).toBe(!p.contest);
          if (ok) (p.contest = { from: w.id, name: w.name, wager: wager0, expires: g.now + OFFER_TTL, kp: 0, ka: 0 }), did('challenged');
        } else if (k === 'take' && x) {
          const ok = as(g, x, () => T.acceptChallenge());
          const c = p.contest;
          expect(ok, `${step}`).toBe(!!c && c.until === undefined);
          if (ok) Object.assign(c!, { wager: Math.min(c!.wager, Math.floor(p.gold)), until: g.now + CONTEST_LEN, kp: charOf(g, x).stats.kills, ka: agent(c!.from)!.kills }), did('contest');
        } else if (k === 'refuse' && x) {
          const [no, noLoan] = as(g, x, () => [T.declineChallenge(), T.favors.decline()]);
          expect([no, noLoan], `${step}`).toEqual([!!p.contest && p.contest.until === undefined, !!p.loan && p.loan.left === undefined]);
          if (no) p.contest = undefined;
          if (noLoan) p.loan = undefined;
        } else if (k === 'kills') {
          if (x) charOf(g, x).stats.kills += r.int(0, 3);
          if (p.contest && agent(p.contest.from)) agent(p.contest.from)!.kills += r.int(0, 3);
        } else if (k === 'lend' && x) {
          const w = r.pick(g.s.agents.slice(12, 24));
          Object.assign(w, { online: true, debt: undefined });
          adjustBond(w, p.ref, 60 - affinity(w, p.ref));
          const need = as(g, x, () => T.favors.need());
          const ok = as(g, x, () => T.favors.offer(w, true));
          expect(ok, `${step}`).toBe(!p.loan && need > 0 && w.gold >= need * 2 + 100);
          if (ok) (p.loan = { from: w.id, name: w.name, gold: need, expires: g.now + 300 }), did('offered');
        } else if (k === 'borrow' && x) {
          const l = p.loan;
          const purse0 = l && agent(l.from)?.gold;
          const ok = as(g, x, () => T.favors.accept());
          if (!l || l.left !== undefined || g.now > l.expires) expect(ok, `${step}`).toBe(false);
          else if (ok) (l.gold = Math.min(l.gold, Math.floor(purse0! - 50))), (l.left = FAVOR_DUE), (p.gold += l.gold), (p.clock = g.now), did('lent');
          else (p.loan = undefined), expect(purse0!).toBeLessThan(60);
        } else if (k === 'repay' && x) {
          if (r.chance(0.6)) continue;
          const l = p.loan;
          const paid = as(g, x, () => T.favors.repay());
          expect(paid, `${step}`).toBe(l && l.left !== undefined && agent(l.from) ? Math.min(l.gold, Math.floor(p.gold)) : 0);
          p.gold -= paid;
          if (l && paid) (l.gold -= paid), did(l.gold ? 'repaid in part' : l.late ? 'repaid late' : 'repaid'), l.gold || (p.loan = undefined);
        } else if (k === 'wait' || k === 'long') {
          for (let i = 0, n = k === 'wait' ? r.int(1, 12) : r.int(100, 1200); i < n; i++) {
            g.s.time += 5;
            owedTo = {};
            modelUpkeep();
            inRealm(g, () => g.sim.ties.update());
          }
        } else if (k === 'door' && p !== ps[0]) {
          for (let i = r.int(1, 3); i > 0; i--) {
            if (p.a) out(p);
            else {
              for (const t of late[p.ref] ?? []) say(p, t);
              delete late[p.ref];
              join(p);
            }
          }
          did('door');
        } else if (k === 'purse' && x) {
          const gold = r.pick([0, 3, 25, 25, 400]);
          coin += gold - charOf(g, x).gold;
          p.gold = charOf(g, x).gold = gold;
        } else if (k === 'gone') {
          if (r.chance(0.6)) continue;
          const id = r.pick(ps).contest?.from ?? r.pick(ps).loan?.from;
          const w = id ? agent(id) : undefined;
          if (!w) continue;
          // here: the contest is off without a word, the debt forgotten with one; away: at the join, at the first upkeep
          for (const q of ps) {
            if (!q.a) continue;
            // (told since the QA of v0.217: a contest under way, or a challenge not answered yet)
            if (q.contest?.from === w.id) say(q, (q.contest.until !== undefined ? CONTEST_LEFT : CHALLENGE_LEFT)(w.name)), (q.contest = undefined);
            if (q.loan?.from === w.id) q.loan.left !== undefined && say(q, LOAN_GONE(q.loan.name, q.loan.gold)), (q.loan = undefined);
          }
          gone(g, w);
          did('gone');
        } else if (k === 'weave' && x) {
          const def = seasonDef(seasonIndex(g.now));
          const own = x.mine.season?.flair?.owned ?? [];
          const can = !own.includes(def.id) && p.keeps > own.length;
          expect(as(g, x, () => weaveFlourish(g).ok), `${step}`).toBe(can);
          if (can) did('woven');
        } else if (k === 'restart') {
          for (const q of ps.slice(1)) if (q.a) out(q);
          const w0 = g.s.time;
          g = load(g);
          expect(g.s.time).toBe(w0);
          noAgents(g);
          ps[0].a = g.actor;
          ps[0].clock = undefined;
          listen();
          want = [];
          did('restart');
        } else continue;

        // the model, player by player
        const at = `step ${step} ${k} ${p.ref}`;
        const rows = g.s.works!.marks[WAY] ?? [];
        for (const q of ps) {
          const ch = q.a ? charOf(g, q.a) : q.doc!.ch;
          const mine = q.a ? q.a.mine : q.doc!.mine;
          expect(ch.gold, `${at}: ${q.ref}'s purse`).toBeCloseTo(q.gold, 6);
          expect(mine.works?.mine[WAY] ?? 0, `${at}: ${q.ref}'s blocks`).toBe(q.laid);
          const row = rows.filter((x) => x[2] === q.ref);
          expect(row.length <= 1 && (!row.length || (row[0][1] === q.laid && q.ref !== 'player')), `${at}: ${q.ref}'s row`).toBe(true);
          const kept = (mine.season?.keepsakes ?? 0) + (g.s.market.away?.[q.ref]?.keepsakes ?? 0);
          expect(kept, `${at}: ${q.ref}'s keepsakes`).toBe(q.keeps);
          for (const t in q.tonics) expect((q.a ? owned(g, q.a, t) : countMat(ch.inv, t) + (mine.mailbox?.mats[t] ?? 0)) + (g.s.market.away?.[q.ref]?.mats[t] ?? 0), `${at}: ${q.ref}'s tonics`).toBe(q.tonics[t]);
          const c = mine.rivalry?.cur;
          expect(c && [c.from, c.wager, c.until], `${at}: ${q.ref}'s contest`).toEqual(q.contest && [q.contest.from, q.contest.wager, q.contest.until]);
          const l = mine.favor?.cur;
          expect(l && [l.from, l.gold, l.left, !!l.late], `${at}: ${q.ref}'s loan`).toEqual(q.loan && [q.loan.from, q.loan.gold, q.loan.left, !!q.loan.late]);
          if (!fest.done) expect((q.ref === 'player' ? g.s.season!.fest!.warm : g.s.season!.fest!.warmBy?.[q.ref]) ?? 0, `${at}: warmth`).toBe(fest.warm[q.ref] ?? 0);
        }
        expect(drift(g) + inDocs(), `${at}: coin`).toBeCloseTo(coin, 4);
        const key = (l: Said[number]) => `${l.ref} ${l.text}`;
        expect(told.filter((l) => TOLD.test(l.text) && !/ ends: the offering/.test(l.text)).map(key).sort(), at).toEqual(want.map(key).sort());
      }
      for (const k of ['lay', 'give', 'thanked', 'thanked away', 'fell short', 'won', 'lost', 'called off', 'lent', 'repaid in part', 'repaid', 'late', 'repaid late', 'let go', 'door', 'restart', 'gone', 'woven', 'challenged', 'contest'])
        expect(done[k] ?? 0, `${k} of ${JSON.stringify(done)}`).toBeGreaterThan(0);
    }, 240_000);

  it('two players cross the goal in one tick, and one of them the generosity cap: the goal is told once to each, each one\'s warmth is their own, nobody\'s offering is lost', () => {
    const g = fresh();
    noAgents(g);
    const b = second(g);
    const def = openFest(g);
    g.s.season!.fest!.pts = FEST_GOAL - 80;
    const said = heard(g);
    const given = [0, 0];
    for (let i = 0; i < 5; i++) [g.actor, b].forEach((x, k) => (given[k] += offers(g, x, FEST_GENEROUS)));
    const f = g.s.season!.fest!;
    expect(f.pts).toBe(FEST_GOAL - 80 + given[0] + given[1]);
    expect(f.by).toEqual({ player: given[0], [b.ref]: given[1] });
    expect([f.warm, f.warmBy]).toEqual([FEST_WARM_MAX, { [b.ref]: FEST_WARM_MAX }]);
    expect(said.filter((l) => l.text === FEST_SAID.met(def)).map((l) => l.ref).sort()).toEqual([b.ref, 'player'].sort());
    expect(said.filter((l) => l.text.includes('the offering is complete!')).length).toBe(1);
  });

  it('a contest wagered with too little gold: the stake is what the purse holds as it starts, the loser pays what is left, never below nothing, never minted; a poor rival pays what they have', () => {
    const g = fresh();
    noAgents(g);
    const b = second(g);
    const w = feels(g, 2, 4000, { player: 0, [b.ref]: -50 });
    const go = (offerGold: number, takeGold: number, endGold: number, rival: number, res: number) => {
      charOf(g, b).gold = offerGold;
      Object.assign(w, { gold: 4000, duelAt: undefined });
      as(g, b, () => g.sim.ties.offerPlayer(w, true));
      charOf(g, b).gold = takeGold;
      expect(as(g, b, () => g.sim.ties.acceptChallenge())).toBe(true);
      const wager = b.mine.rivalry!.cur!.wager;
      charOf(g, b).gold = endGold;
      w.gold = rival;
      res > 0 ? charOf(g, b).stats.kills++ : w.kills++;
      const d = drift(g);
      upkeep(g, CONTEST_LEN + 5);
      expect(b.mine.rivalry!.cur).toBeUndefined();
      expect(drift(g)).toBeCloseTo(d, 6);
      return [wager, charOf(g, b).gold, w.gold];
    };
    expect(go(1000, 1000, 1000, 4000, -1)).toEqual([100, 900, 4100]);
    expect(go(1000, 30.7, 30.7, 4000, -1)).toEqual([30, 30.7 - 30, 4030]);
    expect(go(1000, 1000, 12.5, 4000, -1)).toEqual([100, 0.5, 4012]);
    expect(go(1000, 0, 500, 4000, -1)).toEqual([0, 500, 4000]);
    expect(go(1000, 1000, 0, 7.25, 1)).toEqual([100, 7, 0.25]);
    expect(go(0, 1000, 1000, 4000, 1)).toEqual([0, 1000, 4000]);
  });
});

// ---------------------------------------------------------------- odd refs, new names, damaged records

describe('QA S3.5a: odd refs, new names and damaged records', () => {
  it("players called constructor, __proto__, player, nobody and a:b (refs 'p:...') lay, give, duel and borrow like anyone, here and away and over a restart", () => {
    for (const name of ['constructor', '__proto__', 'toString', 'player', '', 'a:b', 'a1']) {
      let g = fresh();
      noAgents(g);
      let b = g.addActor(`id-${name}`, `p:${name}`, newGame(name || 'Nameless', SEED).player);
      purse(g, b, 1000);
      expect(lays(g, b, 6)).toBe(6);
      const w = feels(g, 2, 4000, { [b.ref]: -50 });
      const f = feels(g, 3, 4000, { [b.ref]: 60 });
      as(g, b, () => g.sim.ties.offerPlayer(w, true) && g.sim.ties.acceptChallenge());
      charOf(g, b).gold = 5;
      expect(as(g, b, () => g.sim.ties.favors.offer(f, true) && g.sim.ties.favors.accept()), name).toBe(true);
      const def = openFest(g);
      g.s.season!.fest!.pts = FEST_GOAL;
      offers(g, b, FEST_GENEROUS);
      expect(g.s.season!.fest!.warmBy, name).toEqual(Object.fromEntries([[b.ref, 1]]));
      charOf(g, b).inv = charOf(g, b).inv.map(() => null);
      const doc = leave(g, b);
      g = load(g);
      noAgents(g);
      closeFest(g);
      expect(Object.keys(g.s.market.away!), name).toEqual([b.ref]);
      const said = heard(g);
      b = rejoin(g, doc);
      expect([b.mine.season!.keepsakes, owned(g, b, def.tonic), b.mine.works!.mine[WAY], b.mine.rivalry!.cur], name).toEqual([1, FEST_TONICS, 6, undefined]);
      expect(said.filter((l) => l.text === CONTEST_OFF(w.name)).map((l) => l.ref), name).toEqual([b.ref]);
      expect(plaque(g.s, WAY, charOf(g, b).name, 5, b.mine, b.ref), name).toEqual([{ name: charOf(g, b).name, n: 6, you: true }]);
      lays(g, b, 1);
      expect(g.s.works!.marks[WAY], name).toEqual([[charOf(g, b).name, 7, b.ref]]);
      expect(g.s.chronicle!.issues[0].stories.join(' '), name).toContain(`${charOf(g, b).name} gave`);
      expect(keepsakesFree(g.s), name).toBe(0);
    }
    expect(({} as Record<string, unknown>).keepsakes).toBeUndefined();
  }, 60_000);

  it('a player renamed between two lays and two offerings: one row and one giver, the new name; renamed while away, the plaque and the thanks carry the name they gave under until they act again', () => {
    const g = fresh();
    noAgents(g);
    let b = second(g);
    lays(g, b, 4);
    openFest(g);
    g.s.season!.fest!.pts = FEST_GOAL;
    offers(g, b, FEST_MIN);
    charOf(g, b).name = 'Brynja';
    lays(g, b, 2);
    offers(g, b, 200);
    expect(g.s.works!.marks[WAY]).toEqual([['Brynja', 6, b.ref]]);
    expect(g.s.season!.fest!.names).toEqual({ [b.ref]: 'Brynja' });
    const doc = leave(g, b);
    doc.ch.name = 'Brynhild';
    closeFest(g);
    expect(g.s.chronicle!.issues[0].stories.filter((t) => t.startsWith(FEST_SAID.thanksStory))).toEqual([expect.stringContaining('Brynja gave')]);
    b = rejoin(g, doc);
    expect(plaque(g.s, WAY, charOf(g, b).name, 5, b.mine, b.ref)).toEqual([{ name: 'Brynhild', n: 6, you: true }]);
    lays(g, b, 1);
    expect(g.s.works!.marks[WAY]).toEqual([['Brynhild', 7, b.ref]]);
  });

  const JUNK = (): unknown[] => [null, 'x', '5', 7, -3, 2.5, true, [], [null], ['x'], {}, { a: 1 }, 1e999, NaN];

  it("a saved realm whose per-player festival fields are damaged (warmBy, names, a tally, a held keepsake): it loads, the festival is given to, capped and closed, and nobody is called [object Object]", () => {
    for (const key of ['warmBy', 'names', 'warmBy.ref', 'names.ref', 'by.ref', 'away.keepsakes'])
      for (const j of JUNK()) {
        const what = `${key} ${JSON.stringify(j)}`;
        const g0 = fresh();
        noAgents(g0);
        const b0 = second(g0);
        const def = openFest(g0);
        g0.s.season!.fest!.pts = FEST_GOAL;
        offers(g0, b0, FEST_GENEROUS);
        const doc = leave(g0, b0);
        doc.ch.inv = doc.ch.inv.map(() => null);
        const raw = JSON.parse(saveJson(g0.s));
        const f = raw.season.fest;
        if (key === 'warmBy' || key === 'names') f[key] = j;
        else if (key === 'warmBy.ref' || key === 'names.ref') f[key.slice(0, -4)] = { [b0.ref]: j };
        else if (key === 'by.ref') f.by[b0.ref] = j;
        else raw.market.away = { [b0.ref]: { gold: 0, mats: {}, items: [], sales: 0, keepsakes: j } };
        const g = new Game(migrate(JSON.parse(JSON.stringify(raw))), SEED);
        noAgents(g);
        const said = heard(g);
        closeFest(g);
        const stories = g.s.chronicle!.issues[0].stories.join('\n');
        const b = rejoin(g, doc);
        expect(stories + said.map((l) => l.text).join('\n'), what).not.toMatch(/\[object|undefined|NaN|null/);
        const had = key === 'away.keepsakes' && typeof j === 'number' && j > 0 && Number.isFinite(j) ? j : 0;
        const by = key !== 'by.ref' ? 60 : typeof j === 'number' && Number.isFinite(j) ? j : 0;
        expect([b.mine.season?.keepsakes ?? 0, owned(g, b, def.tonic)], what).toEqual(by >= FEST_MIN ? [1 + had, FEST_TONICS] : [0, 0]);
        // the next one, live: the cap still holds after damage to it
        const h = new Game(migrate(JSON.parse(JSON.stringify(raw))), SEED);
        noAgents(h);
        const x = rejoin(h, JSON.parse(JSON.stringify(doc)));
        for (let i = 0; i < 6; i++) offers(h, x, FEST_GENEROUS);
        const spent = key === 'warmBy.ref' && typeof j === 'number' && Number.isFinite(j) && j >= 0 ? j : 0;
        expect(h.s.season!.fest!.warmBy![x.ref], what).toBe(Math.max(FEST_WARM_MAX, spent > FEST_WARM_MAX ? spent : spent % 1 ? Math.ceil(FEST_WARM_MAX - spent) + spent : 0));
        expect(h.s.season!.fest!.names, what).toEqual(expect.objectContaining({ [x.ref]: 'Bryn' }));
      }
  }, 60_000);

  it("a joiner's damaged document (blocks, keepsakes, flourishes, contest, loan), repaired as S3.6 will at the join, plays on: no throw, no number that is not one, the realm's own halves untouched", () => {
    for (const key of ['works', 'works.mine', 'works.mine.way', 'season', 'season.keepsakes', 'season.flair', 'season.flair.owned', 'season.flair.worn', 'rivalry', 'rivalry.next', 'rivalry.cur', 'rivalry.cur.wager', 'rivalry.cur.until', 'favor', 'favor.cur', 'favor.cur.left', 'favor.cur.gold'])
      for (const j of JUNK()) {
        const what = `${key} ${JSON.stringify(j)}`;
        const g = fresh();
        noAgents(g);
        const b = second(g);
        purse(g, b, 1000);
        const w = feels(g, 2, 4000, { [b.ref]: -50 });
        const f = feels(g, 3, 4000, { [b.ref]: 60 });
        const doc = leave(g, b) as any;
        doc.mine = {
          works: { mine: { [WAY]: 5 } }, season: { keepsakes: 2, flair: { owned: [SEASONS[0].id], worn: SEASONS[0].id } },
          rivalry: { next: 0, cur: { from: w.id, name: w.name, wager: 10, expires: g.now + 50, start: g.now, until: g.now + 100, baseP: 0, baseA: 0 } },
          favor: { next: 0, cur: { from: f.id, name: f.name, gold: 50, lent: 50, t: g.now, expires: g.now + 9, accepted: true, left: 20 } },
        };
        const path = key.replace('mine.way', `mine.${WAY}`).split('.');
        let o = doc.mine;
        for (const k of path.slice(0, -1)) o = o[k];
        o[path[path.length - 1]] = j;
        doc.mine = JSON.parse(JSON.stringify(doc.mine));
        const m = doc.mine;
        // (docs/design/server-s3.md "Build plan S3.5" §8: the S3.6 join)
        ensureOwnWorks(m);
        if (m.season && typeof m.season === 'object' && !Array.isArray(m.season)) ensureOwnSeason(m.season);
        else delete m.season;
        const fix = { time: g.now, agents: g.s.agents, rivalry: m.rivalry, favor: m.favor };
        sanitizeTies(fix), sanitizeFavors(fix);
        Object.assign(m, { rivalry: fix.rivalry, favor: fix.favor });
        const halves = () => JSON.stringify([g.s.works, g.s.season, g.s.rivalry?.cur, g.s.favor?.cur]);
        const realm = halves();
        const said = heard(g);
        const x = rejoin(g, doc);
        const d0 = drift(g);
        upkeep(g, 300);
        expect(drift(g), what).toBeCloseTo(d0, 6);
        as(g, x, () => (keepsakesFree(x.mine), wornFlourish(x.mine), weaveFlourish(g), wearFlourish(g, SEASONS[0].id), g.sim.ties.contestScore(), g.sim.ties.favors.repay()));
        expect(halves(), what).toBe(realm);
        lays(g, x, 2);
        const n = x.mine.works!.mine[WAY];
        expect(Number.isInteger(n) && n >= 2 && n <= workTotal(WORK[WAY]) && g.s.works!.marks[WAY][0][1] === n, `${what}: ${n}`).toBe(true);
        expect(Number.isFinite(charOf(g, x).gold) && charOf(g, x).gold >= 0, what).toBe(true);
        expect(said.map((l) => l.text).join('\n'), what).not.toMatch(/\[object|undefined|NaN/);
        // (a list where a record belongs stays the list it is, in solo saves too: the join of S3.6 starts from a record)
        if (!Array.isArray(j)) expect(JSON.stringify(x.mine), what).not.toContain('null');
      }
  }, 120_000);
});

// ---------------------------------------------------------------- ten minutes with a keeper

describe('QA S3.5a: a keeper over ten minutes', () => {
  const FILES = /(game[\\/](works|ties|favors|seasons|mail|goals)|ui[\\/](works|seasons))\.ts/;
  const EARLY = 1500;
  /** `ticks` updates (6000: ten minutes): four festivals (one b is away for the end of, one short), contests and loans for everyone in turn, stone from players and masons, b in and out every ten seconds for a minute, c now and then. */
  async function run(ticks: number) {
    rnd = 55;
    const { g, a, b, k } = withKeeper();
    let x = b;
    let c = second(g, 'Cade');
    c.rt.invuln = 1e9;
    for (const p of [a, x, c]) purse(g, p, 25);
    for (const w of g.s.agents) w.gold = Math.max(w.gold, 1500);
    ensureWorks(g.s).laid[WAY] = WORK[WAY].courses[0] - 20;
    const keeper = () => JSON.stringify([k.mine, charOf(g, k).gold, charOf(g, k).inv]);
    const keeper0 = keeper();
    let docB: Away | null = null;
    let docC: Away | null = null;
    let i = 0;
    const said: (Said[number] & { i: number; kind: string; from: string })[] = [];
    g.on('chat', (m: { text: string; kind: string; from: string }) => said.push({ ref: g.actor.ref, text: m.text, kind: m.kind, from: m.from, i }));
    g.on('toast', (text: string) => said.push({ ref: g.actor.ref, text, kind: '!', from: '', i }));
    const bad = new Set<string>();
    g.onStray = () => {
      const st = new Error().stack ?? '';
      // (every kill asks whether the acting player is below the Stair, game.ts `killMonster`: S3.12's)
      if (FILES.test(st) && !(st.includes('killMonster') && st.includes('get delve'))) bad.add(st.split('\n').slice(2, 9).join('\n'));
    };
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 60;
    const out = () => (docB?.ch.gold ?? 0) + (docC?.ch.gold ?? 0);
    let coin = drift(g);
    let worst = 0;
    const spend = (p: Actor, gold: number) => ((coin += gold - charOf(g, p).gold), (charOf(g, p).gold = gold));
    /** What must have been said: to whom, a text that names it. */
    const want: Said = [];
    const kept: Record<string, number> = {};
    const turns: string[] = [];
    const state = () => (saveJson(g.s) + JSON.stringify([[x, c].map((p) => [p.ch, p.mine]), said])).replace(/"created":\d+/g, '');
    let early = '';
    const here = () => [a, docB ? null : x, docC ? null : c].filter((p): p is Actor => !!p);
    try {
      for (; i < ticks; i++) {
        if (i % 300 === 299) await rest();
        // the doors: b every ten seconds in the second minute and again in the seventh, away over the second festival's end; c now and then
        const flick = (i >= 600 && i < 1200) || (i >= 4000 && i < 4600);
        if (flick ? i % 100 === 0 : i === 2300) docB = leave(g, x);
        if (docB && (flick ? i % 100 === 5 : i === 3000)) (x = rejoin(g, docB)), (x.rt.invuln = 1e9), (docB = null);
        if (i % 1100 === 700) docC = leave(g, c);
        if (docC && i % 1100 === 760) (c = rejoin(g, docC)), (c.rt.invuln = 1e9), (docC = null);
        // a contest and a loan each, whenever they have none
        if (i % 150 === 40)
          for (const p of here()) {
            const rival = g.s.agents[(i / 10) % 17];
            const friend = g.s.agents[20 + ((i / 10) % 19)];
            if (!p.mine.rivalry?.cur) {
              Object.assign(rival, { online: true, hp: Math.max(1, rival.hp), toggleAt: g.now + 9e7, quitAt: g.now + 9e8 });
              adjustBond(rival, p.ref, -50 - affinity(rival, p.ref));
              as(g, p, () => g.sim.ties.offerPlayer(rival, true) && (p === a && i % 300 === 40 ? g.sim.ties.declineChallenge() : g.sim.ties.acceptChallenge()));
            }
            if (!p.mine.favor?.cur) {
              spend(p, 10);
              Object.assign(friend, { online: true, hp: Math.max(1, friend.hp), toggleAt: g.now + 9e7, quitAt: g.now + 9e8, debt: undefined });
              adjustBond(friend, p.ref, 60 - affinity(friend, p.ref));
              as(g, p, () => g.sim.ties.favors.offer(friend, true) && g.sim.ties.favors.accept());
            } else if (i % 600 === 190) as(g, p, () => g.sim.ties.favors.repay());
          }
        // an hour's jump now and then: contests end, a due clock takes at most thirty seconds of it
        if (i % 900 === 450) g.s.time += CONTEST_LEN;
        // stone
        if (i % 130 === 10) for (const p of here()) lays(g, p, 3);
        if (i % 90 === 20) {
          const w = g.s.agents[i % 31];
          w.bag.blk_field = (w.bag.blk_field ?? 0) + 12;
          inRealm(g, () => agentLay(g, w, 'blk_field', 12, (t) => said.push({ ref: 'mason', text: t, kind: 'mason', from: w.name, i })));
        }
        // the festivals
        if (i % 1500 === 200) turns.push(openFest(g).id);
        if (i % 1500 === 400) for (const p of here()) offers(g, p, FEST_GENEROUS);
        if (i % 1500 === 410 && i !== 3410) offers(g, a, FEST_GOAL);
        if (i % 1500 === 1000) {
          const f = g.s.season!.fest!;
          const def = seasonDef(f.idx);
          const met = f.pts >= FEST_GOAL;
          for (const p of [a, docB ?? x, docC ?? c]) if (met && (f.by[p.ref] ?? 0) >= FEST_MIN) {
            kept[p.ref] = (kept[p.ref] ?? 0) + 1;
            const t = MAT[def.tonic].name;
            want.push({ ref: p.ref, text: 'rt' in p ? FEST_SAID.thanked(def.fest.keepsake, t) : FEST_SAID.thankedAway(def.fest.name, def.fest.keepsake, t) });
          }
          closeFest(g);
        }
        g.update(0.1);
        if (i === EARLY - 1) early = state();
        if (i % 25 === 0) worst = Math.max(worst, Math.abs(drift(g) + out() - coin));
      }
      if (docB) x = rejoin(g, docB);
      if (docC) c = rejoin(g, docC);
    } finally {
      Error.stackTraceLimit = limit;
      g.onStray = null;
    }
    return { g, a, b: x, c, said, bad: [...bad], worst, early, want, kept, turns, keeper0, keeper: keeper() };
  }
  let first: Awaited<ReturnType<typeof run>>;

  it('no stray read from the step\'s files, coin and ledger agree, the keeper is given nothing; every turn, opening, goal, thanks, course, contest and loan is told once, to the right player', async () => {
    first = await run(6000);
    const { g, a, b, c, said, want, kept, turns } = first;
    expect(first.bad).toEqual([]);
    expect(first.worst).toBeLessThan(1e-3);
    expect(first.keeper).toBe(first.keeper0);
    expect(said.filter((l) => /Keeper\b|~keeper|undefined|NaN|\[object/.test(l.text) || (l.ref === '~keeper' && l.kind === '!' && !/Rift|World boss/.test(l.text)))).toEqual([]); // (rifts and colossi toast the realm's phase: not this step's)
    // (the realm began inside its first season's festival, which nobody met)
    expect(turns).toEqual([1, 2, 3, 4].map((n) => seasonDef(n).id));
    // thanks: exactly those owed
    const thanks = said.filter((l) => l.kind !== '!' && (/^You receive a /.test(l.text) || /while you were away: the town kept/.test(l.text)));
    const key = (l: Said[number]) => `${l.ref} ${l.text}`;
    expect(thanks.map(key).sort()).toEqual(want.map(key).sort());
    expect(want.some((l) => /while you were away/.test(l.text))).toBe(true);
    for (const p of [a, b, c]) expect(p.mine.season?.keepsakes ?? 0, p.ref).toBe(kept[p.ref] ?? 0);
    // each turn's line and each festival's closing line once
    for (const id of turns) {
      const def = SEASONS.find((s) => s.id === id)!;
      expect(said.filter((l) => l.text === `${def.icon} The season turns: ${def.name}. ${def.flavor}`).length, id).toBe(turns.filter((t) => t === id).length);
      expect(said.filter((l) => l.text.startsWith(`${def.icon} ${def.fest.name} ends: `)).length, id).toBe(id === seasonDef(0).id ? 2 : 1);
    }
    // each player's contests: as many ends told as begun, none told twice, none to anyone else
    let ends = 0;
    for (const p of [a, b, c]) {
      const n = (re: RegExp) => said.filter((l) => l.ref === p.ref && l.kind !== '!' && re.test(l.text)).length;
      const begun = n(/^Hunting contest with/);
      const ended = n(/^You won the hunting contest|won the hunting contest,|^The hunting contest with|hunting contest with .* was called off/);
      expect(begun, p.ref).toBeGreaterThan(2);
      expect([ended, ended + 1], `${p.ref} ${begun}`).toContain(begun);
      expect(begun - ended, p.ref).toBe(p.mine.rivalry?.cur?.start === undefined ? 0 : 1);
      ends += ended;
      const lent = n(/ lent you \d+g/);
      expect(lent - n(/repaid|has written off|you owed is forgotten/), p.ref).toBe(p.mine.favor?.cur?.accepted ? 1 : 0);
    }
    expect(ends).toBeGreaterThan(6);
    // a course: told once to everyone in the game
    const done = said.filter((l) => l.text === COURSE_SAID(WORK[WAY], 0));
    expect(new Set(done.map((l) => l.ref)).size).toBe(done.length);
    expect(done.length).toBeGreaterThan(1);
    for (const p of [b, c]) expect(g.s.works!.marks[WAY].filter((r) => r[2] === p.ref).map((r) => r[1]), p.ref).toEqual([p.mine.works!.mine[WAY]]);
    // whispers about a contest or a loan only reach a player who was in one with that adventurer
    expect(said.filter((l) => l.kind === 'whisper' && l.ref === '~keeper')).toEqual([]);
  }, 300_000);

  it('the same script again gives the same bytes (its first 1500 updates: the save, both documents, everything said)', async () => {
    expect(first.early.length).toBeGreaterThan(1000);
    expect((await run(EARLY)).early === first.early).toBe(true);
  }, 300_000);
});

// ---------------------------------------------------------------- the S2 realm host

describe('QA S3.5a: the realm host', () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-qa-s35a-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("a restart with a plaque, a contest, a loan and an open festival of the seat's and of an absent player's: the document comes back as it was, the festival closes after it, each is thanked once", async () => {
    const errors: unknown[] = [];
    const open = async () => {
      const storage = await openStorage({ dataDir: join(root, 'data'), saveVersionsKeep: 2 });
      const host = oneActs(await RealmHost.open({ storage, log: () => {}, warm: 'none', loop: false, onError: (e) => errors.push(e) }));
      host.game.wallClock = () => FIXED;
      return { storage, host };
    };
    const docOf = (h: RealmHost) => JSON.stringify([h.game.s.works, h.game.s.season, h.game.s.market.away]);
    const ownOf = (h: RealmHost) => JSON.stringify([h.game.actor.mine.works, h.game.actor.mine.rivalry, h.game.actor.mine.favor]);
    let { storage, host } = await open();
    let p = await host.join('p1', 'Tester');
    for (let i = 0; i < 20; i++) host.tick();
    let g = host.game;
    const def = openFest(g);
    const works = ensureWorks(g.s);
    Object.assign(works, { laid: { [WAY]: 12 }, marks: { [WAY]: [['Seven', 7, 'p:7'], ['Tester', 5, 'p:1']] } });
    g.actor.mine.works = { mine: { [WAY]: 5 } };
    const f = g.s.season!.fest!;
    Object.assign(f, { pts: FEST_GOAL + 9, by: { 'p:1': 90, 'p:7': 80 }, warmBy: { 'p:1': 1, 'p:7': 1 }, names: { 'p:1': 'Tester', 'p:7': 'Seven' } });
    p.gold = 500;
    const rival = g.sim.addAgent(5);
    Object.assign(rival, { online: true, gold: 4000 });
    adjustBond(rival, 'p:1', -50 - affinity(rival, 'p:1'));
    expect(g.sim.ties.offerPlayer(rival, true) && g.sim.ties.acceptChallenge()).toBe(true);
    p.gold = 5;
    const friend = g.sim.addAgent(5);
    Object.assign(friend, { online: true, gold: 4000, debt: undefined });
    adjustBond(friend, 'p:1', 60 - affinity(friend, 'p:1'));
    expect(g.sim.ties.favors.offer(friend, true) && g.sim.ties.favors.accept()).toBe(true);
    const theirs = ownOf(host);
    await host.leave('p1');
    const saved = docOf(host);
    await host.close();
    await storage.close();
    ({ storage, host } = await open());
    try {
      expect(docOf(host)).toBe(saved);
      g = host.game;
      p = await host.join('p1');
      expect(ownOf(host)).toBe(theirs);
      const said = heard(g);
      closeFest(g);
      closeFest(g);
      for (let i = 0; i < 5; i++) host.tick();
      expect([g.actor.mine.season!.keepsakes, countMat(p.inv, def.tonic) + (g.actor.mine.mailbox?.mats[def.tonic] ?? 0)]).toEqual([1, FEST_TONICS]);
      expect(g.s.market.away!['p:7']).toMatchObject({ keepsakes: 1, mats: { [def.tonic]: FEST_TONICS } });
      expect(said.filter((l) => l.text.includes(' ends: the offering was met')).length).toBe(1);
      expect(g.s.chronicle!.issues[0].stories.filter((t) => t.startsWith(FEST_SAID.thanksStory)).map((t) => t.split(' gave')[0])).toEqual([`${FEST_SAID.thanksStory}Tester`, `${FEST_SAID.thanksStory}Seven`]);
      const seven = g.addActor('seven', 'p:7', newGame('Seven', SEED).player);
      expect([seven.mine.season!.keepsakes, owned(g, seven, def.tonic), g.s.market.away]).toEqual([1, FEST_TONICS, undefined]);
      expect(g.actor.mine.season!.keepsakes).toBe(1);
      g.removeActor('seven');
      expect(errors).toEqual([]);
    } finally {
      await host.close();
      await storage.close();
    }
  }, 120_000);
});
