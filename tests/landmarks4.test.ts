import { describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { MAT, tonicDef } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import { activityText } from '../src/game/profile';
import { FULL_AGE, MOON_CYCLE, RUIN_DAY, realmDay, searchRuin } from '../src/game/ruins';
import {
  AGENT_DAILY,
  RUIN_REF,
  VIGIL_REF,
  agentSearchRuin,
  agentSearchesToday,
  pickedOverBy,
  relicWant,
  ruinWalkAct,
  ruinWalkCall,
  ruinWalkRuntime,
} from '../src/game/ruinwalks';
import type { AgentState } from '../src/game/state';

const SEED = 2207;
const fullMoonAt = (ph: number, cycle = 50_000) => (cycle * MOON_CYCLE + FULL_AGE) * DAY_CYCLE_MS + ph * DAY_CYCLE_MS;

function game() {
  const g = new Game(newGame('T', SEED), SEED);
  g.s.time = RUIN_DAY * 10 + 100;
  return g;
}

function strong(a: AgentState) {
  a.xp.combat = xpForLevel(70);
  a.personality = 'casual';
  a.online = true;
}

function standAt(g: Game, a: AgentState, x: number, y: number) {
  a.x = x + 0.5;
  a.y = y + 0.5;
  const rt = g.sim.rt.get(a.id);
  if (rt) rt.path = [];
}

/** Calls the hook until the adventurer takes the errand (the hook rolls a small chance). */
function callUntil(g: Game, a: AgentState, ref: string): boolean {
  for (let k = 0; k < 2000; k++) {
    ruinWalkRuntime(g).nextRuinAt = 0;
    if (ruinWalkCall(g, a) && a.task.ref === ref) return true;
  }
  return false;
}

describe('adventurers at the old ruins', () => {
  it('walk out to an unsearched ruin, search it, and the player finds it picked over', () => {
    const g = game();
    ruinWalkRuntime(g).clock = () => fullMoonAt(0.3); // daytime: no vigils
    const a = g.sim.agents[0];
    strong(a);
    expect(callUntil(g, a, RUIN_REF)).toBe(true);
    const i = a.task.tx as number;
    expect(activityText(g, a)).toMatch(/old ruins/);
    const site = g.world.ruins[i];
    standAt(g, a, site.x, site.y);
    const gold = a.gold;
    const deeds = (a.deeds ?? []).length;
    ruinWalkAct(g, a);
    expect(a.task.ref).toBeUndefined();
    expect(a.gold).toBeGreaterThan(gold);
    expect((a.deeds ?? []).length).toBeGreaterThan(deeds);
    expect(g.s.ruins!.d[i]).toBe(realmDay(g.now));
    expect(pickedOverBy(g, i)).toBe(a.name);
    expect(agentSearchesToday(g)).toBe(1);
    // the player comes second: told who was first, nothing found
    g.p.x = site.x + 0.5;
    g.p.y = site.y + 0.5;
    const toast = vi.spyOn(g, 'toast');
    const pg = g.p.gold;
    expect(searchRuin(g, i)).toBe('done');
    expect(g.p.gold).toBe(pg);
    expect(toast.mock.calls.some((c) => String(c[0]).includes(`picked over today by ${a.name}`))).toBe(true);
    // the next realm day it is open again, and the player's search clears the mark
    g.s.time += RUIN_DAY;
    expect(['found', 'relic']).toContain(searchRuin(g, i));
    expect(pickedOverBy(g, i)).toBeUndefined();
  });

  it('share the daily lock: a ruin the player searched is left alone, and adventurers search few a day', () => {
    const g = game();
    ruinWalkRuntime(g).clock = () => fullMoonAt(0.3);
    const site = g.world.ruins[0];
    g.p.x = site.x + 0.5;
    g.p.y = site.y + 0.5;
    expect(['found', 'relic']).toContain(searchRuin(g, 0));
    const a = g.sim.agents[1];
    strong(a);
    const gold = a.gold;
    expect(agentSearchRuin(g, a, 0)).toBe('done');
    expect(a.gold).toBe(gold);
    // ruin 0 is never chosen today; once AGENT_DAILY were searched, nobody sets off
    for (let k = 0; k < 50; k++) {
      if (callUntil(g, a, RUIN_REF)) expect(a.task.tx).not.toBe(0);
      a.task = { kind: 'idle', until: 0 };
    }
    for (let i = 1; i < g.world.ruins.length && agentSearchesToday(g) < AGENT_DAILY; i++) agentSearchRuin(g, a, i);
    expect(agentSearchesToday(g)).toBe(Math.min(AGENT_DAILY, g.world.ruins.length - 1));
    if (agentSearchesToday(g) >= AGENT_DAILY) expect(callUntil(g, a, RUIN_REF)).toBe(false);
  });

  it('the picked-over mark survives a save round trip and bad data is dropped', () => {
    const g = game();
    const a = g.sim.agents[0];
    agentSearchRuin(g, a, 0);
    const raw = JSON.parse(JSON.stringify(g.s));
    raw.ruins.by['7'] = 42;
    const s = migrate(raw);
    expect(s.ruins!.by!['0']).toBe(a.name);
    expect(s.ruins!.by!['7']).toBeUndefined();
  });
});

describe('the moon vigil', () => {
  it('on a full-moon night some walk to a stone ring and keep vigil; at moonset they go', () => {
    const g = game();
    const rt = ruinWalkRuntime(g);
    rt.clock = () => fullMoonAt(0.8);
    const a = g.sim.agents[0];
    strong(a);
    expect(callUntil(g, a, VIGIL_REF)).toBe(true);
    expect(activityText(g, a)).toMatch(/vigil/i);
    const ring = g.world.rings[a.task.tx as number];
    standAt(g, a, ring.x, ring.y);
    ruinWalkAct(g, a);
    expect(rt.vigils).toBe(1);
    expect(activityText(g, a)).toBe('Keeping vigil in the stone ring');
    expect((a.deeds ?? []).some((d) => d.text.includes('Kept vigil'))).toBe(true);
    // once per moon each
    a.task = { kind: 'idle', until: 0 };
    expect(callUntil(g, a, VIGIL_REF)).toBe(false);
    // the moon sets: the vigil ends
    a.task = { kind: 'idle', ref: VIGIL_REF, tx: 0, until: g.now + 500 };
    rt.clock = () => fullMoonAt(0.3);
    ruinWalkAct(g, a);
    expect(a.task.ref).toBeUndefined();
  });

  it('no vigil on other nights', () => {
    const g = game();
    ruinWalkRuntime(g).clock = () => fullMoonAt(0.8) + DAY_CYCLE_MS;
    const a = g.sim.agents[0];
    strong(a);
    expect(callUntil(g, a, VIGIL_REF)).toBe(false);
  });
});

describe('lintel-shard uses', () => {
  it('alchemists steep it into a gravenscript draught (an experience tonic)', () => {
    const r = RECIPE['brew_graven'];
    expect(r.station).toBe('alembic');
    expect(r.inputs.some((i) => i.id === 'ruin_relic')).toBe(true);
    expect(r.outMat!.id).toBe('pot_graven');
    expect(tonicDef('pot_graven')!.buff!.stat).toBe('xpGain');
    expect(MAT.ruin_relic.desc).toMatch(/alchemists/);
  });

  it('adventurers who found one sell it at the post; able crafters bid for one', () => {
    const g = game();
    const a = g.sim.agents[0];
    a.personality = 'gatherer';
    a.bag = { ruin_relic: 1 };
    g.sim.tradeAtPost(a);
    const m = g.s.market;
    const listed = m.orders.some((o) => o.owner === a.id && o.mat === 'ruin_relic' && o.side === 'sell');
    const sold = (m.history.ruin_relic ?? []).length > 0;
    expect(listed || sold).toBe(true);
    const b = g.sim.agents[1];
    b.personality = 'crafter';
    b.gold = 5000;
    b.xp.alchemy = xpForLevel(30);
    expect(relicWant(b, 30, 1)).not.toBeNull();
    b.gold = 10;
    expect(relicWant(b, 30, 1)).toBeNull();
  });
});
