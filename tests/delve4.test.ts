import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { MAT } from '../src/data/items';
import { xpForLevel } from '../src/data/skills';
import type { AgentState } from '../src/game/state';
import {
  BAND,
  agentCheckpoint,
  agentDelve,
  agentSigilWants,
  agentStartDepth,
  delveCoarse,
  floorSurvival,
  pickDelveCompanions,
  sigilCarveRecipe,
  sigilCarverNeeds,
  simulateDelve,
} from '../src/game/dungeon';

const SEED = 4401;

function setup() {
  const g = new Game(newGame('T', SEED), SEED);
  for (const a of g.s.agents) {
    a.online = false;
    a.bonds = {};
  }
  const [lead, friend, other, rival] = g.s.agents;
  for (const a of [lead, friend, other, rival]) {
    a.online = true;
    a.hp = 100;
    a.xp.combat = xpForLevel(40);
    a.task = { kind: 'idle', until: g.now + 999 };
  }
  return { g, lead, friend, other, rival };
}

describe('checkpoints for adventurers', () => {
  it('a depth record unlocks the band checkpoint, and they only start there when the first floor is safe', () => {
    const a = { deepest: 12 } as AgentState;
    expect(agentCheckpoint(a)).toBe(10);
    expect(agentCheckpoint({ deepest: 4 } as AgentState)).toBe(0);
    expect(agentCheckpoint({ deepest: NaN } as AgentState)).toBe(0);
    expect(agentStartDepth(10, 40)).toBe(10);
    expect(floorSurvival(40, agentStartDepth(10, 40))).toBeGreaterThanOrEqual(0.8);
    // too weak for depth 10, still fine at depth 5
    expect(agentStartDepth(10, 17)).toBe(5);
    expect(agentStartDepth(10, 8)).toBe(1);
    expect(agentStartDepth(0, 80)).toBe(1);
  });

  it('a run from a checkpoint never reports a shallower depth', () => {
    const r = new RNG(3);
    for (let i = 0; i < 200; i++) expect(simulateDelve(r, 40, 0, 10).depth).toBeGreaterThanOrEqual(10);
  });

  it('a veteran resumes from their checkpoint, and says so', () => {
    const { g, lead } = setup();
    lead.deepest = 13;
    lead.bag = {};
    const res = agentDelve(g, lead, new RNG(7));
    expect(res.start).toBe(10);
    expect(res.depth).toBeGreaterThanOrEqual(10);
    const line = g.chat[g.chat.length - 1];
    expect(line.from).toBe(lead.name);
    expect(line.text).toMatch(/depth 10/);
  });
});

describe('delve parties', () => {
  it('friends and guildmates are asked first; rivals never', () => {
    const { g, lead, friend, rival } = setup();
    lead.bonds = { [friend.id]: 60, [rival.id]: -60 };
    for (let s = 0; s < 30; s++) {
      const comp = pickDelveCompanions(g, lead, new RNG(s));
      expect(comp.length).toBeGreaterThan(0);
      expect(comp.length).toBeLessThanOrEqual(2);
      expect(comp[0]).toBe(friend);
      expect(comp).not.toContain(rival);
      expect(comp).not.toContain(lead);
    }
    // nobody online: they go alone
    for (const a of g.s.agents) if (a !== lead) a.online = false;
    expect(pickDelveCompanions(g, lead, new RNG(1))).toEqual([]);
  });

  it('share the risk and split the haul', () => {
    let wipes = 0;
    let runs = 0;
    for (let s = 0; s < 15; s++) {
      const { g, lead, friend, other } = setup();
      const party = [lead, friend, other];
      for (const m of party) {
        m.bag = {};
        m.deepest = 0;
        m.deaths = 0;
        m.gold = 1000;
      }
      friend.bag.sigil_gilt = 1;
      const in0 = g.s.ledger.goldIn.delve ?? 0;
      const res = agentDelve(g, lead, new RNG(s), [friend, other]);
      runs++;
      expect(res.party).toEqual(party.map((m) => m.id));
      // the companion's sigil was broken for everyone
      expect(res.sigil).toBe('sigil_gilt');
      expect(friend.bag.sigil_gilt ?? 0).toBe(0);
      // one fate for all
      for (const m of party) {
        expect(m.deepest).toBe(res.depth);
        expect(m.deaths).toBe(res.died ? 1 : 0);
      }
      if (res.died) wipes++;
      // the split adds up to the haul
      expect(party.reduce((t, m) => t + (m.bag.warden_shard ?? 0), 0)).toBe(res.shards);
      expect(party.reduce((t, m) => t + m.gold - 1000, 0)).toBe(res.gold);
      expect((g.s.ledger.goldIn.delve ?? 0) - in0).toBe(res.gold);
      const gains = party.map((m) => m.gold - 1000);
      expect(Math.max(...gains) - Math.min(...gains)).toBeLessThanOrEqual(2);
      // the leader tells it, naming the companions
      const line = g.chat[g.chat.length - 1];
      expect(line.from).toBe(lead.name);
      expect(line.text).toContain(friend.name);
      expect(line.text).toContain(other.name);
      expect(line.text).toContain('Gilded Sepulchre');
    }
    expect(wipes).toBeLessThan(runs);
  });

  it('a party delves deeper than its members would alone', () => {
    const r1 = new RNG(9);
    const r2 = new RNG(9);
    let solo = 0;
    let party = 0;
    for (let i = 0; i < 400; i++) {
      solo += simulateDelve(r1, 30).depth;
      party += simulateDelve(r2, 30 + 6).depth;
    }
    expect(party).toBeGreaterThan(solo);
  });

  it('offline catch-up runs stay quiet', () => {
    const { g, lead } = setup();
    const chat0 = g.chat.length;
    (g.sim as any).quiet = true;
    const r = new RNG(2);
    for (let i = 0; i < 60; i++) delveCoarse(g, lead, r, 9000);
    (g.sim as any).quiet = false;
    expect(g.chat.length).toBe(chat0);
    expect(lead.deepest ?? 0).toBeGreaterThan(0);
  });
});

describe('sigil carvers', () => {
  function smith() {
    const { g, lead } = setup();
    lead.personality = 'crafter';
    lead.xp.smithing = xpForLevel(60);
    lead.gold = 3000;
    lead.bag = {};
    g.s.market.orders = [];
    return { g, a: lead };
  }

  it('carve a Thornwake Sigil the post lacks and list it', () => {
    const { g, a } = smith();
    a.bag = { warden_shard: 3, bar_cobalt: 1 };
    expect(sigilCarveRecipe(g, a)?.outMat?.id).toBe('sigil_thorn');
    g.sim.tradeAtPost(a);
    expect(g.s.market.orders.some((o) => o.owner === a.id && o.side === 'sell' && o.mat === 'sigil_thorn')).toBe(true);
    expect(a.bag.warden_shard ?? 0).toBe(0);
  });

  it('smelt the missing bar first, and buy splinters and bars when the post is short', () => {
    const { g, a } = smith();
    a.bag = { warden_shard: 3, ore_star: 2 };
    expect(sigilCarveRecipe(g, a)?.outMat?.id).toBe('bar_star');
    const needs = sigilCarverNeeds(g, a);
    expect(needs.warden_shard.qty).toBeGreaterThan(0);
    expect(needs.bar_cobalt.qty).toBeGreaterThan(0);
    expect(needs.bar_star.pay).toBeGreaterThan(0);
    // what they would pay for inputs stays bounded even when sigils sell dear
    a.beliefs.sigil_gilt = MAT.sigil_gilt.baseValue * 10;
    expect(sigilCarverNeeds(g, a).warden_shard.pay).toBeLessThan(MAT.sigil_gilt.baseValue * 1.5);
  });

  it('do not carve into a glut, and only smiths of the right level carve', () => {
    const { g, a } = smith();
    a.bag = { warden_shard: 3, bar_cobalt: 1, bar_star: 1 };
    a.beliefs.sigil_thorn = MAT.sigil_thorn.baseValue * 0.4;
    a.beliefs.sigil_gilt = MAT.sigil_gilt.baseValue * 0.4;
    expect(sigilCarveRecipe(g, a)).toBeNull();
    a.beliefs.sigil_gilt = MAT.sigil_gilt.baseValue;
    a.xp.smithing = xpForLevel(20);
    expect(sigilCarveRecipe(g, a)).toBeNull();
    expect(Object.keys(sigilCarverNeeds(g, a))).toEqual([]);
  });

  it('delvers snap up a rarer sigil when it sells far under its worth', () => {
    const { lead: a } = setup();
    a.gold = 1500;
    a.beliefs.sigil_thorn = MAT.sigil_thorn.baseValue * 0.4;
    expect(agentSigilWants(a, 30)).toContain('sigil_thorn');
    a.beliefs.sigil_thorn = MAT.sigil_thorn.baseValue;
    expect(agentSigilWants(a, 30).filter((x) => x === 'sigil_thorn').length).toBeLessThanOrEqual(1);
    expect(BAND).toBe(5);
  });
});
