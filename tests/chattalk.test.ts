import { beforeAll, describe, expect, it } from 'vitest';
import { CHAT_SLOTS, type ChatKind } from '../src/data/chatbank';
import { BOND_WORDS, BYE_HOUR, FAR_DROP, FAR_LEVEL, GREET_HOUR, MORE, NEWCOMER, REPLY_HI, REPLY_Q, REQUEST_WORDS, TALK, TRADE_WORDS, type TalkBank } from '../src/data/chattalk';
import { TOWN_TALK } from '../src/data/chattown';
import { MATERIALS } from '../src/data/items';
import { REALM2_MONSTERS } from '../src/data/monsters';
import { CLOSED_TALK } from '../src/data/realmclosed';
import { xpForLevel } from '../src/data/skills';
import { TOWNSFOLK } from '../src/data/townsfolk';
import { LINES as TOWNLINES } from '../src/data/townlines';
import { TOWN_PLANS } from '../src/data/towns';
import { ChatPace, HUSH, HUSH_GAP, PACE_KEPT, PACE_MOST } from '../src/game/chatdirector';
import { FRESH, HEARING, Words, fillLine, goodsName, partOfDay, turnsOf } from '../src/game/chatter';
import { awayFrom } from '../src/game/chatfolk';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { startFolk, type Folk } from '../src/game/realm/folk';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { newTown } from '../src/game/townwork';
import { DAY_CYCLE_MS } from '../src/render/daylight';

const banks: [string, TalkBank][] = [['both games', TALK], ['the town', TOWN_TALK]];
const slotsIn = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
const NAMES = ['A', 'B', 'C', 'D'];

/** The rules of a line and of an exchange, as the head of chattalk.ts gives them. */
function line(t: string, slots: readonly string[], where: string, most = 100) {
  expect(t.length, `${where}: ${t}`).toBeLessThanOrEqual(most);
  expect(t.trim(), where).toBe(t);
  expect(CLOSED_TALK.test(t.replace(/\{\w+\}/g, 'x')), `${where}: ${t}`).toBe(false);
  for (const s of slotsIn(t)) expect(slots, `${where}: ${t}`).toContain(s);
}
function exchange(t: string, slots: readonly string[], where: string, people = 4) {
  const turns = turnsOf(t);
  const who = [...new Set(turns.map((q) => q.who))];
  expect(who, `${where}: ${t}`).toEqual(NAMES.slice(0, who.length).map((_, i) => i));
  expect(who.length, `${where}: ${t}`).toBeGreaterThanOrEqual(2);
  expect(who.length, `${where}: ${t}`).toBeLessThanOrEqual(people);
  expect(turns.length, `${where}: ${t}`).toBeLessThanOrEqual(5);
  turns.forEach((q, i) => {
    if (i) expect(q.who, `${where}: twice in a row: ${t}`).not.toBe(turns[i - 1].who);
    if (q.want) for (const p of q.want) expect(p, `${where}: ${t}`).toBeTruthy();
    line(q.text, [...slots, ...NAMES.slice(0, who.length)], where);
  });
}

describe('chat bank 2: the lines', () => {
  it('keep their slots, their length and their people, and never speak of what the realm keeps closed', () => {
    for (const [name, bank] of banks)
      for (const [id, talk] of Object.entries(bank)) {
        const slots = talk.slots?.split(' ') ?? [];
        for (const t of [...talk.one, ...Object.values(talk.by ?? {}).flat()]) line(t, slots, `${name} ${id}`);
        for (const t of talk.many ?? []) exchange(t, slots, `${name} ${id}`);
        expect(talk.one.length, id).toBeGreaterThan(0);
      }
    for (const [k, l] of Object.entries(TRADE_WORDS)) for (const t of l) exchange(t, ['mat', 'qty', 'price'], `trade ${k}`, 2);
    for (const t of REQUEST_WORDS) exchange(t, ['mat', 'qty', 'price'], 'request', 2);
    for (const t of BOND_WORDS) exchange(t, [], 'bond', 2);
    for (const l of [...Object.values(GREET_HOUR), ...Object.values(BYE_HOUR)]) for (const t of l) line(t, [], 'hour');
    for (const n of NEWCOMER) line(n.ask, [], 'newcomer'), n.say.forEach((t) => (line(t, ['p'], 'newcomer'), expect(t).toContain('{p}')));
    for (const t of REPLY_HI) line(t, ['p'], 'hi');
    for (const t of REPLY_Q) line(t, [], 'question');
    for (const t of FAR_DROP) line(t, ['rarity'], 'far');
    for (const t of FAR_LEVEL) line(t, ['skill', 'lvl'], 'far');
    for (const [k, l] of Object.entries(MORE)) for (const t of l) line(t, CHAT_SLOTS[k as ChatKind], k);
  });

  it('are each written once, and none is a resident\'s', () => {
    const all: string[] = [];
    for (const [, bank] of banks) for (const t of Object.values(bank)) all.push(...t.one, ...Object.values(t.by ?? {}).flat(), ...(t.many ?? []));
    for (const l of new Set(Object.values(TRADE_WORDS))) all.push(...l);
    all.push(...REQUEST_WORDS, ...BOND_WORDS, ...Object.values(MORE).flat());
    const twice = all.filter((t, i) => all.indexOf(t) !== i);
    expect(twice).toEqual([]);
    const theirs = JSON.stringify(TOWNLINES).toLowerCase();
    for (const t of all) for (const q of t.split('|')) if (q.length > 40) expect(theirs.includes(q.replace(/^[A-D](:\w+)? /, '').toLowerCase()), q).toBe(false);
  });

  it('name only what is there: causes for every resident, every kind of the open lands and the streets of the plan', () => {
    for (const seat of Object.keys(TOWNSFOLK)) expect(TOWN_TALK[`near.${seat}`], seat).toBeDefined();
    for (const m of REALM2_MONSTERS) if (!m.regional && 'ABCE'.includes(m.region!)) expect(TOWN_TALK[`kind.${m.id}`], m.id).toBeDefined();
    for (const id of ['gate', 'awnings', 'lamps']) for (const s of [0, 1, 2]) expect(TOWN_TALK[`mark.${id}${s}`], `${id}${s}`).toBeDefined();
    const names = new Set(TOWN_PLANS.brindlehollow.streets.map((s) => s.name));
    for (const s of ['Axle Street', 'the Long Wait', 'Nosebag Lane', 'Wagon Row', 'Tailboard Lane', 'South Street', "Sawyers' Way", 'Quiet Street', 'Linen Lane', 'Highside', 'Slack footpath']) expect(names, s).toContain(s);
  });

  it('never touch what the town keeps to itself', () => {
    const text = JSON.stringify(TOWN_TALK).toLowerCase();
    for (const w of ['stair gate', 'stair street', 'green lamp', "nobody's garden", 'nameless', 'cracked bell', 'row fire', 'fenn', 'carved', 'dark stone', 'twenty-third']) expect(text.includes(w), w).toBe(false);
  });
});

describe('chatter: the words', () => {
  it('fills "a" before a vowel, one of a good, and a heap', () => {
    expect(fillLine('a {item} from a {mob}', { item: 'Oak Staff', mob: 'Wolf' })).toBe('an Oak Staff from a Wolf');
    expect(goodsName('bar_iron', 6)).toBe('6 Iron Bars');
    expect(goodsName('ore_iron', 6)).toBe('6 Iron Ore');
    expect(goodsName('pot_sage', 1)).toBe('Clearsight Philter');
    expect(fillLine('{qty} {mat} for the pot', { qty: 6, mat: 'Iron Bar', goods: '6 Iron Bars' })).toBe('6 Iron Bars for the pot');
    // (moss is counted like ore: "3 Tending Moss")
    for (const m of MATERIALS) expect(goodsName(m.id, 3)).not.toMatch(/(?<!mo)ss$/i);
  });
  it('gives nothing back within the hour while something else is left', () => {
    let now = 0;
    const w = new Words(() => now, { pick: (a) => a[0], range: (a) => a, chance: () => true });
    expect([w.pick(['a', 'b']), w.pick(['a', 'b']), w.pick(['a', 'b'], true)]).toEqual(['a', 'b', null]);
    now = 10;
    expect(w.pick(['b', 'a'])).toBe('b');
    now = FRESH;
    expect(w.pick(['a', 'b'], true)).toBe('a');
    expect(w.pick(['a', 'b'], true)).toBe(null);
  });
  it('knows the hour, and how far a street is', () => {
    expect([0.95, 0.3, 0.6, 0.8].map((t) => partOfDay(1e6 * DAY_CYCLE_MS + t * DAY_CYCLE_MS))).toEqual(['dawn', 'day', 'dusk', 'night']);
    expect(awayFrom([[0, 0], [10, 0]], 5, 3)).toBe(3);
    expect(awayFrom([[0, 0], [10, 0]], 13, 4)).toBe(5);
  });
});

describe('chatter: what is claimed', () => {
  it('counts no time nothing counts, and says midday at midday only', () => {
    expect(JSON.stringify([TALK, TOWN_TALK, MORE])).not.toMatch(/(bent|picked|gathered)[^"|]* all (day|morning)/);
    const say = (id: string) => [...TALK[id].one, ...Object.values(TALK[id].by ?? {}).flat()].filter((t) => /midday|middle of the day/.test(t)).length;
    expect([say('hour.day'), say('hour.midday')]).toEqual([0, 2]);
    const g = new Game(newGame('T', 7), 7);
    const c = g.sim.chatter as unknown as { facts(a: unknown): { id: string }[] };
    for (const [t, is] of [[0.12, false], [0.2, false], [0.24, true], [0.3, true], [0.36, true], [0.4, false], [0.57, false]] as const) {
      g.wallClock = () => 1_000_000 * DAY_CYCLE_MS + t * DAY_CYCLE_MS;
      expect(c.facts(g.s.agents[0]).some((f) => f.id === 'hour.midday'), String(t)).toBe(is);
    }
  });
  it('tells what one did not see as heard', () => {
    for (const [id, talk] of Object.entries(TOWN_TALK)) {
      if (!id.startsWith('heard.')) continue;
      for (const t of talk.one) expect(t).toContain('I heard');
      for (const t of talk.many ?? []) expect(turnsOf(t)[0].text).toContain('I heard');
      expect(TOWN_TALK[id.replace('heard', 'news')], id).toBeDefined();
    }
  });
});

describe('chatter: the pace', () => {
  it('lets through so many a minute, the last of them answers alone, and refuses the rest for good', () => {
    const p = new ChatPace();
    const run = (now: number, answer: boolean) => Array.from({ length: 30 }, () => p.allow(now, answer)).filter(Boolean).length;
    expect([run(0, false), run(1, true), run(59, false), run(61, false)]).toEqual([PACE_MOST - PACE_KEPT, PACE_KEPT, 0, PACE_MOST - PACE_KEPT]);
    expect(p.dropped).toBeGreaterThan(0);
  });
  it('begins an exchange only with room for all of it, and then says it to the end', () => {
    const p = new ChatPace();
    const talk = () => ({ after: [1, 4, 7, 10] });
    const [x, y] = [talk(), talk()];
    expect(p.allow(0, false, x)).toBe(true);
    for (let i = 0; i < 6; i++) expect(p.allow(1, false)).toBe(true);
    expect(p.allow(2, false, y)).toBe(false);
    for (let i = 0; i < 2; i++) expect(p.allow(3, false)).toBe(true);
    expect([p.allow(4, false), p.allow(4, false, x), p.allow(7, false, x), p.allow(9, false, x), x]).toEqual([false, true, true, true, { ...talk(), booked: 0 }]);
  });
  it('after a player\'s words: one line in six seconds, answers apart', () => {
    const p = new ChatPace();
    p.hush(100);
    expect([p.allow(100, false), p.allow(100 + HUSH_GAP - 1, false), p.allow(101, true), p.allow(101 + HUSH_GAP, false)]).toEqual([true, false, true, true]);
    expect([p.allow(100 + HUSH, false), p.allow(100 + HUSH + 1, false)]).toEqual([true, true]);
  });
  it('leaves the solo game as it was', () => {
    const g = new Game(newGame('T', 7), 7);
    let heard = 0;
    g.on('chat', () => heard++);
    for (let i = 0; i < 40; i++) g.say('Someone', 'x');
    expect(heard).toBe(40);
    g.sim.onPlayerChat('hello');
    expect(g.sim.pace.hushed(g.now)).toBe(false);
  });
});

const DT = 1 / 10;
function hear(g: Game, seconds: number, each?: () => void): { from: string; text: string; t: number }[] {
  const out: { from: string; text: string; t: number }[] = [];
  g.on('chat', (m: { from: string; text: string; out?: boolean }) => m.from && !m.out && out.push({ from: m.from, text: m.text, t: g.now }));
  for (let i = 0; i < seconds / DT; i++) {
    g.update(DT);
    g.p.hp = g.stats.maxHp;
    each?.();
  }
  return out;
}

describe('chatter: the solo game', () => {
  it('moves nothing of the sim: the same people do the same with it and without it', { timeout: 120_000 }, () => {
    const run = (on: boolean) => {
      const g = new Game(newGame('T', 7), 7);
      g.wallClock = () => 1_797_000_000_000 + g.now * 1000;
      g.r = new RNG(7); // (the game's own dice go by the hour otherwise, and fall otherwise in each run)
      if (!on) g.sim.chatter.tick = () => {};
      const lines = hear(g, 240).length;
      return { lines, r: g.sim.r.state, who: g.s.agents.map((a) => [a.id, a.x, a.y, a.gold, a.lastChat, a.kills, a.online]) };
    };
    const [a, b] = [run(true), run(false)];
    expect(a.lines).toBeGreaterThan(b.lines);
    expect(a.r).toBe(b.r);
    expect(a.who).toEqual(b.who);
  });
  it('says nothing while the realm catches up', () => {
    const g = new Game(newGame('T'));
    g.sim.chatter.tick();
    const n = g.sim.chatter.opened;
    g.sim.catchUp(1800);
    expect(g.sim.chatter.opened).toBe(n);
    expect(g.sim.chatter.source).toBe(null);
  });
});

describe('chatter: the realm', () => {
  let g: Game;
  let f: Folk;
  let lines: { from: string; text: string; t: number }[];
  beforeAll(() => {
    const cfg = harnessRealm();
    g = new Game(harnessState('T', 7), 7, cfg, buildHarnessWorld(cfg));
    g.wallClock = () => 1_797_000_000_000 + g.now * 1000;
    f = startFolk(g, 200);
    lines = hear(g, 900);
  }, 240_000);

  it('talks of the town, and hardly says a thing twice in a quarter of an hour', () => {
    expect(g.sim.chatter.source?.town).toBe(true);
    expect(g.sim.chatter.opened).toBeGreaterThan(30);
    const town = /Hearth|Cartmarket|Well Square|Wagon Row|Axle|Long Wait|Bridge Gate|\bpot\b|awning|lamps|\bpost\b|Ressa|Hilde|Sabeth|Dorcas|Linus|Wilf|Kit\b|Levels|Vale|Shore|Briarholt/;
    expect(lines.filter((l) => town.test(l.text)).length).toBeGreaterThan(20);
    const seen = new Set(lines.map((l) => l.text));
    expect(seen.size / lines.length).toBeGreaterThan(0.93);
    for (const l of lines) {
      expect(CLOSED_TALK.test(l.text), l.text).toBe(false);
      expect(l.text, l.text).not.toMatch(/\{\w*\}|undefined|NaN|\ba [aeiou]\w+ (Staff|Bow)/);
    }
  });
  it('never says more than the pace in any minute, and hushes after a player or the game speaks to one', () => {
    for (const l of lines) expect(lines.filter((o) => o.t >= l.t && o.t < l.t + 60).length).toBeLessThanOrEqual(PACE_MOST);
    for (const speak of [() => g.sim.onPlayerChat('nice weather'), () => g.system('Your order filled.')]) {
      g.s.time += 100;
      expect(g.sim.pace.hushed(g.now)).toBe(false);
      speak();
      expect(g.sim.pace.hushed(g.now)).toBe(true);
      const name = g.sim.online()[0].name;
      const got: string[] = [];
      g.on('chat', (m: { from: string; text: string }) => m.from === name && got.push(m.text));
      g.say(name, 'one');
      g.say(name, 'one'); // (told to a second player of theirs: the same line)
      g.say(name, 'two');
      g.say(name, 'psst', 'whisper');
      expect(got).toEqual(['one', 'one', 'psst']);
    }
  });
  it('drops the rest of an exchange once its speaker is gone, or has walked off from a talk held on the spot', () => {
    const sim = g.sim as unknown as { replyQueue: unknown[]; sayQueued(): void; queueLine(f: string, t: string, d: number, k: 'world', to: undefined, turn: object): void };
    const [a, b] = g.sim.online();
    const said: string[] = [];
    g.on('chat', (m: { text: string }) => m.text.startsWith('turn ') && said.push(m.text));
    const run = (turn: { at?: { x: number; y: number } }, away: number) => {
      g.s.time += 100;
      sim.replyQueue.length = 0;
      said.length = 0;
      sim.queueLine(a.name, 'turn 1', 0, 'world', undefined, turn);
      sim.queueLine(b.name, 'turn 2', 1, 'world', undefined, turn);
      sim.queueLine(a.name, 'turn 3', 2, 'world', undefined, turn);
      sim.sayQueued();
      const x = b.x;
      b.x += away;
      g.s.time += 1.5;
      sim.sayQueued();
      b.x = x;
      g.s.time += 1;
      sim.sayQueued();
      return said.length;
    };
    b.online = a.online = true;
    a.hp = b.hp = 10;
    const here = () => ({ at: { x: b.x, y: b.y } });
    Object.assign(a, { x: b.x, y: b.y });
    expect(run(here(), HEARING)).toBe(3);
    expect(run(here(), HEARING + 1)).toBe(1);
    expect(run({}, HEARING + 1)).toBe(3);
  });
  it('gives news as seen to who stood near, as heard to the others', () => {
    const s = g.sim.chatter.source!;
    const [a, near, far] = g.sim.online();
    for (const o of [a, near, far]) o.hp = 10;
    Object.assign(near, { x: a.x + 20, y: a.y });
    Object.assign(far, { x: a.x + 21, y: a.y });
    g.s.time += 1000;
    expect(f.tell('craft', 'forge', 'Iron Boots', [a.name])).toBe(true);
    const ids = (o: typeof a) => s.facts(o).map((x) => x.id).filter((id) => /^(news|heard)\./.test(id));
    near.x = far.x + 100;
    expect(ids(near)).toEqual(['news.forge']);
    expect(ids(far)).toEqual(['heard.forge']);
  });
  it('names the good they are really after at the trees, and the plain one on an errand', () => {
    const s = g.sim.chatter.source!;
    const tree = g.world.nodes.find((n) => n.def.yields === 'log_pine' && g.world.placeName!(n.x, n.y))!;
    const named = (o: AgentState) => s.facts(o).find((x) => x.id === 'doing.logging')?.slots?.mat;
    const said = new Set<unknown>();
    for (const o of g.sim.online()) {
      const body = f.body(o);
      if (!body) continue;
      const was = { x: o.x, y: o.y, xp: o.xp.logging, pine: o.beliefs.log_pine, resin: o.beliefs.resin_pine };
      const did = { act: body.act, phase: body.phase, yields: body.yields };
      const rt = g.sim.rt.get(o.id)!;
      const errand = rt.gatherFor;
      Object.assign(o, { x: tree.x, y: tree.y });
      o.xp.logging = xpForLevel(6);
      Object.assign(o.beliefs, { log_pine: 1, resin_pine: 20 });
      Object.assign(body, { act: 'gather', phase: 'work', yields: 'log_pine' });
      rt.gatherFor = undefined;
      said.add(named(o));
      rt.gatherFor = tree.def;
      expect(named(o)).toBe('Pine Log');
      rt.gatherFor = errand;
      Object.assign(body, did);
      Object.assign(o, { x: was.x, y: was.y });
      o.xp.logging = was.xp;
      Object.assign(o.beliefs, { log_pine: was.pine, resin_pine: was.resin });
    }
    expect([...said].sort()).toEqual(['Pine Log', 'Pine Resin']);
  });
  it('says what is true of the one who speaks', () => {
    const s = g.sim.chatter.source!;
    const a = g.sim.online()[0];
    const body = f.body(a)!;
    const ids = () => s.facts(a).map((x) => x.id);
    g.s.town = newTown();
    expect(ids()).toContain('pot.empty');
    expect(ids()).toContain('mark.gate0');
    g.s.town.pot = { pts: 24 * 5, by: ['Bram'] };
    g.s.town.marks.gate.pts = 48;
    expect(s.facts(a).find((x) => x.id === 'pot.some')?.slots).toEqual({ n: 5 });
    expect(s.facts(a).find((x) => x.id === 'pot.by')?.not).toEqual(['Bram']);
    expect(ids()).toContain('mark.gate2');
    expect(ids()).not.toContain('pot.empty');
    // at a counter, and with no place at it
    Object.assign(body, { act: 'craft', phase: 'work', at: 'forge', apart: undefined });
    expect(ids()).toContain('at.forge');
    Object.assign(body, { at: undefined, apart: true });
    expect(ids()).toContain('full.craft');
    expect(ids().some((x) => x.startsWith('at.'))).toBe(false);
    // the news is told by others, twice at most
    f.tell('beast', 'hackthorn', 'Hackthorn', [a.name]);
    const row = s.facts(a).find((x) => x.id === 'news.beast')!;
    expect(row.not).toContain(a.name);
    expect(row.slots).toEqual({ who: a.name, beast: 'Hackthorn' });
    row.told!();
    s.facts(a).find((x) => x.id === 'news.beast')!.told!();
    expect(ids()).not.toContain('news.beast');
  });
});
