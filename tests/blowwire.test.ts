// The shared realm's page shows blows as they fall: a creature draws back just before each of its own (never for one
// that does not come), people swing when their blow lands. What the server adds for it, and what that costs.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { SOLO_REF, charOf } from '../src/game/actor';
import { SEND_HZ, ViewEncoder } from '../src/game/realm/wire';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { RealmView, bindGame, untilBlow } from '../src/net/realmview';
import { WIND_UP, bodyPose, follow, moveOf, newGait, newPose, sinceBlow, windUp } from '../src/render/bodylang';

const HZ = 20;
const FRAMES = 3; // a page frame every sixtieth of a second

/** Ground with nothing safe or quiet about. */
const openGround = (g: Game): [number, number] => {
  const o = g.monsters.find((m) => !m.dead && [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7]].every(([dx, dy]) => !g.world.safeAt(m.x + dx, m.y + dy) && !g.quietGround(m.x + dx, m.y + dy)));
  if (!o) throw new Error('no open ground');
  return [o.x, o.y];
};

/** A server's game with `n` plain melee creatures about its players, and a page of it with a late wire. */
function stage(n: number) {
  const g = new Game(newGame('Wick', 3202), 3202);
  const [x, y] = openGround(g);
  const ch = newGame('Bryn', 1).player;
  const b = g.addActor('bryn', 'p:Bryn', ch);
  const all = g.monsters.filter((m) => !m.dead && !m.boss && !m.elite && !m.def.ranged && !m.lurk).slice(0, n);
  g.monsters = all;
  all.forEach((m, i) => {
    m.def = { ...m.def, behavior: undefined, aggro: 0 };
    m.x = m.homeX = x + Math.cos(i) * 0.9;
    m.y = m.homeY = y + Math.sin(i) * 0.9;
    m.hp = m.maxHp = 1e6;
    m.target = i % 2 ? b.ref : SOLO_REF;
    m.atkTimer = (i * 1.6) / n;
  });
  for (const a of [g.actor, b]) {
    const c = charOf(g, a);
    c.x = x;
    c.y = y;
  }
  const cfg = harnessRealm();
  const pg = new Game(harnessState('Page', 7), 7, cfg, buildHarnessWorld(cfg));
  const v = new RealmView();
  let clock = 0;
  v.clock = () => clock;
  const enc = new ViewEncoder(g, () => ({}));
  v.apply({ t: 'snap', d: JSON.parse(JSON.stringify(enc.snap())) });
  const { step } = bindGame(pg, v, { send: () => {} });
  return { g, b, x, y, pg, v, enc, step, all, at: (t: number) => void (clock = t) };
}

describe('blows on the realm page', () => {
  it('a creature draws back before its blows, at whomever it strikes, and for none that does not come', () => {
    const s = stage(6);
    const { g } = s;
    // the true blows: a timer that starts over
    const blows = new Map<number, number[]>(s.all.map((m) => [m.id, []]));
    const drawn = new Map<number, { from: number; to: number; deep: number }[]>(s.all.map((m) => [m.id, []]));
    const gaits = new Map(s.all.map((m) => [m.id, newGait(m.x, m.y)]));
    const queue: { t: number; d: unknown }[] = [];
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const t0 = g.now;
    let left = 0;
    let late = 0;
    for (let i = 0; i < HZ * 60; i++) {
      const t = i / HZ;
      g.s.time = t0 + t;
      for (const a of [g.actor, s.b]) charOf(g, a).hp = 1e6;
      // now and then the quarries step out of reach, and are followed
      if (i % (HZ * 7) === HZ * 5) {
        left++;
        // (about to strike as their quarry goes: nobody can know, the server neither)
        late += s.all.filter((m) => m.atkTimer > 0 && m.atkTimer < WIND_UP + 0.15).length;
        for (const a of [g.actor, s.b]) charOf(g, a).x = s.x + (left % 2 ? 3.2 : 0);
      }
      const was = s.all.map((m) => m.atkTimer);
      g.updateMonsters(1 / HZ);
      s.all.forEach((m, k) => m.atkTimer > was[k] && blows.get(m.id)!.push(t));
      if (i % (HZ / SEND_HZ) === 0) queue.push({ t: t + 0.01 + rnd() * 0.05, d: JSON.parse(JSON.stringify(s.enc.delta())) });
      for (let f = 0; f < FRAMES; f++) {
        const now = t + f / (HZ * FRAMES);
        s.at(now);
        while (queue.length && queue[0].t <= now) s.v.apply({ t: 'd', d: queue.shift()!.d });
        s.step(1 / (HZ * FRAMES));
        for (const m of s.pg.monsters) {
          const b = gaits.get(m.id)!;
          const mv = moveOf(m.def.shape);
          follow(b, m.x, m.y, 1 / (HZ * FRAMES), mv.stride);
          const p = bodyPose(b, { ...mv, lean: 0, rock: 0 }, 0, 0, newPose());
          windUp(p, b, m.target ? m.atkTimer : Infinity, 1, 1 / (HZ * FRAMES));
          const deep = b.back;
          const l = drawn.get(m.id)!;
          const last = l[l.length - 1];
          if (deep < 0.02) continue;
          if (last && now - last.to < 0.05) ((last.to = now), (last.deep = Math.max(last.deep, deep)));
          else l.push({ from: now, to: now, deep });
        }
      }
    }
    let real = 0;
    let shown = 0;
    let false_ = 0;
    for (const m of s.all) {
      const bs = blows.get(m.id)!;
      const ds = drawn.get(m.id)!.filter((d) => d.deep > 0.4);
      // (the first is not foretold; the ones on arrival come at once, in solo too)
      for (let k = 1; k < bs.length; k++) if (bs[k] - bs[k - 1] < 1.75) (real++, (shown += +ds.some((d) => d.from < bs[k] + 0.12 && d.to > bs[k] - 0.12)));
      for (const d of ds) if (!bs.some((b) => b > d.from - 0.12 && b < d.to + 0.2)) false_++;
    }
    console.log(`blows foretold ${shown} of ${real}, drawn back for none ${false_} (quarry gone at the last moment: ${late})`);
    expect(real).toBeGreaterThan(100);
    expect(shown / real).toBeGreaterThan(0.95);
    expect(false_).toBeLessThanOrEqual(late);
  }, 60_000);

  it('costs a few bytes a blow, and nothing for whoever is not fighting', () => {
    const s = stage(40);
    const bare = new ViewEncoder(s.g, () => ({}));
    bare.snap();
    const t0 = s.g.now;
    let more = 0;
    let blows = 0;
    const secs = 32;
    for (let i = 0; i < HZ * secs; i++) {
      s.g.s.time = t0 + i / HZ;
      for (const a of [s.g.actor, s.b]) charOf(s.g, a).hp = 1e6;
      const was = s.all.map((m) => m.atkTimer);
      s.g.updateMonsters(1 / HZ);
      s.all.forEach((m, k) => m.atkTimer > was[k] && blows++);
      if (i % (HZ / SEND_HZ)) continue;
      const timers = s.all.map((m) => m.atkTimer);
      const u = (e: ViewEncoder) => JSON.stringify(e.delta().u ?? '').length;
      const full = u(s.enc);
      s.all.forEach((m) => (m.atkTimer = 0));
      more += full - u(bare);
      s.all.forEach((m, k) => (m.atkTimer = timers[k]));
    }
    console.log(`40 creatures all fighting: ${blows / secs} blows/s, ${(more / secs).toFixed(0)} bytes/s more, ${(more / blows).toFixed(1)} a blow`);
    expect(blows).toBeGreaterThan(500);
    expect(more / blows).toBeLessThan(12);
    // idle ones: not a byte
    s.all.forEach((m) => ((m.target = null), (m.atkTimer = 1.5)));
    s.enc.delta();
    s.all.forEach((m) => (m.atkTimer = 1.6));
    expect(s.enc.delta().u).toBeUndefined();
  }, 60_000);

  it('holds the draw-back while the word of a blow may still be on its way, not longer', () => {
    expect(untilBlow(0.1)).toBe(0.1);
    expect(untilBlow(-0.1)).toBeGreaterThan(0);
    expect(untilBlow(-0.1)).toBeLessThan(WIND_UP / 10);
    expect(untilBlow(-0.5)).toBe(-1);
    // on the move: after its quarry, no blow yet
    expect(untilBlow(0.1, 0.05)).toBe(-1);
    expect(untilBlow(1.5, 0.05)).toBe(1.5);
  });

  it("the character's own weapon strikes when their blow lands", () => {
    const s = stage(1);
    const id = s.all[0].id;
    s.v.apply({ t: 'd', d: { k: 2, time: s.g.now, me: { ac: ['attack', id] } } });
    s.step(1 / 60);
    expect(s.pg.atkTimer).toBeLessThanOrEqual(0);
    s.v.apply({ t: 'd', d: { k: 3, time: s.g.now, ev: [['e', 'sfx', 'hit']] } });
    expect(s.pg.atkTimer).toBeCloseTo(s.pg.stats.atkInterval, 6);
    s.step(0.1);
    expect(s.pg.atkTimer).toBeCloseTo(s.pg.stats.atkInterval - 0.1, 6);
  });

  it("an adventurer's weapon strikes when their foe's health falls, or as it dies, and not in between", () => {
    const s = stage(1);
    const m = s.all[0];
    const look = ['#8b2e2e', '#2b1d0e', '#f1c6a5', 'sword', 0, 0];
    const send = (d: object) => (s.v.apply({ t: 'd', d: { time: s.g.now, ...d } }), s.step(1 / 60));
    send({ k: 2, fk: { a: [[4, 'Tarn', Math.round(m.x * 16), Math.round(m.y * 16), 100, 3, 2, m.id, ...look]] } });
    const rt = () => s.pg.sim.rt.get('a4')!;
    expect(rt().target?.id).toBe(m.id);
    for (let i = 0; i < 200; i++) s.step(1 / 60);
    expect(rt().timer).toBeLessThan(0);
    send({ k: 3, u: [m.id, 2, 500] });
    expect(rt().timer).toBeCloseTo(rt().stats.atkInterval, 6);
    for (let i = 0; i < 200; i++) s.step(1 / 60);
    send({ k: 4, del: [m.id], fk: { u: [[4, Math.round(m.x * 16), Math.round(m.y * 16), 100, 0, 0]] } });
    expect(rt().target).toBeNull();
    expect(rt().timer).toBeCloseTo(rt().stats.atkInterval, 6);
  });

  it('a swing is struck through though the blow ended the fight; a timer of other work is no blow', () => {
    const b = newGait(0, 0);
    expect(sinceBlow(b, 1, true, 10)).toBeGreaterThan(1);
    expect(sinceBlow(b, 0.02, true, 11)).toBeGreaterThan(1);
    expect(sinceBlow(b, 1.4, false, 11.1)).toBe(0);
    expect(sinceBlow(b, 1.4, false, 11.2)).toBeCloseTo(0.1, 6);
    expect(sinceBlow(b, 3, false, 12)).toBeCloseTo(0.9, 6);
  });
});

