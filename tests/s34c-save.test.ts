// S3.4c: the solo caravans never change (docs/design/server-s3.md "Build plan S3.4c" §1). The v1 fixture (a real save) is
// loaded and played through every rule the step touches: guarded trips of the three roads (time beside the wagon, raiders
// fought, a cracked axle, a rare find), turned back, plundered near and far, under the pay floor; trips resolved coarsely
// (home, lost, a sponsor's); the caravan board (every refusal, the cargo choices), a sponsored wagon delivered, sold,
// expired unsold, lost before and after it unloads, turned back, given back after a reload. Pinned by what the script
// printed before the first S3.4c edit (2dbcb69). LEDGER (every faucet and sink, the coin supply) and SCRIPT (purse, bags, mailbox, counters,
// the caravan's owners on the book, adventurers' gold, bags and deeds, every line and toast) are always checked; LIVE (S34C_LIVE=1
// only: any later ticket that touches the sim moves it) is the whole save, every line and the ledger after two hours away
// and three live minutes beside a wagon. A failure on this branch means solo changed: never re-pin to pass.
// S34C_LOG=<file> writes the lines: diff two of them to find what moved.
import './before-works2'; // the pins are older than the season's work
import './before-book'; // the pins are older than the item book
import './before-ml3'; // the pins are older than ML3 slice 2
import './before-t4'; // and older than Bounties 4 and Chat 8
import { oldWords } from './before-names'; // and than the naming pass
import './before-ml4'; // and older than ML4 (the works that take fittings)
import './before-beasts'; // and older than the beasts' revised tables
import './before-walks'; // and older than the first walks (haunts that changed places, a goal)
import './before-bossfix'; // the pins are older than the bosses that no longer hide
import './before-talk'; // and older than the talk's third round
import './before-skirt'; // and older than beasts going round what stops them
import { createHash } from 'crypto';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { coarse, pinZone } from './tzpin';
import { RNG } from '../src/core/rng';
import { MATERIALS, MAT } from '../src/data/items';
import { OUTPOST_ID, SCORCH_ID } from '../src/data/outpost';
import {
  CARAVAN_REF, CV_MUSTER, CV_SLOT, SCORCH_CV_REF, SPONSOR_REF, SPONSOR_WAIT, activeCaravan, caravanCoarse, caravanLabel, caravanRuntime, cargoChoices,
  guardsNear, nextCaravan, playerShare, slotStart, slotZone, sponsorBlock, sponsorCaravan, sponsorOnBook, type Caravan,
} from '../src/game/caravans';
import { M_ASH, M_TOWN } from '../src/game/factor';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { AGENT_ORDER_TTL, expireOrders, placeOrder } from '../src/game/market';
import { ensureOutpost } from '../src/game/outpost';
import { migrate, saveJson, unpackSave } from '../src/game/save';
import type { World } from '../src/game/world';

const FIXED = 1797000000000;
const packed: string = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'));
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');

/** A Game on `s` with seeded rolls, whose every line (queued ones too) and toast goes to `log`. */
function start(s: Game['s'], log: string[]): Game {
  const g = new Game(s, 3413);
  // the Keeping Pool (world gen step 30) is newer than the pins: its one solid tile is opened again, so paths are as recorded
  const pool = g.world.places.findIndex((p) => p.id === 'mf_pool');
  if (pool >= 0) {
    const { x, y } = g.world.places[pool];
    g.world.places.splice(pool, 1);
    g.world.decor.splice(g.world.decor.findIndex((d) => d.kind === 'pool'), 1);
    const w = g.world as World;
    w.solid[w.idx(x, y)] = 0;
    w.reach[w.idx(x, y)] = 1;
  }
  g.r = new RNG(3413);
  g.wallClock = () => FIXED;
  g.invuln = 1e9;
  g.on('chat', (m: { from: string; text: string; kind: string }) => log.push(`${m.kind}|${m.from}|${m.text}`));
  g.on('toast', (t: string) => log.push(`!${t}`));
  const q = g.sim.queueLine.bind(g.sim);
  g.sim.queueLine = ((...a: Parameters<typeof q>) => (log.push(`queue|${a[0]}|${a[1]}`), q(...a))) as typeof g.sim.queueLine;
  return g;
}

/** The scheduled wagon of the next slot bound for zone `z`, mustered by the clock. */
function muster(g: Game, z: number): Caravan {
  const rt = caravanRuntime(g);
  let slot = Math.max(rt.done, Math.floor(g.now / CV_SLOT)) + 1;
  while (slotZone(slot) !== z) slot++;
  g.s.time = slotStart(g.s.seed, slot) - 0.1;
  rt.done = slot - 1;
  // the redoubt's factor is short of draughts and swims in cinder, as of now (caravans4's staging)
  if (z === 3) ensureOutpost(g.s).ports = { [SCORCH_ID]: { purse: 3000, m: { pot_heal_2: M_TOWN + 0.2, cinder: M_ASH - 0.15 }, at: g.s.time } };
  g.update(0.2);
  return activeCaravan(g)!;
}

/** The player beside the wagon (`near`) or far from every road. */
function stand(g: Game, cv: Caravan, near: boolean) {
  g.p.x = near ? cv.x + 0.6 : 30.5;
  g.p.y = near ? cv.y : 30.5;
  g.p.hp = g.stats.maxHp;
}

interface Walk {
  /** Beside the wagon while this holds (default always). */
  near?: (cv: Caravan, t: number) => boolean;
  /** The player strikes raiders within reach. */
  fight?: boolean;
  /** The wagon cannot fall. */
  sound?: boolean;
  /** Stop when this holds. */
  until?: (cv: Caravan) => boolean;
}
/** Updates until the trip ends (or `until`), the player beside the wagon or far off, striking its raiders or not. */
function walk(g: Game, cv: Caravan, o: Walk = {}) {
  for (let t = 0; t < 4000 && activeCaravan(g) === cv && !o.until?.(cv); t++) {
    if (o.sound) cv.hp = cv.maxHp;
    stand(g, cv, o.near ? o.near(cv, t) : true);
    if (o.fight) for (const m of cv.raiders) if (!m.dead && t % 4 === 0) g.hitMonster(m, m.maxHp * 0.3, 'player');
    g.update(0.25);
  }
}

/** Cheap asks of the Greenwood's goods and the redoubt's short good, by one adventurer. */
function stockPost(g: Game) {
  for (const m of [...MATERIALS.filter((m) => m.tier === 1 && m.baseValue > 0), MAT.pot_heal_2]) placeOrder(g.s.market, g.settlement, g.now, g.s.agents[0].id, 'sell', m.id, Math.max(0.1, m.baseValue * 0.4), 30);
}

const OWNERS = [CARAVAN_REF, SCORCH_CV_REF, SPONSOR_REF];

/** The scripted solo session. */
function play(log: string[]): Game {
  let g = start(migrate(JSON.parse(unpackSave(packed))), log);
  const note = (what: string, v: unknown) => log.push(`${what}=${JSON.stringify(v)}`);
  const goods = () => Object.fromEntries(g.p.inv.flatMap((e) => (e?.kind === 'mat' ? [[e.id, e.qty]] : [])));
  const trip = (cv: Caravan) => [cv.dest, cv.zone, cv.level, cv.phase, cv.turned, cv.cargo, cv.load, Math.round(cv.rolled * 100), Math.round(playerShare(cv) * 1e6), Math.round(cv.raidDmg)];
  const book = () => g.s.market.orders.filter((o) => OWNERS.includes(o.owner)).map((o) => [o.owner, o.mat, o.qty, o.price]);
  const after = (what: string, cv: Caravan) => note(what, [trip(cv), Math.round(g.p.gold * 100), goods(), g.p.stats.caravans, g.p.stats.sponsored, g.p.stats.sponsorGold, g.s.sponsorCargo ?? null, book()]);
  for (const a of g.s.agents) a.gold += 500;
  g.p.gold = 5000;
  const O = ensureOutpost(g.s);
  O.found = O.found.filter((id) => id !== OUTPOST_ID && id !== SCORCH_ID);

  // before the outposts are found: a far road, all the way beside it with a hand in the fight; the factor's quiet convoy
  note('board', sponsorBlock(g));
  let cv = muster(g, 1);
  note('label', [caravanLabel(g, cv), guardsNear(g, cv)]);
  walk(g, cv, { sound: true, fight: true });
  after('far', cv);
  note('quiet', [muster(g, 3)?.dest, caravanRuntime(g).quiet]);
  caravanCoarse(g);
  O.found.push(OUTPOST_ID, SCORCH_ID);

  // the stockade's road, half of it beside the wagon; the redoubt's with its axle cracked; a guard who only comes at the gate
  stockPost(g);
  cv = muster(g, 2);
  walk(g, cv, { sound: true, near: (c) => c.phase !== 'back' });
  after('stockade', cv);
  stockPost(g);
  cv = muster(g, 3);
  cv.axle ??= { at: Math.floor(cv.route.length * 0.58), until: 0, wave: 0 };
  walk(g, cv, { sound: true, fight: true });
  after('scorchwell', cv);
  cv = muster(g, 1);
  walk(g, cv, { sound: true, near: (c) => c.phase === 'back' && c.i < 3 });
  after('late', cv);

  // the master's rare find: the last tiles of the road, again and again
  for (let i = 0; i < 60 && !log.some((l) => l.includes('...and presses a ')); i++) {
    cv = muster(g, 1);
    Object.assign(cv, { phase: 'back', i: 2, sprung: cv.ambushes.length, x: cv.route[3][0] + 0.5, y: cv.route[3][1] + 0.5 });
    walk(g, cv, { sound: true });
  }

  // turned back (the player clears the pack), then two lost: one beside the player, one far from them
  cv = muster(g, 1);
  walk(g, cv, { sound: true, until: (c) => c.raiders.length > 0 });
  cv.hp = cv.maxHp * 0.2;
  g.update(0.05);
  note('turned', trip(cv));
  walk(g, cv, { fight: true, sound: true });
  after('limped home', cv);
  for (const near of [true, false]) {
    cv = muster(g, 2);
    walk(g, cv, { sound: true, near: () => near, until: (c) => c.phase === 'out' && c.i > 14 });
    const loot = g.loot.length;
    cv.hp = 0;
    g.update(0.05);
    note('crates', g.loot.length - loot);
    after('plundered', cv);
  }

  // coarse: trips the player had a part in, resolved while away, and the musters missed meanwhile
  for (const z of [1, 2, 3, 1, 2]) {
    cv = muster(g, z);
    walk(g, cv, { sound: true, fight: true, until: (c) => c.phase === 'out' && c.i > 10 });
    g.s.time += CV_SLOT * 2;
    caravanCoarse(g);
    after('coarse', cv);
  }
  note('runtime', { ...caravanRuntime(g), cv: null, stragglers: caravanRuntime(g).stragglers.length });

  // the caravan board: its refusals and choices, a wagon delivered, sold in part, the rest expired
  const clear = () => {
    const slot = Math.floor(g.now / CV_SLOT) + 2;
    g.s.time = slot * CV_SLOT + 2;
    caravanRuntime(g).done = slot;
    stockPost(g);
    g.p.gold = 5000;
  };
  const send = (what: string) => {
    clear();
    const cs = cargoChoices(g);
    note(what, [sponsorBlock(g), cs]);
    const r = sponsorCaravan(g, cs[0].mat);
    if (typeof r === 'string') throw new Error(r);
    note('sent', [r.sponsor, r.cargo, Math.round(g.p.gold * 100), g.s.sponsorCargo, sponsorBlock(g), sponsorCaravan(g, cs[0].mat)]);
    return r;
  };
  clear();
  g.p.gold = 1;
  note('refused', [sponsorCaravan(g, cargoChoices(g)[0].mat), sponsorCaravan(g, 'hide'), sponsorCaravan(g, 'nothing')]);
  cv = send('sponsored');
  cv.sponsor!.price = Math.round(MAT[cv.cargo!.mat].baseValue * 25) / 10;
  walk(g, cv, { sound: true, until: (c) => c.phase === 'back' });
  after('delivered', cv);
  const [lot] = sponsorOnBook(g);
  const buyer = g.s.agents[1];
  buyer.gold += 1e4;
  const cheaper = g.s.market.orders.filter((o) => o.side === 'sell' && o.mat === lot.mat && o.owner !== SPONSOR_REF && o.price <= lot.price).reduce((n, o) => n + o.qty, 0);
  placeOrder(g.s.market, g.settlement, g.now, buyer.id, 'buy', lot.mat, lot.price, cheaper + 3);
  after('sold', cv);
  // lost on the way home, its goods already on the book
  cv.hp = 0;
  g.update(0.05);
  after('lost after', cv);
  note('resting', sponsorBlock(g));
  expireOrders(g.s.market, g.settlement, g.now + AGENT_ORDER_TTL + 5);
  note('unsold', [g.s.market.mailbox, sponsorOnBook(g)]);
  g.s.time += SPONSOR_WAIT + 1;
  g.s.time = slotStart(g.s.seed, Math.floor(g.now / CV_SLOT) + 1) - 30;
  caravanRuntime(g).done = Math.floor(g.now / CV_SLOT) - 1;
  note('busy', [sponsorBlock(g), nextCaravan(g).at - g.now]);
  cv = muster(g, 1);
  note('out already', sponsorBlock(g));
  caravanCoarse(g);

  // lost before it unloads; turned back with its cargo; resolved coarsely both ways; a reload on the way out
  cv = send('sponsored 2');
  walk(g, cv, { sound: true, until: (c) => c.phase === 'out' && c.i > 5 });
  cv.hp = 0;
  g.update(0.05);
  after('lost', cv);
  cv = send('sponsored 3');
  walk(g, cv, { sound: true, until: (c) => c.raiders.length > 0 });
  cv.hp = cv.maxHp * 0.2;
  g.update(0.05);
  walk(g, cv, { fight: true, sound: true });
  after('returned', cv);
  for (let i = 0; i < 6; i++) {
    cv = send(`sponsored ${4 + i}`);
    walk(g, cv, { sound: true, until: (c) => c.phase === 'out' && c.i > 3 });
    if (i % 3 === 2) (cv.turned = true), (cv.phase = 'back');
    if (i === 1) cv.hp = 0.01;
    caravanCoarse(g);
    after('coarse sponsor', cv);
  }
  cv = send('sponsored 10');
  g.update(CV_MUSTER);
  g.s.time += 1;
  g = start(migrate(JSON.parse(saveJson(g.s))), log);
  g.update(0.1);
  note('reloaded', [goods(), g.s.sponsorCargo ?? null, activeCaravan(g)]);
  return g;
}

/** Two hours away and three live minutes beside a wagon. */
function live(g: Game, log: string[]) {
  g.sim.catchUp(2 * 3600);
  const cv = muster(g, 2);
  for (let i = 0; i < 1800; i++) {
    if (activeCaravan(g) === cv) stand(g, cv, i % 600 < 400);
    g.update(0.1);
  }
  log.push(String(playerShare(cv)));
}

let rnd = 12345;
beforeAll(() => {
  vi.useFakeTimers({ now: FIXED, toFake: ['Date'] });
  pinZone();
  vi.spyOn(Math, 'random').mockImplementation(() => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x80000000));
});
afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('S3.4c the solo caravans keep their bytes', () => {
  it('a scripted session over the three roads, ambushes, an axle, losses, coarse trips and ten sponsored wagons: the same ledger, the same state, the same lines as before', () => {
    rnd = 12345;
    const log: string[] = [];
    const g = play(log);
    if (process.env.S34C_LOG) writeFileSync(process.env.S34C_LOG, log.join('\n'));
    // the script really went through it all
    for (const re of [
      /^!A caravan musters at the gate/, /^!Your caravan musters at the gate/, /on your coin, bound for/, /^!The oxen balk/, /^!Raiders on the caravan!/, /^!Cracked axle!/, /^!The caravan turns back!/,
      /^!The caravan is lost!/, /^!Caravan home safe! \+/, /^!Caravan brought home! \+/, /caravan master pays you \d+g and \d+ /, /pays you \d+g for your guard/, /While you were away, the caravan you guarded made it home/,
      /\|Your caravan reached /, /\|Your caravan turned back short of /, /plundered: its cargo and the fee are lost/, /but your goods were already on the factor's book/, /While you were away, your caravan reached /,
      /While you were away, your caravan was plundered/, /While you were away, your caravan turned back/, /^crates=[1-9]/, /^crates=0/, /^resting="The drovers are resting/, /^busy=\["A caravan is about to/, /^out already="The drovers are out/,
      /^board="Find /, /^refused=\["gold","cargo","cargo"\]/, /Your caravan is still on the road/, /guards? at its side/, /go on the factor's shelves/, /^loot\|\|\.\.\.and presses a /,
    ])
      expect(log.some((l) => re.test(l)), String(re)).toBe(true);
    const L = ledgerTotals(g.s);
    const round = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 100) / 100]));
    const p = g.p;
    const parts = {
      player: [p.gold, p.inv, p.xp, p.stats, p.goalsDone], mail: g.s.market.mailbox, orders: g.s.market.orders.filter((o) => OWNERS.includes(o.owner)), gear: g.s.contracts.gear,
      agents: g.s.agents.map((x) => [x.gold, x.bag, x.deeds, x.gear]), log: log.map(oldWords),
    };
    const state = [p.gold, p.inv, p.xp, p.stats, p.goalsDone, parts.mail, parts.orders, parts.gear, parts.agents, log];
    if (process.env.S34C_PARTS) console.log(JSON.stringify(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, sha1(coarse(v)).slice(0, 12)]))), sha1(JSON.stringify(state)));
    // every machine: fractions to 9 digits, one hash per part so a failure names it
    expect([{ in: round(g.s.ledger.goldIn), out: round(g.s.ledger.goldOut), gin: L.gin, gout: L.gout, supply: moneySupply(g.s) }, Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, sha1(coarse(v)).slice(0, 12)]))]).toEqual([LEDGER, PARTS]);
    if (!process.env.S34C_LIVE) return;
    // the recording machine (Windows, Node 24): the exact bytes
    expect(sha1(JSON.stringify(state))).toBe(SCRIPT);
    live(g, log);
    expect(Number(log[log.length - 1])).toBeGreaterThan(0.3);
    expect([sha1(saveJson(g.s)), sha1(log.join('\n')), sha1(JSON.stringify(g.s.ledger))]).toEqual(LIVE);
  }, 240000);
});

// pinned before the first S3.4c edit (2dbcb69)
const LEDGER = {
  in: {
    bounty: 2618, 'camp cache': 2854, caravan: 12136, 'caravan trade': 291.3, collector: 9364.13, contracts: 627, goal: 20, granary: 1459,
    'monster gold': 9692, 'new players': 9283, ruins: 172, vendor: 9227.69,
  },
  out: { 'caravan fee': 640, 'caravan goods': 288.96, commissions: 6750, death: 455, recarve: 80, upkeep: 1267.66, vendor: 696 },
  gin: 57744.11732159098,
  gout: 13978.711262864372,
  supply: 281631.9740587265,
};
// (monster lore: the only new lines are the toasts of a kind's first kill, '!📜 A new page in your notes: Grey Wolf.' and the same for
// Moss Slime, Rotting Husk, Bog Lurker, Hedge Bandit and Thornback Boar. Without them the old SCRIPT 58058f91 and log 94d0cb81 hold)
const SCRIPT = '5b614542d9433ce085e15bf28c72e5a03ccfcbe3';
// the same session's parts with fractions to 9 digits, recorded in a run where SCRIPT held
const PARTS = { player: '6123f2b4aecc', mail: '982012f6c9d3', orders: '97d170e1550e', gear: '829a0b78714b', agents: '8e6b020534e8', log: '03a1f14666b6' };
// (monster lore: the save holds the notes and the log their news; without both, the old 5b16f928 and fabe5c93 hold)
const LIVE = ['91d68cbeae64eb61fd6a16fa627a0d9f049eeae3', 'f3a0e0a1413cd01a71d45e33d88abbe8d94e5c6a', '26e0565b277d0743dac76805d2dc9c10ba71116e'];
