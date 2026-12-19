import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import { enterDelve, leaveDelve } from '../src/game/dungeon';
import { saveJson, migrate } from '../src/game/save';

const SEED = 2218;
function setup() {
  const g = new Game(newGame('Tester', SEED), SEED);
  for (const a of g.s.agents) a.online = false;
  for (const s of g.world.spawners) {
    let done = false;
    for (let d = 5; d < 12 && !done; d++) {
      const x = Math.floor(s.x + d), y = Math.floor(s.y);
      if (g.world.walkable(x, y) && !g.world.safeAt(x, y)) { g.p.x = x + 0.5; g.p.y = y + 0.5; done = true; }
    }
    if (done) break;
  }
  g.p.xp.combat = xpForLevel(12); g.recalc(); g.p.hp = g.stats.maxHp;
  const as = [];
  for (const a of g.s.agents) {
    if (as.length >= 3) break;
    if (a.personality !== 'grinder' && a.personality !== 'hunter') continue;
    a.online = true; a.toggleAt = g.now + 9e6; a.quitAt = g.now + 9e6; a.bonds = {};
    a.x = g.p.x + 1; a.y = g.p.y + 1; a.task = { kind: 'fight', until: g.now + 9999 };
    a.xp.combat = xpForLevel(12); (g.sim as any).restat(a); a.hp = g.sim.stats(a).maxHp;
    as.push(a);
  }
  for (const a of as) expect(g.sim.parties.inviteAgent(a.id).ok).toBe(true);
  return { g, P: g.sim.parties, as };
}
describe('N3 QA edges', () => {
  it('walk-back mate, then Stair entered, left, save/load, leave, kick', () => {
    const { g, P, as } = setup();
    (g.sim as any).agentDie(as[0], 'x');
    expect(P.isWalkingBack(as[0].id)).toBe(true);
    const run = enterDelve(g, 1);
    expect(run.allies!.some((al) => al.id === as[0].id)).toBe(false);
    for (let i = 0; i < 100; i++) g.update(0.1);
    leaveDelve(g, 'stairs');
    for (let i = 0; i < 50; i++) g.update(0.1);
    expect(P.partyOf(as[0].id)).toBeTruthy();
    // kick while walking back
    expect(P.kick(as[0].id).ok).toBe(true);
    expect(P.isWalkingBack(as[0].id)).toBe(false);
    // player dies
    (g.sim as any).agentDie(as[1], 'x');
    g.emit('death');
    for (let i = 0; i < 50; i++) g.update(0.1);
    // save/load
    const g2 = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
    g2.update(0.1);
    // leave mid walk-back
    expect(P.leave().ok).toBe(true);
    expect(P.isWalkingBack(as[1].id)).toBe(false);
    for (let i = 0; i < 50; i++) g.update(0.1);
  });
  it('member logs off while walking back via sim, no stale state', () => {
    const { g, P, as } = setup();
    (g.sim as any).agentDie(as[0], 'x');
    as[0].toggleAt = g.now; as[0].online = true;
    g.sim.update(0.1);
    for (let i = 0; i < 20; i++) g.update(0.1);
    expect(P.isWalkingBack(as[0].id) && !as[0].online).toBe(false);
  });
});
