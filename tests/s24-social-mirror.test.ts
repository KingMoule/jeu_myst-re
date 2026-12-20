// S2.4 (docs/design/s24-ops.md "Build plan" §3, §5): the social view the realm server mirrors (`socialView`), the
// client keeping it (`applySocial`, `socialOf`), and the guild tab's names and levels read through it.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { applySocial, inviteView, setSocial, socialOf, socialView, type InviteView, type SocialView } from '../src/game/socialview';
import type { AgentState } from '../src/game/state';

const SEED = 1104;

function warmed() {
  const g = new Game(newGame('Tester', SEED), SEED);
  g.sim.catchUp(2 * 86400, { maxSeconds: 2 * 86400, step: 600 });
  return g;
}

/** n online adventurers next to the player, free of party and guild business. */
function onlineFighters(g: Game, n: number): AgentState[] {
  const out = g.s.agents.filter((x) => !g.sim.parties.partyOf(x.id)).slice(0, n);
  for (const a of out) {
    a.online = true;
    a.toggleAt = g.now + 99999;
    a.x = g.p.x;
    a.y = g.p.y + 2;
  }
  return out;
}

describe('S2.4 social mirror', () => {
  // the worked example (a move: the invite card's view, same answer as PartyApi.invite gave before)
  it('inviteView: null without an offer; the offer as the card shows it', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    expect(inviteView(g)).toBeNull();
    expect(socialOf(g)).toBeUndefined(); // the solo game never has a mirror
    const a = g.s.agents.find((x) => x.personality === 'grinder' || x.personality === 'hunter')!;
    a.online = true;
    a.toggleAt = g.now + 99999;
    a.x = g.p.x;
    a.y = g.p.y + 2;
    g.sim.parties.sendInvite(a);
    expect(inviteView(g)).toMatchObject({ from: a.name, fromRef: a.id, partyId: null, size: 1, role: null });
  });

  it('socialView: party null and invite null alone; with a party, the frame view plus need and balanced; with an offer, inviteView', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    expect(socialView(g)).toMatchObject({ party: null, invite: null });
    const P = g.sim.parties;
    const [a, b] = onlineFighters(g, 2);
    const p = P.form([a, b])!;
    P.sendInvite(p);
    const withOffer = socialView(g);
    expect(withOffer.party).toBeNull();
    expect(withOffer.invite).toEqual(inviteView(g));
    expect(withOffer.invite).toMatchObject({ partyId: p.id, size: 2 });
    expect(P.acceptInvite()).toBe(true);
    const v = socialView(g);
    expect(v.invite).toBeNull();
    const pp = P.playerParty!;
    expect(v.party).toEqual({ ...P.view('player')!, need: pp.need ?? null, balanced: !!pp.balanced });
    expect(typeof v.party!.balanced).toBe('boolean');
  });

  it('socialView: names hold every guild leader and the player guild members (never "player"); levels hold each guild total levels as Guilds.totalLevels', () => {
    const g = warmed();
    const G = g.sim.guilds;
    g.p.gold = 1e5;
    expect(G.found('Lantern Hall')).toBeNull();
    const mine = G.playerGuild!;
    const mate = g.s.agents.find((x) => !G.guildOf(x.id))!;
    G.join(mine, mate);
    const v = socialView(g);
    expect(v.names).not.toHaveProperty('player');
    for (const gd of G.list) {
      if (gd.leader !== 'player') expect(v.names[gd.leader]).toBe(g.sim.byId(gd.leader)!.name);
      expect(v.levels[gd.id]).toBe(G.totalLevels(gd));
    }
    expect(v.names[mate.id]).toBe(mate.name);
    expect(Object.keys(v.levels).length).toBe(G.list.length);
  });

  it('socialView is small: under 4 kB with 8 guilds and a party of 5 (JSON)', () => {
    const g = warmed();
    const G = g.sim.guilds;
    expect(G.list.length).toBeGreaterThanOrEqual(3);
    // pad to 8 guilds with clones led by free adventurers (the realm holds at most 8)
    const fighters = onlineFighters(g, 4);
    const free = g.s.agents.filter((x) => !G.guildOf(x.id) && !fighters.includes(x));
    for (let i = 0; G.list.length < 8 && i < free.length; i++) {
      G.list.push({ ...G.list[0], id: `gpad${i}`, tag: `P${i}`, leader: free[i].id, members: [free[i].id] });
    }
    expect(G.list.length).toBe(8);
    const P = g.sim.parties;
    const p = P.form(fighters)!;
    P.sendInvite(p);
    expect(P.acceptInvite()).toBe(true);
    expect(p.members.length).toBe(5);
    const v = socialView(g);
    expect(v.party!.members.length).toBe(5);
    expect(JSON.stringify(v).length).toBeLessThan(4096);
  });

  it('applySocial: keeps a view, null forgets it, a non-object forgets it; emits party once when the party or invite changed, partyInvite for a new offer, nothing when the same view comes again', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    let party = 0;
    let invites = 0;
    let args: unknown[] = [];
    g.on('party', () => party++);
    g.on('partyInvite', (...a: unknown[]) => {
      invites++;
      args = a;
    });
    const empty: SocialView = { party: null, invite: null, names: {}, levels: {} };
    expect(applySocial(g, empty)).toBe(false);
    expect(socialOf(g)).toBe(empty);
    expect(party).toBe(0);
    const inv: InviteView = { from: 'Mira', fromRef: 'a7', partyId: null, size: 1, cap: 5, goal: 'hunt', role: 'mender', expires: 120 };
    const withInvite: SocialView = { ...empty, invite: inv };
    expect(applySocial(g, JSON.parse(JSON.stringify(withInvite)))).toBe(true);
    expect(party).toBe(1);
    expect(invites).toBe(1);
    expect(args).toEqual(['Mira', 1, 'mender', 'hunt', 'a7', 120]);
    // the same view again: nothing
    expect(applySocial(g, JSON.parse(JSON.stringify(withInvite)))).toBe(false);
    expect(party).toBe(1);
    expect(invites).toBe(1);
    // the offer goes: party once, no new partyInvite
    expect(applySocial(g, empty)).toBe(true);
    expect(party).toBe(2);
    expect(invites).toBe(1);
    // a party appears
    const view = { ...empty, party: { id: 1, need: null, balanced: false } as unknown as SocialView['party'] };
    expect(applySocial(g, view)).toBe(true);
    expect(party).toBe(3);
    expect(invites).toBe(1);
    // forgetting
    expect(applySocial(g, null)).toBe(true);
    expect(socialOf(g)).toBeUndefined();
    expect(applySocial(g, empty)).toBe(false);
    expect(applySocial(g, 42)).toBe(false);
    expect(socialOf(g)).toBeUndefined();
    expect(applySocial(g, [])).toBe(false);
    expect(socialOf(g)).toBeUndefined();
  });

  it('Guilds.nameOf and totalLevels: unchanged in solo; on a Game with a mirror and no such adventurer, the mirror names and levels', () => {
    const g = warmed();
    const G = g.sim.guilds;
    const gd = G.list[0];
    const lead = g.sim.byId(gd.leader)!;
    const solo = G.totalLevels(gd);
    expect(G.nameOf(gd.leader)).toBe(lead.name);
    expect(G.nameOf('player')).toBe(g.p.name);
    expect(G.nameOf('ghost')).toBe('?');
    // a mirror does not override what this Game knows itself
    setSocial(g, { party: null, invite: null, names: { [gd.leader]: 'Other', ghost: 'Wraith' }, levels: {} });
    expect(G.nameOf(gd.leader)).toBe(lead.name);
    expect(G.nameOf('ghost')).toBe('Wraith');
    expect(G.nameOf('nobody')).toBe('?');
    expect(G.nameOf('toString')).toBe('?'); // own properties only
    expect(G.totalLevels(gd)).toBe(solo); // no entry for this id
    setSocial(g, { party: null, invite: null, names: {}, levels: { [gd.id]: 777 } });
    expect(G.totalLevels(gd)).toBe(777);
    setSocial(g, null);
    expect(G.totalLevels(gd)).toBe(solo);
  });
});
