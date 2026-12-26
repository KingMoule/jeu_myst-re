import { beforeEach, describe, expect, it } from 'vitest';
import { FOLLOW, LATELY } from '../src/data/chatlately';
import { REALM_TALK } from '../src/data/chatrealm';
import { NODE_AIMS } from '../src/data/aims';
import { TALK } from '../src/data/chattalk';
import { TOWN_TALK } from '../src/data/chattown';
import { MATERIALS } from '../src/data/items';
import { WARE, WARES, WARE_ROWS } from '../src/data/kiln';
import { BEHAVIOR_HINTS, MONSTERS } from '../src/data/monsters';
import { RECIPE, type Recipe } from '../src/data/recipes';
import { CLOSED_TALK } from '../src/data/realmclosed';
import { xpForLevel } from '../src/data/skills';
import { Words, fillLine, turnsOf, wareSaid } from '../src/game/chatter';
import { agentGood } from '../src/game/aims';
import { homeSaid } from '../src/game/chatfolk';
import { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { kilnDraw, kilnSet } from '../src/game/kiln';
import { ragBy } from '../src/game/rags';
import { startFolk } from '../src/game/realm/folk';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';

type Line = { from: string; text: string; t: number };
const slotsIn = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
/** What a slot may hold, the awkward ones first: a vowel, the longest there is. */
const longest = (l: string[]) => l.sort((a, b) => b.length - a.length)[0];
const FILL: Record<string, string> = {
  item: '[Unbreakable Ironbound Oakheart Staff of the Lynx]', mob: longest(MONSTERS.map((m) => m.name)), mobs: 'Ashrunners', mat: longest(MATERIALS.map((m) => m.name)),
  what: 'Ashrunners', kind: 'ashrunner', p: 'Aldermarch', who: 'Emberwick_moth', home: 'a house with a garden', gold: '12000', each: '120', worth: '240', price: '24', n: 'eight',
  ware: 'red crucible', wares: 'red crucibles', place: 'the Greenwood', A: 'Emberwick_moth', B: 'Oddfellow99', C: 'Una', D: 'Ivo',
  part: longest(MATERIALS.map((m) => m.name)), beast: longest(MONSTERS.map((m) => m.name)), find: longest(MATERIALS.map((m) => m.name)), gear: 'Hundred-Name Cuirass', tool: longest(MATERIALS.map((m) => m.name)),
};

describe('chat banks 4 and 5: the lines', () => {
  it('are part of the talk of their game, and each kind of thing they speak of is there', () => {
    for (const id in LATELY) expect(TALK[id], id).toBe(LATELY[id]);
    for (const id in REALM_TALK) expect(TOWN_TALK[id], id).toBe(REALM_TALK[id]);
    for (const b in BEHAVIOR_HINTS) expect(TALK[`lore.${b}`], b).toBeDefined();
    for (const a of NODE_AIMS) expect(TALK[`aim.${a.id}`], a.id).toBeDefined();
  });

  it('answer in turns, B first, and stay short whatever fills them; no slot is left over, "an" before a vowel', () => {
    for (const [kind, { slots, many }] of Object.entries(FOLLOW)) {
      const known = [...slots.split(' '), 'A', 'B'];
      expect(new Set(many).size, kind).toBe(many.length);
      for (const t of many) {
        const turns = turnsOf(t);
        expect(turns[0].who, t).toBe(1);
        expect(turns.length, t).toBeLessThanOrEqual(3);
        turns.forEach((q, i) => {
          expect(q.who, t).toBe((i + 1) % 2);
          expect(q.text.length, t).toBeLessThanOrEqual(100);
          expect(CLOSED_TALK.test(q.text), t).toBe(false);
          for (const s of slotsIn(q.text)) expect(known, t).toContain(s);
        });
      }
    }
    const all = [...Object.values(FOLLOW).map((f) => f.many), ...[LATELY, REALM_TALK].flatMap((b) => Object.values(b).map((t) => [...t.one, ...Object.values(t.by ?? {}).flat(), ...(t.many ?? [])]))].flat();
    expect(all.length).toBeGreaterThan(420);
    for (const t of all)
      for (const part of t.split('|')) {
        const text = fillLine(part.replace(/^[A-D](:\w+)? /, ''), FILL);
        expect(text, t).not.toMatch(/\{\w*\}|\ba [aeiou]\w*runner/i);
        expect(text.length, text).toBeLessThanOrEqual(190);
      }
  });

  it('say of a quest of the web only that it was done, and by whom', () => {
    const quests = JSON.stringify(Object.entries(LATELY).filter(([id]) => id.startsWith('quest.')).map(([, t]) => t)).toLowerCase();
    expect(Object.keys(LATELY).filter((id) => id.startsWith('quest.'))).toHaveLength(59);
    for (const w of ['lookout', 'glazed', 'flask', 'whitewold', 'silver', 'straw', 'sootshell', 'beehive', 'stump', 'oak', 'philter', 'starmetal', 'dusk', 'night,', 'crucible', 'salve', 'hook']) expect(quests.includes(w), w).toBe(false);
  });
});

describe('the words: a whole bank before the same line again', () => {
  it('gives those said the fewest times first, also after their hour is over', () => {
    let now = 0;
    const w = new Words(() => now, { pick: (a) => a[0], range: (a) => a, chance: () => true });
    expect(w.pick(['a', 'b'])).toBe('a');
    now = 4000;
    expect(w.pick(['a', 'b', 'c'])).toBe('b');
    expect(w.pick(['a', 'b', 'c'])).toBe('c');
    expect(w.times('a')).toBe(1);
  });
});

/** A solo game in which nobody but the chat's own hand moves, and three people stand together. */
function trio() {
  const g = new Game(newGame('Tess', 7), 7);
  const [a, b, c] = g.s.agents;
  for (const o of g.s.agents) o.online = false;
  for (const o of [a, b, c]) Object.assign(o, { online: true, hp: 50, x: 60.5, y: 60.5, lastChat: -1e6 });
  g.sim.chatter.words; // (made with the sim)
  g.s.time += 1000;
  const got: Line[] = [];
  g.on('chat', (m: { from: string; text: string }) => m.from && got.push({ from: m.from, text: m.text, t: g.now }));
  const sim = g.sim as unknown as { sayQueued(): void; online(): AgentState[] };
  sim.online = () => [a, b, c].filter((o) => o.online);
  /** Time passes for the talk alone. */
  const pass = (s: number) => {
    for (let i = 0; i < s * 2; i++) {
      g.s.time += 0.5;
      g.sim.chatter.tick();
      sim.sayQueued();
    }
  };
  return { g, a, b, c, got, pass };
}
const said = (got: Line[], id: string, slots: Record<string, string | number>, who: AgentState[]) => {
  const t = TALK[id];
  const names = Object.fromEntries(who.map((o, i) => ['ABCD'[i], o.name]));
  const words = new Set([...t.one, ...Object.values(t.by ?? {}).flat(), ...(t.many ?? []).flatMap((m) => turnsOf(m).map((q) => q.text))].map((x) => fillLine(x, { ...slots, ...names })));
  return got.filter((l) => words.has(l.text));
};

describe('what has just happened is told', () => {
  let k: ReturnType<typeof trio>;
  beforeEach(() => void (k = trio()));

  it('by whom it happened to, with the other one of it, and once', () => {
    const { g, a, b, got, pass } = k;
    g.sim.chatter.saw('deal.maker', a, b, { item: '[Oak Staff]', gold: 40 });
    pass(240);
    const told = said(got, 'deal.maker', { item: '[Oak Staff]', gold: 40, who: b.name }, [a, b]);
    expect(told.length).toBeGreaterThan(0);
    expect(told[0].from).toBe(a.name);
    expect(new Set(told.map((l) => l.from)).size).toBeLessThanOrEqual(2);
    expect(g.sim.chatter.toldLately).toBe(1);
    for (const l of got) expect(l.text).not.toMatch(/\{\w*\}|undefined|NaN/);
  });

  it('never as an exchange with somebody who has walked off', () => {
    const { g, a, b, got, pass } = k;
    b.x += 40;
    g.sim.chatter.saw('deal.maker', a, b, { item: '[Oak Staff]', gold: 40 });
    pass(240);
    const alone = [...TALK['deal.maker'].one, ...Object.values(TALK['deal.maker'].by!).flat()].map((x) => fillLine(x, { item: '[Oak Staff]', gold: 40, who: b.name }));
    const told = got.filter((l) => l.text.includes('[Oak Staff]') || l.text.includes(b.name));
    expect(told.filter((l) => alone.includes(l.text))).toHaveLength(1);
    expect(said(got, 'deal.maker', { item: '[Oak Staff]', gold: 40, who: b.name }, [a, b])).toHaveLength(1);
  });

  it('not while the realm catches up, not of a talk there is none of, and not twice of a kind at once', () => {
    const { g, a, b } = k;
    const row = () => (g.sim.chatter as unknown as { lately: unknown[] }).lately.length;
    g.sim.chatter.saw('house.work', a, undefined, { gold: 300 }); // (the solo game has no homes: no talk of them)
    expect(row()).toBe(0);
    const sim = g.sim as unknown as { quiet: boolean; away: boolean };
    sim.quiet = sim.away = true;
    g.sim.chatter.saw('deal.maker', a, b, {});
    expect(row()).toBe(0);
    sim.away = false;
    g.sim.chatter.saw('fight.both', a, b, {});
    expect(row()).toBe(0);
    sim.quiet = false;
    g.sim.chatter.saw('deal.maker', a, b, {});
    g.sim.chatter.saw('deal.maker', b, a, {});
    expect(row()).toBe(1);
  });

  it('a fight side by side: two who put the same kind down there and then; not one alone, not one far off', () => {
    const { g, a, b, c } = k;
    const seen = () => (g.sim.chatter as unknown as { lately: { id: string; a: AgentState; b: AgentState }[] }).lately;
    const wolf = (elite?: object) => ({ name: 'Wolf', def: MONSTERS.find((m) => m.id === 'wolf')!, contrib: new Map<string, number>(), elite }) as never;
    c.x += 60;
    g.sim.chatter.fought(c, wolf());
    g.sim.chatter.fought(a, wolf());
    expect(seen()).toHaveLength(0);
    g.sim.chatter.fought(b, wolf());
    expect(seen().map((x) => [x.id, x.a, x.b])).toEqual([['fight.both', b, a]]);
    const big = wolf({}) as { contrib: Map<string, number>; name: string };
    big.contrib.set(b.id, 5).set(a.id, 9);
    g.sim.chatter.fought(a, big as never);
    expect(seen()[1]).toMatchObject({ id: 'fight.elite', a, b });
  });

  it('a quest of the web that a player claims, by others and later on', () => {
    const { g, got, pass } = k;
    g.emit('quest', 'accept', 'q_cold_note');
    pass(120);
    expect(got.filter((l) => l.text.includes('Tess'))).toHaveLength(0);
    g.emit('quest', 'claim', 'q_cold_note');
    pass(60);
    expect(said(got, 'quest.q_cold_note', { p: 'Tess' }, [k.a, k.b])).toHaveLength(0);
    pass(500);
    expect(g.sim.chatter.toldLately).toBe(1);
  });
});

describe('the places it is seen at', () => {
  type Row = { id: string; a?: AgentState; b?: AgentState; slots: Record<string, string | number> };
  const rows = (g: Game) => (g.sim.chatter as unknown as { lately: Row[] }).lately;

  it('the kiln: whoever stands by when a player draws it, true-fired or not; nobody by, nothing', () => {
    for (const [off, id, n] of [[10, 'kiln.true', 'ten'], [11, 'kiln.batch', 'eight'], [10, '', '']] as const) {
      const { g, a, b, c } = trio();
      for (const o of [a, b, c]) Object.assign(o, id ? { x: g.p.x + 1, y: g.p.y } : { x: g.p.x + 60, y: g.p.y });
      addMat(g.p.inv, 'clay_red', 8);
      addMat(g.p.inv, 'log_pine', 12);
      expect(kilnSet(g, 'ware_flask')).toBe('ok');
      Object.assign(g.p.kiln!, { q: WARE.ware_flask.hold, o: off });
      expect(kilnDraw(g)).toBe('ok');
      expect(rows(g).map((x) => [x.id, x.slots])).toEqual(id ? [[id, { p: 'Tess', n, ware: 'clay flask', wares: 'clay flasks' }]] : []);
    }
  });

  it('the bench: one who used a ware up', () => {
    const { g, a } = trio();
    const sim = g.sim as unknown as { wareUsed(a: AgentState, r: Recipe): void };
    sim.wareUsed(a, RECIPE[WARE_ROWS[0].plain]);
    expect(rows(g)).toHaveLength(0);
    sim.wareUsed(a, RECIPE[WARE_ROWS[0].row]);
    expect(rows(g).map((x) => [x.id, x.a])).toEqual([['ware.used', a]]);
  });

  it('not one who used up a sinker or a seedpot: no batch goes further for them', () => {
    const { g, a } = trio();
    a.bag.ware_sinker = 2;
    (g.sim as unknown as { spendWare(a: AgentState, ware: string, n: number): void }).spendWare(a, 'ware_sinker', 1);
    expect(a.bag.ware_sinker).toBe(1);
    expect(rows(g)).toHaveLength(0);
  });

  it('an evening of the solo realm: deals with makers, fights side by side, answers; every line is whole and short enough', { timeout: 240_000 }, () => {
    const g = new Game(newGame('Tess', 11), 11);
    g.sim.catchUp(3 * 3600);
    const seen = new Set<string>();
    const saw = g.sim.chatter.saw.bind(g.sim.chatter);
    g.sim.chatter.saw = (...x) => (seen.add(x[0]), saw(...x));
    const lines: string[] = [];
    g.on('chat', (m: { from: string; text: string }) => m.from && lines.push(m.text));
    for (let i = 0; i < 1800 * 4; i++) {
      g.p.hp = g.stats.maxHp;
      g.update(0.25);
    }
    expect([...seen]).toEqual(expect.arrayContaining(['fight.both']));
    expect(g.sim.chatter.toldLately).toBeGreaterThan(2);
    expect(g.sim.chatter.followed).toBeGreaterThan(1);
    for (const l of lines) {
      expect(l, l).not.toMatch(/\{\w*\}|undefined|NaN/);
      expect(l.length, l).toBeGreaterThan(0);
    }
  });
});

describe('a line just said is answered on the spot', () => {
  it('nothing while the realm is hushed for a player', () => {
    for (let seed = 0; seed < 8; seed++) {
      const { g, a, got, pass } = trio();
      for (let i = 0; i < seed; i++) (g.sim.chatter as unknown as { r: { range(a: number, b: number): number } }).r.range(0, 1);
      g.sim.pace.hushed = () => true;
      expect(g.sim.chatter.follow('bargain', a, 1, {}, { item: '6 Iron Ore', each: 2, worth: 5 })).toBe(false);
      (g.sim.chatter as unknown as { nextAt: number }).nextAt = Infinity;
      pass(5);
      expect(got).toHaveLength(0);
    }
  });

  it('a bargain by an onlooker when the seller keeps quiet; the buyer has the last word at most; nobody far off answers', () => {
    let answered = 0;
    for (let seed = 0; seed < 14; seed++) {
      const { g, a, b, c, got, pass } = trio();
      (g.sim.chatter as unknown as { nextAt: number }).nextAt = Infinity; // (no talk but this)
      for (let i = 0; i < seed; i++) (g.sim.chatter as unknown as { r: { range(a: number, b: number): number } }).r.range(0, 1); // (another draw each time)
      const far = seed % 2 === 1;
      if (far) (b.x += 40), (c.x += 40);
      const before = g.sim.r.state;
      expect(g.sim.director.bought('bargain', a, '6 Iron Ore', 12, 2, 5, 1)).toBe(true);
      expect(g.sim.r.state).toBe(before);
      pass(40);
      expect(got[0].from).toBe(a.name);
      if (far) {
        expect(got).toHaveLength(1);
        continue;
      }
      if (got.length > 1) {
        answered++;
        expect([b.name, c.name]).toContain(got[1].from);
        expect(got.length).toBeLessThanOrEqual(4);
        for (const l of got) expect([a.name, got[1].from]).toContain(l.from);
      }
      for (const l of got) expect(l.text).not.toMatch(/\{\w*\}|undefined/);
    }
    expect(answered).toBeGreaterThan(1);
  });
});

describe('an onlooker is one', () => {
  it('neither the seller nor the maker answers a purchase as if they had only watched it', () => {
    let answered = 0;
    for (let seed = 0; seed < 40; seed++) {
      const { g, a, b, c, got, pass } = trio();
      (g.sim.chatter as unknown as { nextAt: number }).nextAt = Infinity; // (no talk but this)
      for (let i = 0; i < seed; i++) (g.sim.chatter as unknown as { r: { range(a: number, b: number): number } }).r.range(0, 1);
      g.sim.director.bought('gear', a, '[Oak Staff]', 40, 0, 0, 1, b, c.name);
      pass(20);
      expect(got).toHaveLength(1);
      const k = trio();
      (k.g.sim.chatter as unknown as { nextAt: number }).nextAt = Infinity;
      for (let i = 0; i < seed; i++) (k.g.sim.chatter as unknown as { r: { range(a: number, b: number): number } }).r.range(0, 1);
      k.g.sim.director.bought('good', k.a, '6 Iron Ore', 12, 0, 0, 1, k.b);
      k.pass(20);
      if (k.got.length > 1) answered++;
      for (const l of k.got) expect([k.a.name, k.c.name]).toContain(l.from);
    }
    expect(answered).toBeGreaterThan(3);
  });
});

describe('what is true of them now', () => {
  const ids = (g: Game, a: AgentState) => (g.sim.chatter as unknown as { facts(a: AgentState): { id: string; slots?: Record<string, string | number>; with?: AgentState }[] }).facts(a);

  it('a beginner by an old hand asks them; two beginners do not; an aim is spoken of by its name', () => {
    const k = trio();
    const { g, b, c } = k;
    // (one in four looks for an aim: game/aims.ts)
    const a = g.s.agents.find((o) => o !== b && o !== c && agentGood(Object.assign(o, { beliefs: { ...o.beliefs, log_pine: 1, resin_pine: 50, log_pitch: 1 }, xp: { ...o.xp, logging: xpForLevel(12) } }), 'log_pine') === 'resin_pine')!;
    Object.assign(a, { online: true, hp: 50, x: b.x, y: b.y, lastChat: -1e6 });
    (g.sim as unknown as { online(): AgentState[] }).online = () => [a, b, c];
    const node = g.world.nodes.find((n) => n.def.id === 'tree_pine')!;
    a.task = { kind: 'gather', until: g.now + 500 };
    Object.assign(g.sim.rt.get(a.id)!, { node, target: null, gatherFor: undefined });
    for (const o of [a, b, c]) o.xp.logging = xpForLevel(12);
    expect(ids(g, a).some((f) => f.id.startsWith('learn.'))).toBe(false);
    c.xp.logging = xpForLevel(30);
    expect(ids(g, a).find((f) => f.id === 'learn.logging')).toMatchObject({ with: c, slots: { who: c.name } });
    Object.assign(a.beliefs, { log_pine: 1, resin_pine: 50, log_pitch: 1 });
    expect(ids(g, a).find((f) => f.id === 'aim.resin_pine')?.slots?.mat).toBe('Pine Resin');
    Object.assign(a.beliefs, { log_pine: 50, resin_pine: 1, log_pitch: 1 });
    expect(ids(g, a).some((f) => f.id.startsWith('aim.'))).toBe(false);
  });

  it('a red rag by the rag, and what hunts past it', () => {
    const { g, a } = trio();
    const rags = g.world.decor.filter((d) => d.kind === 'rag');
    expect(rags.length).toBeGreaterThan(0);
    const told = rags.map((d) => ragBy(g.world, d.x + 0.5, d.y + 0.5, 1)!);
    const i = told.findIndex((r) => r.what);
    expect(i).toBeGreaterThanOrEqual(0);
    Object.assign(a, { x: rags[i].x + 2, y: rags[i].y });
    expect(ids(g, a).find((f) => f.id === 'rag.near')?.slots).toEqual({ what: told[i].what });
    expect(told[i].line).toContain(told[i].what);
    Object.assign(a, { x: 10, y: 10 });
    expect(ids(g, a).some((f) => f.id === 'rag.near')).toBe(false);
  });

  it('names the wares of the kiln as people do', () => {
    for (const w of WARES) expect(wareSaid(w.id).wares).toMatch(/^[a-z ]+s$/);
  });
});

describe('the realm: homes', () => {
  it('a home is its owner\'s to speak of, and a neighbour\'s to tease them with', { timeout: 240_000 }, () => {
    const cfg = harnessRealm();
    const g = new Game(harnessState('T', 7), 7, cfg, buildHarnessWorld(cfg));
    startFolk(g, 60);
    const [a, b] = g.sim.online();
    const facts = (o: AgentState) => g.sim.chatter.source!.facts(o);
    Object.assign(b, { x: a.x, y: a.y });
    for (const o of g.sim.online()) o.home = undefined;
    a.home = { v: 4000, next: 0 };
    expect(homeSaid(a)).toBe('');
    expect(facts(a).some((f) => f.id.startsWith('house.'))).toBe(false);
    a.home.v = 6000;
    expect(facts(a).find((f) => f.id === 'house.mine')?.slots).toEqual({ home: 'a room' });
    a.home.v = 30000;
    expect(facts(b).find((f) => f.id === 'house.tease')).toMatchObject({ slots: { home: 'a cottage', who: a.name }, with: a });
    expect(facts(a).some((f) => f.id === 'house.tease')).toBe(false);

    // work on it, and a new name for it: also from a step the sim takes in silence, never while the realm catches up
    const sim = g.sim as unknown as { quiet: boolean; away: boolean; homeDone(a: AgentState, w: { paid: number; name?: string }): void };
    const rows = () => (g.sim.chatter as unknown as { lately: { id: string; slots: object }[] }).lately.filter((x) => x.id.startsWith('house.')).map((x) => [x.id, x.slots]);
    const start = rows().length;
    sim.quiet = sim.away = true;
    sim.homeDone(a, { paid: 300 });
    expect(rows()).toHaveLength(start);
    sim.away = false;
    g.s.time += 1000;
    sim.homeDone(a, { paid: 300 });
    sim.homeDone(b, { paid: 900, name: 'a room of their own' });
    sim.quiet = false;
    expect(rows().slice(start)).toEqual([['house.work', { gold: 300 }], ['house.up', { home: 'a room' }]]);
  });
});
