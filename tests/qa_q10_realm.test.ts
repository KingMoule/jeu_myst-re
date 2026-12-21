// Q10b (docs/design/quests.md "Q10b fixes" §3 and §6): the rotating notices in a chunked realm. The week's riddle is the
// realm's: the same place, hour and item for the server and every client, whatever chunks are awake.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { HARNESS_START, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';

const cfg = harnessRealm();
/** A chunked game standing at the start hub (its chunks awake at once). */
const mk = () => new Game(harnessState('Q', 1), 7, cfg, buildHarnessWorld(cfg, HARNESS_START));

describe('Q10b: the notices of a chunked realm', () => {
  it('only the places round the player are awake (why the riddle must not read world.places)', () => {
    const ids = mk().world.places.map((p) => p.id);
    expect(ids).toContain('gw_cairn');
    expect(ids).not.toContain('mf_shrine');
  });

  // Game a at the hub; game b moved beside placeSpot('mf_shrine', true) (y + 2.5) and updated 90 ticks of 1/30, until
  // its places hold mf_shrine. For weeks 0-23: equal `def`, x and y; more than 3 different places among them.
  it.todo('W1.3: the riddle of every week is the same at the hub and at the Drowned Shrine');
  // placeSpot('mf_shrine', true) is the tile of the awake place in b's world.places; every RIDDLE_SITES place but
  // ar_beacon has a spot; 'ar_beacon', 'nope' and 'constructor' give null.
  it.todo('W1.3: placeSpot finds a sleeping place, its exact tile, and nothing for a place the realm lacks');
  // Past the guided goals, Combat 60, C4 in `quests.d` (as qa_q10_notices `book`): in the first week whose riddle's place
  // is asleep at the hub, questStatus(WEEK_ID) is 'available' and accept is true; q_palisade is not on offer there.
  it.todo('W2.2: a riddle set at a sleeping place can be taken from the hub; authored quests keep the awake look');
});
