// Q1b: the rest of the act bus (contract, buy/sell, give, party, caravan, lay, delve, enchant, carve, boss, search, eat,
// quaff, plant) and quest roles with their stand-in (docs/design/quests.md §2, §3b, §8). Chapter 1 played end to end.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame, saveJson } from '../src/game/save';
import { addItem, addMat, countMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { GOAL_ORDER } from '../src/game/goals';
import { makeItem } from '../src/game/loot';
import { makeContract, playerHandIn } from '../src/game/contracts';
import { ensureNeeds, needsRng, needsTick, playerFill, roleNeed } from '../src/game/needs';
import { marketBuy, marketSell } from '../src/game/playerops';
import { placeOrder } from '../src/game/market';
import { beginDelve, leaveDelve } from '../src/game/dungeon';
import { searchRuin } from '../src/game/ruins';
import { plant } from '../src/game/farming';
import { playerEnchant } from '../src/game/enchanting';
import { deliverBlocks } from '../src/game/works';
import { pitchCamp, roadCampTick, seatPos } from '../src/game/roadcamps';
import { DAY_CYCLE_MS, type DayPart } from '../src/render/daylight';
import { QUEST, QUESTS, ROLE_AWAY, STAND_INS, campActId, type QuestDef } from '../src/data/quests';
import { HAND_REACH, STAND_IN, abandon, accept, claim, handOverBlock, pinQuest, questStatus, questView, readWelcome, roleHolder, tickQuests, wearTitle } from '../src/game/quests';
import { act } from '../src/game/ops';
import { keepsakeEarned } from '../src/game/homestead';
import { hiddenAt, hiddenSites } from '../src/game/places';
import { questCard } from '../src/ui/questbook';
import type { AgentState } from '../src/game/state';

const SEED = 4242;
const T0 = 1_800_000_000_000;
const at = (part: DayPart) => T0 - (T0 % DAY_CYCLE_MS) + DAY_CYCLE_MS * { Dawn: 0.02, Day: 0.3, Dusk: 0.63, Night: 0.8 }[part];
const C1 = 'q_palisade';

/** A character past every guided goal, at Combat `cl`. */
function hero(cl = 18): Game {
  const g = new Game(newGame('Q', SEED), SEED);
  g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
  g.p.xp.combat = xpForLevel(cl);
  g.wallClock = () => at('Day');
  return g;
}

function standAt(g: Game, x: number, y: number) {
  g.p.x = x + 0.5;
  g.p.y = y + 0.5;
  g.path = [];
}
const station = (g: Game, id: string, site?: string) => g.world.stations.find((s) => s.id === id && s.site === site)!;

/** Only these adventurers are about (online for good, Combat `cl`, purses full); everyone else is offline. */
function cast(g: Game, keep: AgentState[], cl = 18, personality: AgentState['personality'] = 'crafter') {
  for (const a of g.s.agents) {
    a.toggleAt = g.now + 1e9;
    a.quitAt = Infinity;
    a.online = keep.includes(a);
  }
  g.s.nextAgentAt = Infinity;
  for (const a of keep) {
    a.xp.combat = xpForLevel(cl);
    a.personality = personality;
    a.gold = 5000;
    a.task = { kind: 'idle', until: g.now + 1e6 };
    (g.sim as any).runtime(a);
    (g.sim as any).restat(a);
    a.hp = g.sim.stats(a).maxHp;
  }
}

/** Every act the bus reports, as `kind:id:n:extra`. */
function listen(g: Game): string[] {
  const out: string[] = [];
  g.on('act', (k: string, id?: string, n?: number, x?: string) => out.push(`${k}:${id ?? ''}:${n}:${x ?? ''}`));
  return out;
}

describe('Q1b: every act kind has its hook', () => {
  it('contract, need, book trades, vendor trades, party, delve, search, plant, eat, quaff, enchant and lay report', () => {
    const g = hero(30);
    const acts = listen(g);
    // a Contract Board request
    const c = makeContract(g.s, 9001, g.now);
    g.s.contracts.open.push(c);
    addMat(g.p.inv, c.mat, c.qty);
    expect(playerHandIn(g, c.id)).toBe('ok');
    expect(acts).toContain(`contract:${c.mat}:1:request`);
    // an adventurer's Need: a contract act and a give to them
    const [poster] = g.s.agents;
    poster.gold = 5000;
    ensureNeeds(g.s).open.push({ id: 77, kind: 'inputs', by: poster.id, name: poster.name, hub: 'town', mat: 'log_oak', qty: 3, why: 'test', pay0: 30, postedAt: g.now, expiresAt: g.now + 999 });
    addMat(g.p.inv, 'log_oak', 3);
    expect(playerFill(g, 77)).toBe('ok');
    expect(acts).toContain('contract:log_oak:1:need');
    expect(acts).toContain(`give:log_oak:3:${poster.id}`);
    // the order book: a buy that fills at once, a sell into a resting bid
    const seller = g.s.agents[1].id;
    placeOrder(g.s.market, g.settlement, g.now, seller, 'sell', 'ore_copper', 1, 5);
    g.p.gold = 10_000;
    expect(marketBuy(g, 'ore_copper', 50, 2)).toBe(2);
    expect(acts).toContain('buy:ore_copper:2:book');
    placeOrder(g.s.market, g.settlement, g.now, seller, 'buy', 'log_pine', 999, 4);
    addMat(g.p.inv, 'log_pine', 4);
    expect(marketSell(g, 'log_pine', 1, 4)).toEqual([4, 4]);
    expect(acts).toContain('sell:log_pine:4:book');
    // the vendor (never counted by a buy step unless asked for by name)
    g.buyFromVendor('food_minnow', 2);
    expect(acts).toContain('buy:food_minnow:2:vendor');
    // a party formed with an adventurer
    (g.sim.parties as any).create(['player', g.s.agents[2].id]);
    expect(acts).toContain('party:join:1:');
    expect(acts).toContain(`party:mate:1:${g.s.agents[2].id}`);
    // eat and quaff
    addMat(g.p.inv, 'food_minnow', 1);
    g.p.hp = 1;
    g.eat(g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === 'food_minnow'));
    expect(acts).toContain('eat:food_minnow:1:');
    g.eatTimer = 0;
    addMat(g.p.inv, 'pot_heal_1', 1);
    g.p.hp = 1;
    g.eat(g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === 'pot_heal_1'));
    expect(acts).toContain('quaff:pot_heal_1:1:');
    // plant at the field
    const f = g.world.station('field');
    standAt(g, f.x, f.y);
    addMat(g.p.inv, 'seed_hearthroot', 1);
    expect(plant(g, 0, 'seed_hearthroot', T0)).toBe(true);
    expect(acts).toContain('plant:seed_hearthroot:1:');
    // enchant at the Runestone Circle
    const rs = g.world.station('runestone');
    standAt(g, rs.x, rs.y);
    addMat(g.p.inv, 'mote_faint', 50);
    addMat(g.p.inv, 'mote_bright', 50);
    const it = makeItem(g.r, 'ring', 0, 30, 1);
    addItem(g.p.inv, it);
    playerEnchant(g, g.p.inv.findIndex((e) => e?.kind === 'item' && e.item.uid === it.uid), 'temper');
    expect(acts.some((x) => x.startsWith('enchant:temper:1:mote_'))).toBe(true);
    // lay blocks on a work at the Yard
    const y = g.world.station('yard');
    standAt(g, y.x, y.y);
    addMat(g.p.inv, 'blk_field', 4);
    expect(deliverBlocks(g, 'wk_brindle_way', 4)).toBe(4);
    expect(acts).toContain('lay:blk_field:4:wk_brindle_way');
    // a ruin searched
    const ruin = g.world.ruins?.[0];
    if (ruin) {
      standAt(g, ruin.x, ruin.y);
      searchRuin(g, 0);
      expect(acts.some((x) => x.startsWith('search:ruin:1:'))).toBe(true);
    }
    // each floor of the Hollow Stair entered
    beginDelve(g, 1);
    expect(acts).toContain('delve:upper:1:1');
    leaveDelve(g);
  });

  it('a buy or sell step counts the book, never the vendor unless it names the vendor', () => {
    const g = hero();
    const def: QuestDef = {
      id: 'qt_buy', kind: 'chain', title: 'Test Buy', giver: { station: 'market' }, band: [1, 99],
      steps: [
        { text: 'Buy 2 minnows.', sys: 'market', goal: { act: 'buy', id: 'food_minnow', n: 2 } },
        { text: 'Buy 2 minnows from the vendor.', sys: 'market', goal: { act: 'buy', id: 'food_minnow', n: 2, extra: 'vendor' } },
      ],
      reward: { gold: 1 }, journal: 'Test.',
    };
    QUESTS.push(def);
    QUEST[def.id] = def;
    try {
      accept(g, def.id);
      g.p.gold = 10_000;
      g.buyFromVendor('food_minnow', 2);
      expect(g.p.quests!.a.qt_buy.s).toBe(0);
      g.act('buy', 'food_minnow', 2, 'book');
      expect(g.p.quests!.a.qt_buy.s).toBe(1);
      g.act('buy', 'food_minnow', 2, 'book');
      expect(g.p.quests!.a.qt_buy.s).toBe(1);
      g.buyFromVendor('food_minnow', 2);
      expect(questStatus(g, def.id)).toBe('ready');
    } finally {
      QUESTS.splice(QUESTS.indexOf(def), 1);
      delete QUEST[def.id];
    }
  });

  it('a lit road camp shared with a partymate or a camper sitting up counts for C4 step 6', () => {
    const g = hero(12);
    g.wallClock = () => at('Dusk');
    g.s.time = 100;
    accept(g, 'q_bread_bristles');
    g.p.quests!.a.q_bread_bristles.s = 5;
    const on = g.s.agents.slice(0, 2);
    cast(g, on, 30, 'casual');
    g.monsters.length = 0;
    const c = pitchCamp(g, 1, on, true)!;
    for (const a of on) [a.x, a.y] = seatPos(c, c.seats.get(a.id)!);
    c.lit = g.now;
    c.raidAt = Infinity;
    (g.sim.parties as any).create(['player', on[0].id]);
    const acts = listen(g);
    g.p.x = c.x + 1;
    g.p.y = c.y;
    g.lastHurt = -1e9;
    roadCampTick(g, 1);
    expect(acts.filter((x) => x.endsWith(':roadcamp:1:') || x === 'party:roadcamp:1:').length).toBeGreaterThan(0);
    expect(acts).toContain('party:roadcamp:1:');
    expect(questStatus(g, 'q_bread_bristles')).toBe('ready');
    // at most once per 10 minutes per fire
    const k = acts.length;
    roadCampTick(g, 1);
    expect(acts.length).toBe(k);
  });
});

describe('Q1b: roles and their stand-in', () => {
  /** C1 accepted and moved to its role step, with these adventurers about. */
  function atRoleStep(n: number, cl = 18) {
    const g = hero();
    const on = g.s.agents.slice(0, n);
    cast(g, on, cl);
    expect(accept(g, C1)).toBe(true);
    const run = g.p.quests!.a[C1];
    run.s = 2;
    tickQuests(g);
    return { g, on, run };
  }

  it('the builder is a real adventurer in band, picked without rng, who posts a reserved Need for the planks', () => {
    const g = hero();
    const on = g.s.agents.slice(0, 4);
    cast(g, on);
    // one who is far out of band never gets it
    on[3].xp.combat = xpForLevel(60);
    expect(accept(g, C1)).toBe(true);
    const run = g.p.quests!.a[C1];
    expect(run.who).toBeUndefined();
    const r0 = g.r.state;
    const s0 = g.sim.r.state;
    const n0 = needsRng(g).state;
    run.s = 2;
    tickQuests(g);
    expect([g.r.state, g.sim.r.state, needsRng(g).state]).toEqual([r0, s0, n0]);
    const holder = g.sim.byId(run.who!)!;
    expect(on.slice(0, 3)).toContain(holder);
    const need = roleNeed(g.s, C1)!;
    expect(need).toMatchObject({ by: holder.id, mat: 'plank_oak', qty: 8, q: C1, why: "the stockade's new walk" });
    // the card names them, and the Q2 helper too
    expect(questView(g, C1)!.steps[2].text).toBe(`Give 8 Oak Planks to ${holder.name}, who has posted a Need for them on the Contract Board.`);
    expect(roleHolder(g, C1)).toEqual({ id: holder.id, name: holder.name, standIn: false });
    expect(questCard(g, questView(g, C1)!).steps[2].text).toContain(holder.name);
    // the same quest, accept time and cast pick the same builder
    const g2 = hero();
    cast(g2, g2.s.agents.slice(0, 3));
    g2.s.agents[3].online = false;
    accept(g2, C1);
    g2.p.quests!.a[C1].t = run.t;
    g2.p.quests!.a[C1].s = 2;
    tickQuests(g2);
    expect(g2.p.quests!.a[C1].who).toBe(run.who);
  });

  it('adventurers leave a reserved Need alone; it never expires and does not take the board\'s room', () => {
    const { g, on, run } = atRoleStep(3);
    const need = roleNeed(g.s, C1)!;
    // everyone about carries planks to spare and the board is checked for an hour
    for (const a of on) a.bag.plank_oak = 50;
    g.s.time += 5 * 3600;
    for (let i = 0; i < 720; i++) needsTick(g, 5, false);
    tickQuests(g);
    expect(roleNeed(g.s, C1)).toBe(need);
    expect(need.by).toBe(run.who);
    expect(need.expiresAt).toBeGreaterThan(g.now);
  });

  it('giving the planks through the Need pays the player, thanks them, and the builder takes them to the stockade', () => {
    const { g, run } = atRoleStep(3);
    const holder = g.sim.byId(run.who!)!;
    const need = roleNeed(g.s, C1)!;
    addMat(g.p.inv, 'plank_oak', 8);
    const gold = g.p.gold;
    expect(playerFill(g, need.id)).toBe('ok');
    expect(g.p.gold).toBeGreaterThan(gold);
    expect(run.s).toBe(3);
    expect(run.who).toBeUndefined();
    expect(roleNeed(g.s, C1)).toBeUndefined();
    expect(holder.deeds!.some((d) => d.text.includes('Oak Planks') && d.text.includes(g.p.name))).toBe(true);
    // the done step reads without a name; the holder walks out, or used them at once
    expect(questView(g, C1)!.steps[2].text).toMatch(/^Give 8 Oak Planks to a builder/);
    for (let i = 0; i < 30 * 60 * 6 && (holder.bag.plank_oak ?? 0) > 0; i++) (g.update(1 / 30), i % 30 === 0 && tickQuests(g));
    expect(holder.bag.plank_oak ?? 0).toBe(0);
    expect(holder.deeds!.some((d) => d.text.startsWith('Laid 8 Oak Planks'))).toBe(true);
  });

  it('the role moves on when its adventurer dies, leaves the realm, or stays away', () => {
    const { g, run } = atRoleStep(4);
    const first = run.who!;
    // dies: another takes it at once, the old Need comes down and a new one goes up
    g.sim.byId(first)!.deaths++;
    tickQuests(g);
    const second = run.who!;
    expect(second).not.toBe(first);
    expect(roleNeed(g.s, C1)!.by).toBe(second);
    expect(ensureNeeds(g.s).open.filter((n) => n.q === C1).length).toBe(1);
    // away (offline) for less than ROLE_AWAY: kept; past it: moved on
    g.sim.byId(second)!.online = false;
    tickQuests(g);
    g.s.time += ROLE_AWAY - 5;
    tickQuests(g);
    expect(run.who).toBe(second);
    g.s.time += 10;
    tickQuests(g);
    const third = run.who!;
    expect(third).not.toBe(second);
    expect(third).not.toBe(STAND_IN);
    // leaves the realm
    (g.sim as any).removeAgent(g.sim.byId(third));
    needsTick(g, 5, false);
    tickQuests(g);
    expect(run.who).not.toBe(third);
    expect(roleNeed(g.s, C1)?.by).toBe(run.who);
  });

  it('with nobody who fits, the stand-in holds it: the card says so and the factor takes the planks, on purpose', () => {
    const { g, run } = atRoleStep(2, 70);
    expect(run.who).toBe(STAND_IN);
    expect(roleNeed(g.s, C1)).toBeUndefined();
    expect(questView(g, C1)!.steps[2].text).toBe(QUEST[C1].steps[2].role!.alone);
    expect(roleHolder(g, C1)).toEqual({ name: 'the factor', standIn: true });
    // at the stockade's Factor's Post without the planks: a word on what is wanted
    const post = station(g, STAND_INS.factor.station, STAND_INS.factor.site);
    expect(post).toBeTruthy();
    standAt(g, post.x, post.y);
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    g.act('use', 'market');
    expect(toasts.pop()).toBe('The factor is waiting for 8 Oak Planks.');
    expect(handOverBlock(g, C1)).toBe('short');
    expect(act(g, 'questHandOver', C1)).toBe('The factor is waiting for 8 Oak Planks.');
    // the town's Trading Post is not the factor
    const town = station(g, 'market');
    standAt(g, town.x, town.y);
    addMat(g.p.inv, 'plank_oak', 8);
    expect(handOverBlock(g, C1)).toBe('far');
    expect(questView(g, C1)!.handOver).toBeUndefined();
    expect(typeof act(g, 'questHandOver', C1)).toBe('string');
    // at the post with the planks: opening it or buying there takes nothing, the book's button does
    standAt(g, post.x, post.y);
    g.act('use', 'market');
    g.act('buy', 'log_oak', 1, 'book');
    expect(toasts.pop()).toMatch(/Questbook/);
    expect(run.s).toBe(2);
    expect(countMat(g.p.inv, 'plank_oak')).toBe(8);
    expect(questView(g, C1)!.handOver).toBe('Hand 8 Oak Planks to the factor');
    const out = g.s.ledger.matOut?.quest ?? 0;
    expect(act(g, 'questHandOver', C1)).toBe(true);
    expect(run.s).toBe(3);
    expect(countMat(g.p.inv, 'plank_oak')).toBe(0);
    expect(g.s.ledger.matOut!.quest).toBeGreaterThan(out);
    expect(act(g, 'questHandOver', C1)).toBe('Nobody here is waiting for that.');
  });

  it('while an adventurer holds the role the factor takes nothing; a fitting one who comes online later is asked', () => {
    const { g, run } = atRoleStep(2, 70);
    expect(run.who).toBe(STAND_IN);
    const post = station(g, STAND_INS.factor.station, STAND_INS.factor.site);
    standAt(g, post.x + HAND_REACH + 3, post.y);
    const late = g.s.agents[5];
    cast(g, [late], 18);
    g.s.time += 61;
    tickQuests(g);
    expect(run.who).toBe(late.id);
    expect(roleNeed(g.s, C1)!.by).toBe(late.id);
    // the planks go to them through their Need: the factor's branch is closed
    standAt(g, post.x, post.y);
    addMat(g.p.inv, 'plank_oak', 8);
    expect(handOverBlock(g, C1)).toBe('none');
    expect(questView(g, C1)!.handOver).toBeUndefined();
    expect(act(g, 'questHandOver', C1)).toBe('Nobody here is waiting for that.');
    g.act('use', 'market');
    expect(run.s).toBe(2);
    expect(countMat(g.p.inv, 'plank_oak')).toBe(8);
  });

  it('a reserved Need with no role behind it comes down (quest set aside, past the step, or gone from the book)', () => {
    const { g, run } = atRoleStep(2);
    const need = roleNeed(g.s, C1)!;
    expect(need).toBeTruthy();
    // a stale copy left behind (an older or damaged save): set aside
    run.x = 1;
    g.s.contracts.needs!.open.push({ ...need });
    tickQuests(g);
    expect(roleNeed(g.s, C1)).toBeUndefined();
    // the quest gone from the book entirely
    run.x = undefined;
    tickQuests(g);
    const again = roleNeed(g.s, C1)!;
    expect(again).toBeTruthy();
    delete g.p.quests!.a[C1];
    tickQuests(g);
    expect(roleNeed(g.s, C1)).toBeUndefined();
    // held by someone else than the run's holder
    const g2 = atRoleStep(2).g;
    const n2 = roleNeed(g2.s, C1)!;
    n2.by = 'nobody';
    tickQuests(g2);
    expect(g2.s.contracts.needs!.open.some((n) => n.q === C1 && n.by === 'nobody')).toBe(false);
    // the load path keeps none either
    const g3 = atRoleStep(2).g;
    g3.p.quests!.a[C1].x = 1;
    g3.s.contracts.needs!.open.push({ ...roleNeed(g3.s, C1)! });
    const g4 = new Game(migrate(JSON.parse(saveJson(g3.s))), SEED);
    tickQuests(g4);
    expect(roleNeed(g4.s, C1)).toBeUndefined();
  });

  it('offline (Sim.catchUp): the holder keeps the role through deaths and time away; one who quit is replaced', () => {
    const { g, run } = atRoleStep(3);
    const who = run.who!;
    const holder = g.sim.byId(who)!;
    const deaths = holder.deaths;
    g.sim.catchUp(3 * 3600);
    holder.deaths = Math.max(holder.deaths, deaths + 1); // (a fall while the player was away does not count)
    tickQuests(g);
    expect(run.who).toBe(who);
    expect(roleNeed(g.s, C1)?.by).toBe(who);
    // the holder quits the realm during the next absence: the Need left with them, the role moves on
    holder.quitAt = g.now + 1;
    holder.online = false;
    holder.toggleAt = g.now + 1;
    g.sim.catchUp(3 * 3600);
    expect(g.sim.byId(who)).toBeUndefined();
    expect(roleNeed(g.s, C1)).toBeUndefined();
    tickQuests(g);
    expect(run.who).not.toBe(who);
    expect(run.who).toBeTruthy();
  });

  it('abandon lets the role go; the role and its Need survive a save round-trip', () => {
    const { g, run } = atRoleStep(3);
    const who = run.who!;
    const back = migrate(JSON.parse(saveJson(g.s)));
    expect(back.player.quests!.a[C1].who).toBe(who);
    expect(back.contracts.needs!.open.find((n) => n.q === C1)?.by).toBe(who);
    const g2 = new Game(back, SEED);
    tickQuests(g2);
    expect(g2.p.quests!.a[C1].who).toBe(who);
    expect(abandon(g, C1)).toBe(true);
    expect(run.who).toBeUndefined();
    expect(roleNeed(g.s, C1)).toBeUndefined();
    expect(accept(g, C1)).toBe(true);
    expect(g.p.quests!.a[C1].who).toBeTruthy();
  });
});

describe('chapter 1 end to end, headless', () => {
  /** The player's click on a place: walk there, then the place's own use (Game.update's 'place' action). */
  function usePlace(g: Game, id: string) {
    const site = (g.world.places ?? []).find((p) => p.id === id)!;
    standAt(g, site.x, site.y);
    g.action = { type: 'place', site };
    g.update(1 / 30);
  }

  it('C4 Bread and Bristles: the Contract Board step and the shared fire', () => {
    const g = hero(10);
    accept(g, 'q_bread_bristles');
    const run = g.p.quests!.a.q_bread_bristles;
    // steps 1-3 run through the snare, field and hearth (tests/quests.test.ts); here from the board on
    g.act('gather', 'trap_quill', 4);
    g.act('harvest', 'crop_hearthroot', 3);
    g.act('cook', 'food_rootstew', 2);
    expect(run.s).toBe(3);
    const c = makeContract(g.s, 9002, g.now);
    g.s.contracts.open.push(c);
    addMat(g.p.inv, c.mat, c.qty);
    expect(playerHandIn(g, c.id)).toBe('ok');
    expect(run.s).toBe(4);
    g.act('camp', campActId(1));
    expect(run.s).toBe(5);
    // the fire: the barter path also counts (a camper's trade by a lit fire)
    g.act('use', 'roadcamp');
    expect(questStatus(g, 'q_bread_bristles')).toBe('ready');
    expect(claim(g, 'q_bread_bristles')).toBe(true);
  });

  it('R1 The Red Hour: wrong hour answered, then the cairn at Dusk counts even with today\'s stone already laid', () => {
    const g = hero(10);
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    expect(accept(g, 'q_red_hour')).toBe(true);
    // the day's stone laid in plain daylight: the stone counts for the cairn, the riddle answers with its miss line
    g.wallClock = () => at('Day');
    usePlace(g, 'gw_cairn');
    expect(toasts).toContain(QUEST.q_red_hour.steps[0].miss!.time);
    expect(questStatus(g, 'q_red_hour')).toBe('active');
    // dusk the same realm day: the cairn is spent ("You laid your stone today"), and still the road remembers
    g.wallClock = () => at('Dusk');
    usePlace(g, 'gw_cairn');
    expect(toasts.some((t) => t.startsWith('You laid your stone today'))).toBe(true);
    expect(questStatus(g, 'q_red_hour')).toBe('ready');
    expect(claim(g, 'q_red_hour')).toBe(true);
    expect(g.p.quests!.titles).toContain('Roadfriend');
  });

  it('R2 What the Drowned One Asks: three things at Night, through the place\'s use', () => {
    const g = hero(20);
    g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
    expect(accept(g, 'q_drowned_asks')).toBe(true);
    g.wallClock = () => at('Night');
    usePlace(g, 'mf_shrine');
    expect(questStatus(g, 'q_drowned_asks')).toBe('active');
    for (const id of ['herb_mirewort', 'fish_pike', 'essence']) addMat(g.p.inv, id, 1);
    usePlace(g, 'mf_shrine');
    expect(questStatus(g, 'q_drowned_asks')).toBe('ready');
    expect(countMat(g.p.inv, 'fish_pike')).toBe(0);
    expect(claim(g, 'q_drowned_asks')).toBe(true);
  });

  it('C1 Stakes Against the Silt: logs, planks at the bench, the builder, a camp, draughts bought and handed over, the Sunk Chest at night, claimed', () => {
    const g = hero(18);
    const on = g.s.agents.slice(0, 3);
    cast(g, on);
    expect(accept(g, C1)).toBe(true);
    const run = g.p.quests!.a[C1];
    // 1. oak felled
    g.act('gather', 'log_oak', 12);
    expect(run.s).toBe(1);
    // 2. planks sawn at the Workbench (the real craft)
    g.p.xp.woodcraft = xpForLevel(20);
    addMat(g.p.inv, 'log_oak', 16);
    const wb = g.world.station('workbench');
    standAt(g, wb.x, wb.y);
    g.craftStart('plank_2', 8);
    for (let i = 0; i < 30 * 60 && run.s === 1; i++) g.update(1 / 30);
    expect(run.s).toBe(2);
    // 3. the builder's Need, filled on the board
    expect(run.who && run.who !== STAND_IN).toBe(true);
    const need = roleNeed(g.s, C1)!;
    if (countMat(g.p.inv, 'plank_oak') < 8) addMat(g.p.inv, 'plank_oak', 8 - countMat(g.p.inv, 'plank_oak'));
    expect(playerFill(g, need.id)).toBe('ok');
    expect(run.s).toBe(3);
    // 4. the Gulper Wallow cleared
    g.act('camp', campActId(2));
    expect(run.s).toBe(4);
    // 5. Mending Draughts bought on the book at the stockade's Factor's Post, then handed to the factor from the book
    const post = station(g, 'market', 'outpost');
    standAt(g, post.x, post.y);
    placeOrder(g.s.market, g.settlement, g.now, on[0].id, 'sell', 'pot_heal_2', 20, 5);
    g.p.gold = 10_000;
    expect(marketBuy(g, 'pot_heal_2', 40, 3)).toBe(3);
    expect(run.s).toBe(4);
    expect(questView(g, C1)!.handOver).toBe('Hand 3 Mending Draughts to the factor');
    expect(act(g, 'questHandOver', C1)).toBe(true);
    expect(countMat(g.p.inv, 'pot_heal_2')).toBe(0);
    expect(run.s).toBe(5);
    expect(questView(g, C1)!.steps.map((s) => s.state)).toEqual(['done', 'done', 'done', 'done', 'done', 'current']);
    // 6. the Sunk Chest (Q4): at the Stilt Lantern's foot, seen only now; walked to by a click, by day only dark mud
    expect(QUEST[C1].steps[5].hook).toBeUndefined();
    const lantern = g.world.places.find((p) => p.id === 'mf_lantern')!;
    const chest = hiddenSites(g)[0];
    expect(chest.id).toBe('mf_sunkchest');
    expect(Math.max(Math.abs(chest.x - lantern.x), Math.abs(chest.y - lantern.y))).toBe(1);
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    const walkIn = () => {
      const [ax, ay] = g.world.approachTile(lantern.x, lantern.y, lantern.x, lantern.y + 8)!;
      standAt(g, ax, ay + 3);
      g.clickWorld(chest.x + 0.5, chest.y + 0.5);
      expect(g.action?.type).toBe('hidden');
      for (let i = 0; i < 30 * 20 && g.action; i++) g.update(1 / 30);
    };
    g.wallClock = () => at('Day');
    walkIn();
    expect(toasts).toContain(QUEST[C1].steps[5].miss!.time);
    expect(run.s).toBe(5);
    expect(hiddenAt(g, chest.x, chest.y)).toBe(chest);
    // after dark the chest shows, and opening it ends the chain
    g.wallClock = () => at('Night');
    walkIn();
    expect(questStatus(g, C1)).toBe('ready');
    expect(hiddenSites(g)).toEqual([]);
    expect(hiddenAt(g, chest.x, chest.y)).toBeUndefined();
    const gold = g.p.gold;
    const gear0 = g.p.inv.filter((e) => e && 'item' in e).length + g.s.market.mailbox.items.length;
    expect(claim(g, C1)).toBe(true);
    expect(g.p.gold).toBe(gold + QUEST[C1].reward.gold!);
    expect(g.p.quests!.titles).toContain('Stakewright');
    // Q5: the reward chest's piece (bags or mailbox) at its value in the ledger, the keepsake earned
    expect(g.p.inv.filter((e) => e && 'item' in e).length + g.s.market.mailbox.items.length).toBe(gear0 + 1);
    expect(g.s.ledger.gearIn?.quest).toBeGreaterThan(0);
    expect(g.p.quests!.d).toContain(C1);
    expect(keepsakeEarned(g.s, 'ks_palisade_nail')).toBe(true);
  });
});

describe('the saved book is canonical', () => {
  /** A book built in play: a title earned and worn, the welcome page read, a pin, a role, a riddle's play time. */
  function played(order: 'a' | 'b'): Game {
    const g = hero();
    cast(g, g.s.agents.slice(0, 3));
    const steps = [
      () => readWelcome(g),
      () => {
        accept(g, 'q_red_hour');
        g.p.quests!.a.q_red_hour.s = 1;
        claim(g, 'q_red_hour');
        wearTitle(g, 'Roadfriend');
      },
      () => {
        accept(g, C1);
        g.p.quests!.a[C1].s = 2;
        tickQuests(g);
        pinQuest(g, C1);
      },
      () => accept(g, 'q_bread_bristles'),
    ];
    for (const f of order === 'a' ? steps : [...steps].reverse()) f();
    for (const q of [C1, 'q_bread_bristles']) g.p.quests!.a[q].t = 0;
    g.s.contracts.needs!.open.forEach((n) => (n.postedAt = 0));
    return g;
  }

  it('save -> load -> save of a book with a worn title is byte-identical, whatever order its fields were set in', () => {
    const g = played('a');
    expect(g.p.quests!.title).toBe('Roadfriend');
    const once = saveJson(g.s);
    const twice = saveJson(migrate(JSON.parse(once)));
    expect(twice).toBe(once);
    const book = (json: string) => JSON.stringify(JSON.parse(json).player.quests);
    expect(Object.keys(JSON.parse(once).player.quests)).toEqual(['v', 'a', 'd', 'j', 'pin', 'title', 'titles', 'seen', 'rc', 'pity', 'w']);
    expect(Object.keys(JSON.parse(once).player.quests.a)).toEqual([...Object.keys(JSON.parse(once).player.quests.a)].sort());
    // the same book reached the other way round writes the same bytes
    expect(book(saveJson(played('b').s))).toBe(book(once));
    // cleared fields leave no trace and keep the order
    wearTitle(g, null);
    pinQuest(g, null);
    const three = saveJson(g.s);
    expect(saveJson(migrate(JSON.parse(three)))).toBe(three);
    expect(JSON.parse(three).player.quests.title).toBeUndefined();
  });
});
