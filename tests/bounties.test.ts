import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { importSave, exportSave, newGame } from '../src/game/save';
import { BOUNTY_BANDS, BOUNTY_PULL_MAX, BOUNTY_PULL_SHARE, BOUNTY_SHARE, BOUNTY_SHARER_CUT, BOUNTY_SLOT } from '../src/data/questboard';
import { BOUNTY_REF, bountyCall, bountyCoarse, bountyFor, bountyGold, bountyRoom, bountySlot, bountyTarget, ensureBounties, liveNotices } from '../src/game/questboard';
import { MONSTER, ZONES, monsterStats } from '../src/data/monsters';
import { MAT } from '../src/data/items';
import { ELITE_BASE, ELITE_LOOT } from '../src/data/elites';
import { RNG } from '../src/core/rng';
import { eliteLoot } from '../src/game/elites';
import { itemValue } from '../src/game/loot';
import { xpForLevel } from '../src/data/skills';
import { CARAVAN_REF } from '../src/game/caravans';
import { HAUL_REF } from '../src/game/haulers';
import { RESCUE_REF } from '../src/game/hunters';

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

/** Online adventurers per band index (Combat 8+), as the board counts them. */
function bandCounts(g: Game) {
  const n = BOUNTY_BANDS.map(() => 0);
  const h = BOUNTY_BANDS.map(() => 0);
  for (const a of g.s.agents) {
    if (!a.online) continue;
    const cl = g.sim.combatLevel(a);
    if (cl < 8) continue;
    let i = -1;
    for (let k = BOUNTY_BANDS.length - 1; k >= 0; k--) if (cl >= ZONES[BOUNTY_BANDS[k].zone].minLevel) { i = k; break; }
    if (i < 0) continue;
    n[i]++;
    if (a.task.ref === BOUNTY_REF) h[i]++;
  }
  return { n, h };
}

describe('Q7 rework: the pull is a small bounded share', () => {
  it('every notice names a kind that really walks in its zone (a live target can always be posted)', () => {
    const g = new Game(newGame('Tester'));
    for (const b of BOUNTY_BANDS)
      for (const k of b.kinds) expect(g.world.spawners.some((sp) => sp.def.id === k && g.world.zoneAt(sp.x, sp.y) === b.zone), `${b.id} ${k}`).toBe(true);
  });

  it("live: at no time does a band's hunt hold more than one in eight of its adventurers, nor more than the cap", () => {
    const g = liveRealm();
    // keep the targets up: they would fall in minutes in a busy realm, and the bound must hold while they walk
    for (const b of BOUNTY_BANDS) {
      const m = bountyTarget(g, b.id);
      if (m) (m.maxHp *= 1e4), (m.hp = m.maxHp);
    }
    let most = 0;
    for (let t = 0; t < 20 * 60 * 10; t++) {
      g.update(0.05);
      if (t % 20) continue;
      const { n, h } = bandCounts(g);
      for (let i = 0; i < n.length; i++) {
        // the count is taken once a second: allow one adventurer who left the band or logged off since
        expect(h[i], BOUNTY_BANDS[i].id).toBeLessThanOrEqual(Math.max(bountyRoom(n[i] + 1), 0));
        expect(h[i]).toBeLessThanOrEqual(BOUNTY_PULL_MAX);
      }
      most = Math.max(most, h.reduce((s, x) => s + x, 0));
    }
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(BOUNTY_PULL_MAX * BOUNTY_BANDS.length);
  });

  it('a band with fewer than eight adventurers online is never pulled', () => {
    const g = liveRealm();
    const on = g.s.agents.filter((a) => a.online);
    // only a few stay online, all of them Mirefen-level hunters
    for (const a of on.slice(BOUNTY_PULL_SHARE - 1)) (a.online = false), (a.toggleAt = g.now + 1e9);
    const few = on.slice(0, BOUNTY_PULL_SHARE - 1);
    for (const a of few) (a.xp.combat = xpForLevel(20)), (a.personality = 'hunter');
    for (let t = 0; t < 20 * 60 * 5; t++) {
      for (const a of few) a.online = true;
      g.update(0.05);
      for (const a of few) expect(a.task.ref, a.name).not.toBe(BOUNTY_REF);
    }
  });

  it('never takes an adventurer whose task still carries a job (rescue, escort, haul), nor one just back from a hunt', () => {
    const g = liveRealm();
    const m = bountyTarget(g, 't2')!;
    expect(m).toBeTruthy();
    // plenty of Mirefen hunters online, so the band has room
    const on = g.s.agents.filter((a) => a.online);
    for (const a of on) (a.xp.combat = xpForLevel(20)), (a.personality = 'hunter');
    g.update(1.1);
    const a = on.find((x) => x.task.ref !== BOUNTY_REF)!;
    for (const ref of [RESCUE_REF, CARAVAN_REF, HAUL_REF, BOUNTY_REF]) {
      for (let k = 0; k < 200; k++) {
        a.task = { kind: 'fight', ref, until: g.now - 1 };
        expect(bountyCall(g, a), ref).toBe(false);
      }
    }
    // the same adventurer, free, does answer (keenness is a chance)
    let took = false;
    for (let k = 0; k < 200 && !took; k++) {
      a.task = { kind: 'idle', until: g.now - 1 };
      took = bountyCall(g, a);
    }
    expect(took).toBe(true);
    expect(a.task.ref).toBe(BOUNTY_REF);
  });

  it("offline: each claim's party is one in eight of the band at most, and the realm's dice are untouched", () => {
    const g = new Game(newGame('Tester', 4242));
    g.sim.catchUp(2 * 86400);
    const claims = ensureBounties(g.s).claims;
    expect(claims.length).toBeGreaterThan(0);
    for (const c of claims) expect(1 + c.shared.length).toBeLessThanOrEqual(BOUNTY_PULL_MAX);
    // a hunt on a slot that ended uses its own dice: sim.r does not move
    const s = ensureBounties(g.s);
    s.claims = [];
    s.done = bountySlot(g.now) - 3;
    const r0 = g.sim.r.state;
    bountyCoarse(g);
    expect(g.sim.r.state).toBe(r0);
    expect(s.claims.length).toBeGreaterThan(0);
    for (const c of s.claims) expect(c.offline).toBe(true);
  });

  it("a new realm's first short catch-up claims nothing: a slot is hunted only once a quarter of it has passed", () => {
    const g = new Game(newGame('Tester', 4242));
    g.sim.catchUp(BOUNTY_SLOT / 4 - 600);
    expect(ensureBounties(g.s).claims).toEqual([]);
  });

  it("§8: the gold never beats the fair value of the same elite's own drop at the band's top level", () => {
    const r = new RNG(77);
    for (const b of BOUNTY_BANDS) {
      const level = ZONES[b.zone].maxLevel;
      for (const kind of b.kinds) {
        const def = MONSTER[kind];
        let items = 0;
        const N = 1500;
        for (let k = 0; k < N; k++) for (const it of eliteLoot(r, level, 0)) items += itemValue(it);
        const coin = monsterStats(level, def).gold * ELITE_BASE.goldMul;
        const mats = def.drops.reduce((s, d) => s + (MAT[d.id]?.baseValue ?? 0) * d.max * ELITE_LOOT.matMul, 0);
        expect(bountyGold(b), `${b.id} ${kind}`).toBeLessThanOrEqual(coin + mats + items / N);
      }
    }
  });
});
