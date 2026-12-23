// R2-live W1.1 (docs/design/r2-live.md §3): the Sim on a chunked realm. Headless: a Game on the harness's map.
import { describe, expect, it, vi } from 'vitest';
import { bindIds } from '../src/core/util';
import { CLOSED_PARTY, CLOSED_TALK } from '../src/data/realmclosed';
import { caravanRuntime } from '../src/game/caravans';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { startFolk } from '../src/game/realm/folk';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import * as croftguests from '../src/game/croftguests';
import * as granary from '../src/game/granary';
import * as haulers from '../src/game/haulers';
import * as homestead from '../src/game/homestead';
import * as outpost from '../src/game/outpost';
import * as places from '../src/game/places';
import * as roadcamps from '../src/game/roadcamps';
import * as travel from '../src/game/travel';
import { questText } from '../src/game/guilds';
import { outpostRuntime } from '../src/game/outpost';
import { raidRuntime } from '../src/game/raids';
import { campRuntime as roadCampRuntime } from '../src/game/roadcamps';
import { newGame } from '../src/game/save';
import { Sim } from '../src/game/sim';
import type { AgentState } from '../src/game/state';
import { peopled } from './r2live-kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
const inner = (g: Game) => g.sim as any;
/** The realm's own update alone, with the clock moved on by `dt`. */
const beat = (g: Game, dt: number) => {
  bindIds(g.s);
  g.s.time += dt;
  g.sim.update(dt);
};
/** Every line said from now on. */
const hear = (g: Game) => {
  const lines: { from: string; text: string }[] = [];
  const say = g.say.bind(g);
  vi.spyOn(g, 'say').mockImplementation((...args: Parameters<Game['say']>) => {
    lines.push({ from: args[0], text: args[1] });
    say(...args);
  });
  return lines;
};
const skillXp = (a: AgentState, ids: string[]) => ids.reduce((t, id) => t + (a.xp as any)[id], 0);
const GATHERING = ['logging', 'mining', 'fishing', 'herbalism', 'cultivation', 'trapping', 'stonewright'];

describe('R2-live: the brain on the realm', () => {
  it('a realm begun with 40 has 40, who is away in the capital, with a market behind them', () => {
    const g = peopled(40);
    expect(g.s.agents.length).toBeGreaterThanOrEqual(38); // (six hours: one may have left, one arrived)
    expect(g.s.agents.length).toBeLessThanOrEqual(50);
    for (const a of g.s.agents) if (!a.online) expect(g.world.inTown(a.x, a.y)).toBe(true);
    expect(g.s.market.orders.length).toBeGreaterThan(20);
    expect(g.sim.isQuiet).toBe(false);
  });

  it('startFolk on the solo map throws, and a solo Game never has a folk', () => {
    const g = new Game(newGame('Solo', 7), 7);
    expect(() => startFolk(g, 10)).toThrow(/chunked realm only/);
    for (let i = 0; i < 20; i++) g.update(0.1);
    expect(g.sim.folk).toBeNull();
    expect(g.sim.mirrored).toBe(false);
  });

  it('10 realm minutes: sessions toggle, arrivals come in at a hub, orders expire, the online list and grid agree with the agents', () => {
    const g = peopled(40);
    g.realm = { ...g.realm, pop: { ...g.realm.pop, cap: 100 } }; // (six hours may have filled the room for a quarter more)
    const lines = hear(g);
    const before = new Map(g.s.agents.map((a) => [a.id, a.online]));
    // one arrival is a seasoned wanderer, for their line
    const newcomer = vi.spyOn(g.sim, 'newcomer').mockImplementation(() => {
      const a = g.sim.addAgent(20);
      a.xp.combat = xpForLevel(20); // (a merchant may roll too little of it to be called seasoned)
      a.xp.cultivation = 0;
      return a;
    });
    g.s.nextAgentAt = g.now + 5;
    // an order already past its time, its owner believing in its price
    const order = g.s.market.orders.find((o) => o.side === 'sell' && g.sim.byId(o.owner))!;
    order.created = g.now - 10 * 86400;
    g.sim.queueLine('Tester', 'a queued word', 2);
    /** Where each newcomer stood when they came (they walk off after that). */
    const cameAt = new Map<string, { town: boolean; place: string }>();
    for (let i = 0; i < 600; i++) {
      g.update(1);
      for (const a of g.s.agents) if (!before.has(a.id) && !cameAt.has(a.id)) cameAt.set(a.id, { town: g.world.inTown(a.x, a.y), place: g.world.placeName!(a.x, a.y) });
    }

    expect(g.s.agents.some((a) => before.has(a.id) && before.get(a.id) !== a.online)).toBe(true);
    expect(newcomer).toHaveBeenCalled();
    const came = g.s.agents.filter((a) => !before.has(a.id));
    expect(came.length).toBeGreaterThan(0);
    for (const a of came) {
      const at = cameAt.get(a.id)!;
      expect(at.town).toBe(true);
      const hail = `${a.name} has entered the realm for the first time, a seasoned wanderer sighted in ${at.place}.`;
      expect(lines.map((l) => l.text)).toContain(hail);
    }
    expect(g.s.market.orders.includes(order)).toBe(false);
    expect(lines.map((l) => l.text)).toContain('a queued word');
    const online = g.s.agents.filter((a) => a.online);
    expect(g.sim.online()).toEqual(online);
    expect(g.sim.onlineCount()).toBe(online.length);
    expect(g.sim.grid.size).toBe(online.length);
    for (const a of online) expect(g.sim.grid.has(a)).toBe(true);
  });

  it('closed on the realm: no rift opens, no world boss, caravan, raid, Moot, outpost send or road camp in an hour of game time (their state unchanged)', () => {
    const g = peopled(40);
    // the saved state of what is closed, and the runtime state each one's tick would move
    const closed = () => {
      const C = g.s.contracts;
      const road = roadCampRuntime(g);
      return JSON.stringify({
        rift: g.s.rift,
        worldBoss: g.s.worldBoss,
        season: g.s.season,
        caravan: [caravanRuntime(g).done, caravanRuntime(g).cv],
        raid: [raidRuntime(g).nextAt, raidRuntime(g).raid],
        moot: [C.gathering, C.gatherNextAt, C.gatherLog],
        outpost: [g.s.outpost, outpostRuntime(g).nextSendAt, outpostRuntime(g).sent],
        roadCamp: [road.tick, road.camps.length, road.groups.size],
      });
    };
    const was = closed();
    for (let i = 0; i < 3600; i++) g.update(1);
    expect(g.s.rift.active).toBe(false);
    expect(closed()).toBe(was);
  });

  it('the coarse step books the act the body is out doing: 200 steps forced to gather give gathering xp and no kill', () => {
    const g = peopled(40);
    const folk = g.sim.folk!;
    folk.act = () => 'gather';
    folk.working = () => false;
    const a = g.s.agents.find((x) => x.personality === 'grinder') ?? g.s.agents[0];
    a.personality = 'grinder'; // (three rolls in four would fight)
    const kills = a.kills;
    const xp = skillXp(a, GATHERING);
    inner(g).quiet = true;
    bindIds(g.s);
    for (let i = 0; i < 200; i++) inner(g).coarseStep(a, 120);
    expect(a.kills).toBe(kills);
    expect(skillXp(a, GATHERING)).toBeGreaterThan(xp);
  });

  it('a body at work near a player (working): its coarse step keeps upkeep and trade, and books no kill, node or craft', () => {
    const g = peopled(40);
    const folk = g.sim.folk!;
    folk.act = () => 'fight';
    folk.working = () => true;
    inner(g).quiet = true;
    bindIds(g.s);
    const act = vi.spyOn(inner(g), 'abstractAct');
    const upkeep = vi.spyOn(inner(g), 'upkeep');
    const trade = vi.spyOn(g.sim, 'tradeAtPost');
    const agents = g.sim.online().slice(0, 10);
    // (motes made of what the board would not sell, at the Post, are trade)
    const work = () => agents.map((a) => [a.kills, JSON.stringify({ ...a.xp, enchanting: 0 })]);
    const was = work();
    for (let i = 0; i < 20; i++) for (const a of agents) inner(g).coarseStep(a, 120);
    expect(work()).toEqual(was);
    expect(act).not.toHaveBeenCalled();
    expect(upkeep).toHaveBeenCalledTimes(200);
    expect(trade.mock.calls.length).toBeGreaterThan(50);
    // the same steps do pay once the body is not at work
    folk.working = () => false;
    for (let i = 0; i < 20; i++) for (const a of agents) inner(g).coarseStep(a, 120);
    expect(work()).not.toEqual(was);
  });

  it('an unforced coarse step draws its own act (same rng state after 50 steps with folk.act undefined, trade or idle)', () => {
    const run = (setup: (g: Game) => void) => {
      const g = peopled(40);
      setup(g);
      inner(g).quiet = true;
      // (one with a body mends on arrival in town, not in the step: townacts.test.ts)
      (g.sim as unknown as { repairGear(): void }).repairGear = () => {};
      bindIds(g.s);
      const a = g.sim.online()[0];
      a.personality = 'grinder';
      for (let i = 0; i < 50; i++) inner(g).coarseStep(a, 120);
      return { rng: g.sim.r.state, agent: JSON.stringify(a) };
    };
    const own = run((g) => (g.sim.folk!.act = () => undefined));
    // 'trade' and 'idle' leave the step its own roll too
    expect(run((g) => (g.sim.folk!.act = () => 'trade'))).toEqual(own);
    expect(run((g) => (g.sim.folk!.act = () => 'idle'))).toEqual(own);
    // (and a forced act does not)
    expect(run((g) => (g.sim.folk!.act = () => 'gather'))).not.toEqual(own);
  });

  it('no line speaks of what is closed: 3000 idle, greet and bye lines, none matches CLOSED_TALK', () => {
    const g = peopled(40);
    const lines = hear(g);
    const kinds = ['idle', 'greet', 'bye'];
    for (let i = 0; i < 3000; i++) inner(g).chat(g.s.agents[i % g.s.agents.length], kinds[i % 3], {}, true);
    expect(lines.length).toBeGreaterThan(2990);
    expect(lines.filter((l) => CLOSED_TALK.test(l.text))).toEqual([]);
    // a line with nothing else to draw (every one of its kind names the closed thing) is not said
    const n = lines.length;
    inner(g).chat(g.s.agents[0], 'priceDown', { mat: 'rift' }, true);
    expect(lines.length).toBe(n);
  });

  it('only what a player can hear is said: a coarse step of a far adventurer says nothing, a live one may', () => {
    const g = peopled(40);
    const lines = hear(g);
    const near = g.sim.online()[1];
    g.sim.folk!.live = (a) => a === near;
    const spoke: string[] = [];
    let stepped = 0;
    vi.spyOn(inner(g), 'coarseStep').mockImplementation((...args: unknown[]) => {
      const a = args[0] as AgentState;
      const n = lines.length;
      inner(g).chat(a, 'greet', {}, true);
      stepped++;
      if (lines.length > n) spoke.push(a.id);
    });
    g.sim.update(g.realm.pop.lod.farStep); // (one step each)
    expect(stepped).toBeGreaterThan(5);
    expect(spoke).toEqual([near.id]);
    expect(g.sim.isQuiet).toBe(false);
  });

  it('a part that throws is logged once, rests 60 s, and the other parts run on; the tick never throws', () => {
    const g = peopled(40);
    const errors: string[] = [];
    g.sim.onFolkError = (where, e) => errors.push(`${where}: ${(e as Error).message}`);
    const broken = vi.spyOn(g.sim.guilds, 'update').mockImplementation(() => {
      throw new Error('boom');
    });
    const steps = vi.spyOn(inner(g), 'coarseStep');
    const history = vi.spyOn(g.history, 'tick');
    const board = vi.spyOn(g.sim.merchants, 'tick');
    expect(() => {
      for (let i = 0; i < 150; i++) beat(g, 1);
    }).not.toThrow();
    expect(broken).toHaveBeenCalledTimes(3); // at 0 s, 60 s and 120 s
    expect(errors).toEqual(['guilds: boom']);
    expect(history).toHaveBeenCalledTimes(150);
    expect(board.mock.calls.length).toBeGreaterThan(20);
    expect(steps.mock.calls.length).toBeGreaterThan(10);
  });

  it('an adventurer whose step throws is logged once by message and goes offline for an hour; the others step on', () => {
    const g = peopled(40);
    const errors: string[] = [];
    g.sim.onFolkError = (where, e) => errors.push(`${where}: ${(e as Error).message}`);
    const on = [...g.sim.online()];
    const bad = [on[0], on[2]];
    const stepped: AgentState[] = [];
    vi.spyOn(inner(g), 'coarseStep').mockImplementation((...args: unknown[]) => {
      const a = args[0] as AgentState;
      if (bad.includes(a)) throw new Error('boom');
      stepped.push(a);
    });
    g.sim.update(g.realm.pop.lod.farStep); // (one step each)
    expect(errors).toEqual(['adventurer: boom']);
    for (const a of bad) {
      expect(a.online).toBe(false);
      expect(a.toggleAt).toBe(g.now + 3600);
      expect(g.sim.online()).not.toContain(a);
      expect(g.sim.grid.has(a)).toBe(false);
    }
    for (const a of on) if (!bad.includes(a)) expect(stepped).toContain(a);
    expect(g.sim.isQuiet).toBe(false);

    // the same guard over the sessions: one whose log-in throws is benched, and the next one due still logs in
    const [x, y] = g.s.agents.filter((a) => !a.online && !bad.includes(a));
    vi.spyOn(g.sim.bonds, 'onLogin').mockImplementation((a: AgentState) => {
      if (a === x) throw new Error('door');
    });
    for (const a of [x, y]) {
      a.quitAt = g.now + 1e7;
      g.sim.schedule(a, g.now);
    }
    g.sim.update(0.001);
    expect(errors).toEqual(['adventurer: boom', 'adventurer: door']);
    expect(x.online).toBe(false);
    expect(x.toggleAt).toBe(g.now + 3600);
    expect(y.online).toBe(true);
  });

  it('two realms on the same seed and inputs are the same after 20 minutes (hash of agents and market)', () => {
    const run = () => {
      const g = peopled(40);
      const begun = JSON.stringify([g.s.agents, g.s.market]);
      for (let i = 0; i < 1200; i++) g.update(1);
      return { begun, end: JSON.stringify([g.s.agents, g.s.market]) };
    };
    const a = run();
    const b = run();
    expect(b.begun).toBe(a.begun);
    expect(b.end).toBe(a.end);
    expect(a.end).not.toBe(a.begun);
  });

  it('mirrorAgents: byId, online, onlineCount and the names follow the list given; a second list replaces the first', () => {
    const from = peopled(40).s.agents;
    const cfg = harnessRealm();
    const g = new Game(harnessState('Probe', 7), 7, cfg, buildHarnessWorld(cfg));
    const list = from.slice(0, 10).map((a, i) => ({ ...a, online: i % 2 === 0 }));
    g.sim.mirrorAgents(list);
    expect(g.sim.mirrored).toBe(true);
    expect(g.s.agents).toBe(list);
    for (const a of list) expect(g.sim.byId(a.id)).toBe(a);
    expect(g.sim.online()).toEqual(list.filter((a) => a.online));
    expect(g.sim.onlineCount()).toBe(5);
    expect(g.sim.grid.size).toBe(5);
    expect([...inner(g).names.keys()].sort()).toEqual(list.map((a) => a.name).sort());
    for (const a of list) g.sim.stats(a);

    const next = [...list.slice(0, 3), ...from.slice(10, 12).map((a) => ({ ...a, online: true }))];
    g.sim.mirrorAgents(next);
    expect(g.s.agents).toBe(next);
    for (const a of next) expect(g.sim.byId(a.id)).toBe(a);
    for (const a of list.slice(3)) expect(g.sim.byId(a.id)).toBeUndefined();
    expect(g.sim.online()).toEqual(next.filter((a) => a.online));
    expect(g.sim.onlineCount()).toBe(next.filter((a) => a.online).length);
    expect(g.sim.grid.size).toBe(g.sim.onlineCount());
    expect([...inner(g).names.keys()].sort()).toEqual(next.map((a) => a.name).sort());
    expect([...g.sim.rt.keys()].sort()).toEqual(list.slice(0, 3).map((a) => a.id).sort());
  });

  it('a party with an adventurer is refused with words (inviteAgent, askToJoin), and nobody joins', () => {
    const g = peopled(40);
    const [a, b, c] = g.sim.online();
    const invite = g.sim.parties.inviteAgent(a.id);
    expect(invite).toMatchObject({ ok: false, reason: CLOSED_PARTY });
    expect(g.sim.parties.list.length).toBe(0);
    inner(g).parties.create([b.id, c.id]);
    const party = g.sim.parties.list[0];
    const ask = g.sim.parties.askToJoin(party.id);
    expect(ask).toMatchObject({ ok: false, reason: CLOSED_PARTY });
    expect(party.members).toEqual([b.id, c.id]);
  });

  it('after people() on a chunked realm, nothing of the closed list has moved', () => {
    const rift = vi.spyOn(Sim.prototype as any, 'coarseRift');
    const away = [vi.spyOn(travel, 'travelCoarse'), vi.spyOn(places, 'placesCoarse'), vi.spyOn(outpost, 'outpostCoarse'), vi.spyOn(haulers, 'haulCoarse'), vi.spyOn(homestead, 'homesteadCoarse'), vi.spyOn(roadcamps, 'roadCampCoarse'), vi.spyOn(croftguests, 'croftWalkCoarse')];
    const g = peopled(40);
    for (const s of [rift, ...away]) expect(s).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    expect(g.s.rift.active).toBe(false);
    expect(g.s.worldBoss?.done ?? 0).toBe(0);
    expect(g.s.bounties).toBeUndefined();
    expect(g.s.camps).toBeUndefined();
    expect(g.s.outpost).toBeUndefined();
    expect(g.s.season?.turns ?? 0).toBe(0);
    expect(g.s.contracts.gathering).toBeUndefined();
    expect(g.s.contracts.gatherNextAt).toBeUndefined();
    expect(caravanRuntime(g).coarse).toEqual({ arrived: 0, plundered: 0 });
    expect(raidRuntime(g).raid).toBeNull();
    const board = g.s.granary;
    expect([board?.open.length ?? 0, board?.seasonal ?? null, board?.filled ?? 0, board?.posted ?? 0]).toEqual([0, null, 0, 0]);
    // and nobody went down the Stair
    expect(g.s.agents.filter((a) => a.deepest)).toEqual([]);
  });

  it('no order goes to the Granary in 2 h', () => {
    const fill = vi.spyOn(granary, 'agentFillGranary');
    const want = vi.spyOn(granary, 'agentGranaryWant');
    const g = peopled(40);
    // an order open to all, and everyone holding enough to fill it
    const board = granary.ensureGranary(g.s);
    board.open.push({ id: 1, patron: 'Probe', mat: 'crop_moonbarley', qty: 1, gold: 500, xp: 1, seeds: { id: 'seed_moonbarley', qty: 1 }, postedAt: g.now - 1e6 });
    for (const a of g.s.agents) a.bag.crop_moonbarley = 50;
    for (let i = 0; i < 7200; i++) g.update(1);
    expect(board.open.map((o) => o.id)).toEqual([1]);
    expect(board.filled).toBe(0);
    expect(fill).not.toHaveBeenCalled();
    expect(want).not.toHaveBeenCalled();
    // (the solo game still asks both)
    new Game(newGame('Solo', 7), 7).sim.catchUp(3600);
    expect(fill).toHaveBeenCalled();
    expect(want).toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('a 2 h run with everyone heard says no closed line among the adventurers, on any channel', () => {
    const g = peopled(80);
    g.realm = { ...g.realm, pop: { ...g.realm.pop, cap: 200 } };
    g.sim.folk!.live = () => true;
    let said = 0;
    const closed: string[] = [];
    g.on('chat', (m: { from: string; text: string; kind: string }) => {
      if (!m.from) return;
      said++;
      if (CLOSED_TALK.test(m.text)) closed.push(`[${m.kind}] ${m.text}`);
    });
    for (let i = 0; i < 7200; i++) g.update(1);
    expect(said).toBeGreaterThan(500);
    expect(closed).toEqual([]);
  });

  it("a player's typed \"party for the rift?\" is shown as typed, and no answer names what is closed", () => {
    const g = peopled(40);
    const heard: { from: string; text: string }[] = [];
    g.on('chat', (m: { from: string; text: string }) => heard.push({ from: m.from, text: m.text }));
    const typed = 'party for the rift?';
    for (let i = 0; i < 100; i++) {
      // (as the page's chat box does)
      g.say(g.p.name, typed, 'me');
      g.sim.onPlayerChat(typed);
      beat(g, 10);
    }
    expect(heard.filter((l) => l.from === g.p.name && l.text === typed).length).toBe(100);
    const others = heard.filter((l) => l.from && l.from !== g.p.name);
    expect(others.length).toBeGreaterThan(50);
    expect(others.filter((l) => CLOSED_TALK.test(l.text))).toEqual([]);
  });

  it('newcomers are welcomed with a line drawn again when it names what is closed', () => {
    const g = peopled(40);
    g.realm = { ...g.realm, pop: { ...g.realm.pop, cap: 1000 } };
    const queued = vi.spyOn(inner(g).replyQueue, 'push');
    bindIds(g.s);
    for (let i = 0; i < 300; i++) {
      g.s.nextAgentAt = 0;
      inner(g).arrive();
    }
    const welcomes = queued.mock.calls.map((c) => (c[0] as { text: string }).text);
    expect(welcomes.length).toBeGreaterThan(150); // (six in ten are greeted: drawn again, not dropped)
    expect(welcomes.filter((t) => CLOSED_TALK.test(t))).toEqual([]);
  });

  it("a chunked realm's guilds post no slay quest and take no closed name", () => {
    const g = peopled(40);
    const guilds = g.sim.guilds as any;
    const gd = { id: 'gX', ethos: 'warband', members: g.s.agents.slice(0, 5).map((a) => a.id) };
    for (let i = 0; i < 300; i++) {
      const q = guilds.makeQuest(gd);
      expect(q.kind).not.toBe('slay');
      expect(questText(q)).not.toMatch(CLOSED_TALK);
    }
    const names: string[] = [];
    for (let i = 0; i < 2000; i++) names.push(guilds.makeName().name);
    expect(names.filter((n) => CLOSED_TALK.test(n))).toEqual([]);
  });

  it("a chunked realm's guild charters never ask for a hunt in one of the solo map's zones", () => {
    const g = peopled(40);
    const gd = g.s.guilds!.list[0];
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) for (const st of (g.sim.guilds as any).charters.post(gd).steps) seen.add(st.kind);
    expect([...seen].sort()).toEqual(['craft', 'deliver', 'gather']);
  });

  describe('two players and the guilds, on a realm whose own beat runs as nobody (the server)', () => {
    /** Wick and Bryn in one guild with some adventurers; Wick leads it. */
    function kept() {
      const g = peopled(40);
      g.restKeeper(newGame('Keeper', 1).player);
      const wick = g.addActor('p_w', 'p:1', newGame('Wick', 1).player);
      const bryn = g.addActor('p_b', 'p:2', newGame('Bryn', 2).player);
      const G = g.sim.guilds as any;
      const gd = G.create('p:1', 'wayfarers', 'The Lantern Row', 'LRW');
      gd.members.push('p:2');
      for (const a of g.sim.online().filter((x) => !G.guildOf(x.id)).slice(0, 3)) gd.members.push(a.id);
      G.reindex();
      /** What each of them hears, by name. */
      const heard: string[] = [];
      g.on('chat', (m: any) => heard.push(`${g.p.name}|${m.kind}|${m.text}`));
      return { g, wick, bryn, G, gd, heard, realm: (fn: () => void) => (g as any).inRealm(fn, 0) };
    }

    it('names and levels are theirs whoever acts, and the leader who is away keeps their name', () => {
      const { g, wick, G, gd, realm } = kept();
      wick.ch.xp.logging = 1e6;
      const levels = g.withActor(wick, () => G.totalLevels(gd));
      const strays = g.strayP;
      realm(() => {
        expect([G.nameOf('p:1'), G.nameOf('p:2')]).toEqual(['Wick', 'Bryn']);
        expect(G.totalLevels(gd)).toBe(levels);
        const a = g.sim.online()[0];
        G.xpBoost(a.id, 'logging', 5);
      });
      expect(g.strayP).toBe(strays);
      g.removeActor('p_w');
      expect(G.nameOf('p:1')).toBe('Wick');
    });

    it("a guild quest an adventurer ends pays each player their share, one who is away by mail, and the ledger says as much", () => {
      const { g, wick, bryn, G, gd, heard, realm } = kept();
      const a = g.sim.byId(gd.members[2])!;
      g.removeActor('p_b');
      const q = (G.quests[gd.id] = { kind: 'craft', need: 100, have: 99, posted: g.now, ends: g.now + 3600, by: { 'p:1': 50, 'p:2': 30, [a.id]: 19 }, state: 'open' });
      const was = [wick.ch.gold, g.s.market.away?.['p:2']?.gold ?? 0, a.gold, gd.bank, g.s.ledger.goldIn.guildquest ?? 0];
      realm(() => G.questAdd(gd, q, a.id, 1));
      const got = [wick.ch.gold, g.s.market.away!['p:2'].gold, a.gold, gd.bank, g.s.ledger.goldIn.guildquest].map((v, i) => v - was[i]);
      expect(got[0]).toBeGreaterThan(0);
      expect(got[1]).toBeGreaterThan(0);
      expect(got[0] / got[1]).toBeCloseTo(50 / 30, 1);
      expect(got[0] + got[1] + got[2] + got[3]).toBeCloseTo(got[4], 6);
      expect(heard.some((l) => l.startsWith('Wick|guild|'))).toBe(true);
      expect(bryn.ch.gold).toBe(newGame('Bryn', 2).player.gold);
    });

    it('guild talk reaches its players and nobody else', () => {
      const { g, G, gd, heard, realm } = kept();
      g.addActor('p_c', 'p:3', newGame('Cole', 3).player);
      const from = g.sim.byId(gd.members[2])!;
      realm(() => G.say(gd, from, ['Well met.']));
      expect(heard.filter((l) => l.includes('Well met.')).sort()).toEqual(['Bryn|guild|Well met.', 'Wick|guild|Well met.']);
    });

    it("a feud never stakes a player's guild bank without its leader's yes", () => {
      const { g, wick, G, gd, realm } = kept();
      const foe = G.list.find((x: any) => x !== gd && !x.leader.startsWith('p:'))!;
      const [x, y] = [g.sim.byId(gd.members[2])!, g.sim.byId(foe.leader)!];
      gd.bank = foe.bank = 10_000;
      realm(() => {
        const f = G.feuds.start(gd, foe, x, y);
        expect([f.stake, f.offer > 0]).toEqual([undefined, true]);
        G.feuds.offerLeft(f);
      });
      expect([gd.bank, foe.bank]).toEqual([10_000, 10_000]);
      expect(g.withActor(wick, () => G.feuds.acceptWager())).toBeNull();
      expect(gd.bank).toBeLessThan(10_000);
      // two players' guilds: no wager at all
      G.S.feud = undefined;
      gd.bank = foe.bank = 10_000;
      foe.leader = 'p:2';
      const f = G.feuds.start(gd, foe, x, y);
      expect([f.stake, f.offer]).toEqual([undefined, undefined]);
    });

    it('nobody is asked into a guild, and no charter is drawn up, while the realm acts', () => {
      const { g, G, realm } = kept();
      g.s.player.xp.logging = g.s.player.xp.mining = g.s.player.xp.fishing = 1e7;
      realm(() => {
        G.maybeInvitePlayer();
        G.charters.tick();
        G.tick(20);
      });
      expect([G.invite ?? null, G.S.charter]).toEqual([null, undefined]);
    });
  });
});
