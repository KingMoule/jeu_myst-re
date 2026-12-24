import { describe, expect, it } from 'vitest';
import { CAMP_KINDS, MONSTER, MONSTERS, monsterStats, type MonsterDef } from '../src/data/monsters';
import { MAT } from '../src/data/items';
import {
  DART_FIRST,
  EMBER_KINDLE,
  EMBER_LIFE,
  EMBER_MUL,
  EMBER_R,
  EMBER_TICK,
  LEAP_AIR,
  LEAP_CD,
  LEAP_FIRST,
  LEAP_MUL,
  LEAP_WIND,
  WINDED_MUL,
  WINDED_TIME,
  burningAt,
  hazardMonsters,
  leapHeight,
  leapRadius,
  leaping,
  sidestep,
  winded,
} from '../src/game/behaviors';
import { Game, type Monster } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { emberColor, emberLook, markFill } from '../src/render/hazards';
import { xpForLevel } from '../src/data/skills';

const SEED = 5505;
const game = () => {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  // nobody else around: only the scenario's fighters
  for (const a of g.s.agents) a.online = false;
  return g;
};

/** An open spot in the zone (12x8 tiles of walkable ground around it, out of town) for a scenario. */
function wildSpot(g: Game, zone: number, hw = 10, hh = 4): [number, number] {
  const w = g.world;
  const open = (x: number, y: number) => {
    for (let dy = -hh; dy <= hh; dy++) for (let dx = -hw; dx <= hw; dx++) if (!w.walkable(x + dx, y + dy) || w.inTown(x + dx, y + dy)) return false;
    return true;
  };
  for (const sp of w.spawners) {
    if (w.zoneAt(sp.x, sp.y) !== zone) continue;
    for (let r = 0; r < 12; r++)
      for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (open(sp.x + dx, sp.y + dy)) return [sp.x + dx + 0.5, sp.y + dy + 0.5];
  }
  throw new Error('no open spot in zone ' + zone);
}

/** Advance the clock and the monsters (the rest of the world stays still). */
function tick(g: Game, secs: number, dt = 0.02, each?: () => void) {
  for (let t = 0; t < secs - 1e-9; t += dt) {
    g.s.time += dt;
    each?.();
    g.updateMonsters(dt);
  }
}

/** A kill's goods at base value. */
/** (the item book's part comes on top, and a camp's own kinds leave theirs one kill in four: items2.md §1.1) */
const worth = (d: MonsterDef) => d.drops.filter((r) => !r.late).reduce((s, r) => s + r.chance * ((r.min + r.max) / 2) * MAT[r.id].baseValue, 0);

describe('Monsters 5.0: data', () => {
  it('both behaviours are given out, spread over zones 1 to 4', () => {
    const leap = MONSTERS.filter((m) => m.behavior === 'leap');
    const scorch = MONSTERS.filter((m) => m.behavior === 'scorch');
    expect(leap.length).toBeGreaterThanOrEqual(2);
    expect(scorch.length).toBeGreaterThanOrEqual(2);
    expect(new Set([...leap, ...scorch].map((m) => m.zone))).toEqual(new Set([1, 2, 3, 4]));
    // each behaviour roams the wild somewhere (not only in camps)
    expect(leap.some((m) => !m.campOnly)).toBe(true);
    expect(scorch.some((m) => !m.campOnly)).toBe(true);
  });

  it('the new kinds stand in their zone camp in place of a kind they mirror (same strength and drops)', () => {
    const swaps: [string, string][] = [
      ['fen_leaper', 'lurker'],
      ['kindlehound', 'imp'],
    ];
    for (const [id, was] of swaps) {
      const d = MONSTER[id];
      expect(d.campOnly).toBe(true);
      const k = CAMP_KINDS.find((c) => c.zone === d.zone)!;
      expect(k.members).toContain(id);
      expect(k.members).not.toContain(was);
      expect(k.members.length).toBe(3);
      expect(d.hpMul).toBe(MONSTER[was].hpMul);
      expect(d.dmgMul).toBe(MONSTER[was].dmgMul);
      // (its own goods since the tables of monster-lore.md, worth about the same: tests/beastdrops.test.ts)
      expect(Math.abs(worth(d) / worth(MONSTER[was]) - 1), id).toBeLessThan(0.15);
      expect(MONSTER[was].campOnly).toBeFalsy(); // the old kind still roams its zone
    }
  });
});

describe('Monsters 5.0: leap', () => {
  const setup = (dx = 3) => {
    const g = game();
    const [x, y] = wildSpot(g, 4);
    g.p.x = x + dx;
    g.p.y = y;
    g.p.hp = 1e9;
    const m = g.spawnLoose(MONSTER['troll'], 50, x, y);
    m.target = 'player';
    return { g, m, x, y };
  };

  it('marks the quarry’s spot, crouches without swinging, then crashes down on it', () => {
    const { g, m } = setup(3);
    tick(g, LEAP_FIRST - 0.1);
    expect(leaping(m)).toBe(false);
    // it may close in and swing before its first leap; from the mark on, it holds still
    let marked = false;
    tick(g, 0.2, 0.02, () => {
      if (!marked && leaping(m)) marked = true;
    });
    expect(marked).toBe(true);
    expect(m.leapX).toBeCloseTo(g.p.x, 1);
    expect(m.leapY).toBeCloseTo(g.p.y, 1);
    expect(hazardMonsters(g)).toContain(m);
    const hp0 = g.p.hp;
    const at = { x: m.x, y: m.y };
    tick(g, LEAP_WIND * 0.8);
    expect(g.p.hp).toBe(hp0); // crouched: no swing
    expect(Math.hypot(m.x - at.x, m.y - at.y)).toBeLessThan(0.01);
    expect(markFill(g.now, m)).toBeGreaterThan(0.6);
    // in the air: off the ground, on its way
    tick(g, LEAP_WIND * 0.2 + LEAP_AIR * 0.5);
    expect(leapHeight(g.now, m)).toBeGreaterThan(0.5);
    // lands on the player who stayed put
    tick(g, LEAP_AIR * 0.6);
    expect(leaping(m)).toBe(false);
    expect(Math.hypot(m.x - g.p.x, m.y - g.p.y)).toBeLessThan(0.05);
    expect(g.p.hp).toBeLessThan(hp0);
    expect(g.fx.some((f) => f.kind === 'slam')).toBe(true);
    expect(winded(g, m)).toBe(false);
    expect(m.leapAt).toBeGreaterThan(g.now + LEAP_CD - 1);
  });

  it('a player who steps out of the ring takes nothing, and the leaper is left winded and open', () => {
    const { g, m } = setup(4);
    tick(g, LEAP_FIRST + 0.1);
    expect(leaping(m)).toBe(true);
    const r = leapRadius(m);
    // step out of the ring, away from the leaper
    g.p.x = m.leapX! + r + 0.4;
    const hp0 = g.p.hp;
    tick(g, LEAP_WIND + LEAP_AIR + 0.05);
    expect(leaping(m)).toBe(false);
    expect(g.p.hp).toBe(hp0);
    expect(winded(g, m)).toBe(true);
    // no swing while winded, even right next to it
    g.p.x = m.x + 1;
    tick(g, WINDED_TIME * 0.5);
    expect(g.p.hp).toBe(hp0);
    // blows land harder while it catches its breath
    m.hp = m.maxHp = 1e9;
    g.hitMonster(m, 1e5, 'player');
    const open = 1e9 - m.hp;
    tick(g, WINDED_TIME);
    expect(winded(g, m)).toBe(false);
    m.hp = 1e9;
    g.hitMonster(m, 1e5, 'player');
    const plain = 1e9 - m.hp;
    expect(open / plain).toBeGreaterThan(WINDED_MUL * 0.85);
  });

  it('a slam hits everyone in the ring, adventurers too; those outside are spared', () => {
    const { g, m } = setup(3);
    const [a, b] = g.s.agents;
    for (const q of [a, b]) {
      q.online = true;
      q.hp = 1e6;
    }
    tick(g, LEAP_FIRST + 0.1);
    expect(leaping(m)).toBe(true);
    a.x = m.leapX! + 0.3;
    a.y = m.leapY!;
    b.x = m.leapX! + leapRadius(m) + 1;
    b.y = m.leapY!;
    // the player leaves; the agents stand where they are (no fighting AI here: updateMonsters only)
    g.p.x = m.leapX! - 5;
    tick(g, LEAP_WIND + LEAP_AIR + 0.05);
    expect(a.hp).toBeLessThan(1e6);
    expect(b.hp).toBe(1e6);
  });

  it('a player attacking it walks out of the mark toward it, and once out holds the ground until it lands', () => {
    const { g, m } = setup(4);
    tick(g, LEAP_FIRST + 0.1);
    expect(leaping(m)).toBe(true);
    // crouched a few tiles off (out of the player's reach)
    m.x = g.p.x - 4;
    m.y = g.p.y;
    // the player chases its target as usual while still inside the ring...
    g.action = { type: 'attack', monster: m };
    const x0 = g.p.x;
    for (let i = 0; i < 10; i++) (g as unknown as { updatePlayer(dt: number): void }).updatePlayer(0.03);
    expect(g.p.x).toBeLessThan(x0 - 0.1);
    // ...and outside it, does not walk back in while it is coming down
    g.p.x = m.leapX! + leapRadius(m) + 0.6;
    g.path = [];
    const x1 = g.p.x;
    for (let i = 0; i < 10; i++) (g as unknown as { updatePlayer(dt: number): void }).updatePlayer(0.03);
    expect(g.p.x).toBe(x1);
  });

  it('never leaps at a quarry out of reach, in town or past its leash', () => {
    const { g, m } = setup(9);
    m.x = g.p.x - 9;
    tick(g, LEAP_FIRST + 0.2, 0.02, () => {
      m.x = g.p.x - 9; // pinned far away
    });
    expect(leaping(m)).toBe(false);
  });
});

describe('Monsters 5.0: scorch', () => {
  it('embers kindle harmlessly, then burn whoever stands in them; stepping off stops it; they die out', () => {
    const g = game();
    const [x, y] = wildSpot(g, 3);
    g.p.x = x + 3;
    g.p.y = y;
    g.p.hp = 1e9;
    const m = g.spawnLoose(MONSTER['kindlehound'], 32, x, y);
    m.embers = [{ x: g.p.x, y: g.p.y, at: g.now }];
    const hp0 = g.p.hp;
    tick(g, EMBER_KINDLE * 0.9);
    expect(g.p.hp).toBe(hp0);
    expect(burningAt(g.now, m, g.p.x, g.p.y)).toBe(false);
    tick(g, EMBER_KINDLE * 0.2 + 0.05);
    expect(burningAt(g.now, m, g.p.x, g.p.y)).toBe(true);
    const hp1 = g.p.hp;
    expect(hp1).toBeLessThan(hp0);
    // a tick is a fraction of a blow
    expect(hp0 - hp1).toBeLessThanOrEqual(m.dmg * EMBER_MUL + 1);
    tick(g, EMBER_TICK * 2 + 0.05);
    const hp2 = g.p.hp;
    expect(hp2).toBeLessThan(hp1);
    // step off
    g.p.x += EMBER_R + 0.3;
    tick(g, EMBER_TICK * 2 + 0.05);
    expect(g.p.hp).toBe(hp2);
    // dies out
    tick(g, EMBER_LIFE);
    expect(m.embers.length).toBe(0);
    expect(hazardMonsters(g)).not.toContain(m);
  });

  it('after a swing it darts through its quarry and lays a line of embers under its feet', () => {
    const g = game();
    const [x, y] = wildSpot(g, 3);
    g.p.x = x + 1.1;
    g.p.y = y;
    g.p.hp = 1e9;
    const m = g.spawnLoose(MONSTER['kindlehound'], 32, x, y);
    m.target = 'player';
    const side0 = Math.sign(m.x - g.p.x);
    let darted = false;
    tick(g, DART_FIRST + 3.5, 0.02, () => {
      if (m.dartUntil !== undefined) darted = true;
    });
    expect(darted).toBe(true);
    // now on the far side, and embers lie under the player (laid through them)
    expect(Math.sign(m.x - g.p.x)).toBe(-side0);
    expect(m.embers!.some((e) => Math.hypot(e.x - g.p.x, e.y - g.p.y) <= EMBER_R)).toBe(true);
  });

  it('its embers go out when it dies', () => {
    const g = game();
    const [x, y] = wildSpot(g, 1, 2, 2);
    const m = g.spawnLoose(MONSTER['moss_slime'], 3, x, y);
    m.embers = [{ x, y, at: g.now }];
    tick(g, 0.1);
    expect(hazardMonsters(g)).toContain(m);
    g.hitMonster(m, 1e9, 'player');
    g.monsters = g.monsters.filter((q) => !q.dead);
    tick(g, 0.1);
    expect(hazardMonsters(g)).not.toContain(m);
  });

  it('a first-zone slime’s goo stings a new player, never more', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const st = monsterStats(3, MONSTER['moss_slime']);
    expect(st.dmg * EMBER_MUL).toBeLessThan(g.stats.maxHp * 0.05);
  });

  it('colours and timing curves read well', () => {
    expect(emberColor(MONSTER['kindlehound'])).toBe(MONSTER['kindlehound'].accent);
    expect(emberColor(MONSTER['moss_slime'])).toBe(MONSTER['moss_slime'].color);
    expect(emberLook(-1).a).toBe(0);
    expect(emberLook(0).a).toBeGreaterThan(0);
    expect(emberLook(EMBER_KINDLE * 0.5).r).toBeLessThan(1);
    expect(emberLook(EMBER_KINDLE + 0.1)).toEqual({ r: 1, a: 1 });
    expect(emberLook(EMBER_LIFE - 0.05).a).toBeLessThan(0.2);
    expect(emberLook(EMBER_LIFE).a).toBe(0);
  });
});

describe('Monsters 5.0: adventurers read the ground', () => {
  it('step out of a mark they noticed, and off embers', () => {
    const g = game();
    const [x, y] = wildSpot(g, 4);
    const m = g.spawnLoose(MONSTER['troll'], 50, x, y);
    m.target = 'player';
    g.p.x = x + 3;
    g.p.y = y;
    g.p.hp = 1e9;
    tick(g, LEAP_FIRST + 0.1);
    expect(leaping(m)).toBe(true);
    // with full wits everyone in the ring steps out before it lands
    const who = { id: 'x1', x: m.leapX! + 0.2, y: m.leapY! + 0.1 };
    let t = 0;
    while (Math.hypot(who.x - m.leapX!, who.y - m.leapY!) < leapRadius(m) && t < LEAP_WIND) {
      expect(sidestep(g, who, 4, 0.05, 1)).toBe(true);
      t += 0.05;
    }
    expect(t).toBeLessThan(LEAP_WIND * 0.6);
    // with no wits nobody does
    expect(sidestep(g, { id: 'x2', x: m.leapX!, y: m.leapY! }, 4, 0.05, 0)).toBe(false);
    // embers in a line: they step to the side, out of all of them
    const h = g.spawnLoose(MONSTER['kindlehound'], 32, x - 6, y);
    h.embers = [0, 0.5, 1, 1.5].map((k) => ({ x: x - 8 + k, y, at: g.now }));
    tick(g, 0.02);
    const w = { id: 'x3', x: x - 7.25, y };
    for (let i = 0; i < 40 && sidestep(g, w, 4, 0.05, 1); i++);
    expect(h.embers.every((e) => Math.hypot(w.x - e.x, w.y - e.y) > EMBER_R)).toBe(true);
    expect(Math.abs(w.y - y)).toBeGreaterThan(EMBER_R);
  });

  it('adventurers dodge most slams, and still finish their fights against leapers and scorchers (no stalls, no NaN)', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const [x, y] = wildSpot(g, 3);
    g.monsters = g.monsters.filter((m) => Math.hypot(m.x - x, m.y - y) > 25);
    g.p.x = x + 40;
    g.p.y = y;
    const kinds = ['troll', 'fen_leaper', 'kindlehound', 'moss_slime', 'troll', 'kindlehound', 'fen_leaper', 'troll'];
    const foes: Monster[] = kinds.map((id, i) => g.spawnLoose(MONSTER[id], 22, x + (i % 2) * 2, y + (i % 4) - 1));
    const a = g.s.agents.find((q) => q.online) ?? g.s.agents[0];
    a.online = true;
    a.toggleAt = g.now + 1e6; // no logging off mid-fight (which adventurer is picked follows the realm's RNG stream)
    a.x = x + 1;
    a.y = y;
    a.xp.combat = xpForLevel(34);
    // what lands on the adventurer: slams (a full leap blow) and burns (not melee)
    let slams = 0;
    let burns = 0;
    const strike = g.monsterStrike.bind(g);
    g.monsterStrike = (m, ref, dmg, melee = true) => {
      if (ref === a.id && m.def.behavior === 'leap' && dmg === m.dmg * LEAP_MUL) slams++;
      if (ref === a.id && !melee) burns++;
      strike(m, ref, dmg, melee);
    };
    const sim = g.sim as unknown as { runtime(a: unknown): { target: Monster | null } };
    const marked = new Set<number>();
    let leapsAtHer = 0;
    let embersLaid = 0;
    for (let i = 0; i < 12000 && foes.some((m) => !m.dead); i++) {
      a.hp = 1e6;
      a.task = { kind: 'fight', until: g.now + 999 };
      const rt = sim.runtime(a);
      if (!rt.target || rt.target.dead) rt.target = foes.find((m) => !m.dead) ?? null;
      g.update(0.05);
      for (const m of foes) {
        if (m.leapOff !== undefined && !marked.has(m.leapOff) && m.target === a.id) {
          marked.add(m.leapOff);
          leapsAtHer++;
        }
        if (m.embers?.length) embersLaid++;
        expect(Number.isFinite(m.hp)).toBe(true);
        expect(Number.isFinite(m.x) && Number.isFinite(m.y)).toBe(true);
      }
      expect(Number.isFinite(a.hp)).toBe(true);
    }
    expect(foes.every((m) => m.dead)).toBe(true);
    expect(leapsAtHer).toBeGreaterThanOrEqual(3);
    // most marks are read in time (a few are not: they are no perfect players)
    expect(slams).toBeLessThan(leapsAtHer * 0.7);
    // scorchers lay embers under her; whether one ever burns her follows the realm's RNG stream (she steps out)
    expect(embersLaid + burns).toBeGreaterThan(0);
  });

  it('nothing of it is saved: a save taken mid-leap round-trips', () => {
    const g = game();
    const [x, y] = wildSpot(g, 4);
    const m = g.spawnLoose(MONSTER['troll'], 50, x, y);
    m.target = 'player';
    m.embers = [{ x, y, at: g.now }];
    g.p.x = x + 3;
    g.p.y = y;
    g.p.hp = 1e9;
    tick(g, LEAP_FIRST + 0.1);
    expect(leaping(m)).toBe(true);
    const raw = JSON.stringify(g.s);
    expect(raw).not.toContain('leapOff');
    expect(raw).not.toContain('embers');
    const g2 = new Game(migrate(JSON.parse(raw)), SEED);
    for (const q of g2.monsters) expect(leaping(q)).toBe(false);
  });
});
