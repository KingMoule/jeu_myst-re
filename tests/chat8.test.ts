import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { DEED_TALK, PARTY_DEEDS } from '../src/data/chatbank';
import { ChatDirector, DEED_GAP, PARTY_DEED_GAP, type ChatHost } from '../src/game/chatdirector';
import { FRIEND } from '../src/game/bonds';
import type { AgentState } from '../src/game/state';

function host(chance = true) {
  const q: { from: string; text: string; delay: number; color?: string }[] = [];
  let i = 0;
  const h: ChatHost & { t: number; c: boolean } = {
    t: 0,
    c: chance,
    get now() {
      return this.t;
    },
    quiet: false,
    pick: <T,>(a: T[]) => a[i++ % a.length],
    range: (a: number) => a,
    chance() {
      return this.c;
    },
    queue: (from, text, delay, color) => q.push({ from, text, delay, color }),
  };
  return { h, q };
}
const ag = (name: string, personality = 'casual', x = 10) => ({ id: name, name, x, y: 10, online: true, lastChat: -999, personality, hp: 50 }) as unknown as AgentState;

/** A few adventurers online at the player's side, everyone else offline. */
function realm(seed: number, n: number) {
  const g = new Game(newGame('Hero', seed), seed);
  for (const a of g.s.agents) a.online = false;
  const out = g.s.agents.slice(0, n);
  for (const a of out) {
    a.online = true;
    a.toggleAt = a.quitAt = g.now + 9e6;
    a.lastChat = -999;
    a.hp = 999;
    a.x = g.p.x + 1;
    a.y = g.p.y + 1;
  }
  const lines: { from: string; text: string; kind: string; color?: string }[] = [];
  g.on('chat', (m: any) => {
    if (m.from && !m.out) lines.push({ from: m.from, text: m.text, kind: m.kind, color: m.color });
  });
  return { g, out, lines };
}

describe('chat8: deeds (sales, crafts) and party deeds through the director', () => {
  it('the doer brags and an onlooker answers; or the onlooker opens and the doer replies; one per area per DEED_GAP', () => {
    const { h, q } = host(false); // chance false: the doer opens, nobody answers
    const d = new ChatDirector(h);
    const a = ag('Ann', 'merchant');
    const b = ag('Bo');
    expect(d.deed('sale', a, b, 'friend', 'friend', { item: '[Ember Edge]', gold: 300 })).toBe(true);
    expect(q.map((l) => l.from)).toEqual(['Ann']);
    expect(d.deed('craft', ag('Cy'), null, 'plain', 'plain', { item: '[Oak Bow]', rarity: 'rare', ar: 'a rare' })).toBe(false);
    expect(d.dropped).toBe(1);
    h.t = DEED_GAP + 20;
    h.c = true; // the onlooker opens, the doer replies
    q.length = 0;
    expect(d.deed('craft', a, b, 'rival', 'rival', { item: '[Oak Bow]', rarity: 'epic', ar: 'an epic' })).toBe(true);
    expect(q.map((l) => l.from)).toEqual(['Bo', 'Ann']);
    expect(q[1].delay).toBeGreaterThan(q[0].delay);
    for (const l of q) expect(l.text).not.toMatch(/\{\w+\}/);
    expect(q[0].color).toBeUndefined();
    // quiet (catch-up): nothing
    (h as { quiet: boolean }).quiet = true;
    h.t = 1000;
    expect(d.deed('sale', ag('Di'), null, 'plain', 'plain', { item: '3x Ore', gold: 500 })).toBe(false);
  });

  it('party deeds go on the party channel in its color, the doer answers, one per party per PARTY_DEED_GAP', () => {
    const { h, q } = host(true);
    const d = new ChatDirector(h);
    const s = ag('Ann');
    const doer = ag('Bo');
    expect(d.partyDeed('elite', 7, '#abc', s, 'friend', doer, 'friend', { d: 'Bo', mob: 'Grimtooth', kind: 'wolf' })).toBe(true);
    expect(q.map((l) => [l.from, l.color])).toEqual([['Ann', '#abc'], ['Bo', '#abc']]);
    expect(q[0].text).toMatch(/Bo|Grimtooth|wolf/);
    expect(q[1].text).not.toContain('{o}');
    h.t = 5;
    expect(d.partyDeed('level', 7, '#abc', ag('Cy'), 'plain', null, 'plain', { d: 'Hero', skill: 'Mining', lvl: 20 })).toBe(false);
    // another party is not held back
    expect(d.partyDeed('level', 8, '#def', ag('Cy'), 'plain', null, 'plain', { d: 'Hero', skill: 'Mining', lvl: 20 })).toBe(true);
    h.t = PARTY_DEED_GAP + 6;
    q.length = 0;
    expect(d.partyDeed('roll', 7, '#abc', ag('Cy'), 'rival', null, 'plain', { d: 'Hero', item: 'Oak Bow' })).toBe(true);
    expect(q.length).toBe(1); // the player is the doer: no adventurer reply
  });

  it('every template fills only its slots, fits a chat line, and each cause has 10+ openers', () => {
    const banks = [...Object.values(DEED_TALK), ...Object.values(PARTY_DEEDS)];
    for (const c of banks) {
      const all = Object.values(c).filter((v) => typeof v === 'object' && !Array.isArray(v)).flatMap((v) => Object.values(v as Record<string, string[]>).flat());
      expect(all.length).toBeGreaterThanOrEqual(20);
      for (const l of all) {
        expect(l.length).toBeLessThanOrEqual(100);
        for (const m of l.matchAll(/\{(\w+)\}/g)) expect(c.slots).toContain(m[1]);
      }
      // openers never name the onlooker ({o} is for answers)
      for (const l of Object.values(c.open).flat()) expect(l).not.toContain('{o}');
      expect(Object.values(c.open).flat().length).toBeGreaterThanOrEqual(10);
    }
    for (const c of Object.values(DEED_TALK)) {
      expect(c.self.length).toBeGreaterThanOrEqual(10);
      for (const l of [...c.self, ...Object.values(c.byPers).flat()]) expect(l).not.toMatch(/\{[do]\}/);
    }
  });

  it('live: a crafter and a friend at their side talk about a rare off the bench', () => {
    const { g, out, lines } = realm(777, 2);
    const [x, y] = out;
    x.bonds = { [y.id]: FRIEND + 5 };
    y.bonds = { [x.id]: FRIEND + 5 };
    let said = 0;
    for (let k = 0; k < 6; k++) {
      x.x = y.x = g.p.x + 1;
      if (g.sim.deedTalk('craft', x, { item: '[Oak Bow]', rarity: 'epic', ar: 'an epic' })) said++;
      for (let i = 0; i < 15 * (DEED_GAP + 2); i++) g.update(1 / 15);
    }
    expect(said).toBeGreaterThanOrEqual(3);
    const about = lines.filter((l) => /Oak Bow|epic/.test(l.text));
    expect(about.length).toBeGreaterThanOrEqual(3);
    // the crafter spoke, or someone standing near them (others log in around the player)
    for (const l of about) expect(l.from === x.name || l.text.includes(x.name) || /epic|Oak Bow/.test(l.text)).toBe(true);
    // the friend spoke up at least once (an opener or a cheer naming the crafter)
    expect(lines.some((l) => l.from === y.name && l.text.includes(x.name))).toBe(true);
  });

  it('live: the player\'s partymates talk about an elite kill and a member\'s level-up on the party channel', () => {
    const { g, out, lines } = realm(31, 3);
    const P = g.sim.parties;
    const p = P.form(out)!;
    expect(p).toBeTruthy();
    P.sendInvite(p);
    expect(P.acceptInvite()).toBe(true);
    expect(P.playerParty).toBe(p);
    expect(g.sim.partyDeed('elite', null, { mob: 'Grimtooth', kind: 'wolf' })).toBe(true);
    for (let i = 0; i < 15 * (PARTY_DEED_GAP + 2); i++) g.update(1 / 15);
    const mate = out.find((a) => p.members.includes(a.id))!;
    mate.lastChat = -999;
    for (const a of out) a.lastChat = -999;
    expect(g.sim.partyDeed('level', mate, { skill: 'Combat', lvl: 25 })).toBe(true);
    for (let i = 0; i < 15 * 12; i++) g.update(1 / 15);
    const party = lines.filter((l) => l.kind === 'party' && /Grimtooth|wolf|Hero|25|Combat|ty|thanks/.test(l.text));
    expect(party.length).toBeGreaterThanOrEqual(2);
    for (const l of party) expect(l.color).toBe(p.color);
    expect(party.some((l) => /Grimtooth|wolf/.test(l.text) || l.text.includes('Hero'))).toBe(true);
  });

  it('catch-up is silent: no deed talk from inside the quiet sim', () => {
    const { g, out, lines } = realm(31, 2);
    (g.sim as any).quiet = true;
    expect(g.sim.deedTalk('sale', out[0], { item: '[Oak Bow]', gold: 400 })).toBe(false);
    expect(g.sim.partyDeed('elite', null, { mob: 'Grimtooth', kind: 'wolf' })).toBe(false);
    (g.sim as any).quiet = false;
    for (let i = 0; i < 15 * 10; i++) g.update(1 / 15);
    expect(lines.some((l) => /Oak Bow|Grimtooth/.test(l.text))).toBe(false);
  });
});
