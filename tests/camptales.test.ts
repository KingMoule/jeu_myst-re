import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, exportSave, newGame } from '../src/game/save';
import { SETTLE, campPose, campSites, campSleepers, pitchCamp, seatPos, type RoadCamp } from '../src/game/roadcamps';
import { TALE_AFTER, TALE_GAP, TALE_PIN_FOR, TALE_WINDOW, campTale, compass, gatherTales, taleRuntime, talePin, tell } from '../src/game/camptales';
import { TALE_LINES } from '../src/data/camptales';
import { CAMP_KIND, ZONES } from '../src/data/monsters';
import { WORLD_BOSSES } from '../src/data/worldbosses';
import { ensureWorldBoss } from '../src/game/worldboss';
import { xpForLevel } from '../src/data/skills';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import type { AgentState } from '../src/game/state';

const BASE = 1_797_000_000_000 - (1_797_000_000_000 % DAY_CYCLE_MS);
const DUSK = BASE + 0.63 * DAY_CYCLE_MS;

function game() {
  const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
  g.wallClock = () => DUSK;
  g.s.time = 5000;
  return g;
}

function isolate(g: Game, n: number): AgentState[] {
  const keep = g.s.agents.slice(0, n);
  for (const a of g.s.agents) {
    a.toggleAt = g.now + 1e9;
    a.quitAt = Infinity;
    a.online = keep.includes(a);
    a.deeds = [];
  }
  g.s.nextAgentAt = Infinity;
  for (const a of keep) {
    (g.sim as any).runtime(a);
    a.xp.combat = xpForLevel(30);
    (g.sim as any).restat(a);
    a.hp = g.sim.stats(a).maxHp;
    a.task = { kind: 'idle', until: g.now + 1e6 };
    const art = g.sim.rt.get(a.id)!;
    art.path = [];
    art.target = null;
  }
  g.monsters.length = 0;
  for (const sp of g.world.spawners) sp.nextAt = Infinity;
  g.s.rift.opensAt = Infinity;
  g.s.rift.active = false;
  return keep;
}

function staged(g: Game, i: number, members: AgentState[]): RoadCamp {
  const c = pitchCamp(g, i, members, true)!;
  for (const a of members) [a.x, a.y] = seatPos(c, c.seats.get(a.id)!);
  c.lit = g.now;
  c.raidAt = Infinity;
  return c;
}

const run = (g: Game, seconds: number, fps = 20) => {
  for (let i = 0; i < seconds * fps; i++) g.update(1 / fps);
};

describe('Adventurers × map 3: camp tales', () => {
  it('compass words and sentence filling', () => {
    expect(compass(0, 0, 10, 0)).toBe('to the east');
    expect(compass(0, 0, 0, -10)).toBe('to the north');
    expect(compass(0, 0, -10, 10)).toBe('to the south-west');
    expect(tell('{far} {dir}. {x} ok', { far: 'not far', dir: 'to the east', x: 'bob' })).toBe('Not far to the east. Bob ok');
    for (const lines of Object.values(TALE_LINES)) expect(lines.length).toBeGreaterThan(0);
  });

  it('tales come only from real recent events, and point at real places', () => {
    const g = game();
    const [a, b] = isolate(g, 2);
    const site = campSites(g.world)[0];
    // nothing happened: at most a quiet-night pointer at a real ruin or stone ring
    for (const t of gatherTales(g, site.x, site.y)) {
      expect(t.kind).toBe('place');
      expect([...g.world.rings, ...g.world.ruins].some((r) => r.x + 0.5 === t.pin!.x && r.y + 0.5 === t.pin!.y)).toBe(true);
    }
    // deeds the sim writes on real events
    const camp = g.world.camps[0];
    const kind = CAMP_KIND[camp.zone];
    g.sim.recordDeed(a, 'Slew the elite Grimtooth.');
    g.sim.recordDeed(b, `Cleared the ${kind.name} in ${ZONES[camp.zone].name}.`);
    g.sim.recordDeed(b, 'Lost the caravan to Fen Leapers in Mirefen.');
    g.sim.recordDeed(a, 'Bought 3x Pine Log for 9g.'); // not news
    a.deeds!.push({ t: g.now - TALE_WINDOW - 10, text: 'Slew the elite Oldnews.' }); // too old
    const ruin = g.world.ruins[0];
    if (ruin) g.sim.recordDeed(a, `Unearthed a Graven Lintel-Shard in the old-realm ruins of ${ZONES[ruin.z].name}.`);
    // an open rift and a world boss kill
    Object.assign(g.s.rift, { active: true, x: 150, y: 60, zone: 2, bossName: 'Vexmaw' });
    const wb = WORLD_BOSSES[0];
    ensureWorldBoss(g.s).kills.unshift({ t: g.now, boss: wb.id, zone: wb.zone, top: [b.name], n: 3 });
    const tales = gatherTales(g, site.x, site.y);
    const kinds = tales.map((t) => t.kind);
    for (const k of ['elite', 'camp', 'plunder', 'rift', 'wboss'] as const) expect(kinds).toContain(k);
    if (ruin) expect(kinds).toContain('relic');
    expect(tales.some((t) => String(t.vars.mob).includes('Oldnews'))).toBe(false);
    expect(tales.filter((t) => t.kind === 'elite')).toHaveLength(1);
    const cl = tales.find((t) => t.kind === 'camp')!;
    expect(cl.who).toBe(b.id);
    expect(g.world.camps.some((c) => c.zone === camp.zone && c.x + 0.5 === cl.pin!.x && c.y + 0.5 === cl.pin!.y)).toBe(true);
    expect(tales.find((t) => t.kind === 'rift')!.pin).toMatchObject({ x: 150, y: 60 });
    // the rift (and the boss) come first
    expect([...tales].sort((x, y) => y.score - x.score)[0].kind).toBe('rift');
  });

  it('a price spike on the post is news', () => {
    const g = game();
    isolate(g, 1);
    const snap = (t: number, p: number) => ({ t, supply: 0, faucet: 0, sink: 0, index: 1, prices: { log_pine: p, ore_copper: 5 } });
    g.s.history = { snaps: [snap(1, 4), snap(2, 4), snap(3, 5), snap(4, 9)], nextAt: 0, lastIn: 0, lastOut: 0 };
    const m = gatherTales(g, 100, 100).find((t) => t.kind === 'market')!;
    expect(m.vars).toMatchObject({ now: 9, was: 4 });
    g.s.history.snaps[3].prices.log_pine = 4.5;
    expect(gatherTales(g, 100, 100).some((t) => t.kind === 'market')).toBe(false);
  });

  it('by a lit fire someone sitting up tells the player a tale, once, and marks the place on the map', () => {
    const g = game();
    const on = isolate(g, 3);
    const c = staged(g, 0, on.slice(0, 2));
    g.sim.recordDeed(on[2], 'Slew the elite Grimtooth.');
    g.sim.recordDeed(on[2], `Cleared the ${CAMP_KIND[1].name} in ${ZONES[1].name}.`);
    g.p.x = c.x;
    g.p.y = c.y + 2;
    run(g, TALE_AFTER + 3);
    const rt = taleRuntime(g);
    expect(rt.tales).toBe(1);
    expect(c.told).toBe(true);
    const line = g.chat.find((m) => on.slice(0, 2).some((a) => a.name === m.from) && (m.text.includes('Grimtooth') || m.text.includes(CAMP_KIND[1].name)));
    expect(line).toBeTruthy();
    expect(line!.text).toContain(on[2].name);
    if (line!.text.includes(CAMP_KIND[1].name)) {
      // the cleared camp is marked on the map
      expect(talePin(g)?.label).toBe(`the ${CAMP_KIND[1].name}`);
      expect(g.chat.some((m) => m.text.includes('on your map'))).toBe(true);
    }
    // once per camp, and a realm-wide pause before the next fire's tale
    run(g, 10);
    expect(rt.tales).toBe(1);
    expect(campTale(g, c.x, c.y, on.slice(0, 2))).toBeNull();
    g.s.time += TALE_GAP + 1;
    const left = gatherTales(g, c.x, c.y).filter((t) => !rt.told.has(t.key));
    expect(left).toHaveLength(1);
    // nobody tells their own news
    expect(campTale(g, c.x, c.y, [on[2]])).toBeNull();
    expect(campTale(g, c.x, c.y, on.slice(0, 2))?.key).toBe(left[0].key);
    // the same news is never told twice
    g.s.time += TALE_GAP + 1;
    expect(campTale(g, c.x, c.y, on.slice(0, 2))).toBeNull();
  });

  it('a tale pin fades with time, or once the player walks up to it', () => {
    const g = game();
    const on = isolate(g, 2);
    Object.assign(g.s.rift, { active: true, x: g.p.x + 40, y: g.p.y, zone: 1, bossName: 'Vexmaw' });
    const t = campTale(g, g.p.x, g.p.y, on);
    expect(t?.kind).toBe('rift');
    expect(talePin(g)).toMatchObject({ y: g.p.y, label: 'a rift' });
    run(g, 2);
    expect(g.chat.some((m) => on.some((a) => a.name === m.from) && m.text.includes('to the east'))).toBe(true);
    g.p.x += 39;
    expect(talePin(g)).toBeNull();
    const rt = taleRuntime(g);
    rt.pin = { x: 0, y: 0, label: 'x', until: g.now + TALE_PIN_FOR };
    g.s.time += TALE_PIN_FOR + 1;
    expect(talePin(g)).toBeNull();
  });

  it('a quiet realm tells nothing; nothing is saved', () => {
    const g = game();
    const on = isolate(g, 2);
    g.sim.recordDeed(on[1], 'Slew the elite Grimtooth.');
    const before = exportSave(g.s);
    (g.sim as any).quiet = true;
    expect(g.sim.isQuiet).toBe(true);
    expect(campTale(g, 0, 0, [on[0]])).toBeNull();
    (g.sim as any).quiet = false;
    expect(exportSave(g.s)).toBe(before);
  });

  it('only the first sitting camper carries the sleepers in their tag', () => {
    const g = game();
    const on = isolate(g, 4);
    const c = staged(g, 0, on);
    c.lit = g.now - SETTLE - 1;
    const poses = on.map((a) => campPose(g, a)?.kind);
    expect(poses).toEqual(['sit', 'sit', 'lie', 'lie']);
    expect(on.map((a) => campSleepers(g, a))).toEqual([2, 0, 0, 0]);
  });
});
