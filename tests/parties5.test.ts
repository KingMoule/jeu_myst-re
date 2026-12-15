import { afterEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import { RIVAL } from '../src/game/bonds';
import { Game } from '../src/game/game';
import { LFM_TUNE } from '../src/game/parties';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';

const SEED = 5505;

function pin() {
  const rr = new RNG(SEED);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
}
afterEach(() => vi.restoreAllMocks());

/** A world with everyone offline but `n` free fighters near the player, at the player's combat level. */
function setup(n: number) {
  pin();
  const g = new Game(newGame('Tester', SEED), SEED);
  for (const a of g.s.agents) a.online = false;
  const lvl = g.level('combat');
  const out: AgentState[] = [];
  for (const a of g.s.agents) {
    if (out.length >= n) break;
    if (a.personality !== 'grinder' && a.personality !== 'hunter') continue;
    a.online = true;
    a.toggleAt = g.now + 99999;
    a.x = g.p.x + 4 + out.length;
    a.y = g.p.y + 3;
    a.xp.combat = xpForLevel(Math.max(5, lvl));
    a.xp.alchemy = 0;
    a.xp.herbalism = 0;
    a.bonds = {};
    a.task = { kind: 'fight', until: g.now + 9999 };
    (g.sim as any).restat(a);
    a.hp = g.sim.stats(a).maxHp;
    out.push(a);
  }
  g.p.xp.combat = xpForLevel(Math.max(5, lvl));
  g.recalc();
  const lines: { from: string; text: string; kind: string }[] = [];
  g.on('chat', (m: { from: string; text: string; kind: string }) => lines.push(m));
  return { g, P: g.sim.parties, free: out, lines };
}

/** Drive only the party logic and the reply queue forward (no full sim tick: deterministic and fast). */
function run(g: Game, secs: number) {
  const dt = 0.5;
  for (let t = 0; t < secs; t += dt) {
    g.s.time += dt;
    for (const a of g.s.agents) if (a.online) a.toggleAt = g.now + 9999;
    g.sim.parties.update(dt);
  }
}

describe('parties 5: adventurers answer the player\'s group call', () => {
  it('posting a call says it in chat and blocks a second call while open', () => {
    const { P, lines } = setup(2);
    expect(P.postLfm('mender')).toBe(true);
    expect(lines.some((l) => l.kind === 'me' && /LFM: a Mender/.test(l.text))).toBe(true);
    expect(P.lfmBlock()).toMatch(/still open/);
    expect(P.postLfm(null)).toBe(false);
    P.cancelLfm();
    expect(P.lfm).toBeNull();
    expect(P.lfmBlock()).toMatch(/call again/);
  });

  it('a free fighter near the player\'s level answers with a whisper and joins a player-led party', () => {
    const { g, P, free } = setup(2);
    const answers: string[] = [];
    g.on('lfmAnswer', (id: string) => answers.push(id));
    P.postLfm(null);
    run(g, 40);
    expect(answers.length).toBeGreaterThan(0);
    const p = P.playerParty!;
    expect(p).toBeTruthy();
    expect(p.members[0]).toBe('player');
    expect(p.members.some((id) => free.some((a) => a.id === id))).toBe(true);
    expect(p.members.length).toBeLessThanOrEqual(1 + LFM_TUNE.maxAnswers);
    // they were whispered to the player (queued lines land as whispers)
    const q = (g.sim as any).replyQueue as { from: string; kind?: string }[];
    const names = new Set(answers.map((id) => g.sim.byId(id)!.name));
    expect(q.some((x) => x.kind === 'whisper' && names.has(x.from))).toBe(true);
  });

  it('rivals, far-off levels and busy helpers do not answer', () => {
    const { g, P, free } = setup(3);
    free[0].bonds = { player: RIVAL - 5 };
    free[1].xp.combat = xpForLevel(g.level('combat') + LFM_TUNE.levelGap + 5);
    free[2].task = { kind: 'gather', until: g.now + 9999 } as any;
    for (const a of free) expect(P.lfmFits(a, null)).toBe(false);
    P.postLfm(null);
    run(g, LFM_TUNE.open + 5);
    expect(P.playerParty).toBeNull();
    expect(P.lfm).toBeNull();
    expect(g.chat.some((m) => m.kind === 'system' && /No one answered/.test(m.text))).toBe(true);
  });

  it('a role call is answered only by someone who fills the role', () => {
    const { g, P, free } = setup(2);
    // only the second one brews
    free[1].xp.alchemy = xpForLevel(30);
    expect(P.lfmFits(free[0], 'mender')).toBe(false);
    expect(P.lfmFits(free[1], 'mender')).toBe(true);
    const answers: string[] = [];
    g.on('lfmAnswer', (id: string, role: string | null) => answers.push(`${id}:${role}`));
    P.postLfm('mender');
    run(g, 40);
    const p = P.playerParty!;
    // (the group itself may still pick up the other fighter later, as any small party does)
    expect(answers).toEqual([`${free[1].id}:mender`]);
    expect(p.members).toContain(free[1].id);
    expect(p.roles.get(free[1].id)).toBe('mender');
  });

  it('a call does not survive the offline catch-up', () => {
    const { g, P } = setup(1);
    P.postLfm(null);
    g.sim.catchUp(600);
    expect(P.lfm).toBeNull();
  });
});
