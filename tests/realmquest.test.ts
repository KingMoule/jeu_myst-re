// Quests on the realm point at the right place: a 'zone' step names the realm's own land (or keeps its silence when its
// text hides the place), the realm map draws the tracked quest's marker, a hunt step marks the nearest lair of its beasts,
// and nothing starts a fight in the clearing of the Answering Reeds. A headless game on the harness realm.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { REALM_QUEST } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import { WILD_LANDS } from '../src/data/wildlands';
import { Game } from '../src/game/game';
import { GOALS } from '../src/game/goals';
import { markerTarget, shownMarker } from '../src/game/goaltarget';
import { abandon, claim, pinQuest, questLands, sanitizeQuests, stepHides, stepLands } from '../src/game/quests';
import { BigWorld } from '../src/game/realm/bigworld';
import { RealmGameWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { RealmPlan } from '../src/game/realm/plan';
import { newGame } from '../src/game/save';
import { hudArea } from '../src/ui/questbook';
import { goalPinAt } from '../src/ui/realmmap';

const CRATE = 'q_crate_off_gullwick';
let g: Game;
let solo: Game;
const cfg = harnessRealm();
beforeAll(() => {
  const big = new BigWorld(new RealmPlan({ seed: cfg.seed, mapW: cfg.mapW, mapH: cfg.mapH, chunk: cfg.chunk, genVersion: cfg.genVersion }), cfg);
  g = new Game(harnessState('Probe', 7), 7, cfg, new RealmGameWorld(big));
  g.p.xp.combat = xpForLevel(14);
  g.p.goalsDone = GOALS.map((x) => x.id); // (a guided goal's marker comes first)
  solo = new Game(newGame('T', 4242), 4242);
}, 120_000);
afterAll(() => vi.restoreAllMocks());

const def = (id: string) => REALM_QUEST[id];
const lands = (id: string, i: number) => stepLands(g, def(id), def(id).steps[i])!;
const named = (id: string, i: number) => lands(id, i).lands.map((l) => l.name);
/** `id` running at step `s`, pinned. */
function run(on: Game, id: string, s: number) {
  const q = (on.p.quests ??= { d: [], a: {}, j: [], f: {} } as never);
  q.a = { [id]: { s, n: 0, t: 1 } as never };
  expect(pinQuest(on, id)).toBe(true);
}
const put = (x: number, y: number) => {
  g.p.x = x + 0.5;
  g.p.y = y + 1.5;
};

describe('a step names the land it plays in', () => {
  it("by the realm's own names, never a solo zone's", () => {
    expect(named('q_palisade', 3)).toEqual(['Mirefen']);
    expect(named('q_gate_sticks', 0)).toEqual(['Briarholt']);
    expect(named('q_held_to_straw', 0)).toEqual(['Briarholt']);
    expect(named('q_kiln_letters', 3)).toEqual(['Ashen Reach']);
    expect(named('q_star_under_hammer', 2)).toEqual(['Kilnback Ridges']);
    expect(named('q_second_sack', 0)).toEqual(['Brindle Vale']);
    // a site that its text names is marked itself
    expect(lands('q_shoulder_high', 0).spot).toBe('fl_rub');
    expect(lands('q_threefold', 0)).toMatchObject({ spot: 'ar_forge', lands: [{ name: 'Ashen Reach' }] });

    const open = new Set(g.world.landsOf!([0, 1, 2, 3, 4]).map((l) => l.name));
    for (const d of Object.values(REALM_QUEST))
      for (const [i, st] of d.steps.entries()) if (st.mark === 'zone') for (const n of named(d.id, i)) expect(open.has(n), `${d.id} ${i}: ${n}`).toBe(true);
  });

  it('a step that hides its place says nothing: no name, no marker, not even on the card', () => {
    const silent = Object.values(REALM_QUEST).flatMap((d) => d.steps.flatMap((st, i) => (st.mark === 'zone' && stepHides(d, st) ? [`${d.id} ${i}`] : [])));
    expect(silent.sort()).toEqual(
      [
        ...['q_red_hour', 'q_drowned_asks', 'q_twice_lost', 'q_looping_hand', 'q_light_owed', 'q_light_kept', 'q_no_name', 'q_old_patient', 'q_twenty_three', 'q_three_answers'].map((id) => `${id} 0`),
        ...['q_feathers_opinion 0', 'q_not_even_the_smell 0', 'q_cold_note 0', 'q_ring_company 1', 'q_button_short 0', 'q_button_short 1', 'q_button_short 2'],
        ...['q_light_past_the_wall 4', 'q_holds_water 5'],
      ].sort(),
    );
    for (const s of silent) {
      const [id, i] = s.split(' ');
      expect(lands(id, +i), s).toEqual({ lands: [], here: [] });
      run(g, id, +i);
      expect([hudArea(g, id), shownMarker(g)?.spec], s).toEqual([undefined, undefined]);
    }
    expect(questLands(g, def('q_red_hour'))).toEqual([]);
  });

  it('the pin: "Head to" from afar, "Somewhere here" once in it; the solo game as it was', () => {
    run(g, 'q_palisade', 3);
    put(g.world.towns![0].x, g.world.towns![0].y);
    expect(hudArea(g, 'q_palisade')).toEqual({ icon: '🧭', text: 'Head to the Mirefen', here: false });
    const to = markerTarget(g, shownMarker(g)!.spec!)!;
    expect(to.label).toContain('Mirefen');
    expect(g.world.landAt!(to.x, to.y)).toBe('Mirefen');
    // the arrow leads into that very land, and rests once there
    put(Math.floor(to.x), Math.floor(to.y));
    expect(hudArea(g, 'q_palisade')).toEqual({ icon: '📍', text: 'Somewhere here, in the Mirefen', here: true });
    expect(shownMarker(g)?.spec).toBeUndefined();

    for (const [id, i] of [['q_palisade', 3], ['q_red_hour', 0]] as const) expect(stepLands(solo, def(id), def(id).steps[i])).toBeNull();
  });
});

describe('a pin whose quest is over', () => {
  it('set aside or finished, it points nowhere; an old save with such a pin loads without it', () => {
    for (const over of ['aside', 'claimed'] as const) {
      run(g, CRATE, 0);
      put(g.world.towns![0].x, g.world.towns![0].y);
      expect(shownMarker(g)?.spec, over).toBeDefined();
      if (over === 'aside') expect(abandon(g, CRATE)).toBe(true);
      else {
        g.p.quests!.a[CRATE].s = def(CRATE).steps.length;
        expect(claim(g, CRATE)).toBe(true);
      }
      expect([g.p.quests!.pin, shownMarker(g)?.spec], over).toEqual([undefined, undefined]);
      // as a version that let it stand would have saved it
      const old = JSON.parse(JSON.stringify(g.p)) as Game['p'];
      (old.quests as { pin?: string }).pin = CRATE;
      expect(sanitizeQuests(old).pin, over).toBeUndefined();
    }
    g.p.quests!.d = []; // (still to be done, for what follows)
  });
});

describe('the realm map draws the goal', () => {
  const W = 800;
  const H = 600;
  const inside = ([x, y, w, h]: number[]) => x >= 0 && y >= 0 && x + w <= W && y + h <= H;
  it('the pinned quest has a target to draw: about there from afar, its very place once near', () => {
    run(g, CRATE, 0);
    const reeds = g.world.placeSpot!('wl_reeds', true)!;
    const off = () => {
      const to = markerTarget(g, shownMarker(g)!.spec!)!;
      return Math.hypot(to.x - reeds.x, to.y - reeds.y);
    };
    put(g.world.towns![0].x, g.world.towns![0].y);
    g.update(0.1);
    expect(off()).toBeLessThan(32);
    put(reeds.x + 12, reeds.y);
    g.update(0.1);
    expect(off()).toBeLessThan(1);
  });
  it('a step of an openly named place always has one, from the town and from the far shore', () => {
    for (const town of [g.world.towns![0], g.world.towns!.at(-1)!]) {
      put(town.x, town.y);
      g.update(0.1);
      for (const d of Object.values(REALM_QUEST))
        for (const [i, st] of d.steps.entries()) {
          if (st.mark !== 'zone' || !lands(d.id, i).lands.length) continue;
          run(g, d.id, i);
          const spec = shownMarker(g)?.spec;
          const here = lands(d.id, i).here.includes(g.world.landAt!(g.p.x, g.p.y));
          if (!spec) expect(here, `${d.id} ${i}: no marker, so it is here`).toBe(true);
          else expect(markerTarget(g, spec), `${d.id} ${i} from ${town.x},${town.y}`).not.toBeNull();
        }
    }
  });
  it('stands on its place in view, hangs under it by the top rim', () => {
    const pin = goalPinAt(400, 300, W, H);
    expect([pin.x, pin.y, pin.turn, pin.up]).toEqual([400, 300, null, -1]);
    expect(goalPinAt(400, 12, W, H)).toMatchObject({ turn: null, up: 1 });
  });
  it('becomes a dart inside the rim, pointing the way, when its place is panned out of view', () => {
    for (const [x, y] of [[-4000, 300], [4000, 310], [400, -900], [420, 9000], [-50, -50], [5000, 5000]]) {
      const pin = goalPinAt(x, y, W, H);
      expect(inside(pin.box), `${x},${y}`).toBe(true);
      expect(pin.turn).toBeCloseTo(Math.atan2(y - pin.y, x - pin.x), 6);
    }
  });
});

describe('the Answering Reeds', () => {
  /** What a level-14 hero loses in a minute's rest at the spot. */
  function rest(sec: number) {
    const at = g.world.placeSpot!('wl_reeds', true)!;
    let lost = 0;
    let deaths = 0;
    const count = () => (deaths += 1);
    g.on('death', count);
    (g.roster[0] as unknown as { rt: { invuln: number } }).rt.invuln = 0;
    g.p.hp = g.stats.maxHp;
    let was = g.p.hp;
    for (let t = 0; t < sec; t += 0.1) {
      put(at.x, at.y);
      g.update(0.1);
      if (g.p.hp < was) lost += was - g.p.hp;
      was = g.p.hp;
    }
    return { lost, deaths };
  }
  it('killed a hero at rest while its beasts could start a fight there; now they leave the clearing alone', () => {
    expect(WILD_LANDS.find((d) => d.id === 'wl_reeds')?.still).toBe(6);
    const calm = rest(90);
    expect(calm).toEqual({ lost: 0, deaths: 0 });
    const spy = vi.spyOn(g, 'quietGround').mockReturnValue(false); // (as it was)
    const before = rest(90);
    spy.mockRestore();
    expect(before.lost).toBeGreaterThan(g.stats.maxHp / 2);
  }, 120_000);
  it('only that clearing is still', () => {
    const at = g.world.placeSpot!('wl_reeds', true)!;
    expect([g.quietGround(at.x + 0.5, at.y + 0.5), g.quietGround(at.x + 0.5, at.y + 6), g.quietGround(at.x + 0.5, at.y + 8)]).toEqual([true, true, false]);
    const lamp = g.world.placeSpot!('wl_lamp', true)!;
    expect(g.quietGround(lamp.x, lamp.y)).toBe(false);
  });
});

describe('the hunt of that quest', () => {
  it('marks the nearest lair of its beasts', () => {
    const lamp = g.world.placeSpot!('wl_lamp', true)!;
    put(lamp.x, lamp.y);
    run(g, CRATE, 1);
    expect(shownMarker(g)?.spec).toEqual({ haunt: 'whinhare' });
    let to = markerTarget(g, { haunt: 'whinhare' });
    for (let i = 0; i < 60 && !to; i++) to = markerTarget(g, { haunt: 'whinhare' });
    expect(to?.label).toBe('Whinhare');
    expect(Math.hypot(to!.x - g.p.x, to!.y - g.p.y)).toBeLessThan(200);
    const x = Math.floor(to!.x);
    const y = Math.floor(to!.y);
    // a true lair of the realm stands there
    expect((g.world as RealmGameWorld).big.spawnersIn(x - 1, y - 1, x + 2, y + 2).some((s) => s.def.id === 'whinhare')).toBe(true);
  });
});
