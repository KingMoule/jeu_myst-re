// QA 04:31: the solo game after the realm releases (v0.211 to v0.217): a rival who leaves, a damaged Trading Post, sounds.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isSfxKind } from '../src/audio/sfx';
import { CHALLENGE_LEFT, CONTEST_LEFT, CONTEST_OFF } from '../src/data/bonds';
import { QUESTS } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import { beginDelve } from '../src/game/dungeon';
import { Game } from '../src/game/game';
import { GOAL_ORDER } from '../src/game/goals';
import { accept, offer, sanitizeQuests } from '../src/game/quests';
import { migrate, newGame, saveJson } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { awayLines, awayMark } from '../src/ui/awayreport';

const fresh = (seed = 431) => new Game(newGame('Tess', seed), seed);
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const remove = (g: Game, a: AgentState) => (g.sim as unknown as { removeAgent(a: AgentState): void }).removeAgent(a);

function said(g: Game): string[] {
  const lines: string[] = [];
  g.on('chat', (m: { text: string }) => lines.push(m.text));
  return lines;
}

describe('a rival who leaves the realm', () => {
  const staged = (running: boolean) => {
    const g = fresh();
    const a = g.s.agents[0];
    g.s.rivalry = { next: 0, cur: { from: a.id, name: a.name, wager: 10, expires: g.now + 200, ...(running ? { start: g.now, until: g.now + 300, baseP: 0, baseA: a.kills } : {}) } };
    let told = 0;
    g.on('challenge', () => told++);
    return { g, a, lines: said(g), told: () => told, gold: g.p.gold };
  };

  it('in the middle of a contest: it is called off with a line, and no gold moves', () => {
    const { g, a, lines, told, gold } = staged(true);
    remove(g, a);
    expect(g.s.rivalry?.cur).toBeUndefined();
    expect(lines).toContain(CONTEST_LEFT(a.name));
    expect(told()).toBeGreaterThan(0);
    expect(g.p.gold).toBe(gold);
  });

  it('with a challenge still open: a line of its own; somebody else leaving says nothing', () => {
    const { g, a, lines } = staged(false);
    remove(g, g.s.agents[1]);
    expect(g.s.rivalry?.cur?.from).toBe(a.id);
    expect(lines).toEqual([]);
    remove(g, a);
    expect(lines).toEqual([CHALLENGE_LEFT(a.name)]);
  });

  it('while the player is away: told once, as an absence tells it', () => {
    const { g, a, lines } = staged(true);
    a.online = false;
    a.toggleAt = a.quitAt = g.now - 1;
    g.sim.catchUp(120);
    expect(g.s.agents.includes(a)).toBe(false);
    expect(lines.filter((l) => l.includes('contest'))).toEqual([CONTEST_OFF(a.name)]);
  });
});

describe('a damaged Trading Post', () => {
  it('a sound one, played for an hour, is loaded as it was saved', () => {
    const g = fresh();
    g.sim.catchUp(3600);
    const raw = JSON.parse(saveJson(g.s));
    const { history: _h, ...was } = copy(raw.market);
    const { history: _i, ...now } = migrate(raw).market;
    expect(was.orders.length).toBeGreaterThan(50);
    expect(now).toEqual(was);
  });

  it('broken entries go, sound ones stay, and the realm plays on', () => {
    const g = fresh();
    g.sim.catchUp(1800);
    const raw = JSON.parse(saveJson(g.s));
    const m = raw.market;
    const good = copy(m.orders[0]);
    const sold = copy(m.listings[0]);
    const n = m.orders.length;
    m.orders.push(null, 7, { ...good, mat: 'nope' }, { ...good, mat: 'toString' }, { ...good, qty: null }, { ...good, price: -3 }, { ...good, side: 'x' }, { ...good, id: null, created: null });
    m.listings.push(null, { ...sold, item: null }, { ...sold, item: { ...sold.item, base: 'nope' } }, { ...sold, price: null });
    const listed = m.listings.length - 4;
    m.nextId = null;
    m.taxCollected = null;
    m.mailbox = { gold: null, mats: { hide: 3, nope: 4, log_ash: -1 }, items: [null, {}, sold.item] };
    const s = migrate(raw);
    expect(s.market.orders).toHaveLength(n + 1);
    expect(s.market.listings).toHaveLength(listed);
    const ids = [...s.market.orders, ...s.market.listings].map((o) => o.id);
    expect(ids.every(Number.isSafeInteger)).toBe(true);
    expect(s.market.nextId).toBeGreaterThan(Math.max(...ids));
    expect(s.market.mailbox).toEqual({ gold: 0, mats: { hide: 3 }, items: [sold.item] });
    const g2 = new Game(s, 431);
    for (let i = 0; i < 600; i++) g2.update(0.1);
    g2.sim.catchUp(1800);
    expect(Number.isFinite(g2.s.market.taxCollected)).toBe(true);
    expect(g2.s.agents.every((a) => Number.isFinite(a.gold))).toBe(true);
  });

  it.each([null, 5, [], { orders: 'x', listings: {}, history: [], mailbox: [] }])('a market that is %j opens as a new one', (market) => {
    const raw = copy(newGame('Tess', 431)) as any;
    raw.market = market;
    const s = migrate(raw);
    expect(s.market).toMatchObject({ orders: [], listings: [], history: {}, mailbox: { gold: 0, mats: {}, items: [] } });
    const g = new Game(s, 431);
    for (let i = 0; i < 100; i++) g.update(0.1);
  });
});

describe('the solo book and the welcome-back report', () => {
  it('the quests on offer are the same down the Hollow Stair as above it', () => {
    const g = fresh();
    g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
    for (const k of Object.keys(g.p.xp) as (keyof typeof g.p.xp)[]) g.p.xp[k] = xpForLevel(50);
    g.p.quests = sanitizeQuests(g.p);
    const above = offer(g).map((d) => d.id);
    expect(QUESTS.filter((q) => q.sites && above.includes(q.id)).length).toBeGreaterThan(5);
    beginDelve(g, 1);
    expect(offer(g).map((d) => d.id)).toEqual(above);
    const q = QUESTS.find((d) => d.sites && above.includes(d.id))!;
    expect(accept(g, q.id)).toBe(true);
  });

  it('more of a good that already waited in the mailbox is told', () => {
    const g = fresh();
    g.s.market.mailbox.mats.hide = 3;
    const mark = awayMark(g);
    expect(awayLines(g, mark)).toEqual([]);
    g.s.market.mailbox.mats.hide = 23;
    expect(awayLines(g, mark).map((l) => l.text)).toEqual(['New items wait in your Trading Post mailbox.']);
  });
});

describe('sounds', () => {
  it('every sound the game asks for is a sound the engine has', () => {
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));
    const bad: string[] = [];
    let seen = 0;
    for (const f of walk(join(__dirname, '../src')))
      for (const m of readFileSync(f, 'utf8').matchAll(/emit(?:Near|Seen)?\('sfx',([^;\n]*)/g)) {
        // (the kind is the first argument: a literal, or a choice between literals)
        const arg = m[1].split(',')[0].replace(/[^?:]*\?(?!\?)/g, '');
        for (const k of arg.matchAll(/'([A-Za-z]+)'/g)) {
          seen++;
          if (!isSfxKind(k[1])) bad.push(`${f}: ${k[1]}`);
        }
      }
    expect(seen).toBeGreaterThan(40);
    expect(bad).toEqual([]);
  });
});
