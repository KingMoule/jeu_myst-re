import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { importSave, exportSave, newGame } from '../src/game/save';
import { BOUNTY_BANDS, BOUNTY_SHARE, BOUNTY_SHARER_CUT, BOUNTY_SLOT } from '../src/data/questboard';
import { BOUNTY_REF, bountyFor, bountyGold, bountySlot, bountyTarget, ensureBounties, liveNotices } from '../src/game/questboard';
import { ZONES } from '../src/data/monsters';

function chatLog(g: Game) {
  const said: { from: string; text: string; kind: string }[] = [];
  g.on('chat', (c: { from: string; text: string; kind: string }) => said.push(c));
  return said;
}

/** A realm that lived a while, set at the start of a fresh bounty slot, with the live targets posted. */
function liveRealm(): Game {
  const g = new Game(newGame('Tester'));
  g.sim.catchUp(6 * 3600, { step: 600 });
  g.s.time = (bountySlot(g.now) + 1) * BOUNTY_SLOT + 5;
  g.update(0.05);
  return g;
}

describe('bounty notices', () => {
  it('posts one affixed bounty per band per realm half-day, deterministically', () => {
    for (let slot = 0; slot < 40; slot++)
      for (let i = 0; i < BOUNTY_BANDS.length; i++) {
        const b = bountyFor(1234, slot, i);
        expect(b).toEqual(bountyFor(1234, slot, i));
        expect(BOUNTY_BANDS[i].kinds).toContain(b.kind);
        expect(b.endsAt - b.startsAt).toBe(BOUNTY_SLOT);
        expect(b.level).toBe(ZONES[BOUNTY_BANDS[i].zone].maxLevel);
        expect(b.name).toMatch(/^\w+ the [\w-]+$/);
      }
    // the names rotate
    expect(new Set(Array.from({ length: 10 }, (_, s) => bountyFor(1234, s, 0).name)).size).toBeGreaterThan(5);
  });

  it('walks a live affixed target in each band, and the share window pays the player', () => {
    const g = liveRealm();
    const said = chatLog(g);
    const notices = liveNotices(g);
    expect(notices).toHaveLength(BOUNTY_BANDS.length);
    const m = bountyTarget(g, 't1')!;
    expect(m).toBeTruthy();
    expect(m.elite?.mods).toEqual([notices[0].bounty.mod]);
    expect(m.name).toBe(notices[0].bounty.name);
    // the player strikes it, then an adventurer lands the killing blow within the window
    const a = g.sim.agents.find((x) => x.online) ?? g.sim.agents[0];
    const gold0 = g.p.gold;
    g.hitMonster(m, 5, 'player');
    g.s.time += BOUNTY_SHARE - 30;
    g.hitMonster(m, m.hp + 1e6, a.id);
    expect(m.dead).toBe(true);
    const claim = ensureBounties(g.s).claims[0];
    expect(claim).toMatchObject({ band: 't1', by: a.name });
    expect(claim.shared).toContain(g.p.name);
    const share = Math.round(bountyGold(BOUNTY_BANDS[0]) * BOUNTY_SHARER_CUT);
    expect(claim.paid).toBe(share);
    expect(g.p.gold - gold0).toBe(share);
    expect(g.s.ledger.goldIn.bounty).toBeGreaterThanOrEqual(share);
    expect(said.some((c) => c.kind === 'event' && c.text.includes(m.name) && c.text.includes(a.name))).toBe(true);
    // a rare-floor roll dropped for the player's share
    expect(g.loot.some((l) => l.entry?.kind === 'item' && l.entry.item.rarity >= 2)).toBe(true);
    // the claim survives a save round trip
    const back = importSave(exportSave(g.s));
    expect(back.bounties?.claims[0]).toEqual(claim);
  });

  it('a strike older than the share window is not paid', () => {
    const g = liveRealm();
    const m = bountyTarget(g, 't1')!;
    const a = g.sim.agents[0];
    const gold0 = g.p.gold;
    g.hitMonster(m, 5, 'player');
    g.s.time += BOUNTY_SHARE + 30;
    g.hitMonster(m, m.hp + 1e6, a.id);
    expect(ensureBounties(g.s).claims[0].shared).not.toContain(g.p.name);
    expect(g.p.gold).toBe(gold0);
  });

  it('the player claims a bounty: full pay, two rolls without dying', () => {
    const g = liveRealm();
    const m = bountyTarget(g, 't2')!;
    const gold0 = g.p.gold;
    const loot0 = g.loot.length;
    g.hitMonster(m, m.hp + 1e6, 'player');
    expect(ensureBounties(g.s).claims[0]).toMatchObject({ band: 't2', by: g.p.name, paid: bountyGold(BOUNTY_BANDS[1]) });
    expect(g.p.gold - gold0).toBe(bountyGold(BOUNTY_BANDS[1]));
    expect(g.loot.slice(loot0).filter((l) => l.entry?.kind === 'item' && l.entry.item.rarity >= 2).length).toBeGreaterThanOrEqual(2);
    // a claimed notice does not post again this slot
    g.update(0.05);
    expect(bountyTarget(g, 't2')).toBeNull();
  });

  it('adventurers are pulled to a live target', () => {
    const g = liveRealm();
    let pulled = 0;
    for (let i = 0; i < 20 * 60 * 10 && !pulled; i++) {
      g.update(0.1);
      pulled = g.sim.agents.filter((a) => a.task.ref === BOUNTY_REF).length;
    }
    expect(pulled).toBeGreaterThan(0);
  });

  it('a 2-day catch-up: adventurers claim bounties, each with a line tied to the kill', () => {
    const g = new Game(newGame('Tester', 4242));
    const gold0 = g.p.gold;
    g.sim.catchUp(2 * 86400);
    const claims = ensureBounties(g.s).claims;
    expect(claims.length).toBeGreaterThan(0);
    const names = new Set(g.s.agents.map((a) => a.name));
    for (const c of claims) {
      expect(c.offline).toBe(true);
      expect(names.has(c.by)).toBe(true);
      const bt = bountyFor(g.s.seed, c.slot, BOUNTY_BANDS.findIndex((b) => b.id === c.band));
      expect(c.line).toContain(bt.name);
    }
    // the claimer is a real adventurer of the band, paid in the ledger
    expect(g.s.ledger.goldIn.bounty).toBeGreaterThan(0);
    // the player was away: nothing paid to them
    expect(g.p.gold).toBe(gold0);
    expect(claims.every((c) => !c.paid)).toBe(true);
  });
});
