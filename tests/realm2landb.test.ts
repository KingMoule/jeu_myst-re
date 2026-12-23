import { describe, expect, it } from 'vitest';
import { BEHAVIOR_HINTS, MONSTER, MONSTERS, REALM2_MONSTERS } from '../src/data/monsters';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import { LUNGE_FIRST, LUNGE_FIRST_MUL, LUNGE_MUL, LUNGE_R, LUNGE_WIDE_EVERY, LUNGE_WIDE_R, LUNGE_WIND, burrowed, inRipples, lungeWindup, SHELL_LOSS, SHELL_MUL, SHELL_TIME, SNAP_EVERY, SNAP_MUL, SNAP_R, SNAP_WIND, hazardMonsters, holdOff, inSnapRing, shellShut, snapWindup } from '../src/game/behaviors';
import { Game, type Monster } from '../src/game/game';
import { SIGNATURE_CHANCE, realm2Kinds, realm2Level, signatureOf, spawnRealm2 } from '../src/game/regionals';
import { newGame } from '../src/game/save';
import { rollSpecialDrop } from '../src/game/sets';
import { T, World } from '../src/game/world';
import { PIKE_BURST, posed, shellLeft } from '../src/render/hazards';
import { PIKE_ROWS, SNAPPER_ROWS } from '../src/render/sprites';

// Realm 2.0's content lane, land B (docs/design/map2.md §2.12): the Reedback Snapper (Shell-up). A region-tagged kind
// the solo game never meets.

const SEED = 5151;
const SNAP = 'reedback_snapper';

function wildSpot(g: Game, hw = 6, hh = 4): [number, number] {
  const w = g.world as World;
  const ground = (x: number, y: number) => {
    const t = w.tile(x, y);
    return t !== T.WATER && t !== T.DEEP && t !== T.WALL && t !== T.LAVA && !w.safeAt(x, y) && w.zoneAt(x, y) === 1;
  };
  for (const sp of w.spawners) {
    if (w.zoneAt(sp.x, sp.y) !== 1) continue;
    let ok = true;
    for (let dy = -hh; dy <= hh && ok; dy++) for (let dx = -hw; dx <= hw && ok; dx++) ok = ground(sp.x + dx, sp.y + dy);
    if (!ok) continue;
    for (let dy = -hh; dy <= hh; dy++) for (let dx = -hw; dx <= hw; dx++) w.solid[w.idx(sp.x + dx, sp.y + dy)] = 0;
    return [sp.x + 0.5, sp.y + 0.5];
  }
  throw new Error('no open spot');
}

function setup(dx = 1, id = SNAP) {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  for (const a of g.s.agents) a.online = false;
  const [x, y] = wildSpot(g);
  g.p.x = x + dx;
  g.p.y = y;
  g.p.hp = 1e9;
  g.p.xp.combat = xpForLevel(60);
  g.quietGround = () => false;
  const m = spawnRealm2(g, id, x, y);
  m.target = 'player';
  m.hp = m.maxHp = 1e7;
  const log: { m: Monster; dmg: number; at: number }[] = [];
  const strike = g.monsterStrike.bind(g);
  g.monsterStrike = (mm, ref, dmg, melee = true) => {
    log.push({ m: mm, dmg, at: g.now });
    strike(mm, ref, dmg, melee);
  };
  const floats: string[] = [];
  const float = g.floatSeen.bind(g);
  g.floatSeen = ((...a: Parameters<Game['floatSeen']>) => {
    floats.push(String(a[2]));
    return float(...a);
  }) as Game['floatSeen'];
  return { g, m, x, y, log, floats };
}

function tick(g: Game, secs: number, dt = 0.02) {
  for (let t = 0; t < secs - 1e-9; t += dt) {
    g.s.time += dt;
    g.updateMonsters(dt);
  }
}

/** A blow that takes a little under a tenth of `setup`'s snapper: the second creaks its shell, the third shuts it. */
const BLOW = 1e6;

/** Land the blows that shut its shell (three of BLOW), returning the health each took. */
function shut(g: Game, m: Monster): number[] {
  m.hp = m.maxHp;
  const took: number[] = [];
  for (let k = 0; k < 3; k++) {
    const hp = m.hp;
    g.hitMonster(m, BLOW, 'player');
    took.push(hp - m.hp);
  }
  return took;
}

describe('Realm 2.0, land B: the Reedback Snapper (data)', () => {
  it('a new kind region-tagged to land B, in its band, with its trick and hint; the solo game never meets it', () => {
    const d = MONSTER[SNAP];
    expect(d.realm).toBe('realm2');
    expect(d.region).toBe('B');
    expect(d.band).toEqual([4, 12]);
    expect(d.regional).toBeUndefined();
    expect(d.behavior).toBe('shellup');
    expect(BEHAVIOR_HINTS.shellup.length).toBeGreaterThan(20);
    expect(realm2Kinds('B')[0].id).toBe(SNAP);
    expect(realm2Level(d)).toBe(8);
    expect(MONSTERS.some((m) => m.id === SNAP)).toBe(false);
    // appended: earlier Realm 2.0 ids keep their places (chunk records index this list)
    const ids = REALM2_MONSTERS.map((x) => x.id);
    expect(ids.slice(6, 8)).toEqual([SNAP, 'gristlejaw']);
    for (const dr of d.drops) expect(dr.chance).toBeGreaterThan(0);
  });
});

describe('Realm 2.0: the Reedback Snapper shuts its shell (Shell-up)', () => {
  it('it creaks first (the warning), then shuts at SHELL_LOSS of its health with a glint: blows then glance off, no bite', () => {
    const { g, m, floats } = setup();
    g.hitMonster(m, BLOW, 'player');
    expect(shellShut(g.now, m)).toBe(false);
    g.hitMonster(m, BLOW, 'player');
    expect(floats.some((f) => f.includes('creaks'))).toBe(true);
    expect(shellShut(g.now, m)).toBe(false);
    const open = m.hp;
    g.hitMonster(m, BLOW, 'player');
    const full = open - m.hp; // the blow that shuts it still lands whole
    expect(shellShut(g.now, m)).toBe(true);
    expect(floats.some((f) => f.startsWith('shell shut'))).toBe(true);
    expect(hazardMonsters(g)).toContain(m);
    expect(shellLeft(g.now, m)).toBeCloseTo(1, 2);
    const before = m.hp;
    g.hitMonster(m, BLOW, 'player');
    expect(before - m.hp).toBeLessThan(full * SHELL_MUL * 1.6);
    expect(before - m.hp).toBeLessThan(full * 0.5);
    // shut: it holds still and never bites, its quarry right beside it
    const hp = g.p.hp;
    const [mx, my] = [m.x, m.y];
    tick(g, SHELL_TIME - 0.2);
    expect(g.p.hp).toBe(hp);
    expect([m.x, m.y]).toEqual([mx, my]);
    // then it opens and fights again
    tick(g, 0.4);
    expect(shellShut(g.now, m)).toBe(false);
  });

  it('blows on a shut shell do not count toward the next shutting', () => {
    const { g, m } = setup();
    shut(g, m);
    for (let k = 0; k < 5; k++) g.hitMonster(m, BLOW, 'player');
    tick(g, SHELL_TIME + 0.1);
    expect(shellShut(g.now, m)).toBe(false);
    g.hitMonster(m, BLOW, 'player');
    g.hitMonster(m, BLOW, 'player');
    expect(shellShut(g.now, m)).toBe(false);
    g.hitMonster(m, BLOW, 'player');
    expect(shellShut(g.now, m)).toBe(true);
  });

  it('a fast weapon shuts it no more often than a slow one of the same damage a second; one huge blow only creaks it', () => {
    const fight = (every: number) => {
      const { g, m } = setup(1);
      let shuts = 0;
      let was = false;
      let blows = 0;
      // 2.5% of its health a second, struck once each `every` s, waiting out each shut shell
      for (let t = 0; t < 40 && !m.dead; t += every) {
        if (!shellShut(g.now, m)) {
          g.hitMonster(m, m.maxHp * 0.025 * every, 'player');
          blows++;
        }
        if (shellShut(g.now, m) && !was) shuts++;
        was = shellShut(g.now, m);
        tick(g, every);
      }
      return { shuts, blows };
    };
    const [fast, slow] = [fight(0.4), fight(2)];
    expect(fast.blows).toBeGreaterThan(slow.blows * 3);
    expect(slow.shuts).toBeGreaterThan(0);
    expect(Math.abs(fast.shuts - slow.shuts)).toBeLessThanOrEqual(1);
    const { g, m, floats } = setup();
    g.hitMonster(m, m.maxHp * SHELL_LOSS * 2, 'player');
    expect(shellShut(g.now, m)).toBe(false);
    expect(floats.some((f) => f.includes('creaks'))).toBe(true);
    g.hitMonster(m, 100, 'player');
    expect(shellShut(g.now, m)).toBe(true);
  });

  it('a readable first: its first shuttings never snap; the third of a fight opens with a snap (ring, then a hit)', () => {
    const { g, m, log } = setup(1);
    for (let n = 1; n < SNAP_EVERY; n++) {
      shut(g, m);
      expect(m.shellSnap).toBeFalsy();
      expect(snapWindup(g.now, m)).toBe(-1);
      tick(g, SHELL_TIME + 0.1);
    }
    expect(log.length).toBe(0);
    shut(g, m);
    expect(m.shellSnap).toBe(true);
    // the ring shows faint (0) from the shutting, filling only over the shell's last SNAP_WIND
    expect(snapWindup(g.now, m)).toBe(0);
    expect(inSnapRing(g, g.p.x, g.p.y)).toBe(true);
    tick(g, SHELL_TIME - SNAP_WIND + 0.3);
    expect(snapWindup(g.now, m)).toBeGreaterThan(0.2);
    expect(log.length).toBe(0);
    tick(g, SNAP_WIND);
    expect(log.length).toBe(1);
    expect(log[0].dmg).toBeCloseTo(m.dmg * SNAP_MUL, 5);
  });

  it('the safe answer: step out of the ring before it opens and the snap finds nothing', () => {
    const { g, m, log } = setup(1);
    for (let n = 1; n < SNAP_EVERY; n++) {
      shut(g, m);
      tick(g, SHELL_TIME + 0.1);
    }
    shut(g, m);
    g.p.x = m.x + SNAP_R + 0.4;
    expect(inSnapRing(g, g.p.x, g.p.y)).toBe(false);
    // the auto-attack holds off outside the ring rather than walk back into it
    expect(holdOff(g, m, g.p.x, g.p.y)).toBe(true);
    tick(g, SHELL_TIME + 0.1);
    expect(log.length).toBe(0);
  });

  it('a new fight starts its count afresh, and a solo game spawns none', () => {
    const { g, m } = setup();
    g.hitMonster(m, BLOW, 'player');
    g.hitMonster(m, BLOW, 'player');
    m.target = null;
    tick(g, 0.1);
    expect(m.shellLost).toBeUndefined();
    const solo = new Game(newGame('T', SEED), SEED);
    for (let k = 0; k < 200; k++) solo.update?.(0.05);
    expect(solo.monsters.some((x) => x.def.id === SNAP)).toBe(false);
  });
});

const PIKE = 'gristlejaw';

describe('Realm 2.0: Gristlejaw, the delta pike (Bank Lunge)', () => {
  it('spawns as land B\'s regional elite: named, at band top +2', () => {
    const d = MONSTER[PIKE];
    expect(d.region).toBe('B');
    expect(d.regional?.title).toBe('Gristlejaw');
    expect(d.behavior).toBe('lunge');
    expect(realm2Level(d)).toBe(14);
    expect(MONSTERS.some((m) => m.id === PIKE)).toBe(false);
    const { m } = setup(1, PIKE);
    expect(m.name).toBe('Gristlejaw');
    expect(m.elite?.mods).toEqual([]);
  });

  it('sinks while ripples ring its quarry\'s spot (unseen, unstruck), then bursts up there: a gentler first lunge', () => {
    const { g, m, log } = setup(3, PIKE);
    const [px, py] = [g.p.x, g.p.y];
    tick(g, LUNGE_FIRST + 0.05);
    expect(m.lungeOff).toBeDefined();
    expect(burrowed(m)).toBe(true);
    expect([m.lungeX, m.lungeY]).toEqual([px, py]);
    expect(inRipples(g, px, py)).toBe(true);
    expect(hazardMonsters(g)).toContain(m);
    const hp = m.hp;
    g.hitMonster(m, 1000, 'player');
    expect(m.hp).toBe(hp);
    tick(g, LUNGE_WIND - 0.3);
    expect(lungeWindup(g.now, m)).toBeGreaterThan(0.6);
    expect(log.length).toBe(0);
    tick(g, 0.4);
    expect(log.length).toBe(1);
    expect(log[0].dmg).toBeCloseTo(m.dmg * LUNGE_FIRST_MUL, 5);
    expect(burrowed(m)).toBe(false);
    expect(Math.hypot(m.x - px, m.y - py)).toBeLessThan(0.01);
  });

  it('the safe answer: out of the ripples when they break, the lunge finds nothing', () => {
    const { g, m, log } = setup(3, PIKE);
    tick(g, LUNGE_FIRST + 0.05);
    g.p.x = m.lungeX! + LUNGE_R + 0.4;
    expect(inRipples(g, g.p.x, g.p.y)).toBe(false);
    tick(g, LUNGE_WIND);
    expect(log.length).toBe(0);
  });

  it('later lunges hit harder; every third of a fight rings wide (step further)', () => {
    const { g, m, log, x, y } = setup(3, PIKE);
    const seen: { wide: boolean; dmg: number }[] = [];
    for (let n = 0; n < LUNGE_WIDE_EVERY; n++) {
      // wait for the next dive, then stand just outside the narrow rim
      for (let k = 0; k < 600 && m.lungeOff === undefined; k++) tick(g, 0.02);
      expect(m.lungeOff).toBeDefined();
      const wide = !!m.lungeWide;
      g.p.x = m.lungeX! + LUNGE_R + 0.3;
      g.p.y = m.lungeY!;
      const before = log.length;
      tick(g, LUNGE_WIND + 0.05);
      seen.push({ wide, dmg: log.length > before ? log[log.length - 1].dmg : 0 });
      // back by its home (a lunge carries it along: never past its leash)
      g.p.x = x + 3;
      g.p.y = y;
    }
    expect(seen.map((x) => x.wide)).toEqual([false, false, true]);
    expect(seen[0].dmg).toBe(0);
    expect(seen[1].dmg).toBe(0);
    expect(seen[2].dmg).toBeCloseTo(m.dmg * LUNGE_MUL, 5);
    expect(LUNGE_WIDE_R).toBeGreaterThan(LUNGE_R + 0.3);
  });
});

describe('Realm 2.0: a dive whose quarry is lost', () => {
  it('its quarry, an adventurer, dies or logs off while it is under: no burst, no blow, it surfaces where it sank', () => {
    for (const lose of ['dead', 'gone'] as const) {
      const { g, m, log } = setup(3, PIKE);
      const a = g.s.agents[0];
      Object.assign(a, { online: true, x: g.p.x, y: g.p.y, hp: 1e6 });
      m.target = a.id;
      // (the monster alone: the sim would walk the adventurer off)
      tick(g, LUNGE_FIRST + 0.05);
      expect(m.lungeOff).toBeDefined();
      const at = [m.x, m.y];
      if (lose === 'dead') a.hp = 0;
      else a.online = false;
      let far = 0;
      for (let k = 0; k < 90; k++) {
        m.target ??= a.id; // (still its quarry at the burst, whatever the chase makes of it)
        tick(g, 0.02);
        far = Math.max(far, Math.hypot(m.x - at[0], m.y - at[1]));
      }
      expect(m.lungeOff).toBeUndefined();
      expect(burrowed(m)).toBe(false);
      expect(log.length).toBe(0);
      expect(far).toBeLessThan(1.5);
    }
  });
});

describe('Realm 2.0: The Undertooth, Gristlejaw\'s signature', () => {
  const ID = 'u_undertooth';
  const kills = (n: number, id: string, killer: (g: Game) => string) => {
    const { g } = setup(2, PIKE);
    let got = 0;
    const said: string[] = [];
    g.on('chat', (c) => said.push(c.text));
    for (let i = 0; i < n; i++) {
      g.monsters = [];
      g.loot = [];
      const m = spawnRealm2(g, id, g.p.x + 1, g.p.y);
      const who = killer(g);
      g.hitMonster(m, m.maxHp * 2, who);
      expect(m.dead).toBe(true);
      got += g.loot.filter((l) => l.entry?.kind === 'item' && l.entry.item.uniqueId === ID).length;
    }
    return { g, got, said };
  };

  it('only Gristlejaw carries it; it is no part of the general pool', () => {
    expect(signatureOf(PIKE)?.id).toBe(ID);
    expect(REALM2_MONSTERS.filter((d) => signatureOf(d.id)).map((d) => d.id)).toEqual([PIKE]);
    const r = new RNG(9);
    for (let i = 0; i < 20000; i++) expect(rollSpecialDrop(r, 40, 'rift')?.uniqueId).not.toBe(ID);
  });

  it('a player\'s kills turn it up now and then, with a loot line; another regional never does', () => {
    const { got, said } = kills(150, PIKE, () => 'player');
    expect(got).toBeGreaterThan(150 * SIGNATURE_CHANCE * 0.5);
    expect(got).toBeLessThan(150 * SIGNATURE_CHANCE * 1.6);
    expect(said.filter((t) => t === 'Gristlejaw left you its own prize: [The Undertooth].').length).toBe(got);
    expect(kills(60, 'hackthorn', () => 'player').got).toBe(0);
  });

  it('an adventurer who brings it down can take it, and it is noted among their deeds', () => {
    const { g, got } = kills(40, PIKE, (g) => {
      const a = g.s.agents[0];
      a.online = true;
      a.hp = 1e6;
      return a.id;
    });
    expect(got).toBe(0);
    expect(JSON.stringify(g.s.agents[0])).toContain('Took [The Undertooth] from Gristlejaw.');
  });
});

describe('Realm 2.0, land B: the pair wear their own shapes', () => {
  it('well-formed pixel art: a snapper plodding, shut and agape; a pike cruising and on end', () => {
    expect(MONSTER[SNAP].shape).toBe('snapper');
    expect(MONSTER[PIKE].shape).toBe('pike');
    const ok = /^[.cCaeHnlws]+$/;
    for (const frames of [SNAPPER_ROWS, PIKE_ROWS]) {
      for (const rows of frames) {
        expect(rows.length).toBe(frames[0].length);
        for (const r of rows) {
          expect(r.length).toBe(16);
          expect(r).toMatch(ok);
        }
        expect(rows.join('').replace(/\./g, '').length).toBeGreaterThan(50);
      }
      expect(new Set(frames.map((f) => f.join(''))).size).toBe(frames.length);
    }
    expect(SNAPPER_ROWS.length).toBe(4);
    expect(PIKE_ROWS.length).toBe(3);
  });

  it('frames follow the tricks: shut, then agape as a snapping shell opens; on end just after a burst', () => {
    const s = setup(1);
    expect(posed(s.m, s.g.now, 0)).toBe(-1);
    s.m.shellUntil = s.g.now + SHELL_TIME;
    expect(posed(s.m, s.g.now, 0)).toBe(2);
    s.m.shellSnap = true;
    expect(posed(s.m, s.g.now, 0)).toBe(2);
    s.m.shellUntil = s.g.now + 0.1;
    expect(posed(s.m, s.g.now, 0)).toBe(3);
    const { g, m } = setup(3, PIKE);
    tick(g, LUNGE_FIRST + 0.05);
    expect(posed(m, g.now, 0)).toBe(-1);
    tick(g, LUNGE_WIND + 0.05);
    expect(m.lungeOff).toBeUndefined();
    expect(posed(m, g.now, 0)).toBe(2);
    tick(g, PIKE_BURST);
    expect(posed(m, g.now, 0)).toBe(-1);
  });
});
