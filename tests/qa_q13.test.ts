// QA hunt over v0.207 to v0.210: what those releases' own gates leave out, their features at work TOGETHER in one solo
// realm. One character has an order each way on the book, a piece up for sale, a laid out gate stall, a loan, a hunting
// contest, a festival offering, bounties on the board and quests running, and is then away, reloaded, below ground or
// with full bags. (tests/qa13.test.ts is an older hunt's file.)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { CONTEST_OFF } from '../src/data/bonds';
import { BOOK_GOAL, QUEST } from '../src/data/quests';
import { SEASONS } from '../src/data/seasons';
import { xpForLevel } from '../src/data/skills';
import { beginDelve, leaveDelve } from '../src/game/dungeon';
import { Game } from '../src/game/game';
import { GOAL_ORDER } from '../src/game/goals';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { claimCroft, stockStall } from '../src/game/homestead';
import { addItem, addMat, countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { LISTING_TAX, MARKET_TAX } from '../src/game/market';
import { WEEK_ID, weekIndex } from '../src/game/notices';
import { claimMailbox, delistMine, listGear, lookPrice, marketBuy, marketSell } from '../src/game/playerops';
import { bountySlot, ensureBounties } from '../src/game/questboard';
import { accept, bookOpen, claim, offer, questStatus, questView, sanitizeQuests } from '../src/game/quests';
import { migrate, newGame, saveJson } from '../src/game/save';
import { FEST_GOAL, FEST_LEN, FEST_TONICS, activeFestival, festivalGoods, playerOffer, seasonDef, seasonIndex, seasonMods } from '../src/game/seasons';
import { adjustBond } from '../src/game/bonds';
import { CONTEST_LEN } from '../src/game/ties';
import type { AgentState } from '../src/game/state';
import { coarse, pinNumbers, pinZone } from './tzpin';

const SEED = 4242;
const HOUR = 3600;
const DAY = 86400;
const T0 = 1_800_000_000_000;
let clock = T0;

beforeEach(() => {
  clock = T0;
  const rr = new RNG(13);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.useFakeTimers({ toFake: ['Date'], now: T0 });
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
  pinZone();
  pinNumbers();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function pin(g: Game, seed = 7): Game {
  g.r = new RNG(seed);
  g.wallClock = () => clock;
  g.invuln = 1e9;
  return g;
}
const load = (g: Game) => pin(new Game(migrate(JSON.parse(saveJson(g.s))), SEED), 11);
/** The tab closed and opened again `s` seconds later, as src/main.ts boots it. */
function away(g: Game, s: number): Game {
  clock += s * 1000;
  const b = load(g);
  if (s > 90) b.sim.catchUp(s);
  return b;
}
const play = (g: Game, s: number) => {
  for (let t = 0; t < s; t += 0.1) g.update(0.1);
};
function said(g: Game): string[] {
  const out: string[] = [];
  g.on('toast', (t: string) => out.push(t));
  g.on('chat', (m: { from: string; text: string }) => void (m.from || out.push(m.text)));
  return out;
}
/** Gold in the realm less what the ledger says came in and went out: no system may change it. */
const books = (g: Game) => {
  const { gin, gout } = ledgerTotals(g.s);
  return moneySupply(g.s, g) - gin + gout;
};
const toTown = (g: Game, id: string) => {
  const st = g.world.stations.find((s) => s.id === id && !s.site)!;
  const [x, y] = g.world.approachTile(st.x, st.y, st.x, st.y + 3)!;
  (g.p.x = x + 0.5), (g.p.y = y + 0.5), (g.path = []);
};
const home = (g: Game) => ((g.p.x = g.world.croft!.bx + 4.5), (g.p.y = g.world.croft!.by + 4.5), (g.path = []));
function hero(time: number): Game {
  const raw = newGame('Wick', SEED);
  const g = pin(new Game(raw, SEED));
  g.s.time = time;
  g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
  g.p.xp.combat = xpForLevel(45);
  g.p.xp.cultivation = xpForLevel(30);
  g.p.gold = 50_000;
  g.p.quests = sanitizeQuests(g.p);
  g.p.quests.d.push('q_bread_bristles');
  home(g);
  claimCroft(g);
  return g;
}
function fillBags(g: Game) {
  const r = new RNG(5);
  for (let i = 0; i < 400; i++) if (!addItem(g.p.inv, makeItem(r, 'sword', 1, 5, 0))) break;
}
const CROP = 'crop_moonbarley';
const SELL = 'bar_copper';
const BUY = 'log_pine';
const mineOf = (g: Game) => ({
  asks: g.s.market.orders.filter((o) => o.owner === 'player' && o.side === 'sell').reduce((t, o) => t + o.qty, 0),
  bids: g.s.market.orders.filter((o) => o.owner === 'player' && o.side === 'buy').reduce((t, o) => t + o.qty, 0),
  listed: g.s.market.listings.filter((l) => l.seller === 'player').length,
  stall: g.s.homestead?.stall?.n ?? 0,
});
const held = (g: Game, id: string) => countMat(g.p.inv, id) + (g.s.market.mailbox.mats[id] ?? 0);

/** An ask, a bid, a listing and a laid out stall, all put up by hand; what they hold is all theirs. */
function busy(g: Game) {
  addMat(g.p.inv, CROP, 60);
  home(g);
  expect(stockStall(g, CROP, 40, 3)).toBe(40);
  addMat(g.p.inv, SELL, 50);
  expect(marketSell(g, SELL, 14, 50)).toBeTruthy();
  expect(marketBuy(g, BUY, 2, 80)).toBeGreaterThanOrEqual(0);
  const it = makeItem(new RNG(3), 'sword', 2, 20, 2);
  addItem(g.p.inv, it);
  expect(listGear(g, g.p.inv.findIndex((e) => e?.kind === 'item' && e.item === it), 60)).toBeTruthy();
}
/** A rival's hunting contest, accepted, with `wager` gold on it. */
function contest(g: Game, wager = 100): AgentState {
  const a = g.s.agents.find((x) => x.online)!;
  adjustBond(a, 'player', -200);
  expect(g.sim.ties.offerPlayer(a, true)).toBe(true);
  g.sim.ties.challenge!.wager = wager;
  expect(g.sim.ties.acceptChallenge()).toBe(true);
  return a;
}
const offMsg = (l: string[]) => l.filter((t) => /was called off while you were away/.test(t));
const LINE = 21 * DAY; // a week and a season turn in the same second
/** A lived-in realm at `time`, the player with everything of `busy` up. */
function staged(time: number, bags = false): { g: Game; b0: number } {
  const g = hero(time - 600);
  g.sim.catchUp(600);
  const b0 = books(g);
  busy(g);
  if (bags) fillBags(g);
  expect(books(g)).toBeCloseTo(b0, 4);
  return { g, b0 };
}
const swords = (g: Game) => g.p.inv.filter((e) => e?.kind === 'item').length + g.s.market.mailbox.items.length;

describe('one absence, everything up at once', () => {
  it('ask, bid, listing and gate stall in twelve hours: each good is sold or still there, each coin accounted for, the stall told once', { timeout: 60_000 }, () => {
    const { g, b0 } = staged(LINE - 2 * HOUR);
    const was = mineOf(g);
    const gold = g.p.gold;
    const pines = held(g, BUY);
    const crops = held(g, CROP);
    const b = away(g, 12 * HOUR);
    const now = mineOf(b);
    expect(books(b)).toBeCloseTo(b0, 4);
    // the least the fills paid (an ask rests at 14, so it never sells for less), and the stall and listing exactly
    const asks = (was.asks - now.asks) * 14 * (1 - MARKET_TAX);
    const gear = (was.listed - now.listed) * 60 * (1 - LISTING_TAX);
    const stall = (was.stall - now.stall) * 3;
    expect(b.s.homestead!.sold).toEqual({ n: was.stall - now.stall, gold: stall });
    expect(b.p.gold - gold).toBeCloseTo(asks + gear + stall, 4);
    expect(held(b, BUY) - pines).toBe(was.bids - now.bids);
    expect(held(b, CROP)).toBe(crops);
    expect(was.stall - now.stall).toBeGreaterThan(0);
    expect(was.asks - now.asks).toBeGreaterThan(0);
    const heard = said(b);
    play(b, 5);
    expect(heard.filter((t) => /at your gate stall/.test(t)).length).toBe(1);
  });

  it('with full bags: the fills wait in the mailbox, come out once as room is made, and a reload or a second try doubles nothing', { timeout: 60_000 }, () => {
    const { g, b0 } = staged(LINE - 2 * HOUR, true);
    const n = swords(g);
    const bids = mineOf(g).bids;
    let b = away(g, 12 * HOUR);
    const got = bids - mineOf(b).bids;
    expect(got).toBeGreaterThan(0);
    expect(b.s.market.mailbox.mats[BUY]).toBe(got);
    toTown(b, 'market');
    claimMailbox(b);
    expect(b.s.market.mailbox.mats).toEqual({ [BUY]: got });
    // the listing (or its gold) comes home to full bags too
    const mine = b.s.market.listings.find((l) => l.seller === 'player');
    if (mine) expect(delistMine(b, mine.id)).toBe(true);
    b = load(b);
    toTown(b, 'market');
    b.p.inv[b.p.inv.findIndex((e) => e?.kind === 'item')] = null;
    claimMailbox(b);
    claimMailbox(b);
    expect(countMat(b.p.inv, BUY)).toBe(got);
    expect(b.s.market.mailbox.mats).toEqual({});
    expect(swords(b)).toBe(n - 1 + (mine ? 1 : 0));
    expect(books(b)).toBeCloseTo(b0, 4);
  });

  it('below ground: the same absence on the Hollow Stair moves the same goods, and the player is still on their floor', { timeout: 60_000 }, () => {
    const { g, b0 } = staged(LINE - 2 * HOUR);
    const up = load(g);
    const down = load(g);
    beginDelve(down, 1);
    const at = [down.p.x, down.p.y, down.delve!.depth];
    const world = down.world;
    up.sim.catchUp(12 * HOUR);
    down.sim.catchUp(12 * HOUR);
    expect([down.p.x, down.p.y, down.delve!.depth]).toEqual(at);
    expect(down.world).toBe(world);
    expect(books(down)).toBeCloseTo(b0, 4);
    expect(mineOf(down)).toEqual(mineOf(up));
    expect(down.p.gold).toBeCloseTo(up.p.gold, 4);
    expect(held(down, BUY)).toBe(held(up, BUY));
    // back up: what the stall sold is told, once
    const heard = said(down);
    play(down, 3);
    leaveDelve(down);
    play(down, 3);
    expect(down.delve).toBeNull();
    expect(heard.filter((t) => /at your gate stall/.test(t)).length).toBe(1);
  });
});

describe('an absence over a season, a week and the end of a contest', () => {
  it('season and week turn in the same second: the festival opens and closes, last week\'s riddle stays the player\'s, no gold moves for the contest', { timeout: 60_000 }, () => {
    const { g, b0 } = staged(LINE - 1000);
    expect(accept(g, WEEK_ID)).toBe(true);
    const clue = questView(g, WEEK_ID)!.clue;
    const a = contest(g);
    const [week, season] = [weekIndex(g.now), seasonIndex(g.now)];
    const b = away(g, 12 * HOUR);
    expect([weekIndex(b.now), seasonIndex(b.now)]).toEqual([week + 1, season + 1]);
    expect(b.s.season!.idx).toBe(season + 1);
    expect(b.s.season!.fest).toMatchObject({ idx: season + 1, done: true });
    expect(b.sim.ties.challenge).toBeUndefined();
    expect((b.sim.byId(a.id)?.duels ?? []).filter((d) => d.vs === 'player')).toEqual([]);
    expect(questStatus(b, WEEK_ID)).toBe('active');
    expect(questView(b, WEEK_ID)!.clue).toBe(clue);
    expect(books(b)).toBeCloseTo(b0, 4);
    const heard = said(b);
    play(b, 5);
    expect(heard.filter((t) => /the season turned/.test(t)).length).toBe(1);
    // the notices of the slot they come back in are theirs to claim
    expect(ensureBounties(b.s).claims.filter((c) => c.slot === bountySlot(b.now))).toEqual([]);
  });

  it('a contest an absence outlasts is said to be called off, once: closed and opened again, or the tab hidden for a while', { timeout: 60_000 }, () => {
    const { g } = staged(LINE - 10 * HOUR);
    const a = contest(g);
    const gold = g.p.gold;
    const hidden = load(g);
    const b = away(g, CONTEST_LEN * 2);
    play(b, 3);
    const told = b.chat.map((m) => m.text);
    expect(offMsg(told)).toEqual([CONTEST_OFF(a.name)]);
    expect(offMsg(load(b).chat.map((m) => m.text))).toEqual([]);
    const heard = said(hidden);
    for (let i = 0; i < 5; i++) {
      hidden.sim.catchUp(600);
      play(hidden, 1);
    }
    expect(offMsg(heard)).toEqual([CONTEST_OFF(a.name)]);
    expect(hidden.sim.ties.challenge).toBeUndefined();
    expect(gold).toBeLessThanOrEqual(hidden.p.gold);
    // an offer never taken lapses without a word
    const c = hidden.s.agents.find((x) => x.online && x.id !== a.id)!;
    adjustBond(c, 'player', -200);
    expect(hidden.sim.ties.offerPlayer(c, true)).toBe(true);
    hidden.sim.catchUp(1200);
    expect(hidden.sim.ties.challenge).toBeUndefined();
    expect(offMsg(heard).length).toBe(1);
  });

  it('a month away: two days of realm time, the running riddle kept, books in balance, and the same bytes on every load after', { timeout: 60_000 }, () => {
    const { g, b0 } = staged(LINE - DAY);
    expect(accept(g, WEEK_ID)).toBe(true);
    const t = g.s.time;
    const b = away(g, 30 * DAY);
    expect(b.s.time - t).toBeGreaterThanOrEqual(2 * DAY);
    expect(b.s.time - t).toBeLessThan(2 * DAY + 600);
    expect(questStatus(b, WEEK_ID)).toBe('active');
    expect(books(b)).toBeCloseTo(b0, 4);
    const j = saveJson(load(b).s);
    expect(saveJson(load(load(b)).s)).toBe(j);
  });
});

describe('closed and opened again in the middle of it', () => {
  it('a festival offering, a contest, orders and a stall under way: three reloads later it all ends once, and the thanks come once', { timeout: 60_000 }, () => {
    const s0 = staged(LINE - 600);
    let g = s0.g;
    play(g, 610);
    const fest = activeFestival(g)!;
    expect(fest.idx).toBe(seasonIndex(LINE));
    const def = seasonDef(fest.idx);
    const good = festivalGoods(def)[0];
    toTown(g, 'market');
    addMat(g.p.inv, good, 400);
    const pts = playerOffer(g).pts;
    expect(pts).toBeGreaterThan(0);
    contest(g, 50);
    const mine = (x: Game) => [mineOf(x), x.p.gold, x.s.season!.fest!.by.player, x.sim.ties.challenge];
    for (let k = 0; k < 3; k++) {
      const was = JSON.stringify(mine(g));
      g = load(g);
      expect(JSON.stringify(mine(g))).toBe(was);
    }
    expect(playerOffer(g).ok).toBe(false); // nothing left to give
    g.s.season!.fest!.pts = Math.max(g.s.season!.fest!.pts, FEST_GOAL);
    const tonics = held(g, def.tonic);
    const keeps = g.s.season!.keepsakes ?? 0;
    let b = away(g, FEST_LEN + HOUR);
    b = load(b);
    b.sim.catchUp(HOUR);
    expect(b.s.season!.fest).toMatchObject({ done: true, ok: true });
    expect((b.s.season!.keepsakes ?? 0) - keeps).toBe(1);
    expect(held(b, def.tonic) - tonics).toBe(FEST_TONICS);
    expect(books(b)).toBeCloseTo(s0.b0, 4);
  });

  it('a quest claimed with full bags beside a full mailbox: the pay once, whatever is reloaded and claimed again', { timeout: 60_000 }, () => {
    const { g, b0 } = staged(LINE - 5 * HOUR, true);
    expect(accept(g, 'q_door_below')).toBe(true);
    const def = QUEST.q_door_below;
    g.p.quests!.a.q_door_below.s = def.steps.length;
    g.p.quests!.a.q_door_below.c = 0;
    let b = away(g, 6 * HOUR);
    expect(questStatus(b, 'q_door_below')).toBe('ready');
    const n = swords(b);
    const gold = b.p.gold;
    const mail = { ...b.s.market.mailbox.mats };
    expect(claim(b, 'q_door_below')).toBe(true);
    expect(claim(b, 'q_door_below')).toBe(false);
    expect(b.p.gold - gold).toBeCloseTo(def.reward.gold ?? 0, 6);
    expect(swords(b)).toBe(n + (def.reward.chest ? 1 : 0));
    b = load(b);
    expect(claim(b, 'q_door_below')).toBe(false);
    claimMailbox(b);
    expect(swords(b)).toBe(n + (def.reward.chest ? 1 : 0));
    expect(b.s.market.mailbox.mats).toEqual(mail);
    expect(books(b)).toBeCloseTo(b0, 4);
  });
});

describe('a new character', () => {
  /** What each guided goal up to the book asks for, as the game reads it. */
  const MEET: Record<string, (g: Game) => void> = {
    chop: (g) => addMat(g.p.inv, 'log_pine', 6),
    slime: (g) => (g.p.stats.kills = 3),
    post: (g) => (toTown(g, 'market'), expect(lookPrice(g, 'plank_pine')).toBe(true)),
    fish: (g) => addMat(g.p.inv, 'fish_minnow', 5),
    cook: (g) => (g.p.xp.cooking = xpForLevel(2)),
    herbs: (g) => addMat(g.p.inv, 'herb_dawnpetal', 5),
    brew: (g) => (g.p.xp.alchemy = xpForLevel(2)),
    quaff: (g) => (g.p.stats.quaffs = 1),
    mine: (g) => (g.p.xp.mining = xpForLevel(5)),
    smelt: (g) => (g.p.xp.smithing = xpForLevel(4)),
    gear: (g) => {
      const r = new RNG(9);
      for (const [slot, base] of [['weapon', 'sword'], ['head', 'helm'], ['chest', 'cuirass'], ['legs', 'greaves'], ['feet', 'boots']] as const) g.p.equip[slot] = makeItem(r, base, 1, 1, 0);
    },
  };
  it('from the forged realm to the open book, saved and loaded after every goal: each pays its reward once, the book opens at its own goal, and an absence leaves its first quest be', { timeout: 60_000 }, () => {
    let g = pin(new Game(newGame('Newcomer', SEED), SEED));
    g.sim.catchUp(6 * HOUR);
    const b0 = books(g);
    const start = g.p.gold;
    expect(bookOpen(g)).toBe(false);
    expect(offer(g)).toEqual([]);
    for (const id of Object.keys(MEET)) {
      expect(g.p.goalsDone, id).not.toContain(id);
      MEET[id](g);
      g.checkGoals();
      g = load(g);
      play(g, 1.5);
      expect(g.p.goalsDone.filter((x) => x === id), id).toEqual([id]);
      expect(bookOpen(g), id).toBe(id === BOOK_GOAL);
      const due = GOAL_ORDER.filter((x) => g.p.goalsDone.includes(x.id)).reduce((t, x) => t + x.reward, 0);
      expect(g.p.gold - start, id).toBeCloseTo(due, 6);
      expect(g.s.ledger.goldIn.goal, id).toBe(due);
    }
    expect(offer(g).map((d) => d.id)).toContain('q_bread_bristles');
    expect(accept(g, 'q_bread_bristles')).toBe(true);
    const run = JSON.stringify(g.p.quests!.a.q_bread_bristles);
    const b = away(g, 10 * HOUR);
    expect(JSON.stringify(b.p.quests!.a.q_bread_bristles)).toBe(run);
    expect(books(b)).toBeCloseTo(b0, 4);
  });
});

describe('the words', () => {
  it('what a season brings reads as a sentence, whatever its skill ("while herbalism" did not)', () => {
    for (const d of SEASONS) for (const m of seasonMods(d)) expect(m).not.toMatch(/while herbalism/);
    expect(seasonMods(SEASONS.find((d) => d.skill === 'herbalism')!)[1]).toBe('Herbalism can also turn up Frostcap Bloom');
  });
});

describe('determinism', () => {
  it('the busiest absence twice, in one go and a step at a time as the boot runs it: the same realm', { timeout: 60_000 }, () => {
    const { g } = staged(LINE - HOUR, true);
    accept(g, WEEK_ID);
    contest(g);
    const raw = saveJson(g.s);
    const run = (stepped: boolean) => {
      const b = pin(new Game(migrate(JSON.parse(raw)), SEED), 11);
      if (stepped) for (const _ of b.sim.catchUpSteps(8 * HOUR));
      else b.sim.catchUp(8 * HOUR);
      play(b, 20);
      return coarse(b.s);
    };
    expect(run(true)).toBe(run(false));
  });
});
