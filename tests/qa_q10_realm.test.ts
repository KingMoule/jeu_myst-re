// Q10b (docs/design/quests.md "Q10b fixes" §3 and §6): the rotating notices in a chunked realm. The week's riddle is the
// realm's: the same place, hour and item for the server and every client, whatever chunks are awake.
import { REALM_CLOSED_QUESTS } from '../src/data/quests';
import { describe, expect, it } from 'vitest';
import { RIDDLE_SITES } from '../src/data/questrites';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { GOAL_ORDER } from '../src/game/goals';
import { WEEK_ID, WEEK_LEN, weekRiddle } from '../src/game/notices';
import { accept, offer, questStatus, sanitizeQuests } from '../src/game/quests';
import { HARNESS_START, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';

const cfg = harnessRealm();
/** A chunked game standing at the start hub (its chunks awake at once). */
const mk = () => new Game(harnessState('Q', 1), 7, cfg, buildHarnessWorld(cfg, HARNESS_START));
/** A chunked game walked over to a place, its chunks awake. */
const walkTo = (id: string) => {
  const g = mk();
  const spot = g.world.placeSpot!(id, true)!;
  g.p.x = spot.x + 0.5;
  g.p.y = spot.y + 2.5;
  for (let i = 0; i < 90; i++) g.update(1 / 30);
  return g;
};
/** A chunked game walked over to the Drowned Shrine. */
const atShrine = () => walkTo('mf_shrine');

describe('Q10b: the notices of a chunked realm', () => {
  it('only the places round the player are awake (why the riddle must not read world.places)', () => {
    const ids = mk().world.places.map((p) => p.id);
    expect(ids).toContain('gw_cairn');
    expect(ids).not.toContain('mf_shrine');
  });

  // Game a at the hub; game b moved beside placeSpot('mf_shrine', true) (y + 2.5) and updated 90 ticks of 1/30, until
  // its places hold mf_shrine. For weeks 0-23: equal `def`, x and y; more than 3 different places among them.
  it('W1.3: the riddle of every week is the same at the hub and at the Drowned Shrine', () => {
    const a = mk();
    const b = atShrine();
    expect(a.world.places.map((p) => p.id)).not.toContain('mf_shrine');
    expect(b.world.places.map((p) => p.id)).toContain('mf_shrine');
    expect(b.world.places.map((p) => p.id)).not.toContain('gw_cairn');
    const places = new Set<string>();
    for (let w = 0; w < 24; w++) {
      const ra = weekRiddle(a, w)!;
      const rb = weekRiddle(b, w)!;
      expect(ra).not.toBeNull();
      expect(rb).not.toBeNull();
      expect(rb.def).toEqual(ra.def);
      expect([rb.x, rb.y]).toEqual([ra.x, ra.y]);
      places.add(ra.site.place);
    }
    expect(places.size).toBeGreaterThan(3);
  });
  // placeSpot('mf_shrine', true) is the tile of the awake place in b's world.places; every RIDDLE_SITES place but
  // ar_beacon has a spot; 'ar_beacon', 'nope' and 'constructor' give null.
  it('W1.3: placeSpot finds a sleeping place, its exact tile, and nothing for a place the realm lacks', () => {
    const a = mk();
    expect(a.world.places.map((p) => p.id)).not.toContain('mf_shrine');
    expect(a.world.placeSpot!('mf_shrine')).not.toBeNull();
    const awake = atShrine().world.places.find((p) => p.id === 'mf_shrine')!;
    expect(a.world.placeSpot!('mf_shrine', true)).toEqual({ x: awake.x, y: awake.y });
    for (const s of RIDDLE_SITES) if (s.place !== 'ar_beacon') expect(a.world.placeSpot!(s.place), s.place).not.toBeNull();
    for (const id of ['ar_beacon', 'nope', 'constructor']) {
      expect(a.world.placeSpot!(id), id).toBeNull();
      expect(a.world.placeSpot!(id, true), id).toBeNull();
    }
  });
  // Past the guided goals, Combat 60, C4 in `quests.d`, in the first week whose riddle's place is asleep at the hub.
  it('W2.2: a riddle set at a sleeping place can be taken from the hub; authored quests keep the awake look', () => {
    /** Past the guided goals, at Combat 60, the book's first page done. */
    const ready = (g: Game) => {
      g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
      g.p.xp.combat = xpForLevel(60);
      g.p.quests = sanitizeQuests(g.p);
      g.p.quests.d.push('q_bread_bristles');
      return g;
    };
    const g = ready(mk());
    const awake = () => g.world.places.map((p) => p.id);
    let week = 0;
    while (week < 100 && awake().includes(weekRiddle(g, week)!.site.place)) week++;
    g.s.time = WEEK_LEN * week + 100;
    const place = weekRiddle(g, week)!.site.place;
    expect(awake()).not.toContain(place);
    expect(questStatus(g, WEEK_ID)).toBe('available');
    expect(offer(g).map((d) => d.id)).toContain(WEEK_ID);
    expect(accept(g, WEEK_ID)).toBe(true);
    expect(questStatus(g, WEEK_ID)).toBe('active');
    expect(awake()).not.toContain(place);

    // (C1 is closed on the realm until its stockade is: opened here for the look at its site)
    REALM_CLOSED_QUESTS.delete('q_palisade');
    // C1 needs the Stilt Lantern: the realm has one, but its chunk sleeps, so it is not on offer from the hub
    expect(g.world.placeSpot!('mf_lantern')).not.toBeNull();
    expect(awake()).not.toContain('mf_lantern');
    expect(questStatus(g, 'q_palisade')).toBe('locked');
    expect(offer(g).map((d) => d.id)).not.toContain('q_palisade');
    expect(accept(g, 'q_palisade')).toBe('That quest is not on offer.');
    // (only the sleeping lantern keeps it out: with its chunk awake the same book offers it)
    const there = ready(walkTo('mf_lantern'));
    expect(there.world.places.map((p) => p.id)).toContain('mf_lantern');
    expect(questStatus(there, 'q_palisade')).toBe('available');
  });
});
