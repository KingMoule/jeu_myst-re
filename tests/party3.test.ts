import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import { dist } from '../src/core/util';
import type { AgentState } from '../src/game/state';
import { FIELD_TUNE, FOLLOW_DIST } from '../src/game/parties';
import { enterDelve, leaveDelve } from '../src/game/dungeon';

/** Party 2.0 in the field (N3): goal follows the leader, formation, fast travel, the Stair, fight-then-leave, walk back. */
const SEED = 2218;

function realm() {
  const g = new Game(newGame('Tester', SEED), SEED);
  for (const a of g.s.agents) a.online = false;
  out: for (const s of g.world.spawners) {
    for (let d = 5; d < 12; d++) {
      const x = s.x + d;
      if (g.world.walkable(Math.floor(x), Math.floor(s.y)) && !g.world.safeAt(x, s.y)) {
        g.p.x = Math.floor(x) + 0.5;
        g.p.y = Math.floor(s.y) + 0.5;
        break out;
      }
    }
  }
  g.p.xp.combat = xpForLevel(12);
  g.recalc();
  g.p.hp = g.stats.maxHp;
  for (const m of g.monsters) m.target = null;
  return { g, P: g.sim.parties };
}

function fighters(g: Game, n: number, lvl = 12): AgentState[] {
  const out: AgentState[] = [];
  for (const a of g.s.agents) {
    if (out.length >= n) break;
    if (a.personality !== 'grinder' && a.personality !== 'hunter') continue;
    if (a.online || g.sim.parties.partyOf(a.id)) continue;
    a.online = true;
    a.toggleAt = g.now + 9e6;
    a.quitAt = g.now + 9e6;
    a.bonds = {};
    a.x = g.p.x + 1 + out.length * 0.5;
    a.y = g.p.y + 1;
    a.task = { kind: 'fight', until: g.now + 9999 };
    a.xp.combat = xpForLevel(lvl);
    (g.sim as any).restat(a);
    a.hp = g.sim.stats(a).maxHp;
    out.push(a);
  }
  expect(out.length).toBe(n);
  return out;
}

/** A party the player leads with `n` adventurers (invites that are accepted). */
function partyOf(g: Game, n: number) {
  const P = g.sim.parties;
  const as = fighters(g, n);
  for (const a of as) expect(P.inviteAgent(a.id).ok).toBe(true);
  return { as, p: P.playerParty! };
}

/** A walkable tile about `d` tiles from the player, not safe ground. */
function farTile(g: Game, d: number) {
  for (let k = 0; k < 64; k++) {
    const ang = (k / 64) * Math.PI * 2;
    const x = Math.floor(g.p.x + Math.cos(ang) * d);
    const y = Math.floor(g.p.y + Math.sin(ang) * d);
    if (g.world.walkable(x, y) && !g.world.safeAt(x, y)) return { x: x + 0.5, y: y + 0.5 };
  }
  throw new Error('no far tile');
}

describe('Party 2.0 in the field (N3)', () => {
  it('the shared goal follows what the player leading does, and a partymate says so', () => {
    const { g, P } = realm();
    const { p } = partyOf(g, 1);
    P.update(0.1);
    expect(P.view()!.goal).toBe('Following your lead');
    const node = g.world.nodes.find((n) => dist(n.x, n.y, g.p.x, g.p.y) < 40) ?? g.world.nodes[0];
    g.action = { type: 'gather', node, timer: 1 } as any;
    p.lastChat = -999;
    const before = g.chat.length;
    P.update(0.1);
    expect(p.lead).toBe('gather');
    expect(P.view()!.goal).toMatch(/^Gathering in /);
    expect(g.chat.slice(before).some((m) => m.kind === 'party')).toBe(true);
    g.action = null;
    // the Rift near the player: the party takes it on together
    const R = g.s.rift;
    R.active = true;
    R.x = g.p.x + 3;
    R.y = g.p.y;
    R.closesAt = g.now + 300;
    P.update(0.1);
    expect(P.view()!.goal).toBe('Taking on the Rift');
    expect(p.goal).toBe('rift');
    R.active = false;
    P.update(0.1);
    expect(p.goal).toBe('hunt');
    // in town
    const { as: [t] } = { as: fighters(g, 1) };
    (g.sim as any).placeInTown(t, 3);
    g.p.x = t.x;
    g.p.y = t.y;
    expect(g.world.safeAt(g.p.x, g.p.y)).toBe(true);
    expect(P.view()!.goal).toBe('Resting in town');
  });

  it('partymates keep a loose formation: each walks to its own slot near the player', () => {
    const { g, P } = realm();
    const { as } = partyOf(g, 2);
    const slots = as.map((a) => P.slotOf(a, g.p).join(','));
    expect(new Set(slots).size).toBe(2);
    const far = farTile(g, 9);
    for (const a of as) {
      a.x = far.x;
      a.y = far.y;
    }
    g.invuln = 999;
    for (let i = 0; i < 200; i++) {
      for (const m of g.monsters) m.dead = true;
      g.p.hp = g.stats.maxHp;
      g.update(0.1);
    }
    for (const a of as) expect(dist(a.x, a.y, g.p.x, g.p.y)).toBeLessThan(FOLLOW_DIST + 1.5);
    expect(dist(as[0].x, as[0].y, as[1].x, as[1].y)).toBeGreaterThan(0.3);
  });

  it('fast travel: partymates who were with the player come along to where they land', () => {
    const { g, P } = realm();
    const { as } = partyOf(g, 2);
    P.update(0.1);
    const to = farTile(g, FIELD_TUNE.jump + 8);
    g.p.x = to.x;
    g.p.y = to.y;
    P.update(0.1);
    for (const a of as) expect(dist(a.x, a.y, g.p.x, g.p.y)).toBeLessThan(4);
    // a death is not a trip: the respawn does not drag anyone along
    const from = { x: as[0].x, y: as[0].y };
    g.p.hp = 0;
    g.emit('death');
    const back = farTile(g, FIELD_TUNE.jump + 8);
    g.p.x = back.x;
    g.p.y = back.y;
    P.update(0.1);
    expect(as[0].x).toBe(from.x);
  });

  it('partymates close by come down the Hollow Stair as companions and are still partymates when back up', () => {
    const { g, P } = realm();
    const { as } = partyOf(g, 2);
    // stand at the entrance (where the player goes down)
    const run = enterDelve(g, 1);
    expect(run.allies!.map((al) => al.id).sort()).toEqual(as.map((a) => a.id).sort());
    expect(P.view()!.goal).toBe('Down the Hollow Stair');
    for (let i = 0; i < 20; i++) g.update(0.1);
    expect(P.playerParty!.members.length).toBe(3);
    leaveDelve(g, 'stairs');
    expect(P.playerParty!.members.length).toBe(3);
    for (const a of as) expect(a.task.kind).toBe('fight');
  });

  it('fight-then-leave: a member whose session ends mid-fight finishes it, warns, then logs off', () => {
    const { g, P } = realm();
    const { as } = partyOf(g, 1);
    const a = as[0];
    const m = g.monsters.find((x) => !x.dead && !x.boss)!;
    m.x = a.x + 1;
    m.y = a.y;
    m.target = a.id;
    g.sim.rt.get(a.id)!.target = m;
    a.toggleAt = g.now;
    const before = g.chat.length;
    g.sim.update(0.1);
    expect(a.online).toBe(true);
    expect(P.view()!.members[1].leaving).toBe(true);
    expect(g.chat.slice(before).some((c) => c.kind === 'party' && c.from === a.name)).toBe(true);
    // the fight ends: they go
    m.dead = true;
    m.target = null;
    g.sim.rt.get(a.id)!.target = null;
    a.toggleAt = g.now;
    g.sim.update(0.1);
    expect(a.online).toBe(false);
    // ...and never hold past the cap
    const { as: bs } = partyOf(g, 1);
    const b = bs[0];
    const m2 = g.monsters.find((x) => !x.dead && !x.boss && x !== m)!;
    m2.target = b.id;
    b.toggleAt = g.now;
    g.sim.update(0.1);
    expect(b.online).toBe(true);
    g.s.time += FIELD_TUNE.fightHold + 1;
    b.toggleAt = g.now;
    m2.target = b.id;
    g.sim.update(0.1);
    expect(b.online).toBe(false);
  });

  it('a fallen partymate walks back from town and rejoins the group', () => {
    const { g, P } = realm();
    const { as } = partyOf(g, 2);
    const a = as[0];
    (g.sim as any).agentDie(a, 'Bog Lurker');
    expect(P.partyOf(a.id)).toBe(P.playerParty);
    expect(P.isWalkingBack(a.id)).toBe(true);
    expect(P.view()!.members.find((v) => v.ref === a.id)!.back).toBe(true);
    expect(dist(a.x, a.y, g.p.x, g.p.y)).toBeGreaterThan(FIELD_TUNE.rejoin);
    // they head back to the player on their own
    for (let i = 0; i < 30; i++) g.sim.update(0.1);
    expect(a.task.kind).toBe('fight');
    expect(g.sim.rt.get(a.id)!.path.length).toBeGreaterThan(0);
    // the group comes within reach: they rejoin
    a.x = g.p.x + 2;
    a.y = g.p.y;
    P.update(0.1);
    expect(P.isWalkingBack(a.id)).toBe(false);
    expect(P.view()!.members.find((v) => v.ref === a.id)!.back).toBe(false);
    // a walk that never ends gives up
    (g.sim as any).agentDie(as[1], 'Bog Lurker');
    g.s.time += FIELD_TUNE.walkBackFor + 1;
    P.update(0.1);
    expect(P.partyOf(as[1].id)).toBe(null);
  });

  it('agent-only parties still lose a fallen member', () => {
    const { g, P } = realm();
    const as = fighters(g, 3);
    const p = P.form(as)!;
    (g.sim as any).agentDie(as[2], 'Bog Lurker');
    expect(p.members).not.toContain(as[2].id);
  });
});
