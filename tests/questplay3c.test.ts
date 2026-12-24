// Q11c review: slice C's two quests from the Questbook's button to the claim by what a player really does: the click on the
// map (Game.useSite) and the panels' own calls (`act` of src/game/ops.ts), each made from where its op may be made (`opAt`,
// the realm server's rule). No act of the quest runner is sent by hand. Also: a book with slice B's quests running, and
// what is owed while a unique's listing sells, stands for days or is taken down.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { COOP_COST, HIVE_COST, POST_AWAY_QUEST } from '../src/data/homestead';
import { QUEST } from '../src/data/quests';
import { RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { UNIQUE } from '../src/data/uniques';
import { SOLO_REF } from '../src/game/actor';
import { descend, leaveDelve } from '../src/game/dungeon';
import { FACTOR_GOODS } from '../src/game/factor';
import type { Game } from '../src/game/game';
import { claimCroft, homeRuntime, homesteadSimTick } from '../src/game/homestead';
import { addMat, countMat } from '../src/game/inventory';
import { ROUND_ID } from '../src/game/longround';
import { mailboxOf } from '../src/game/mail';
import { buyListing, listItem } from '../src/game/market';
import { ensureNeeds, roleNeed } from '../src/game/needs';
import { OPS, act, opAt, type OpName } from '../src/game/ops';
import { QUEST_COLOR, abandon, accept, actCounts, questStatus, tickQuests } from '../src/game/quests';
import { chaseOdds, chestSpec, owedUniques } from '../src/game/questrewards';
import { ensureRuins, realmDay, ruinKey, searchRuin } from '../src/game/ruins';
import { makeUnique } from '../src/game/sets';
import { bookHtml, questbookModel } from '../src/ui/questbook';
import { clickPlace, hear, hero, reload, setPart, standAt } from './questkit';
import { as, second } from './s33b-kit';

const DOOR = 'q_door_below';
const TABLE = 'q_laid_table';
const LOOP = 'q_looping_hand';
const CAKE = 'food_honeycake';
const COMB = 'honeycomb';
const run = (g: Game, id: string) => g.p.quests!.a[id];

/** A panel's button: allowed where the player stands, then done. */
const press = ((g: Game, op: OpName, ...args: unknown[]) => {
  expect(opAt(OPS[op], g), `${op}: from here`).toBe(true);
  return (act as (g: Game, op: OpName, ...a: unknown[]) => unknown)(g, op, ...args);
}) as (g: Game, op: OpName, ...args: unknown[]) => any;
/** The click on a site of the map, from beside it. */
function click(g: Game, site: { x: number; y: number }) {
  standAt(g, site.x, site.y);
  expect(g.useSite(site.x + 0.5, site.y + 0.5)).toBe(true);
  g.update(1 / 30);
}
/** Beside a station of the map (the first of that kind outside the outpost, unless `site`). */
function goTo(g: Game, id: string) {
  const st = g.world.stations.find((s) => s.id === id && !s.site) ?? g.world.stations.find((s) => s.id === id)!;
  const [x, y] = g.world.approachTile(st.x, st.y, st.x, st.y + 3) ?? [st.x, st.y];
  standAt(g, x, y);
}
/** The crafting panel's button, and the time it takes. */
function craft(g: Game, out: string, n: number) {
  const rcp = RECIPES.find((x) => x.outMat?.id === out && !x.patron)!;
  g.p.xp[rcp.skill] = Math.max(g.p.xp[rcp.skill], xpForLevel(rcp.level));
  goTo(g, rcp.station);
  for (const i of rcp.inputs) addMat(g.p.inv, i.id, Math.max(0, i.qty * n - countMat(g.p.inv, i.id)));
  press(g, 'craftStart', rcp.id, n);
  expect(g.action?.type, out).toBe('craft');
  for (let t = 0; t < 400 && g.action?.type === 'craft'; t++) g.update(0.1);
}
/** Nobody comes or goes on their own. */
function still(g: Game) {
  for (const a of g.s.agents) (a.online = false), (a.toggleAt = a.quitAt = 1e12);
  g.s.nextAgentAt = Infinity;
}

describe('from the Questbook to the claim, by clicks and buttons only', () => {
  it('The Door Below the Door', () => {
    const g = hero(45);
    g.r = new RNG(7);
    const forge = g.world.places!.find((p) => p.id === 'ar_forge')!;
    expect(press(g, 'questAccept', DOOR)).toBe(true);

    click(g, g.world.ruins[0]);
    expect([run(g, DOOR).s, run(g, DOOR).c]).toEqual([0, 1]);
    click(g, g.world.ruins[1]);
    expect(run(g, DOOR).s).toBe(1);

    goTo(g, 'scorch_factor');
    addMat(g.p.inv, FACTOR_GOODS[0], 6);
    expect(press(g, 'factorSell', FACTOR_GOODS[0], 6)).toBe(6);
    expect(run(g, DOOR).s).toBe(2);

    craft(g, 'sigil_gloam', 1);
    expect(run(g, DOOR).s).toBe(3);

    g.invuln = 1e9;
    press(g, 'beginDelve', 1, 'sigil_gloam');
    expect(countMat(g.p.inv, 'sigil_gloam')).toBe(0);
    for (let floor = 1; floor < 3; floor++) {
      expect([run(g, DOOR).s, run(g, DOOR).c]).toEqual([3, floor]);
      const warden = g.monsters.find((m) => m.id === g.delve!.wardenId)!;
      for (let i = 0; i < 30 && !warden.dead; i++) g.hitMonster(warden, 1e9, SOLO_REF);
      expect(descend(g)).toBe(true);
    }
    leaveDelve(g);
    expect(run(g, DOOR).s).toBe(4);

    // by day the fire reads its embers and asks to wait; after dark it takes the four
    addMat(g.p.inv, 'cinder', 4);
    click(g, forge);
    expect([questStatus(g, DOOR), countMat(g.p.inv, 'cinder')]).toEqual(['active', 4]);
    setPart(g, 'Night');
    click(g, forge);
    expect([questStatus(g, DOOR), countMat(g.p.inv, 'cinder')]).toEqual(['ready', 0]);
    const gold = g.p.gold;
    expect(press(g, 'questClaim', DOOR)).toBe(true);
    expect(g.p.gold - gold).toBe(QUEST[DOOR].reward.gold);
    expect(questStatus(g, DOOR)).toBe('done');
  });

  it('A Table Laid for Strangers: its stall sells while the player is away for four hours', () => {
    const g = hero(30);
    g.r = new RNG(7);
    let ms = g.wallClock();
    g.wallClock = () => ms;
    still(g);
    const croft = g.world.croft!;
    const home = () => standAt(g, croft.bx + 4, croft.by + 4);
    home();
    g.p.gold = 50_000;
    g.p.xp.cultivation = xpForLevel(30);
    claimCroft(g);
    for (const m of [...HIVE_COST.mats, ...COOP_COST.mats]) addMat(g.p.inv, m.id, m.qty);
    expect(press(g, 'homeHive')).toBe(true);
    addMat(g.p.inv, 'seed_moonbarley', 12);
    expect(press(g, 'homeSowAll', 'seed_moonbarley')).toBeGreaterThan(0);

    expect(press(g, 'questAccept', TABLE)).toBe(true);
    ms += 86_400_000;
    press(g, 'homeHarvestAll');
    expect(run(g, TABLE).s).toBe(1);
    press(g, 'homeHoney');
    expect(run(g, TABLE).s).toBe(2);
    craft(g, CAKE, 4);
    expect(run(g, TABLE).s).toBe(3);

    home();
    addMat(g.p.inv, COMB, 30);
    expect(press(g, 'homeStock', COMB)).toBeGreaterThanOrEqual(30);
    expect(press(g, 'homePrice', 10)).toBe(true);
    for (const a of g.s.agents) (a.gold = 1000), (a.beliefs[COMB] = 40);
    const heard = hear(g);
    g.sim.catchUp(4 * 3600);
    ms += 4 * 3_600_000;
    for (let i = 0; i < 40; i++) g.update(0.1); // back: the croft's own tick tells what the stall sold
    expect(g.s.homestead!.sold!.n).toBeGreaterThanOrEqual(4);
    expect(run(g, TABLE).s).toBe(4);
    expect(heard).toContain(`!step:${TABLE}`);
    expect(heard.filter((l) => l.startsWith(POST_AWAY_QUEST.split('"')[0]))).toEqual([]);

    // a neighbour's notice, then the guest's own
    still(g);
    const [guest, poster] = g.s.agents;
    Object.assign(guest, { online: true, gold: 1e5 });
    guest.xp.combat = xpForLevel(26);
    guest.hp = g.sim.stats(guest).maxHp;
    poster.gold = 5000;
    ensureNeeds(g.s).open.push({ id: 700_000, kind: 'inputs', by: poster.id, name: poster.name, hub: 'town', mat: 'log_oak', qty: 3, why: 'test', pay0: 30, postedAt: g.now, expiresAt: g.now + 999 });
    goTo(g, 'contracts');
    addMat(g.p.inv, 'log_oak', 3);
    expect(press(g, 'playerFill', 700_000)).toBe('ok');
    expect(run(g, TABLE).s).toBe(5);
    const need = roleNeed(g.s, TABLE)!;
    expect([need.by, need.mat, need.qty]).toEqual([guest.id, CAKE, 3]);
    expect(countMat(g.p.inv, CAKE)).toBeGreaterThanOrEqual(3); // (the ones baked for step 3)
    expect(press(g, 'playerFill', need.id)).toBe('ok');
    expect(guest.bag).not.toHaveProperty(CAKE);
    expect(questStatus(g, TABLE)).toBe('ready');
    const gold = g.p.gold;
    expect(press(g, 'questClaim', TABLE)).toBe(true);
    expect(g.p.gold - gold).toBe(QUEST[TABLE].reward.gold);
  });
});

describe('a book of slice B with its quests running', () => {
  it('loads to the same bytes, both runs go on where they were, the riddle is answered by a click, and the two new quests are on offer', () => {
    const g = hero(50);
    const book = {
      v: 1,
      a: { [LOOP]: { s: 0, c: 0, t: g.now, p: 1500 }, [ROUND_ID]: { s: 1, c: 0, t: g.now } },
      d: ['q_palisade'],
      j: [],
      titles: [],
      seen: [LOOP, ROUND_ID],
      rc: {},
      pity: 2,
      w: 1,
    };
    g.p.quests = JSON.parse(JSON.stringify(book));
    const b = reload(g);
    expect(JSON.stringify(b.p.quests)).toBe(JSON.stringify(book));
    tickQuests(b);
    expect([run(b, LOOP).p, run(b, ROUND_ID).s, questStatus(b, LOOP), questStatus(b, ROUND_ID)]).toEqual([1501, 1, 'active', 'active']);
    expect([questStatus(b, DOOR), questStatus(b, TABLE)]).toEqual(['available', 'available']);
    for (const tab of ['available', 'active', 'done', 'journal'] as const) expect(bookHtml(questbookModel(b), tab, () => null)).not.toContain('undefined');
    addMat(b.p.inv, 'ruin_relic', 1);
    setPart(b, 'Dusk');
    click(b, b.world.ruins[0]);
    expect(questStatus(b, LOOP)).toBe('ready');
    expect(press(b, 'questClaim', LOOP)).toBe(true);
  });
});

describe('a unique listed for sale', () => {
  const U = UNIQUE.u_bramblecoat;
  const owed = (g: Game) => owedUniques(g).map((u) => u.id);
  /** q_palisade claimed, its coat put up at the Trading Post by the panel's button. */
  function listed() {
    const g = hero(45);
    still(g);
    g.p.quests = { v: 1, a: {}, d: ['q_palisade'], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
    expect(owed(g)).toEqual([U.id]);
    g.p.inv[0] = { kind: 'item', item: makeUnique(new RNG(3), U, 50) };
    goTo(g, 'market');
    const l = press(g, 'listGear', 0, 500)!;
    expect(l.item.uniqueId).toBe(U.id);
    expect(owed(g)).toEqual([]);
    return { g, l };
  }
  it('sold to an adventurer, it is owed again, and stays so while they put it up themselves', () => {
    const { g, l } = listed();
    const a = g.s.agents[0];
    a.gold = 1e5;
    expect(buyListing(g.s.market, g.settlement, l.id, a.id)).toBe(l);
    expect(owed(g)).toEqual([U.id]);
    listItem(g.s.market, g.now, a.id, a.name, l.item, 400);
    expect(owed(g)).toEqual([U.id]);
  });
  it('a player\'s listing does not run out: two days on, saved and loaded, it stands and nothing is owed', () => {
    const { g, l } = listed();
    l.price = 1e6; // (nobody can buy it)
    g.sim.catchUp(2 * 86400);
    const b = reload(g);
    expect(b.s.market.listings.some((x) => x.seller === SOLO_REF && x.item.uniqueId === U.id)).toBe(true);
    expect(owed(b)).toEqual([]);
  });
  it('taken down it is never owed: into the bags, or with full bags into the mailbox', () => {
    for (const full of [false, true]) {
      const { g, l } = listed();
      if (full) g.p.inv = g.p.inv.map(() => ({ kind: 'mat', id: 'log_oak', qty: 1 }));
      expect(press(g, 'delistMine', l.id)).toBe(true);
      const boxed = mailboxOf(g).items.some((i) => i.uniqueId === U.id);
      const bagged = g.p.inv.some((e) => e?.kind === 'item' && e.item.uniqueId === U.id);
      expect([bagged, boxed]).toEqual([!full, full]);
      expect(owed(g)).toEqual([]);
    }
  });
});

describe('small rules the review found untested', () => {
  it('with The Door Below the Door set aside, its last step counts for nothing: at Night with four cores the spent coals speak, and take none', () => {
    const g = hero(45);
    accept(g, DOOR);
    run(g, DOOR).s = 4;
    clickPlace(g, 'ar_forge');
    setPart(g, 'Night');
    addMat(g.p.inv, 'cinder', 4);
    expect(actCounts(g, 'use', 'ar_forge')).toBe(true);
    expect(abandon(g, DOOR)).toBe(true);
    expect(actCounts(g, 'use', 'ar_forge')).toBe(false);
    const heard = hear(g);
    clickPlace(g, 'ar_forge');
    expect(heard.filter((l) => l.startsWith('The coals have shown you all they will today.'))).toHaveLength(1);
    expect(countMat(g.p.inv, 'cinder')).toBe(4);
  });
  it('what the stall sold while away is told for its owner\'s quest, in the quests\' colour, whoever acts when the realm ticks', () => {
    const g = hero(30);
    standAt(g, g.world.croft!.bx + 4, g.world.croft!.by + 4);
    g.p.gold = 50_000;
    claimCroft(g);
    accept(g, TABLE);
    Object.assign(run(g, TABLE), { s: 3, c: 2 });
    const b = second(g, 'Bryn');
    const line = POST_AWAY_QUEST.replace('{quest}', QUEST[TABLE].title).replace('{have}', '2').replace('{need}', '4');
    const said: [string, string | undefined][] = [];
    g.on('chat', (m: { text: string; color?: string }) => void said.push([m.text, m.color]));
    homeRuntime(g).away = { id: COMB, n: 2, gold: 20 };
    as(g, b, () => homesteadSimTick(g));
    expect(said.filter((x) => x[0] === line)).toEqual([[line, QUEST_COLOR]]);
  });
  it('ruins an adventurer picked over today say who, and when there is something new', () => {
    const g = hero(45);
    const site = g.world.ruins[0];
    const r = ensureRuins(g.s);
    r.d[ruinKey(site, 0)] = realmDay(g.now);
    r.by = { [ruinKey(site, 0)]: 'Wren' };
    standAt(g, site.x, site.y);
    const heard = hear(g);
    expect(searchRuin(g, 0)).toBe('done');
    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatch(/^Already picked over today by Wren\. New finds in \d+h\.$/);
  });
  it('the plate is empty a while after the thanks (7 s against 2 s), and the guest has then just spoken', () => {
    const g = hero(26);
    still(g);
    const a = g.s.agents[0];
    Object.assign(a, { online: true, gold: 1e5 });
    a.xp.combat = xpForLevel(26);
    accept(g, TABLE);
    run(g, TABLE).s = QUEST[TABLE].steps.length - 1;
    tickQuests(g);
    a.lastChat = 0;
    const waits: number[] = [];
    (g.sim as unknown as { queueLine: (...x: unknown[]) => void }).queueLine = (who, _text, wait) => void (who === a.name && waits.push(wait as number));
    addMat(g.p.inv, CAKE, 3);
    goTo(g, 'contracts');
    g.s.time += 60;
    expect(press(g, 'playerFill', roleNeed(g.s, TABLE)!.id)).toBe('ok');
    expect(waits).toEqual([2, 7]);
    expect(a.lastChat).toBe(g.now);
  });
  it('the odds rise with every chest that came up without a unique owed, and its card tells none of them', () => {
    const g = hero(45);
    const pct = (pity: number) => {
      g.p.quests = { v: 1, a: {}, d: ['q_palisade'], j: [], titles: [], seen: [], rc: {}, pity, w: 1 };
      const card = questbookModel(g).available.find((c) => c.id === DOOR)!;
      expect(card.reward.join()).not.toMatch(/\d%/);
      return chaseOdds(chestSpec(QUEST[DOOR].reward.chest), pity, card.owed!.length);
    };
    expect(pct(3)).toBeGreaterThan(pct(0));
  });
});
