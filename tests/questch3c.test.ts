// Q11c: slice C played headless, in Game (docs/design/quests3c-build.md §6): The Door Below the Door and A Table Laid for
// Strangers, by their real deeds. The kit is tests/questkit.ts; the chapter's other quests: tests/questch3a.test.ts, tests/questch3b.test.ts.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { COOP_COST, HIVE_COST, POST_AWAY_QUEST, POST_LINES, STALL_COARSE_EVERY } from '../src/data/homestead';
import { BOONS, MAT } from '../src/data/items';
import { FORGE_BOON, FORGE_SEASON_BOON, FORGE_TALE } from '../src/data/places';
import { QUEST, QUESTS, type Cond } from '../src/data/quests';
import { RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { UNIQUE } from '../src/data/uniques';
import { SOLO_REF } from '../src/game/actor';
import { barterSell } from '../src/game/campbarter';
import { ROUND, STALL_SITE, growerRound, stallBarterers, stallStand } from '../src/game/croftguests';
import { beginDelve, descend, leaveDelve } from '../src/game/dungeon';
import { FACTOR_GOODS, factorSell } from '../src/game/factor';
import type { Game } from '../src/game/game';
import { GATHER_KINDS, GATHER_LEAD, currentGathering, playerGive, tickGatherings, type Gathering } from '../src/game/gatherings';
import { buildCoop, claimCroft, harvestGarden, homesteadCoarse, homesteadSimTick, keepsakeEarned, setupHive, sowAll, stallSale, stockStall, takeHoney } from '../src/game/homestead';
import { addItem, addMat, countMat } from '../src/game/inventory';
import { placeOrder } from '../src/game/market';
import { ensureNeeds, playerFill, roleNeed } from '../src/game/needs';
import { postedNotices } from '../src/game/notices';
import { marketBuy, marketSell } from '../src/game/playerops';
import { owedUniques } from '../src/game/questrewards';
import { STAND_IN, accept, claim, handOverTo, newOffers, newQuestSave, offer, questStatus, questView, tickQuests } from '../src/game/quests';
import { RUIN_DAY } from '../src/game/ruins';
import { currentSeason } from '../src/game/seasons';
import { makeUnique } from '../src/game/sets';
import type { AgentState } from '../src/game/state';
import { clickPlace, hear, hero, reload, setPart, standAt } from './questkit';

const DOOR = 'q_door_below';
const TABLE = 'q_laid_table';
const FORGE = 'ar_forge';
const CORE = 'cinder';
const FED = 4;
const SPENT = /^The coals have shown you all they will today\./;
const SIGIL = 'sigil_gloam';
const DEEPS = 'gloamwell';
const CAKE = 'food_honeycake';
const COMB = 'honeycomb';
const SEED_ID = 'seed_moonbarley';
const UNIQ = 'u_bramblecoat';
const PAID = '. The realm pays what it owed you.';
const DAY_MS = 86_400_000;
const leaves = (c: Cond): Cond[] => ('any' in c ? c.any.flatMap(leaves) : [c]);
const run = (g: Game, id: string) => g.p.quests!.a[id];
/** Bare acts up to step `s` (from 0), each step by its `k`-th deed. */
function skipTo(g: Game, id: string, s: number, k = 0) {
  while (run(g, id).s < s) {
    const ls = leaves(QUEST[id].steps[run(g, id).s].goal);
    const c = ls[k % ls.length];
    if ('act' in c) g.act(c.act, c.id, c.n, c.extra);
  }
}
const LAST_DOOR = () => QUEST[DOOR].steps.length - 1;
/** How many of step `s`'s deed its goal asks for. */
const asked = (id: string, s: number) => (leaves(QUEST[id].steps[s].goal)[0] as Extract<Cond, { act: unknown }>).n;
const gear = (g: Game) => [...g.p.inv.flatMap((e) => (e && e.kind === 'item' ? [e.item] : [])), ...g.s.market.mailbox.items];

/** The player's click on old-realm ruins `i`: stand by them, then the click's own action (one Game.update). */
function clickRuin(g: Game, i: number) {
  const site = g.world.ruins[i];
  standAt(g, site.x, site.y);
  expect(g.useSite(site.x + 0.5, site.y + 0.5)).toBe(true);
  g.update(1 / 30);
}
/** At Scorchwell's Factor's Counter. */
function atCounter(): Game {
  const g = hero(45);
  const st = g.world.stations.find((s) => s.id === 'scorch_factor')!;
  standAt(g, st.x, st.y);
  g.p.gold = 200000;
  return g;
}
/** Made at its own station by the game's craft action, `n` times. */
function make(g: Game, out: string, n: number) {
  const rcp = RECIPES.find((x) => x.outMat?.id === out && !x.patron)!;
  g.p.xp[rcp.skill] = Math.max(g.p.xp[rcp.skill], xpForLevel(rcp.level));
  const st = g.world.stations.find((s) => s.id === rcp.station)!;
  const [x, y] = g.world.approachTile(st.x, st.y, g.p.x, g.p.y)!;
  standAt(g, x, y);
  for (const i of rcp.inputs) addMat(g.p.inv, i.id, i.qty * n);
  g.craftStart(rcp.id, n);
  expect(g.action?.type, out).toBe('craft');
  for (let t = 0; t < 400 && g.action?.type === 'craft'; t++) g.update(0.1);
}
const toCroft = (g: Game) => standAt(g, g.world.croft!.bx + 4, g.world.croft!.by + 4);
/** At their own croft with a hive, a coop and every bed sown a day ago: all of it is ripe and full. */
function farmer(seedId = SEED_ID): Game {
  const g = hero(30);
  g.r = new RNG(7); // (Game.r starts from the clock)
  let ms = g.wallClock();
  g.wallClock = () => ms;
  for (const a of g.s.agents) a.online = false;
  toCroft(g);
  g.p.gold = 50_000;
  g.p.xp.cultivation = xpForLevel(30);
  claimCroft(g);
  for (const m of [...HIVE_COST.mats, ...COOP_COST.mats]) addMat(g.p.inv, m.id, m.qty);
  expect([setupHive(g), buildCoop(g)]).toEqual([true, true]);
  addMat(g.p.inv, seedId, 12);
  expect(sowAll(g, seedId)).toBeGreaterThan(0);
  ms += DAY_MS;
  return g;
}
/** 20 honeycombs on the stall at 10g, and every adventurer with the coin and the wish for them. */
function stocked(g: Game) {
  for (const a of g.s.agents) (a.gold = 1000), (a.beliefs[COMB] = 40);
  addMat(g.p.inv, COMB, 20);
  expect(stockStall(g, COMB, 20, 10)).toBe(20);
}
/** Nobody comes or goes on their own. */
function still(g: Game) {
  for (const a of g.s.agents) (a.online = false), (a.toggleAt = a.quitAt = 1e12);
  g.s.nextAgentAt = Infinity;
}
/** A Table Laid for Strangers at its step about a neighbour (step 5, reached by bare acts), with `n` adventurers about who fit the guest's part. */
function atTable(n = 1, before?: (g: Game) => void): { g: Game; about: AgentState[] } {
  const g = hero(26);
  still(g);
  const about = g.s.agents.slice(0, n);
  for (const a of about) (a.online = true), (a.gold = 1e5), (a.xp.combat = xpForLevel(26));
  before?.(g);
  expect(accept(g, TABLE)).toBe(true);
  skipTo(g, TABLE, 4);
  return { g, about };
}
/** The next gathering, announced and opened by the realm's own ticks (tests/contracts5.test.ts). */
function openNext(g: Game): Gathering {
  tickGatherings(g, 5, false);
  g.s.time = Math.max(g.s.time, g.s.contracts.gatherNextAt! - GATHER_LEAD);
  tickGatherings(g, 5, false);
  const G = currentGathering(g.s)!;
  g.s.time = G.at;
  tickGatherings(g, 5, false);
  return G;
}
/** At the Hollow Stair: the floor's warden slain, then down. */
function downOne(g: Game) {
  const m = g.monsters.find((x) => x.id === g.delve!.wardenId)!;
  for (let i = 0; i < 30 && !m.dead; i++) g.hitMonster(m, 1e9, SOLO_REF);
  expect(descend(g)).toBe(true);
}
/** `floors` floors of the Stair entered, with a Gloam Sigil or without, then back up. */
function walk(g: Game, floors: number, sigil?: string) {
  g.invuln = 1e9;
  if (sigil) addMat(g.p.inv, sigil, 1);
  beginDelve(g, 1, sigil);
  if (sigil) expect(countMat(g.p.inv, sigil), 'the sigil is spent').toBe(0);
  const biomes = [g.delve!.floor.biome.def.id as string];
  for (let k = 1; k < floors; k++) {
    g.invuln = 1e9;
    downOne(g);
    biomes.push(g.delve!.floor.biome.def.id);
  }
  leaveDelve(g);
  return biomes;
}
/** The Door Below the Door from its last step to claimed: after dark, the cores, the click. */
function feedAndClaim(g: Game) {
  setPart(g, 'Night');
  addMat(g.p.inv, CORE, FED);
  clickPlace(g, FORGE);
  expect(questStatus(g, DOOR)).toBe('ready');
  expect(claim(g, DOOR)).toBe(true);
}
/** q_palisade taken, walked (its goods given to the factor, its last search after dark under the lantern) and claimed. */
function palisadeClaimed(): Game {
  const g = hero(45);
  expect(accept(g, 'q_palisade')).toBe(true);
  skipTo(g, 'q_palisade', QUEST.q_palisade.steps.length - 1, 1);
  const lantern = g.world.places!.find((p) => p.id === 'mf_lantern')!;
  standAt(g, lantern.x, lantern.y);
  setPart(g, 'Night');
  g.act('search', 'mf_sunkchest', 1);
  expect(claim(g, 'q_palisade')).toBe(true);
  setPart(g, 'Day');
  return g;
}

describe('The Door Below the Door', () => {
  it('the fire is fed at Night, embers already read today: the coals\' "come back" is not said, the 4 cores are taken, and it pays', () => {
    const g = hero(45);
    expect(accept(g, DOOR)).toBe(true);
    skipTo(g, DOOR, QUEST[DOOR].steps.length - 1);
    clickPlace(g, FORGE);
    setPart(g, 'Night');
    const heard = hear(g);
    addMat(g.p.inv, CORE, FED + 1);
    clickPlace(g, FORGE);
    expect(heard.filter((l) => SPENT.test(l))).toEqual([]);
    expect([questStatus(g, DOOR), countMat(g.p.inv, CORE)]).toEqual(['ready', 1]);
    const gold = g.p.gold;
    expect(claim(g, DOOR)).toBe(true);
    expect(g.p.gold).toBe(gold + QUEST[DOOR].reward.gold!);
    expect(g.p.quests!.titles).toContain(QUEST[DOOR].reward.title);
  });
  it('the coals speak as before in every other case, embers read today: without the quest, by Day with 4 cores (then miss.time follows), and at Night with 3 (then miss.items follows): SPENT is said each time and nothing is taken', () => {
    const miss = QUEST[DOOR].steps[LAST_DOOR()].miss!;
    const cases = [
      { quest: false, part: 'Night', cores: FED, then: undefined },
      { quest: true, part: 'Day', cores: FED, then: miss.time! },
      { quest: true, part: 'Night', cores: FED - 1, then: miss.items! },
    ] as const;
    for (const x of cases) {
      const g = hero(45);
      if (x.quest) {
        expect(accept(g, DOOR)).toBe(true);
        skipTo(g, DOOR, LAST_DOOR());
      }
      clickPlace(g, FORGE); // the embers read, with nothing to feed them
      setPart(g, x.part);
      addMat(g.p.inv, CORE, x.cores);
      const heard = hear(g);
      clickPlace(g, FORGE);
      const spent = heard.findIndex((l) => SPENT.test(l));
      expect(heard.filter((l) => SPENT.test(l)), `${x.part} ${x.cores}`).toHaveLength(1);
      if (x.then) expect(heard.indexOf(x.then), `${x.part} ${x.cores}`).toBeGreaterThan(spent);
      expect(countMat(g.p.inv, CORE)).toBe(x.cores);
      if (x.quest) expect([questStatus(g, DOOR), run(g, DOOR).s]).toEqual(['active', LAST_DOOR()]);
      else expect(g.p.quests?.a[DOOR]).toBeUndefined();
    }
  });
  it('the first click of the day at Night with 4 cores does both: the embers are read (PLACE_USE "read": the FORGE tale and the boon Forgewarmth) and the quest is ready', () => {
    const g = hero(45);
    expect(accept(g, DOOR)).toBe(true);
    skipTo(g, DOOR, LAST_DOOR());
    setPart(g, 'Night');
    addMat(g.p.inv, CORE, FED);
    const heard = hear(g);
    const boon = currentSeason(g).def.id === FORGE_SEASON_BOON.season ? FORGE_SEASON_BOON.boon : FORGE_BOON;
    clickPlace(g, FORGE);
    expect(heard).toContain(FORGE_TALE[0]);
    expect((g.p.tonics ?? []).map((t) => t.id)).toContain(boon);
    expect(heard.some((l) => l.includes(BOONS[boon].name))).toBe(true);
    expect(heard.filter((l) => SPENT.test(l))).toEqual([]);
    expect([questStatus(g, DOOR), countMat(g.p.inv, CORE)]).toEqual(['ready', 0]);
  });
  it('step 1 by real searches (searchRuin, as clickRuin): two ruins on one day finish it; one ruin searched twice on a day counts once, and again the next realm day', () => {
    const two = hero(45);
    expect(accept(two, DOOR)).toBe(true);
    clickRuin(two, 0);
    expect([run(two, DOOR).s, run(two, DOOR).c]).toEqual([0, 1]);
    clickRuin(two, 1);
    expect([run(two, DOOR).s, run(two, DOOR).c]).toEqual([1, 0]);

    const one = hero(45);
    expect(accept(one, DOOR)).toBe(true);
    clickRuin(one, 0);
    clickRuin(one, 0);
    expect([run(one, DOOR).s, run(one, DOOR).c]).toEqual([0, 1]);
    one.s.time += RUIN_DAY;
    clickRuin(one, 0);
    expect([run(one, DOOR).s, run(one, DOOR).c]).toEqual([1, 0]);
  });
  it('step 2 at the real counter (atCounter, factorSell): 6 goods of FACTOR_GOODS in two sales finish it; the stockade\'s market and the order book (extra "book") do not count', () => {
    const g = atCounter();
    expect(accept(g, DOOR)).toBe(true);
    skipTo(g, DOOR, 1);
    const n = asked(DOOR, 1);
    const good = FACTOR_GOODS[0];
    const counter = { x: g.p.x, y: g.p.y };
    const sent: unknown[][] = [];
    g.on('act', (...x: unknown[]) => void sent.push(x));
    const buyer = g.s.agents[0];
    for (const st of [g.world.stations.find((s) => s.id === 'market' && s.site === 'outpost')!, g.world.stations.find((s) => s.id === 'market' && !s.site)!]) {
      standAt(g, st.x, st.y);
      placeOrder(g.s.market, g.settlement, g.now, buyer.id, 'buy', good, MAT[good].baseValue, n); // (at its own worth: the factor's quote follows the book)
      addMat(g.p.inv, good, n);
      expect(marketSell(g, good, 1, n)).toEqual([n, n]);
    }
    expect(sent.filter((x) => x[0] === 'sell').map((x) => x[3])).toEqual(['book', 'book']);
    expect(sent.filter((x) => x[0] === 'sell').reduce((t, x) => t + (x[2] as number), 0)).toBe(2 * n);
    expect([run(g, DOOR).s, run(g, DOOR).c]).toEqual([1, 0]);
    g.p.x = counter.x;
    g.p.y = counter.y;
    addMat(g.p.inv, good, n);
    const half = Math.floor(n / 2);
    expect(factorSell(g, good, half)).toBe(half);
    expect([run(g, DOOR).s, run(g, DOOR).c]).toEqual([1, half]);
    expect(factorSell(g, good, n - half)).toBe(n - half);
    expect(run(g, DOOR).s).toBe(2);
  });
  it('step 3 by either deed: `craft sigil_gloam` (the Forge\'s recipe, as `make`) and `buy sigil_gloam` with the extra "book"; bought with the extra "barter" it does not count', () => {
    const atStep = () => {
      const g = hero(45);
      expect(accept(g, DOOR)).toBe(true);
      skipTo(g, DOOR, 2);
      return g;
    };
    const smith = atStep();
    make(smith, SIGIL, 1);
    expect(countMat(smith.p.inv, SIGIL)).toBe(1);
    expect(run(smith, DOOR).s).toBe(3);

    const buyer = atStep();
    buyer.p.gold = 20_000;
    placeOrder(buyer.s.market, buyer.settlement, buyer.now, buyer.s.agents[0].id, 'sell', SIGIL, 0.5, 1);
    expect(marketBuy(buyer, SIGIL, MAT[SIGIL].baseValue * 3, 1)).toBe(1);
    expect(run(buyer, DOOR).s).toBe(3);

    const camper = atStep();
    camper.act('buy', SIGIL, 1, 'barter');
    expect([run(camper, DOOR).s, run(camper, DOOR).c]).toEqual([2, 0]);
  });
  it('step 4 on the real Stair: beginDelve with a Gloam Sigil and three floors entered finish it; three floors of the Stair without a sigil (another biome) count nothing; leaving after 2 floors keeps the 2', () => {
    const atStep = () => {
      const g = hero(45);
      expect(accept(g, DOOR)).toBe(true);
      skipTo(g, DOOR, 3);
      return g;
    };
    const floors = asked(DOOR, 3);
    const g = atStep();
    const bare = walk(g, floors);
    expect(bare).toHaveLength(floors);
    expect(bare).not.toContain(DEEPS);
    expect([run(g, DOOR).s, run(g, DOOR).c]).toEqual([3, 0]);
    expect(walk(g, floors, SIGIL)).toEqual(Array(floors).fill(DEEPS));
    expect(run(g, DOOR).s).toBe(4);

    const short = atStep();
    walk(short, floors - 1, SIGIL);
    expect([run(short, DOOR).s, run(short, DOOR).c]).toEqual([3, floors - 1]);
    walk(short, 1, SIGIL);
    expect(run(short, DOOR).s).toBe(4);
  });
  it('its chest: with q_palisade claimed, some claim over accept times 0, 1, 2... pays u_bramblecoat and ends its loot line ". The realm pays what it owed you."; with nothing owed a claim pays one piece and leaves quests.pity as it was', () => {
    const base = palisadeClaimed();
    expect(owedUniques(base).map((u) => u.id)).toEqual([UNIQ]);
    /** The base character, the Door taken at realm time `t`, walked and claimed. */
    const claimed = (from: Game, t: number) => {
      const g = reload(from);
      g.s.time = t;
      expect(accept(g, DOOR)).toBe(true);
      skipTo(g, DOOR, LAST_DOOR());
      const had = gear(g).length;
      const pity = g.p.quests!.pity;
      const heard = hear(g);
      feedAndClaim(g);
      const loot = heard.filter((l) => l.startsWith('Reward chest: ') && l.includes('['));
      expect(loot).toHaveLength(1);
      expect(gear(g).length).toBe(had + 1);
      return { g, pity, loot: loot[0] };
    };
    let paid = false;
    for (let t = 0; t < 200 && !paid; t++) {
      const x = claimed(base, t);
      if (!gear(x.g).some((i) => i.uniqueId === UNIQ)) continue;
      expect(x.loot.endsWith(PAID), x.loot).toBe(true);
      paid = true;
    }
    expect(paid).toBe(true);
    // the coat in hand: nothing is owed
    expect(addItem(base.p.inv, makeUnique(new RNG(1), UNIQUE[UNIQ], UNIQUE[UNIQ].minIlvl))).toBeTruthy();
    expect(owedUniques(base)).toEqual([]);
    const x = claimed(base, 0);
    expect(x.g.p.quests!.pity).toBe(x.pity);
    expect(x.loot.endsWith(PAID), x.loot).toBe(false);
  });
});

describe('A Table Laid for Strangers', () => {
  it('played by its real deeds at the player\'s own croft, in order: garden beds, the hive, the Hearth\'s recipe, a live stallSale, an adventurer\'s Need, the guest\'s Need: ready, then claim pays 420g, both xp, the keepsake and the title', () => {
    const g = farmer();
    still(g);
    const [guest, poster] = g.s.agents;
    expect(accept(g, TABLE)).toBe(true);
    const step = () => run(g, TABLE).s;

    expect(harvestGarden(g)).toBeGreaterThanOrEqual(asked(TABLE, 0));
    expect(step()).toBe(1);
    expect(takeHoney(g)).toBeGreaterThanOrEqual(asked(TABLE, 1));
    expect(step()).toBe(2);
    make(g, CAKE, asked(TABLE, 2));
    expect(countMat(g.p.inv, CAKE)).toBe(asked(TABLE, 2));
    expect(step()).toBe(3);

    toCroft(g);
    stocked(g);
    guest.hp = Math.max(1, guest.hp);
    const dice = new RNG(1);
    let sold = 0;
    for (let i = 0; step() === 3 && i < 20; i++) sold += stallSale(g, g.s.agents[2 + (i % 3)], dice, true);
    expect(sold).toBeGreaterThanOrEqual(asked(TABLE, 3));
    expect(step()).toBe(4);

    // the guest is about by the time the neighbour is helped
    Object.assign(guest, { online: true, gold: 1e5 });
    guest.xp.combat = xpForLevel(26);
    guest.hp = g.sim.stats(guest).maxHp;
    poster.gold = 5000;
    ensureNeeds(g.s).open.push({ id: 700, kind: 'inputs', by: poster.id, name: poster.name, hub: 'town', mat: 'log_oak', qty: 3, why: 'test', pay0: 30, postedAt: g.now, expiresAt: g.now + 999 });
    addMat(g.p.inv, 'log_oak', 3);
    expect(playerFill(g, 700)).toBe('ok');
    expect(step()).toBe(5);

    expect(run(g, TABLE).who).toBe(guest.id);
    expect(playerFill(g, roleNeed(g.s, TABLE)!.id)).toBe('ok');
    expect(questStatus(g, TABLE)).toBe('ready');

    const r = QUEST[TABLE].reward;
    const gold = g.p.gold;
    const xp = r.xp!.map((x) => g.p.xp[x.skill]);
    const more = 1 + g.stats.xpGain / 100;
    expect(claim(g, TABLE)).toBe(true);
    expect(g.p.gold - gold).toBe(r.gold);
    expect(r.xp!.map((x) => x.skill)).toEqual(['cultivation', 'cooking']);
    r.xp!.forEach((x, i) => expect(g.p.xp[x.skill] - xp[i], x.skill).toBeCloseTo(x.n * more, 6));
    expect(keepsakeEarned(g.s, r.keepsake!)).toBe(true);
    expect(g.p.quests!.titles).toContain(r.title);
  });
  it('step 5 by a gift to a gathering instead (`give` with the extra "gathering"), and step 6 by the cook instead (nobody about, handOverTo at the Hearth)', () => {
    let G!: Gathering;
    const { g } = atTable(0, (x) => void (G = openNext(x)));
    const sent: unknown[][] = [];
    g.on('act', (...x: unknown[]) => void sent.push(x));
    const want = GATHER_KINDS[G.patron].wants[0];
    standAt(g, G.x, G.y);
    addMat(g.p.inv, want, 1);
    expect(playerGive(g, want).ok).toBe(true);
    expect(sent).toContainEqual(['give', want, 1, 'gathering']);
    expect(run(g, TABLE).s).toBe(5);

    expect(run(g, TABLE).who).toBe(STAND_IN);
    const hearth = g.world.stations.find((s) => s.id === 'hearth' && !s.site)!;
    standAt(g, hearth.x, hearth.y);
    addMat(g.p.inv, CAKE, asked(TABLE, 5));
    expect(handOverTo(g, TABLE)).toBe(true);
    expect(sent).toContainEqual(['give', CAKE, asked(TABLE, 5), 'cook']);
    expect(countMat(g.p.inv, CAKE)).toBe(0);
    expect(questStatus(g, TABLE)).toBe('ready');
  });
  it('step 4 counts a barter over the gate stall in any goods (`sell` with the extra "stall"), and not a sale on the book or to the vendor', () => {
    const g = farmer();
    still(g);
    expect(accept(g, TABLE)).toBe(true);
    skipTo(g, TABLE, 3);
    const n = asked(TABLE, 3);
    const good = 'ore_copper';
    const sent: unknown[][] = [];
    g.on('act', (...x: unknown[]) => void sent.push(x));
    const [buyer] = g.s.agents;

    placeOrder(g.s.market, g.settlement, g.now, buyer.id, 'buy', good, MAT[good].baseValue * 100, n);
    addMat(g.p.inv, good, n);
    expect(marketSell(g, good, 1, n)).toEqual([n, n]);
    addMat(g.p.inv, good, n);
    g.sellToVendor(g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === good), true);
    expect([...new Set(sent.filter((x) => x[0] === 'sell').map((x) => x[3]))]).toEqual(['book', 'vendor']);
    expect([run(g, TABLE).s, run(g, TABLE).c]).toEqual([3, 0]);

    // a grower walks up to the gate and stays while the player stands by
    const s = stallStand(g)!;
    standAt(g, s[0] + 1, s[1]);
    const a = g.s.agents[1];
    Object.assign(a, { online: true, gold: 1000, bonds: { player: 60 } });
    a.xp.cultivation = xpForLevel(20);
    (g.sim as any).runtime(a);
    (g.sim as any).restat(a);
    a.hp = g.sim.stats(a).maxHp;
    const town = g.world.stations.find((x) => x.id === 'contracts')!;
    const [tx, ty] = g.world.approachTile(town.x, town.y, s[0], s[1])!;
    a.x = tx + 0.5;
    a.y = ty + 0.5;
    a.task = { kind: 'idle', until: g.now + 999 };
    g.sim.rt.get(a.id)!.path = [];
    a.beliefs[good] = 10;
    const chance = ROUND.chance;
    try {
      ROUND.chance = 1;
      expect(growerRound(g, a, 200)).toBe(true);
    } finally {
      ROUND.chance = chance;
    }
    for (let i = 0; i < 90 * 20 && !stallBarterers(g).length; i++) g.update(1 / 20);
    expect(stallBarterers(g).map((x) => x.id)).toEqual([a.id]);
    addMat(g.p.inv, good, n);
    expect(barterSell(g, STALL_SITE, a.id, good, n)).toBe('ok');
    expect(sent).toContainEqual(['sell', good, n, 'stall']);
    expect(run(g, TABLE).s).toBe(4);
  });
  /** A farmer with 20 combs on the stall at 10g; `visit` is one passer-by while away who can pay for just one. */
  function away(prepare: (g: Game) => void) {
    const g = farmer();
    still(g);
    prepare(g);
    addMat(g.p.inv, COMB, 20);
    const price = 10;
    expect(stockStall(g, COMB, 20, price)).toBe(20);
    const visit = () => {
      for (const a of g.s.agents) (a.gold = price), (a.beliefs[COMB] = 40);
      homesteadCoarse(g, STALL_COARSE_EVERY);
    };
    const report = (n: number) => POST_LINES.away[0].replace('{crop}', MAT[COMB].name).replace('{n}', String(n)).replace('{gold}', String(n * price));
    return { g, visit, report };
  }
  const COUNTS = POST_AWAY_QUEST.split('"{quest}"')[0];
  it('away at step 4 with 20 combs on the stall and 1 sold a visit: after homesteadCoarse sells fewer than 4 and homesteadSimTick, the away line is followed by POST_AWAY_QUEST with the title and "2 of 4" (the numbers sold); told once', () => {
    const { g, visit, report } = away((x) => {
      expect(accept(x, TABLE)).toBe(true);
      skipTo(x, TABLE, 3);
    });
    const heard = hear(g);
    visit();
    visit();
    const n = g.s.homestead!.sold!.n;
    expect(n).toBe(2);
    expect(n).toBeLessThan(asked(TABLE, 3));
    homesteadSimTick(g);
    const at = heard.indexOf(report(n));
    expect(at).toBeGreaterThanOrEqual(0);
    const line = POST_AWAY_QUEST.replace('{quest}', QUEST[TABLE].title).replace('{have}', String(n)).replace('{need}', String(asked(TABLE, 3)));
    expect(heard[at + 1]).toBe(line);
    homesteadSimTick(g);
    expect(heard.filter((l) => l === line)).toHaveLength(1);
    expect(heard.filter((l) => l === report(n))).toHaveLength(1);
  });
  it('away at step 4 and the sales finish it: "... done." is said, the quest is at step 5, and POST_AWAY_QUEST is not said; with no quest running, or the quest at another step, it is not said either', () => {
    const cases = [
      { name: 'finished', at: 3 },
      { name: 'no quest', at: undefined },
      { name: 'another step', at: 0 },
    ];
    for (const x of cases) {
      const { g, visit, report } = away((h) => {
        if (x.at === undefined) return;
        expect(accept(h, TABLE)).toBe(true);
        skipTo(h, TABLE, x.at);
      });
      const heard = hear(g);
      const n = x.at === 3 ? asked(TABLE, 3) : 2;
      for (let i = 0; i < n; i++) visit();
      expect(g.s.homestead!.sold!.n, x.name).toBe(n);
      homesteadSimTick(g);
      expect(heard, x.name).toContain(report(n));
      expect(heard.filter((l) => l.startsWith(COUNTS)), x.name).toEqual([]);
      const done = heard.filter((l) => l.startsWith(`${QUEST[TABLE].title}: `) && l.endsWith(' — done.'));
      expect(done, x.name).toHaveLength(x.at === 3 ? 1 : 0);
      if (x.at === undefined) expect(g.p.quests?.a[TABLE]).toBeUndefined();
      else expect(run(g, TABLE).s, x.name).toBe(x.at === 3 ? 4 : 0);
    }
  });
});

describe('both, saved and loaded', () => {
  it('reload(g) at the start of every step of both keeps the run ({ s, c, t }, and p) byte for byte, and the quest can still be finished', () => {
    for (const id of [DOOR, TABLE]) {
      let g = hero(45);
      expect(accept(g, id)).toBe(true);
      for (let s = 0; s < QUEST[id].steps.length; s++) {
        expect([run(g, id).s, run(g, id).c], `${id} ${s}`).toEqual([s, 0]);
        tickQuests(g); // the hint clock has begun (and a role is held)
        const was = JSON.stringify(run(g, id));
        expect(run(g, id).p, `${id} ${s}`).toBeGreaterThan(0);
        g = reload(g);
        expect(JSON.stringify(run(g, id)), `${id} ${s}`).toBe(was);
        if (id === DOOR && s === LAST_DOOR()) {
          setPart(g, 'Night');
          addMat(g.p.inv, CORE, FED);
          clickPlace(g, FORGE);
        } else if (s === QUEST[id].steps.length - 1) g.act('give', CAKE, asked(id, s), 'cook');
        else skipTo(g, id, s + 1);
      }
      expect(questStatus(g, id), id).toBe('ready');
      expect(claim(g, id), id).toBe(true);
    }
  });
  it('a book of slice B (every quest of QUESTS but these two claimed) loads and is offered exactly these two, with a "!" badge; no save field is new: the keys of g.p.quests are those of newQuestSave()', () => {
    const g = hero(60);
    const d = QUESTS.map((q) => q.id).filter((id) => id !== DOOR && id !== TABLE);
    g.p.quests = { ...newQuestSave(), d }; // (staged: an older book)
    const b = reload(g);
    const notices = postedNotices(b).map((x) => x.id);
    expect(offer(b).map((x) => x.id).filter((id) => !notices.includes(id))).toEqual([DOOR, TABLE]);
    expect([questView(b, DOOR)!.fresh, questView(b, TABLE)!.fresh]).toEqual([true, true]);
    expect(newOffers(b)).toBeGreaterThanOrEqual(2);
    expect(Object.keys(b.p.quests!).sort()).toEqual(Object.keys(newQuestSave()).sort());
  });
});
