// Far things on a chunked realm: `world.stations` and `world.places` hold only what the awake chunks brought. What a player is
// offered, pointed at and told comes from the realm's plan, so it is the same wherever they stand and whoever else is about.
import { describe, expect, it } from 'vitest';
import { PLACE, PLACES } from '../src/data/places';
import { QUEST, QUESTS, REALM_CLOSED_QUESTS } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { GOAL_TARGETS, findTarget } from '../src/game/goalmarker';
import { GOAL_ORDER } from '../src/game/goals';
import { addMat, countMat } from '../src/game/inventory';
import { WEEK_ID, WEEK_LEN, firstSolver, noticePosted, noticesCatchUp, postedNotices, weekRiddle } from '../src/game/notices';
import { ensurePlaces } from '../src/game/places';
import { STAND_IN, accept, handOverBlock, handOverTo, questStatus, sanitizeQuests, stepZones } from '../src/game/quests';
import { HARNESS_START, buildHarnessWorld, harnessRealm, harnessState, type RealmGameWorld } from '../src/game/realm/harness';
import { placeHint } from '../src/ui/chatplaces';

const cfg = harnessRealm();
const world = (g: Game) => g.world as unknown as RealmGameWorld;
const plan = buildHarnessWorld(cfg, HARNESS_START).big.plan;
/** A character past every guided goal, at 60 in every skill, whose game begins at (x, y): only the chunks round it are awake. */
function at(x: number, y: number): Game {
  const st = harnessState('Q', 1);
  st.player.x = x + 0.5;
  st.player.y = y + 0.5;
  const g = new Game(st, 7, cfg, buildHarnessWorld(cfg, HARNESS_START));
  expect(Math.hypot(g.p.x - x, g.p.y - y)).toBeLessThan(2);
  g.p.goalsDone = GOAL_ORDER.map((q) => q.id);
  for (const k in g.p.xp) g.p.xp[k as keyof typeof g.p.xp] = xpForLevel(60);
  g.p.quests = sanitizeQuests(g.p);
  return g;
}
const atHub = (id: string) => {
  const h = plan.hub(id)!;
  return at(h.musterX, h.musterY);
};
const atPlace = (id: string) => {
  const w = buildHarnessWorld(cfg, HARNESS_START);
  const s = w.placeSpot(id, true)!;
  const [x, y] = w.approachTile(s.x, s.y, s.x, s.y + 3)!;
  return at(x, y);
};
/** Every open hub, and by each open land's quest places. */
const VIEWS: Record<string, () => Game> = {
  ...Object.fromEntries(plan.hubs().filter((h) => h.woven).map((h) => [h.id, () => atHub(h.id)])),
  ...Object.fromEntries(['gw_cairn', 'mf_skiff', 'mf_shrine', 'mf_lantern', 'ar_forge'].map((id) => [id, () => atPlace(id)])),
};
/** Every station id a hub of the realm can have (the croft's gate apart). */
const STATIONS = ['forge', 'workbench', 'hearth', 'alembic', 'market', 'vault', 'guildhall', 'lodge', 'tannery', 'yard', 'vendor', 'contracts', 'board', 'runestone', 'field'];
const book = (g: Game) => QUESTS.map((q) => q.id).filter((id) => questStatus(g, id) === 'available').sort();

describe('the quests of a chunked realm', () => {
  it('the same character is offered the same quests at every hub and by every quest place', () => {
    const seen = Object.fromEntries(Object.entries(VIEWS).map(([k, make]) => [k, book(make())]));
    // (the proof is only one if the views differ in what is awake)
    const awake = new Set(Object.values(VIEWS).map((make) => world(make()).places.map((p) => p.id).join()));
    expect(awake.size).toBeGreaterThan(4);
    for (const k in seen) expect(seen[k], k).toEqual(seen.brindlehollow);
  }, 60_000);

  it('what is on offer: every quest not held closed whose places stand in open lands', () => {
    // (B2-14: q_gate_sticks and q_light_owed, the residents' quests, are offered too: the capital's town is in the realm)
    // (quests2.md: and the residents' eight; first-lands.md: and the three first of the people outside the walls; quests5.md: and the first of its two lanes; wild2.md: and the wild's)
    expect(book(atHub('scorchwell'))).toEqual(['q_clean_enough', 'q_cold_morning', 'q_crate_off_gullwick', 'q_drowned_asks', 'q_fair_day', 'q_feathers_opinion', 'q_fire_that_keeps', 'q_gate_sticks', 'q_hook_by_the_door', 'q_laid_table', 'q_left_over', 'q_light_owed', 'q_listen_first', 'q_looping_hand', 'q_masons_debt', 'q_names_in_tin', 'q_no_name', 'q_not_even_the_smell', 'q_old_patient', 'q_pot_with_a_lid', 'q_red_hour', 'q_ring_company', 'q_slow_to_let_go', 'q_three_answers', 'q_three_clean', 'q_threefold', 'q_tibs_list', 'q_truer_note', 'q_twenty_three', 'q_twice_lost', 'q_what_weir_keeps']);
    const g = atHub('brindlehollow');
    for (const id of REALM_CLOSED_QUESTS) expect(questStatus(g, id), id).toBe('locked');
  }, 20_000);

  it('a place of a closed land and a station the realm has not keep their quest away; the land opens, its quest comes', () => {
    const g = atHub('brindlehollow');
    const w = world(g);
    expect(w.big.plan.isWoven('J')).toBe(false);
    const closed = [...REALM_CLOSED_QUESTS];
    REALM_CLOSED_QUESTS.clear();
    try {
      // (Whitewold's sleeper; Scorchwell's own counter and the Old Beacon are the solo map's)
      for (const id of ['q_sleepers_count', 'q_borrowed_beat', 'q_kiln_letters', 'q_door_below']) expect(questStatus(g, id), id).toBe('locked');
      w.big.plan.weave('J');
      for (const id of ['q_sleepers_count', 'q_borrowed_beat']) expect(questStatus(g, id), id).toBe('available');
      for (const id of ['q_kiln_letters', 'q_door_below']) expect(questStatus(g, id), id).toBe('locked');
    } finally {
      closed.forEach((id) => REALM_CLOSED_QUESTS.add(id));
    }
  }, 20_000);

  it('asking makes and wakes no chunk', () => {
    const g = atHub('scorchwell');
    const w = world(g);
    const before = w.awakeChunks().join();
    const rec = w.big.store.rec;
    let made = 0;
    w.big.store.rec = function (this: unknown, id: number) {
      made++;
      return rec.call(w.big.store, id);
    } as typeof rec;
    for (const q of QUESTS) questStatus(g, q.id);
    for (const id of ['forge', 'yard', 'homestead', 'field']) w.stationNear(id, g.p.x, g.p.y);
    w.big.store.rec = rec;
    expect(made).toBe(0);
    expect(w.awakeChunks().join()).toBe(before);
  }, 20_000);
});

describe('the plan and the ground agree', () => {
  it('what the plan says stands in each hub, the closed ones too, is what its ground holds; met, its own tile', () => {
    for (const h of plan.hubs()) {
      const w = buildHarnessWorld(cfg, HARNESS_START);
      for (const r of w.big.plan.regions()) if (!r.woven) w.big.plan.weave(r.id);
      const inHub = (s: { x: number; y: number } | null) => !!s && Math.abs(s.x - h.x) <= h.safe && Math.abs(s.y - h.y) <= h.safe;
      const said = STATIONS.filter((id) => inHub(w.stationNear(id, h.x, h.y)));
      w.followPoints([[h.x, h.y]], Infinity);
      const here = w.stations.filter((s) => s.id !== 'homestead' && inHub(s));
      expect(said, h.id).toEqual(STATIONS.filter((id) => here.some((s) => s.id === id)));
      for (const id of said) {
        const at = w.stationNear(id, h.x, h.y)!;
        expect(here.some((s) => s.id === id && s.x === at.x && s.y === at.y && s.name === at.name), `${id} at ${h.id}`).toBe(true);
      }
    }
  }, 60_000);

  it("a drawn town's services are pointed at by their doors before anyone has been there", () => {
    const far = world(atHub('gullwick'));
    const h = far.big.plan.hubs().find((q) => q.id === 'brindlehollow')!;
    const met = buildHarnessWorld(cfg, HARNESS_START);
    met.followPoints([[h.x, h.y]], Infinity);
    const here = met.stations.filter((s) => s.id !== 'homestead' && Math.abs(s.x - h.x) <= h.safe && Math.abs(s.y - h.y) <= h.safe);
    expect(here.length).toBeGreaterThan(8);
    for (const s of here) expect(far.stationNear(s.id, h.x, h.y), s.id).toMatchObject({ x: s.x, y: s.y, name: s.name });
  }, 60_000);

  it('siteOpen: the stations of open hubs, the croft, the places of open lands; nothing else', () => {
    const w = world(atHub('gullwick'));
    for (const id of STATIONS) expect(w.siteOpen(id), id).toBe(true);
    expect(w.siteOpen('homestead')).toBe(true);
    const shut = PLACES.map((p) => p.id).filter((id) => !w.siteOpen(id)).sort();
    expect(shut).toEqual(PLACES.map((p) => p.id).filter((id) => id === 'ar_beacon' || PLACE[id].zone === 4 || !w.placeSpot(id)).sort());
    expect(shut).toContain('ww_harp');
    for (const id of ['scorch_factor', 'nope', 'constructor', '__proto__', '']) expect(w.siteOpen(id), id).toBe(false);
  }, 20_000);
});

describe('what points at far things', () => {
  const mark = (g: Game, spec: Parameters<typeof findTarget>[0]) =>
    findTarget(spec, { px: g.p.x, py: g.p.y, nodes: g.world.nodes, stations: g.world.stations, stationAt: (id) => g.world.stationNear!(id, g.p.x, g.p.y), monsters: g.monsters });

  it('the marker finds every station a goal names from an open hub, the nearest one, its hub met or not', () => {
    const g = atHub('sallowmere');
    expect(g.world.stations.some((s) => s.id === 'yard')).toBe(false);
    const cap = plan.hub('brindlehollow')!;
    for (const [goal, spec] of Object.entries(GOAL_TARGETS)) {
      if (!('station' in spec)) continue;
      const t = mark(g, spec);
      expect(t?.kind, goal).toBe('station');
    }
    const yard = mark(g, { station: 'yard' })!;
    expect(yard.label).toBe("Mason's Yard");
    expect(Math.hypot(yard.x - cap.x, yard.y - cap.y)).toBeLessThan(cap.safe);
    // (its own hearth, not the capital's)
    expect(mark(g, { station: 'hearth' })!.dist).toBeLessThan(plan.hub('sallowmere')!.safe * 2);
  }, 20_000);

  it("a 'zone' arrow is found from the plan: no chunk made (the page stood still for seconds), never into a closed land", () => {
    for (const hub of ['brindlehollow', 'lampwrights_landing']) {
      const g = atHub(hub);
      const w = world(g);
      const p = w.big.plan;
      const rec = w.big.store.rec;
      let made = 0;
      w.big.store.rec = function (this: unknown, id: number) {
        made++;
        return rec.call(w.big.store, id);
      } as typeof rec;
      const to = [1, 2, 3].map((z) => findTarget({ zone: [z] }, { px: g.p.x, py: g.p.y, nodes: [], stations: [], monsters: [], zoneAt: (x, y) => w.farZoneAt(x, y), mapW: w.mapW, mapH: w.mapH }));
      w.big.store.rec = rec;
      expect(made, hub).toBe(0);
      const here = w.zoneAt(g.p.x, g.p.y);
      to.forEach((t, i) => {
        if (i + 1 === here) return expect(t, `${hub} ${i + 1}`).toBeNull();
        expect(w.zoneAt(t!.x, t!.y), `${hub} ${i + 1}`).toBe(i + 1);
        expect(p.isWoven(p.regionAt(t!.x, t!.y)), `${hub} ${i + 1}`).toBe(true);
      });
    }
  }, 20_000);

  it("a 'zone' step names the land of its own place from anywhere", () => {
    for (const make of [() => atHub('brindlehollow'), () => atHub('scorchwell')]) {
      const g = make();
      expect(stepZones(g, QUEST.q_twice_lost, QUEST.q_twice_lost.steps[0])).toEqual([2]);
      expect(stepZones(g, QUEST.q_threefold, QUEST.q_threefold.steps[0])).toEqual([3]);
    }
  }, 20_000);

  it('a place name in chat tells the way to a place on their map, and to a station of the town, though both sleep', () => {
    const g = atHub('scorchwell');
    expect(g.world.places.map((p) => p.id)).not.toContain('mf_shrine');
    expect(placeHint(g, 'place:mf_shrine')!.ping).toBe(false);
    ensurePlaces(g.actor.mine).seen.push('mf_shrine');
    const h = placeHint(g, 'place:mf_shrine')!;
    expect([h.ping, h.lines[1]]).toEqual([true, expect.stringMatching(/^\d+ tiles .* of you$/)]);
    expect(placeHint(g, "site:yard")!.lines[1]).toMatch(/^\d+ tiles .* of you$/);
  }, 20_000);

  it("the cook takes the cakes at the Hearth one stands by, the capital's met or not", () => {
    const g = atHub('sallowmere');
    const T = 'q_laid_table';
    expect(accept(g, T)).toBe(true);
    const step = QUEST[T].steps.length - 1;
    Object.assign(g.p.quests!.a[T], { s: step, who: STAND_IN });
    const near = g.world.stations.find((s) => s.id === 'hearth')!;
    g.p.x = near.x + 0.5;
    g.p.y = near.y + 1.5;
    addMat(g.p.inv, 'food_honeycake', 3);
    expect(handOverBlock(g, T)).toBeNull();
    // someone else wakes the capital: its Hearth comes first in the list
    const cap = plan.hub('brindlehollow')!;
    world(g).followPoints([[g.p.x, g.p.y], [cap.musterX, cap.musterY]], Infinity);
    expect(g.world.stations.find((s) => s.id === 'hearth')).not.toBe(near);
    expect(handOverBlock(g, T)).toBeNull();
    expect(handOverTo(g, T)).toBe(true);
    expect(countMat(g.p.inv, 'food_honeycake')).toBe(0);
  }, 20_000);
});

describe("the week's riddle", () => {
  it('one set in a closed land is not posted nor on offer; every other is, from anywhere; the riddles themselves do not move', () => {
    const g = atHub('scorchwell');
    let shut = 0;
    let open = 0;
    for (let w = 0; w < 40; w++) {
      g.s.time = WEEK_LEN * w + 100;
      const r = weekRiddle(g, w)!;
      const ok = r.site.place !== 'ww_harp';
      ok ? open++ : shut++;
      expect(noticePosted(g, WEEK_ID), `week ${w}: ${r.site.place}`).toBe(ok);
      expect(postedNotices(g).some((d) => d.id === WEEK_ID)).toBe(ok);
      expect(questStatus(g, WEEK_ID)).toBe(ok ? 'available' : 'locked');
    }
    expect(Math.min(shut, open)).toBeGreaterThan(0);
  }, 20_000);

  // (startFolk peoples a new realm with a catch-up: an unposted riddle had a first solver there)
  it('no adventurer solves one that is not posted while nobody looks', () => {
    const g = atHub('scorchwell');
    g.sim.people();
    const solver = (place: (p: string) => boolean) => {
      const w = Array.from({ length: 40 }, (_, i) => i).find((i) => place(weekRiddle(g, i)!.site.place))!;
      const r = weekRiddle(g, w)!;
      g.s.time = WEEK_LEN * w + 100;
      g.s.questRealm = { first: {} };
      for (const a of g.s.agents) (a.bag[r.item] = 1), (a.xp.combat = xpForLevel(r.site.band[0]));
      noticesCatchUp(g, 86400);
      return firstSolver(g.s, w);
    };
    expect(solver((p) => p === 'ww_harp')).toBeNull();
    expect(solver((p) => p !== 'ww_harp')).not.toBeNull();
  }, 60_000);
});
