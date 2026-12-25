// S3.4b: the solo Contract Board never changes (docs/design/server-s3.md "Build plan S3.4b" §1). The v1 fixture (a real
// save) is loaded and played through every rule the step touches: requests, commissions, standing, titles, rivals, gear
// orders, the Moot's order over two weeks, needs (goods, gear, a poster who cannot pay, a quest role's), gatherings
// (sponsored by the player, by an adventurer, by nobody; attended, given to, honoured, thanked), a reload. Pinned by what
// the script printed before the first S3.4b edit (5e99a60). LEDGER (every faucet and sink, the coin supply) and SCRIPT (the
// contracts state, purse, bags, xp, counters, adventurers' standing and bonds, every line and toast) are always checked;
// LIVE (S34B_LIVE=1 only: any later ticket that touches the sim moves it) is the whole save, every line and the ledger after two
// hours away and three live minutes by the board. A failure on this branch means solo changed: never re-pin to pass.
import './before-ml3'; // the pins are older than ML3 slice 2
import './before-talk'; // and older than the talk's third round
import { oldWords } from './before-names'; // and than the naming pass
import { createHash } from 'crypto';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import {
  PATRONS, REP_TIERS, WEEK, agentGearHandIn, agentsTakeContracts, bestGearCandidate, earnedTitles, grandDeliver, patronSecret, playerGearHandIn,
  playerGearReward, playerHandIn, playerKnowsRecipe, playerRep, playerReward, playerTitle, playerXp, rivalCost, setPlayerTitle, tickContracts, type GearContract,
} from '../src/game/contracts';
import { Game } from '../src/game/game';
import {
  GATHER_KINDS, GATHER_LEAD, GATHER_LEN, SPONSOR_COOLDOWN, agentArrives, agentSponsor, currentGathering, playerGiftRep, playerGiftRoom, playerGiftThanks,
  playerGive, sponsorBlock, sponsorGathering, sponsorName, sponsorWait, tickGatherings,
} from '../src/game/gatherings';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { makeItem } from '../src/game/loot';
import { ensureNeeds, needsTick, playerCanFill, playerFill, postNeed, postRoleNeed, roleNeed, withdrawRoleNeed, type Need } from '../src/game/needs';
import { dropOrphanNeeds, shownTitle, wearTitle } from '../src/game/quests';
import { migrate, saveJson, unpackSave } from '../src/game/save';

const FIXED = 1797000000000;
const packed: string = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'));
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');

/** A Game on `s` with seeded rolls, whose every line (queued ones too) and toast goes to `log`. */
function start(s: Game['s'], log: string[]): Game {
  const g = new Game(s, 3412);
  g.r = new RNG(3412);
  g.wallClock = () => FIXED;
  g.invuln = 1e9;
  g.on('chat', (m: { from: string; text: string; kind: string }) => log.push(`${m.kind}|${m.from}|${m.text}`));
  g.on('toast', (t: string) => log.push(`!${t}`));
  const q = g.sim.queueLine.bind(g.sim);
  g.sim.queueLine = ((...a: Parameters<typeof q>) => (log.push(`queue|${a[0]}|${a[1]}`), q(...a))) as typeof g.sim.queueLine;
  return g;
}

/** The scripted solo session. */
function play(log: string[]): Game {
  let g = start(migrate(JSON.parse(unpackSave(packed))), log);
  const r = new RNG(341);
  const note = (what: string, v: unknown) => log.push(`${what}=${JSON.stringify(v)}`);
  const bags = () => void (g.p.inv = g.p.inv.map(() => null));
  const [a, b, c] = g.s.agents;
  for (const w of [a, b, c]) Object.assign(w, { gold: 9000, online: true });
  g.p.gold = 5000;
  bags();
  const C = g.s.contracts;
  C.rep = {};
  const rep = C.rep;

  // requests as a stranger, then standing: tiers, a secret, a rival cooled, a title taken, worn and taken off
  tickContracts(g.s);
  for (let i = 0; i < 2; i++) {
    const x = C.open[0];
    note('worth', [playerReward(g.s, x), playerXp(g.s, x.patron, x.xp), rivalCost(g.s, x.patron, 20)]);
    note('missing', playerHandIn(g, x.id));
    g.giveMat('player', x.mat, x.qty);
    note('request', [playerHandIn(g, x.id), playerHandIn(g, x.id)]);
  }
  Object.assign(rep, { quartermaster: 135, wardens: 60, bellfounders: 355, haldric: 41, wynna: 200, pell: 380 });
  playerRep(g, 'the Quartermaster', 14);
  playerRep(g, 'the Bellfounders', 14);
  note('titles', [playerTitle(g.s), earnedTitles(g.s).map((p) => p.id), setPlayerTitle(g, 'haldric'), setPlayerTitle(g, 'pell'), playerTitle(g.s)]);
  (g.p.quests ??= { a: {}, d: [], titles: [] } as never).titles.push('Of the Road');
  note('one title', [wearTitle(g, 'Of the Road'), shownTitle(g.s), playerTitle(g.s), setPlayerTitle(g, 'pell'), shownTitle(g.s), setPlayerTitle(g, ''), shownTitle(g.s)]);
  note('secrets', PATRONS.map((p) => patronSecret(p.id)).map((x) => x && playerKnowsRecipe(g.s, x)));

  // the board over half a day: requests, commissions by standing, gear orders in their bands; adventurers take some
  const seen = new Set<number>();
  for (let i = 0; i < 60; i++) {
    g.s.time += 700;
    tickContracts(g.s);
    for (const x of C.open) if (!seen.has(x.id)) seen.add(x.id), note('posted', x);
    if (i % 6 === 5) note('gear orders', C.gear);
    const mine = C.open.find((x) => x.forYou);
    if (mine && i % 4 === 0) {
      bags();
      g.giveMat('player', mine.mat, mine.qty);
      note('commission', [playerReward(g.s, mine), playerHandIn(g, mine.id)]);
    }
    if (i % 5 === 0) {
      for (const x of C.open) a.bag[x.mat] = (a.bag[x.mat] ?? 0) + x.qty;
      note('taken', agentsTakeContracts(g, r, 0.4, true));
    }
  }
  const order = (base: string, id: number, patron: string): GearContract => ({ id, patron, base, minIlvl: 1, minRarity: 1, gold: 900, skill: 'combat', xp: 120, postedAt: g.now, expiresAt: g.now + 5000 });
  C.gear = [order('axe', 901, 'the Bellfounders'), order('staff', 902, 'Archivist Pell')];
  bags();
  g.giveItem('player', makeItem(r, 'axe', 1, 9, 1));
  g.giveItem('player', makeItem(r, 'axe', 1, 12, 2));
  note('gear', [playerGearReward(g.s, C.gear[0]), bestGearCandidate(g, C.gear[0])?.i, playerGearHandIn(g, 901), playerGearHandIn(g, 901), playerGearHandIn(g, 902)]);
  a.xp.woodcraft = 1e6;
  for (const x of ['plank_pine', 'plank_oak', 'essence', 'hide', 'bar_copper', 'bar_iron']) a.bag[x] = 60;
  note('forged', agentGearHandIn(g, a, 902, true));

  // the Moot's order: piecemeal, a week that rolls over, a whole one
  bags();
  const line = C.grand!.lines[0];
  g.giveMat('player', line.mat, line.qty - 1);
  note('grand', [grandDeliver(g, line.mat), grandDeliver(g, line.mat), grandDeliver(g, 'nothing'), C.grand!.lines]);
  g.s.time = (Math.floor(g.s.time / WEEK) + 1) * WEEK + 5;
  note('over', grandDeliver(g, line.mat));
  tickContracts(g.s);
  for (const l of C.grand!.lines) {
    bags();
    g.giveMat('player', l.mat, l.qty);
    note('grand', [l.mat, grandDeliver(g, l.mat), C.grand!.done]);
  }
  note('again', grandDeliver(g, C.grand!.lines[0].mat));

  // needs: goods, gear, a poster who cannot pay, a role's, upkeep with its shortage line
  bags();
  ensureNeeds(g.s).open = [];
  const need = (o: Partial<Need>): Need => ({ id: 0, kind: 'inputs', by: b.id, name: b.name, hub: 'town', mat: 'hide', qty: 5, why: 'Boots', pay0: 60, postedAt: g.now, expiresAt: g.now + 9000, ...o });
  const n1 = postNeed(g, need({}), true);
  const n2 = postNeed(g, need({ kind: 'gear', base: 'helm', minIlvl: 1, old: 1, mat: undefined, qty: undefined, pay0: 80 }), true);
  const n3 = postNeed(g, need({ kind: 'supplies', mat: 'food_pike', qty: 3, why: 'the Mirefen', pay0: 70 }), true);
  g.giveMat('player', 'hide', 9);
  g.giveMat('player', 'food_pike', 3);
  b.xp.combat = Math.max(b.xp.combat, 4000);
  g.giveItem('player', makeItem(r, 'helm', 1, 5, 1));
  note('can', [n1, n2, n3].map((n) => playerCanFill(g, n)));
  note('need', [playerFill(g, n1.id), playerFill(g, n1.id), playerFill(g, n2.id)]);
  b.gold = 1;
  note('broke', playerFill(g, n3.id));
  b.gold = 9000;
  const q = postRoleNeed(g, b, 'a_quest', 'hide', 4, 'the drums');
  note('role', [q?.id, roleNeed(g.s, 'a_quest')?.id, (dropOrphanNeeds(g), roleNeed(g.s, 'a_quest')?.id), withdrawRoleNeed(g, 'a_quest')]);
  postRoleNeed(g, b, 'b_quest', 'hide', 4, 'the drums');
  note('role fill', playerFill(g, roleNeed(g.s, 'b_quest')!.id));
  postRoleNeed(g, b, 'c_quest', 'hide', 4, 'the drums');
  const nr = new RNG(77);
  for (let i = 0; i < 700; i++) (g.s.time += 25), needsTick(g, 25, true, nr);
  note('role kept', [!!roleNeed(g.s, 'c_quest'), withdrawRoleNeed(g, 'c_quest')]);
  note('needs', g.s.contracts.needs);

  // gatherings: every host once, by turns sponsored by the player, by an adventurer and by nobody
  g.p.gold = 5000;
  C.gathering = undefined;
  PATRONS.forEach((P, i) => {
    C.gatherNextAt = g.now + 1e9;
    g.s.time += SPONSOR_COOLDOWN;
    rep[P.id] = REP_TIERS[i % 4].at + 5;
    Object.assign(a, { gold: 9000, online: true });
    note('sponsor', [sponsorBlock(g, P.id), sponsorWait(g.s)]);
    if (i % 3 === 1) agentSponsor(g, b, P.id, false);
    else if (!sponsorGathering(g, P.id).ok) C.gatherNextAt = g.now + 10;
    tickGatherings(g, 5, false);
    const G = currentGathering(g.s)!;
    note('called', [G, sponsorName(g, G), sponsorBlock(g, P.id), playerGive(g, 'hide').msg]);
    g.p.x = G.x + (i % 2 ? 0.5 : 6.5);
    g.p.y = G.y + 0.5;
    g.s.time = G.at + 1;
    tickGatherings(g, 5, false);
    const wants = GATHER_KINDS[G.patron].wants;
    bags();
    for (const m of wants) g.giveMat('player', m, 5);
    a.bag[wants[0]] = 9;
    agentArrives(g, a, G, true);
    agentArrives(g, c, G, true);
    if (i % 3 !== 2)
      for (const m of [wants[4], ...wants]) {
        note('gift', [playerGiftRep(g.s, G, m, 2), playerGiftThanks(g.s, G, m, 2), playerGiftRoom(G)]);
        note('give', playerGive(g, m));
      }
    if (i === 3) g.sim.online().forEach((w) => agentArrives(g, w, G, false));
    g.s.time = G.ends + 1;
    tickGatherings(g, 5, i === 6);
    note('ended', [G, C.gatherLog![0], sponsorWait(g.s)]);
  });
  note('timing', [GATHER_LEAD, GATHER_LEN, C.gatherNextAt]);
  g = start(migrate(JSON.parse(saveJson(g.s))), log);
  return g;
}

/** Two hours away and three live minutes at the board: a gathering opens, adventurers answer, post and arrive. */
function live(g: Game, log: string[]) {
  g.s.contracts.rep = Object.fromEntries(PATRONS.map((p) => [p.id, 370]));
  g.sim.catchUp(2 * 3600);
  const C = g.s.contracts;
  C.gathering = undefined;
  C.sponsorAt = C.agentSponsorAt = undefined;
  g.p.gold += 1000;
  log.push(JSON.stringify(sponsorGathering(g, 'ressa')));
  const G = currentGathering(g.s)!;
  G.at = g.now + 30;
  G.ends = g.now + 150;
  g.p.x = G.x + 0.5;
  g.p.y = G.y + 0.5;
  for (const w of g.s.agents) if (g.sim.byId(w.id) && w.online) w.bag.fish_minnow = 4;
  g.giveMat('player', 'fish_minnow', 40);
  for (let i = 0; i < 1800; i++) {
    if (i === 600) log.push(JSON.stringify(playerGive(g, 'fish_minnow')));
    g.update(0.1);
  }
}

let rnd = 12345;
beforeAll(() => {
  vi.useFakeTimers({ now: FIXED, toFake: ['Date'] });
  vi.spyOn(Math, 'random').mockImplementation(() => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x80000000));
});
afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('S3.4b the solo Contract Board keeps its bytes', () => {
  it('a scripted session over requests, commissions, titles, orders, the Moot, needs and gatherings: the same ledger, the same state, the same lines as before', () => {
    rnd = 12345;
    const log: string[] = [];
    const g = play(log);
    // the script really went through it all
    for (const s of ['request=["ok","gone"]', 'commission=', 'one title=[true,"Of the Road",null,true,', 'forged=true', ',"done",true]', 'again="none"', 'over="none"', 'need=["ok","gone","ok"]', 'broke="gone"', 'role fill="ok"', 'role kept=[true,true]', 'event||Shortage at'])
      expect(log.some((l) => l.includes(s)), s).toBe(true);
    for (const re of [/^event\|\|Wick|^event\|\|.* is named "/, /You join the /, /thanks you for sponsoring/, /to you, the most generous guest/, /A toast from .*: to (?!you)/, /cools a little/, /shares a trade secret/, /now regards you as/, /sponsored by /])
      expect(log.some((l) => re.test(l)), String(re)).toBe(true);
    if (process.env.S34B_LOG) writeFileSync(process.env.S34B_LOG, log.join('\n'));
    const L = ledgerTotals(g.s);
    const round = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 100) / 100]));
    expect({ in: round(g.s.ledger.goldIn), out: round(g.s.ledger.goldOut), gin: L.gin, gout: L.gout, supply: moneySupply(g.s) }).toEqual(LEDGER);
    const p = g.p;
    const state = [g.s.contracts, p.gold, p.inv, p.xp, p.stats, p.quests, g.s.agents.map((x) => [x.patronRep, x.bonds, x.deeds, x.gold]), log.map(oldWords)];
    // (quests5.md: "2 Sharing Pasties" was "2 Sharing Pastys", and jerky is not counted)
    const oldPlurals = (t: string) => t.replace(/Sharing Pasties/g, 'Sharing Pastys').replace(/\b((?:[2-9]|\d\d+) Fenland Jerky)(?!s)/g, '$1s');
    expect(sha1(oldPlurals(JSON.stringify(state)))).toBe(SCRIPT);
    if (!process.env.S34B_LIVE) return;
    live(g, log);
    expect(log.some((l) => /Long-Table Feast ends/.test(l))).toBe(true);
    expect([sha1(saveJson(g.s)), sha1(log.map(oldWords).join('\n')), sha1(JSON.stringify(g.s.ledger))]).toEqual(LIVE);
  }, 120000);
});

// pinned before the first S3.4b edit (5e99a60)
const LEDGER = {
  in: { 'camp cache': 41, contracts: 18739, 'monster gold': 633, vendor: 189 },
  out: { sponsorship: 1800, 'sponsorship (adventurers)': 1200, upkeep: 66.89 },
  gin: 19602,
  gout: 3231.0127669163057,
  supply: 204264.77656641701,
};
const SCRIPT = '55e72d0f366453aca64a4009966f1e9978864c00';
const LIVE = ['bf43366e9f226b539893f63b692e9be1371cf2ad', 'ccfb615a4bb0f6785937796be844f0564248b251', '577f41bdcb5867f81a027bc4864e4252a011eb6b'];
