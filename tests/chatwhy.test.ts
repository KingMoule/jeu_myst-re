import { describe, expect, it } from 'vitest';
import { MORE, REQUEST_WORDS, TALK, TRADE_WORDS } from '../src/data/chattalk';
import { FOLLOW } from '../src/data/chatlately';
import { TOWN_TALK } from '../src/data/chattown';
import { WHY, WHY_SLOTS, type Why } from '../src/data/chatwhy';
import { ALLY_LINES, HUNTER_LINES } from '../src/data/hunters';
import { MAT } from '../src/data/items';
import { CLOSED_TALK } from '../src/data/realmclosed';
import { RECIPES } from '../src/data/recipes';
import { SKILLS, xpForLevel } from '../src/data/skills';
import { turnsOf } from '../src/game/chatter';
import { Game } from '../src/game/game';
import { LINES } from '../src/game/parties';
import { newGame } from '../src/game/save';
import type { AgentState, Order } from '../src/game/state';
import { sceneBy } from '../src/game/scenesaid';
import type { GameWorld } from '../src/game/worldlike';
import { oneOf, reasons, saidWait, yesterday } from '../src/game/tradewhy';

const strings = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => (k === 'slots' ? [] : strings(x))) : []);
const slotsIn = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);

describe('why somebody bought: the words', () => {
  const said = (t: string, slots: string[], where: string) => {
    expect(t.length, `${where}: ${t}`).toBeLessThanOrEqual(100);
    expect(t.trim()).toBe(t);
    expect(CLOSED_TALK.test(t.replace(/\{\w+\}/g, 'x')), t).toBe(false);
    for (const s of slotsIn(t)) expect(slots, `${where}: ${t}`).toContain(s);
  };
  it('keep to their slots, their length and the two of the trade', () => {
    for (const [why, talk] of Object.entries(WHY)) {
      const slots = talk.slots!.split(' ');
      for (const s of WHY_SLOTS.split(' ')) expect(slots).toContain(s);
      for (const t of [...talk.one, ...Object.values(talk.by ?? {}).flat()]) said(t, slots, why);
      for (const t of talk.many!) {
        const turns = turnsOf(t);
        expect([...new Set(turns.map((q) => q.who))], t).toEqual([0, 1]);
        expect(turns.length, t).toBeLessThanOrEqual(5);
        turns.forEach((q, i) => (i && expect(q.who, t).not.toBe(turns[i - 1].who), said(q.text, [...slots, 'A', 'B'], why)));
      }
    }
  });
  it('are each written once', () => {
    const all: string[] = [];
    for (const bank of [TALK, TOWN_TALK, WHY]) for (const t of Object.values(bank)) all.push(...t.one, ...Object.values(t.by ?? {}).flat(), ...(t.many ?? []));
    for (const l of new Set(Object.values(TRADE_WORDS))) all.push(...l);
    all.push(...REQUEST_WORDS, ...Object.values(MORE).flat(), ...strings(FOLLOW));
    expect(all.filter((t, i) => all.indexOf(t) !== i)).toEqual([]);
  });
});

describe('why somebody bought: the reasons', () => {
  const NOW = 100_000;
  const market = () => {
    const g = new Game(newGame('T', 7), 7);
    g.s.time = NOW;
    const [buyer, seller, other, dear] = g.s.agents;
    buyer.bonds = {};
    g.s.market.orders = [];
    g.s.market.history = {};
    let n = 0;
    const order = (o: Partial<Order>) => g.s.market.orders.push({ id: `why${n++}`, side: 'sell', owner: seller.id, mat: 'ore_iron', qty: 4, price: 20, created: NOW - 60, ...o } as Order);
    const why = (o: { qty?: number; price?: number; home?: number; seller?: AgentState } = {}) =>
      Object.fromEntries(reasons(g, { id: 'ore_iron', price: 20, qty: 4, buyer, seller, ...o }, g.r, (id) => g.sim.byId(id)).map((r) => [r.why, r.slots])) as Partial<Record<Why, Record<string, unknown>>>;
    return { g, buyer, seller, other, dear, order, why };
  };

  it('fill every slot their words use', () => {
    const { g, buyer, seller, other, dear, order, why } = market();
    expect(g.now).toBe(NOW);
    for (const s of Object.keys(buyer.xp)) buyer.xp[s as keyof typeof buyer.xp] = xpForLevel(40);
    const seen = new Map<string, Record<string, unknown>>();
    const note = (r: ReturnType<typeof why>) => Object.entries(r).forEach(([k, v]) => seen.set(k, v!));
    order({});
    note(why());
    order({ owner: dear.id, price: 26 });
    order({ side: 'buy', owner: other.id, price: 15 });
    for (const a of g.s.agents.slice(5, 9)) order({ owner: a.id, price: 30 });
    g.s.market.history.ore_iron = [{ t: NOW - 36 * 60, p: 12, q: 10 }] as never;
    note(why({ home: 4, qty: 25 }));
    g.s.market.history.ore_iron = [{ t: NOW - 36 * 60, p: 30, q: 10 }] as never;
    buyer.bonds = { [seller.id]: 100 };
    note(why());
    buyer.bonds = { [seller.id]: -100 };
    note(why());
    order({ side: 'buy', owner: buyer.id, price: 20, created: NOW - 1500 });
    note(why());
    for (const [k, talk] of Object.entries(WHY)) {
      expect(seen.has(k), k).toBe(true);
      const has = [...WHY_SLOTS.split(' '), ...Object.keys(seen.get(k)!)];
      for (const s of talk.slots!.split(' ')) expect(has, k).toContain(s);
    }
    expect(seen.get('under')).toEqual({ who: dear.name, ask: 26 });
    expect(seen.get('over')).toEqual({ other: other.name, bid: 15 });
    expect(seen.get('waited')).toEqual({ wait: '25 minutes' });
    expect(seen.get('down')).toEqual({ was: 30 });
    expect(seen.get('up')).toEqual({ was: 12 });
  });

  it('are only given when they are so', () => {
    const { g, seller, order, why } = market();
    // nothing of it on the shelf that was sold to a bid: not "the last"
    expect(why().last).toBeUndefined();
    order({ qty: 9 });
    const r = why();
    for (const k of ['last', 'under', 'over', 'plenty', 'waited', 'up', 'down', 'heap', 'home', 'friend', 'rival'] as Why[]) expect(r[k], k).toBeUndefined();
    // yesterday is yesterday: what was paid this minute does not count, nor what was paid two days ago
    g.s.market.history.ore_iron = [{ t: NOW - 36 * 60 * 2, p: 5, q: 10 }, { t: NOW - 60, p: 60, q: 10 }] as never;
    expect(yesterday(g.s.market, 'ore_iron', NOW)).toBe(0);
    expect(seller.name).toBeTruthy();
  });

  it('name nothing a player has yet to be told of', () => {
    const { g, buyer } = market();
    for (const s of Object.keys(buyer.xp)) buyer.xp[s as keyof typeof buyer.xp] = xpForLevel(99);
    const kept = new Set(RECIPES.filter((r) => r.patron || r.quest).map((r) => r.outMat && MAT[r.outMat.id].name).filter(Boolean));
    for (const r of RECIPES) if (!r.patron && !r.quest && r.outMat) kept.delete(MAT[r.outMat.id].name);
    for (const m of Object.keys(MAT))
      for (const w of reasons(g, { id: m, price: 9, qty: 1, buyer }, g.r, () => null)) if (w.why === 'use') for (const k of kept) expect(oneOf(k as string)).not.toBe(w.slots.make);
  });

  it('say a wait as one says it', () => {
    expect([600, 1500, 3500, 7300].map(saidWait)).toEqual(['10 minutes', '25 minutes', 'an hour', '2 hours']);
    expect(SKILLS.length).toBeGreaterThan(5);
  });
});

describe('the words of those who walk together', () => {
  it('only use what their event gives, and fit a phone', () => {
    const SLOTS: Record<string, string> = {
      help: 'p mob', saved: 'p', late: 'p mob', rally: 'what zone', follow: 'f',
      'ally.aid': 'w mob', 'ally.thanks': 'h mob', 'ally.clear': 'w mob', 'ally.late': 'w mob', 'ally.escort': 'w zone', 'ally.escortReply': 'h', 'ally.escortDone': 'w',
      'party.formed': 'goal', 'party.elite': 'mob', 'party.down': 'name mob', 'party.split': 'mob gold each n', 'party.disband': '', 'party.logoff': 'name', 'party.invite': 'p',
      'party.recruit': 'name', 'party.rollWin': 'n item', 'party.rollGrace': 'w', 'party.rollGrumble': 'w n', 'party.welcome': 'p', 'party.matWin': 'n q item', 'party.roles': 'w m',
      'party.rolesNoMend': 'w', 'party.lfm': 'role target name', 'party.filled': 'role name', 'party.inviteRole': 'p role', 'party.balancedKill': 'mob', 'party.taunt': 'mob',
      'party.leadGather': 'p', 'party.leadHunt': 'p', 'party.leadRift': 'p', 'party.leadTown': 'p', 'party.walkBack': 'p', 'party.back': 'p', 'party.jumped': 'p', 'party.holdFight': '',
    };
    const all: string[] = [];
    for (const [at, pools] of [['', HUNTER_LINES], ['ally.', ALLY_LINES], ['party.', LINES]] as const)
      for (const [k, lines] of Object.entries(pools as Record<string, string[]>)) {
        expect(SLOTS[at + k], at + k).toBeDefined();
        for (const t of lines) {
          all.push(t);
          expect(t.length, t).toBeLessThanOrEqual(110);
          for (const s of slotsIn(t)) expect(SLOTS[at + k].split(' '), `${at + k}: ${t}`).toContain(s);
        }
      }
    expect(all.filter((t, i) => all.indexOf(t) !== i)).toEqual([]);
  });
});

describe('what stands by the road', () => {
  type Decor = { x: number; y: number; kind: string };
  const land = (decor: Decor[], layoutRev = 1) => ({ decor, layoutRev }) as unknown as GameWorld;
  const bed = [0, 1, 2, 3].map((i) => ({ x: 20.5 + i, y: 20.5, kind: 'reed' }));
  it('is spoken of only by somebody a few steps from it', () => {
    const w = land([{ x: 10.5, y: 10.5, kind: 'rock' }, { x: 40.5, y: 40.5, kind: 'bush' }, ...bed]);
    expect(sceneBy(w, 12, 11)).toBe('boulder');
    expect(sceneBy(w, 15, 10)).toBeNull();
    expect(sceneBy(w, 21, 22)).toBe('reeds');
    expect(sceneBy(w, 40, 40)).toBeNull(); // a bush is neither
    expect(sceneBy(land([{ x: 5.5, y: 5.5, kind: 'reed' }]), 5, 5)).toBeNull(); // one reed is no bed
  });
  it('reads the same on the realm, tile by tile, and follows a changed map', () => {
    const realm = { decor: [], decorAt: (x: number, y: number) => (x === 10 && y === 10 ? 'rock' : '') } as unknown as GameWorld;
    expect(sceneBy(realm, 9, 9)).toBe('boulder');
    expect(sceneBy(realm, 30, 30)).toBeNull();
    const w = { decor: [{ x: 5.5, y: 5.5, kind: 'rock' }], layoutRev: 1 };
    expect(sceneBy(w as unknown as GameWorld, 5, 5)).toBe('boulder');
    w.decor = [];
    w.layoutRev = 2;
    expect(sceneBy(w as unknown as GameWorld, 5, 5)).toBeNull();
  });
});
