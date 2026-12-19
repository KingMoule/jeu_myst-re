import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { PARTY_MAX } from '../src/game/parties';
import { PartyApi, countdown } from '../src/ui/partyapi';

/** Bug hunt (v0.161-v0.162): the party core under a long headless run, with the player poking at it. */
const SEED = 4242;
const run = (g: Game, secs: number, dt = 0.25) => {
  for (let t = 0; t < secs; t += dt) g.update(dt);
};

function invariants(g: Game) {
  const P = g.sim.parties;
  const seen = new Set<string>();
  for (const p of P.list) {
    expect(p.members.length).toBeGreaterThan(0);
    expect(p.members.length).toBeLessThanOrEqual(PARTY_MAX);
    for (const m of p.members) {
      expect(seen.has(m)).toBe(false);
      seen.add(m);
      expect(P.partyOf(m)).toBe(p);
      if (m !== 'player') expect(g.sim.byId(m)).toBeTruthy();
    }
    for (const m of p.roles.keys()) expect(p.members.includes(m)).toBe(true);
  }
  if (P.invite) expect(Number.isFinite(P.invite.expires)).toBe(true);
}

describe('party bug hunt', () => {
  it('a long run keeps every party consistent while the player joins, kicks and leaves', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    const api = new PartyApi(g);
    for (let i = 0; i < 40; i++) {
      run(g, 30);
      invariants(g);
      const inv = api.invite();
      if (inv) {
        if (i % 2) expect(api.accept().ok).toBeTruthy();
        else api.decline();
        invariants(g);
      }
      const v = api.view();
      if (v && i % 5 === 0) {
        const other = g.s.agents.find((a) => g.sim.parties.partyOf(a.id) === g.sim.parties.playerParty);
        if (other) {
          api.setLeader(other.id);
          invariants(g);
          api.kick(other.id);
          invariants(g);
        }
        api.leave();
        expect(api.view()).toBeNull();
        invariants(g);
      } else if (!v && i % 3 === 0) {
        const a = g.s.agents.find((x) => x.online && !g.sim.parties.partyOf(x.id));
        if (a) api.inviteAgent(a.id);
      }
    }
  });

  it('countdown never goes negative or past 1', () => {
    expect(countdown(10, 5, 20)).toEqual({ secs: 0, frac: 0 });
    expect(countdown(0, 100, 20).frac).toBe(1);
    expect(countdown(0, 5, 0).frac).toBe(0);
  });

  it('accepting with no invite and leaving with no party answer honestly', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    const api = new PartyApi(g);
    expect(api.accept().ok).toBe(false);
    expect(api.leave().ok).toBe(false);
    expect(api.kick('nobody').ok).toBe(false);
    expect(api.setLeader('nobody').ok).toBe(false);
    expect(api.askToJoin(9999).ok).toBe(false);
    expect(api.inviteAgent('nobody').ok).toBe(false);
  });
});
