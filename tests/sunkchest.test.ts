// Quests Q4 (docs/design/quests.md §3b C1 step 6, §8 Q4): the Sunk Chest, a hidden thing at the Stilt Lantern's foot.
// World gen places it last (step 29, no stream) on open ground, so nothing before it moves and no tile changes; a Realm
// 2.0 chunk places it after its places (content.ts step 21). Only a player whose quest step searches for it sees it:
// by day only dark mud (the step's near-miss line), at night the chest, and opening it is the step's `search` act.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, newGame } from '../src/game/save';
import { MAP_H, MAP_W, TOWN_X, TOWN_Y, World } from '../src/game/world';
import { HIDDEN, HIDDEN_DEF, PLACE, PLACES } from '../src/data/places';
import { QUEST, REALM_CLOSED_QUESTS } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import { GOAL_ORDER } from '../src/game/goals';
import { abandon, accept, questStatus } from '../src/game/quests';
import { HIDDEN_NAME_FAR, HIDDEN_NAME_NEAR, HIDDEN_REACH, hiddenAt, hiddenBadge, hiddenName, hiddenSites, placeAt, searchHidden } from '../src/game/places';
import { campSites } from '../src/game/roadcamps';
import { newHoverHit, pickHover } from '../src/render/hover';
import { sunkChestRows } from '../src/render/places';
import { DAY_CYCLE_MS, type DayPart } from '../src/render/daylight';
import { REALM2_SEED } from '../src/data/realm2';
import { realm2Plan } from '../src/game/realm/plan';
import { realm2Chunk } from '../src/game/realm/chunk';
import { realm2Anchors } from '../src/game/realm/content';
import { RealmGameWorld, harnessRealm, harnessState } from '../src/game/realm/harness';

const ID = 'mf_sunkchest';
const C1 = 'q_palisade';
const SEED = 4242;
const T0 = 1_800_000_000_000;
const at = (part: DayPart) => T0 - (T0 % DAY_CYCLE_MS) + DAY_CYCLE_MS * { Dawn: 0.02, Day: 0.3, Dusk: 0.63, Night: 0.8 }[part];

function flood(w: World): Uint8Array {
  const seen = new Uint8Array(MAP_W * MAP_H);
  const q = [TOWN_Y * MAP_W + TOWN_X];
  seen[q[0]] = 1;
  while (q.length) {
    const i = q.pop()!;
    const x = i % MAP_W;
    const y = (i / MAP_W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = (y + dy) * MAP_W + x + dx;
      if (!w.walkable(x + dx, y + dy) || seen[ni]) continue;
      seen[ni] = 1;
      q.push(ni);
    }
  }
  return seen;
}

/** A character past every guided goal, C1 taken and brought to its last step (the Sunk Chest). */
function onLastStep(seed = SEED): Game {
  const g = new Game(newGame('Q', seed), seed);
  g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
  g.p.xp.combat = xpForLevel(18);
  g.wallClock = () => at('Day');
  expect(accept(g, C1)).toBe(true);
  g.p.quests!.a[C1].s = QUEST[C1].steps.length - 1;
  g.p.quests!.a[C1].c = 0;
  return g;
}

describe('Q4: the Sunk Chest in the solo world', () => {
  it('is a hidden thing of the Stilt Lantern, not a place, with words for both hours', () => {
    expect(HIDDEN.map((h) => h.id)).toEqual([ID]);
    const def = HIDDEN_DEF[ID];
    expect(def.host).toBe('mf_lantern');
    expect(PLACE[def.host!]).toBeTruthy();
    expect(PLACE[ID]).toBeUndefined();
    expect(PLACES.some((p) => p.id === ID)).toBe(false);
    expect(def.parts).toEqual(QUEST[C1].steps[5].when!.part);
    for (const t of [...def.dark, ...def.shown, def.opened]) expect(t.length).toBeGreaterThan(5);
  });

  it('lies at the lantern\'s foot on open, reachable ground, on several seeds; it stands on no tile', () => {
    let hosted = 0;
    for (const seed of [WORLD_SEED, SEED, 3141, 7, 99]) {
      const w = new World(seed);
      const lantern = w.places.find((p) => p.id === 'mf_lantern');
      const h = w.hidden.find((x) => x.id === ID);
      if (!lantern) {
        expect(h, `seed ${seed}: no lantern, no chest`).toBeUndefined();
        continue;
      }
      expect(h, `seed ${seed}`).toBeTruthy();
      hosted++;
      expect(h!.host).toBe('mf_lantern');
      expect(Math.max(Math.abs(h!.x - lantern.x), Math.abs(h!.y - lantern.y))).toBe(1);
      expect(w.zoneAt(h!.x, h!.y)).toBe(2);
      // open ground: walkable, not solid, no decor piece of its own, nothing else on the tile
      expect(w.walkable(h!.x, h!.y)).toBe(true);
      expect(w.solid[w.idx(h!.x, h!.y)]).toBe(0);
      expect(w.decor.some((d) => d.x === h!.x && d.y === h!.y)).toBe(false);
      expect(w.nodeOn(h!.x, h!.y)).toBeUndefined();
      // the pathfinder walks there from town (and the flood agrees)
      expect(w.findPath(TOWN_X, TOWN_Y, h!.x, h!.y, 400000)?.length, `path on seed ${seed}`).toBeGreaterThan(0);
      expect(flood(w)[h!.y * MAP_W + h!.x]).toBe(1);
      // inside the step's reach of the lantern
      expect(Math.hypot(h!.x + 0.5 - lantern.x - 0.5, h!.y + 0.5 - lantern.y - 0.5)).toBeLessThanOrEqual(QUEST[C1].steps[5].where!.r!);
    }
    expect(hosted).toBeGreaterThanOrEqual(4);
  });

  it('is placed last and moves nothing: the places, the decor and the road campsites are as without it', () => {
    const w = new World(WORLD_SEED);
    expect(w.hidden).toHaveLength(1);
    expect(w.places.some((p) => p.id === ID)).toBe(false);
    // the Bee Tree (step 28) is still the last place and the last decor piece before it (the Keeping Pool is step 30)
    expect(w.places.filter((p) => p.id !== 'mf_pool').at(-1)!.id).toBe('gw_beetree');
    expect(w.decor.filter((d) => d.kind !== 'pool' && d.kind !== 'rag').at(-1)!.kind).toBe('hive');
    const bare = new World(WORLD_SEED);
    bare.hidden = [];
    expect(campSites(bare)).toEqual(campSites(w));
    // a fresh world from the cache keeps its own copy
    const again = new World(WORLD_SEED);
    expect(again.hidden).toEqual(w.hidden);
    expect(again.hidden[0]).not.toBe(w.hidden[0]);
  });

  it('nobody sees it but a player on that step: not before, not set aside, not after', () => {
    const g0 = new Game(newGame('Q', SEED), SEED);
    const h = g0.world.hidden![0];
    expect(hiddenSites(g0)).toEqual([]);
    expect(hiddenAt(g0, h.x, h.y)).toBeUndefined();
    expect(pickHover(g0, h.x + 0.5, h.y + 0.5, newHoverHit()).obj).not.toBe(h);
    // C1 taken but still on its first steps
    const g1 = onLastStep();
    g1.p.quests!.a[C1].s = 0;
    expect(hiddenSites(g1)).toEqual([]);
    // on the last step: there it is (the hover finds it; a click on the lantern is still the lantern)
    const g = onLastStep();
    const chest = g.world.hidden![0];
    expect(hiddenSites(g)).toEqual([chest]);
    expect(hiddenAt(g, chest.x, chest.y)).toBe(chest);
    expect(pickHover(g, chest.x + 0.5, chest.y + 0.5, newHoverHit())).toMatchObject({ kind: 'gather', obj: chest });
    const lantern = g.world.places.find((p) => p.id === 'mf_lantern')!;
    expect(placeAt(g, lantern.x, lantern.y)).toBe(lantern);
    // set aside: out of sight again
    expect(abandon(g, C1)).toBe(true);
    expect(hiddenSites(g)).toEqual([]);
  });

  it('by day dark mud and the near-miss line; at night the chest, and opening it finishes the step', () => {
    const g = onLastStep();
    const chest = g.world.hidden![0];
    const toasts: string[] = [];
    const chat: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    g.on('chat', (m: { text: string }) => chat.push(m.text));
    // too far: nothing happens
    g.p.x = chest.x + 0.5 + HIDDEN_REACH + 1;
    g.p.y = chest.y + 0.5;
    expect(searchHidden(g, chest)).toBe('far');
    g.p.x = chest.x + 0.5;
    g.p.y = chest.y + 0.5;
    expect(hiddenBadge(g, chest)).toEqual(HIDDEN_DEF[ID].dark);
    expect(searchHidden(g, chest)).toBe('miss');
    expect(toasts).toContain(QUEST[C1].steps[5].miss!.time);
    expect(questStatus(g, C1)).toBe('active');
    g.wallClock = () => at('Night');
    expect(hiddenBadge(g, chest)).toEqual(HIDDEN_DEF[ID].shown);
    expect(searchHidden(g, chest)).toBe('opened');
    expect(questStatus(g, C1)).toBe('ready');
    expect(chat).toContain(HIDDEN_DEF[ID].opened);
    expect(hiddenSites(g)).toEqual([]);
    expect(searchHidden(g, chest)).toBe('none');
  });

  it('at night it wears a quiet name, only near and only for the player who seeks it', () => {
    const g = onLastStep();
    const chest = g.world.hidden![0];
    const stand = (d: number) => ((g.p.x = chest.x + 0.5), (g.p.y = chest.y + 0.5 + d));
    stand(2);
    // by day it is dark mud: no name
    expect(hiddenName(g, chest)).toBeNull();
    g.wallClock = () => at('Night');
    expect(hiddenName(g, chest)).toEqual([HIDDEN_DEF[ID].name, 1]);
    stand(HIDDEN_NAME_NEAR);
    expect(hiddenName(g, chest)![1]).toBe(1);
    stand((HIDDEN_NAME_NEAR + HIDDEN_NAME_FAR) / 2);
    expect(hiddenName(g, chest)![1]).toBeCloseTo(0.5);
    // not signposted from across the map
    stand(HIDDEN_NAME_FAR);
    expect(hiddenName(g, chest)).toBeNull();
    // set aside: nobody seeks it, no name
    stand(2);
    expect(abandon(g, C1)).toBe(true);
    expect(hiddenName(g, chest)).toBeNull();
  });

  it('draws as an even sprite, low and wide', () => {
    for (const f of [0, 1]) {
      const rows = sunkChestRows(f);
      expect(new Set(rows.map((r) => r.length)).size).toBe(1);
      expect(rows[0].length).toBe(16);
      expect(rows.length).toBeLessThanOrEqual(10);
    }
  });
});

describe('Q4: the Sunk Chest on the Realm 2.0 map (content step 21)', () => {
  const plan = realm2Plan(REALM2_SEED);
  const anchor = realm2Anchors(plan).find((a) => a.id === 'mf_lantern')!;

  it('lies at the foot of the lantern\'s piece in its chunk, a site with no piece, on open ground', () => {
    expect(anchor).toBeTruthy();
    const c = realm2Chunk(plan, anchor.x >> 6, anchor.y >> 6);
    const host = c.sites.find((s) => s.id === 'mf_lantern')!;
    const h = c.sites.find((s) => s.id === ID)!;
    expect(host && h).toBeTruthy();
    expect(h.kind).toBe('hidden');
    expect(h.ref).toBe('mf_lantern');
    expect(h.pieces).toBeUndefined();
    expect(h.region).toBe(host.region);
    expect(Math.max(Math.abs(h.x - host.x), Math.abs(h.y - host.y))).toBe(1);
    // it comes after every other site of the chunk (the last step), and the same on a second build
    expect(c.sites[c.sites.length - 1].id).toBe(ID);
    const k = (h.y - c.cy * 64) * 64 + (h.x - c.cx * 64);
    expect(c.solid[k]).toBe(0);
    expect(realm2Chunk(realm2Plan(REALM2_SEED), anchor.x >> 6, anchor.y >> 6).sites.find((s) => s.id === ID)).toEqual(h);
  });

  it('through the harness: by the lantern among the awake chunks, and searchable on the step', () => {
    const s = harnessState('Tester', 5);
    s.player.goalsDone = GOAL_ORDER.map((x) => x.id);
    s.player.xp.combat = xpForLevel(18);
    const g = new Game(s, 5, harnessRealm());
    g.wallClock = () => at('Night');
    const w = g.world as RealmGameWorld;
    g.p.x = anchor.x + 0.5;
    g.p.y = anchor.y + 0.5;
    (g as unknown as { followWorld(n: number): void }).followWorld(Infinity);
    const lantern = w.places.find((p) => p.id === 'mf_lantern')!;
    const h = w.hidden.find((x) => x.id === ID)!;
    expect(lantern && h).toBeTruthy();
    expect(h.host).toBe('mf_lantern');
    expect(w.walkable(h.x, h.y)).toBe(true);
    expect(hiddenSites(g)).toEqual([]);
    // (the realm does not offer this quest yet: opened here, so its chest is tried)
    REALM_CLOSED_QUESTS.delete(C1);
    expect(accept(g, C1)).toBe(true);
    g.p.quests!.a[C1].s = QUEST[C1].steps.length - 1;
    expect(hiddenAt(g, h.x, h.y)).toBe(h);
    g.p.x = h.x + 0.5;
    g.p.y = h.y + 0.5;
    expect(searchHidden(g, h)).toBe('opened');
    expect(questStatus(g, C1)).toBe('ready');
  });
});
