import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { MAT } from '../src/data/items';
import { xpForLevel } from '../src/data/skills';
import { enterDelve, leaveDelve, agentSigilWants, sigilDear, sigilCarveRecipe, SIGIL_CEIL } from '../src/game/dungeon';
import { ALLY_CUT, ALLY_MAX, delveAllies, inviteAlly, inviteCandidates, inviteOdds, invitedAllies } from '../src/game/delveallies';
import { adjustBond, affinity } from '../src/game/bonds';
import type { AgentState } from '../src/game/state';

const SEED = 5501;

function setup() {
  const g = new Game(newGame('Hero', SEED), SEED);
  g.p.xp.combat = xpForLevel(20);
  g.recalc();
  for (const a of g.s.agents) a.online = false;
  const [friend, stranger, rival, crafter] = g.s.agents;
  for (const a of [friend, stranger, rival, crafter]) {
    a.online = true;
    a.toggleAt = g.now + 1e5;
    a.bonds = {};
    a.xp.combat = xpForLevel(22);
    a.personality = 'grinder';
    a.task = { kind: 'idle', until: g.now + 999 };
    a.x = g.p.x + 2;
    a.y = g.p.y + 2;
    a.hp = g.sim.stats(a).maxHp;
  }
  crafter.personality = 'crafter';
  crafter.task = { kind: 'craft', until: g.now + 999 };
  adjustBond(friend, 'player', 40);
  adjustBond(rival, 'player', -40);
  return { g, friend, stranger, rival, crafter };
}

describe('inviting adventurers below', () => {
  it('lists friends and nearby adventurers of fitting level, never rivals in the open', () => {
    const { g, friend, rival } = setup();
    const c = inviteCandidates(g);
    expect(c[0]).toBe(friend);
    // a rival may be listed (they stand nearby) but always says no
    if (c.includes(rival)) expect(inviteOdds(g, rival).odds).toBe(0);
    const weak = g.s.agents[5];
    weak.online = true;
    weak.hp = 50;
    weak.xp.combat = 0;
    expect(inviteCandidates(g)).not.toContain(weak);
  });

  it('friends accept, rivals and busy crafters decline, each with a whisper', () => {
    const { g, friend, rival, crafter } = setup();
    expect(inviteOdds(g, friend).odds).toBeGreaterThan(inviteOdds(g, crafter).odds);
    const c0 = g.chat.length;
    expect(inviteAlly(g, friend, 1, 0.5).ok).toBe(true);
    expect(inviteAlly(g, rival, 1, 0).ok).toBe(false);
    const busy = inviteAlly(g, crafter, 1, 0.99);
    expect(busy.ok).toBe(false);
    expect(busy.why).toBe('busy');
    const lines = g.chat.slice(c0);
    expect(lines.filter((m) => m.kind === 'whisper').length).toBe(3);
    expect(lines.some((m) => m.from === friend.name)).toBe(true);
    // asking again right away gets a short answer, and a full party says no
    expect(inviteAlly(g, crafter, 1, 0).why).toBe('asked');
    expect(invitedAllies(g)).toEqual([friend]);
  });

  it('a hurt adventurer or one far out of their depth declines', () => {
    const { g, stranger } = setup();
    expect(inviteOdds(g, stranger, 20).why).toBe('deep');
    stranger.hp = 1;
    expect(inviteOdds(g, stranger).why).toBe('hurt');
  });

  it('companions come down, fight beside the player, take their cut and climb back out', () => {
    const { g, friend, stranger } = setup();
    expect(inviteAlly(g, friend, 1, 0).ok).toBe(true);
    expect(inviteAlly(g, stranger, 1, 0).ok).toBe(true);
    expect(invitedAllies(g).length).toBe(ALLY_MAX);
    enterDelve(g, 1, 4242);
    const allies = delveAllies(g);
    expect(allies.map((a) => a.id).sort()).toEqual([friend.id, stranger.id].sort());
    expect(invitedAllies(g)).toEqual([]);
    // parked in the overworld while below
    expect(friend.task.kind).toBe('return');
    // a creature engages the player: the companions close in and strike it
    const m = g.monsters.find((x) => x.id !== g.delve!.wardenId)!;
    g.p.x = m.x + 1;
    g.p.y = m.y;
    for (const al of allies) {
      al.x = m.x - 0.6;
      al.y = m.y;
    }
    m.target = 'player';
    const hp0 = m.hp;
    g.invuln = 999;
    for (let i = 0; i < 40 && !m.dead; i++) g.update(0.05);
    expect(m.dead || m.hp < hp0).toBe(true);
    expect(m.contrib.has(friend.id) || m.contrib.has(stranger.id)).toBe(true);
    // a companion's kill counts for the party: the warden still drops its spoils
    const w = g.monsters.find((x) => x.id === g.delve!.wardenId)!;
    const loot0 = g.loot.length;
    g.hitMonster(w, 1e9, friend.id);
    expect(g.delve!.stairsOpen).toBe(true);
    expect(g.loot.length).toBeGreaterThan(loot0);
    // gold picked up below is shared
    const gold0 = g.p.gold;
    const fg = friend.gold;
    g.pickUp({ id: 1, x: g.p.x, y: g.p.y, entry: null, gold: 100, expires: g.now + 100 });
    const cut = Math.floor(100 * ALLY_CUT);
    expect(friend.gold - fg).toBe(cut);
    expect(g.p.gold - gold0).toBe(100 - cut * 2);
    // out they come, closer friends, with a line about the run
    const b0 = affinity(stranger, 'player');
    leaveDelve(g);
    expect(delveAllies(g)).toEqual([]);
    expect(friend.task.kind).toBe('idle');
    expect(affinity(stranger, 'player')).toBeGreaterThan(b0);
    for (let i = 0; i < 200; i++) g.update(0.05);
    expect(g.chat.some((c) => c.from === friend.name && /cut|depth/.test(c.text))).toBe(true);
    for (const a of [friend, stranger]) expect(Number.isFinite(a.hp) && a.hp > 0).toBe(true);
  });

  it('a companion struck down limps out and the rest carry on', () => {
    const { g, friend } = setup();
    inviteAlly(g, friend, 1, 0);
    enterDelve(g, 1, 777);
    const al = delveAllies(g)[0];
    const m = g.monsters[0];
    m.target = friend.id;
    expect(g.posOf(friend.id)).toEqual(al);
    for (let i = 0; i < 400 && !al.down; i++) {
      m.atkTimer = 0;
      m.x = al.x + 0.3;
      m.y = al.y;
      m.homeX = m.x;
      m.homeY = m.y;
      m.target = friend.id;
      m.dmg = 1e4;
      g.updateMonsters(0.05);
    }
    expect(al.down).toBe(true);
    expect(g.posOf(friend.id)).toBeNull();
    leaveDelve(g);
    expect(friend.hp).toBeGreaterThan(0);
    expect(g.chat.some((c) => c.text.includes(friend.name) && c.text.includes('limps'))).toBe(true);
  });

  it('a save made below with companions loads clean, and they get back to their lives', () => {
    const { g, friend } = setup();
    inviteAlly(g, friend, 1, 0);
    enterDelve(g, 1, 99);
    g.update(0.05);
    const json = JSON.parse(JSON.stringify(g.s));
    const g2 = new Game(migrate(json), SEED);
    expect(g2.delve).toBeNull();
    const f2 = g2.s.agents.find((a) => a.id === friend.id)!;
    for (let i = 0; i < 200; i++) g2.update(0.05);
    expect(f2.task.kind).not.toBe('return');
    expect(Number.isFinite(f2.x) && Number.isFinite(f2.hp)).toBe(true);
    expect(JSON.stringify(g2.s)).not.toContain('allies');
  });
});

describe('steadier sigil prices', () => {
  it('a dear sigil is passed over unless the purse is deep, and never past the ceiling', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const a = g.s.agents[0] as AgentState;
    a.gold = 2000;
    const base = MAT.sigil_thorn.baseValue;
    a.beliefs.sigil_thorn = base * 2;
    expect(sigilDear(a, 'sigil_thorn')).toBe(true);
    a.gold = 1e6;
    expect(sigilDear(a, 'sigil_thorn')).toBe(false);
    a.beliefs.sigil_thorn = base * (SIGIL_CEIL + 0.1);
    expect(sigilDear(a, 'sigil_thorn')).toBe(true);
    // every sigil dear: a delver buys none
    for (const id of ['sigil_gloam', 'sigil_thorn', 'sigil_gilt'] as const) a.beliefs[id] = MAT[id].baseValue * 2.9;
    expect(agentSigilWants(a, 50)).toEqual([]);
  });

  it('a dear sigil draws any able smith to carve it', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const a = g.s.agents[0];
    a.personality = 'grinder';
    a.xp.smithing = xpForLevel(45);
    a.bag = { warden_shard: 3, bar_cobalt: 1 };
    a.beliefs.sigil_thorn = MAT.sigil_thorn.baseValue;
    a.beliefs.sigil_gilt = MAT.sigil_gilt.baseValue;
    expect(sigilCarveRecipe(g, a)).toBeNull();
    a.beliefs.sigil_thorn = MAT.sigil_thorn.baseValue * 2;
    expect(sigilCarveRecipe(g, a)?.outMat?.id).toBe('sigil_thorn');
  });
});
