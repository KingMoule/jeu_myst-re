// The wild's quest (data/questwild.ts), played from its offer to its claim on the server's realm by two players side by side,
// as tests/questlands.test.ts does it: ops as the server runs them, the places' own cards, cutting as an intent. In the
// middle one of them leaves, the realm is saved and opened again, and they come back. Then the pages of the lands' places.
import { describe, expect, it, vi } from 'vitest';
import { LAND, LANDS } from '../src/data/lands';
import { PLACE_LORE } from '../src/data/places';
import { QUEST, QUESTS } from '../src/data/quests';
import { WILD_QUESTS } from '../src/data/questwild';
import { LAMP_BURNS, REED_NOTES } from '../src/data/wildlands';
import { mine } from '../src/game/actor';
import { landCard } from '../src/game/firstlands';
import { Game } from '../src/game/game';
import { offer, questStatus } from '../src/game/quests';
import { type GoalTargetSpec, findTarget } from '../src/game/goalmarker';
import { markerSpots } from '../src/game/places';
import { newGame } from '../src/game/save';
import { article } from '../src/game/wiki';
import { reedCall, reedNotes } from '../src/game/wildplaces/reeds';
import { type Hand, begin, both, bryn, claims, fit, hour, o, realm, restart, steps, wick } from './landkit';
import { BRYN } from './s36-kit';

// (one drawn world for every host of this file: making its chunks is most of a boot's time)
vi.mock('../src/game/realm/bigworld', async (load) => {
  const real = await load<typeof import('../src/game/realm/bigworld')>();
  const made = new Map<string, InstanceType<typeof real.BigWorld>>();
  const BigWorld = new Proxy(real.BigWorld, {
    construct(T, [plan, cfg]: ConstructorParameters<typeof real.BigWorld>) {
      const key = JSON.stringify([plan.state(), cfg?.seed]);
      if (!made.has(key)) made.set(key, new T(plan, cfg));
      return made.get(key)!;
    },
  });
  return { ...real, BigWorld };
});

realm('hm-qw-');

const ID = 'q_crate_off_gullwick';
const REEDS = 'wl_reeds';
const LAMP = 'wl_lamp';
const why = (h: Hand, place: string, act: string) => h.me((g) => landCard(g, place)!.acts.find((a) => a.act === act)!.why);
/** The three calls, listened to and blown back. */
function sing(h: Hand) {
  expect(h.land(REEDS, 'listen').err).toBeNull();
  for (let c = h.me(reedCall); c; c = h.me(reedCall)) {
    const { round, heard } = c;
    for (const n of h.me((g) => reedNotes(g, round, heard))) expect(h.land(REEDS, REED_NOTES[n]).err).toBeNull();
  }
}
/** Pitchwood cut from a pine, the aim set as the page sets it. */
function pitch(h: Hand, n: number) {
  expect(h.op('setAim', 'tree_pine', 'log_pitch').err).toBeNull();
  for (let i = 0; i < n; i++) h.gather('log_pitch', 'log_pine');
}
const hunt = (h: Hand, n: number) => h.hunt('whinhare', n, LAMP, 320);

describe('who may take it', () => {
  it('refused under its level and without its trade; the solo game never has it', () => {
    const refused = (what: string) => expect([wick.status(ID), wick.op('questAccept', ID).err, wick.me((g) => offer(g).some((x) => x.id === ID))], what).toEqual(['locked', 'refused', false]);
    wick.me((g) => fit(g, ID, 9));
    refused('level 9');
    wick.me((g) => (fit(g, ID), (g.p.xp.logging = 0)));
    refused('no axe hand');
    wick.me((g) => fit(g, ID, 10));
    expect(wick.status(ID)).toBe('available');

    const solo = new Game(newGame('T', 4242), 4242);
    for (const level of [10, 14, 17, 60]) {
      fit(solo, ID, level);
      expect([questStatus(solo, ID), offer(solo).some((x) => x.id === ID)], `solo at ${level}`).toEqual(['locked', false]);
    }
  });

  it('stands last, and needs nothing the realm has not', () => {
    expect(QUESTS.slice(-WILD_QUESTS.length)).toEqual(WILD_QUESTS);
    for (const s of QUEST[ID].sites!) expect([LAND[s]?.id, wick.me((g) => !!g.world.placeSpot!(s, true))]).toEqual([s, true]);
  });
});

it('The Crate Off Gullwick, played whole by two', async () => {
  begin(ID);
  // the reeds: Wick had them sing today already, and his own quest is not held back by the day
  wick.me((g) => {
    delete g.p.quests!.a[ID];
  });
  sing(wick);
  expect(why(wick, REEDS, 'listen')).toBe('It has sung enough for today.');
  expect([wick.press('trader', ID), wick.s(ID)]).toEqual([null, 0]);
  wick.visit(REEDS);
  expect(why(wick, REEDS, 'listen')).toBeUndefined();
  for (const h of both) sing(h);
  steps(ID, 1, 1);
  expect(wick.land(REEDS, 'listen').err, 'the day holds again').toBe('refused');

  // the heath
  expect(hunt(wick, 5)).toBe(5);
  expect(hunt(bryn, 3)).toBe(3);
  steps(ID, 2, 1);
  await o.host.leave(BRYN);
  await restart();
  steps(ID, 2, 1);
  expect(bryn.me((g) => g.p.quests!.a[ID])).toMatchObject({ s: 1, c: 3 });
  expect(hunt(bryn, 2)).toBe(2);

  // the pine: plain logs are not it
  for (const h of both) {
    h.gather('log_pine');
    expect(h.s(ID)).toBe(2);
    pitch(h, 1);
    expect(h.s(ID)).toBe(2);
    pitch(h, 1);
    expect(h.s(ID)).toBe(3);
  }

  // the lamp: by day it takes nothing; at Night two Pitchwood; nothing on the shingle before Dawn
  hour('Day');
  expect([wick.land(LAMP, 'light').err, wick.has(LAMP_BURNS.id)]).toEqual(['refused', 2]);
  hour('Night');
  for (const h of both) expect([h.land(LAMP, 'light').err, h.has(LAMP_BURNS.id), h.s(ID)]).toEqual([null, 0, 4]);
  expect([wick.land(LAMP, 'light').err, wick.land(LAMP, 'gather').err]).toEqual(['refused', 'refused']);
  // (it keeps: any hour after the Dawn will do)
  hour('Day', 1);
  for (const h of both) expect(h.land(LAMP, 'gather').err).toBeNull();
  claims(ID);
}, 60_000);

it('a lamp already lit, or searched today, holds no step back', () => {
  begin(ID);
  const run = (h: Hand, s: number) => h.me((g) => void Object.assign(g.p.quests!.a[ID], { s, c: 0 }));
  hour('Night');
  for (const h of both) (run(h, 0), h.give(LAMP_BURNS.id, 4));
  expect([wick.land(LAMP, 'light').err, wick.s(ID)]).toEqual([null, 0]);
  expect(why(wick, LAMP, 'light')).toBe('It is lit.');
  run(wick, 3);
  const dawn = wick.me((g) => mine(g).places!.n![LAMP]);
  expect([wick.land(LAMP, 'light').err, wick.s(ID), wick.has(LAMP_BURNS.id), wick.me((g) => mine(g).places!.n![LAMP])]).toEqual([null, 4, 0, dawn]);
  // Bryn searches before his step, lights again the same realm day, and searches once more for the quest
  expect(bryn.land(LAMP, 'light').err).toBeNull();
  hour('Dawn', 1);
  expect([bryn.land(LAMP, 'gather').err, bryn.s(ID)]).toEqual([null, 0]);
  run(bryn, 3);
  hour('Night', 1);
  expect([bryn.land(LAMP, 'light').err, bryn.s(ID)]).toEqual([null, 4]);
  hour('Dawn', 2);
  expect(bryn.land(LAMP, 'gather').err).toBeNull();
  for (const h of both) h.me((g) => delete g.p.quests!.a[ID]);
});

describe('the way there', () => {
  it('a step at a place points at that place, from the far side of the realm too', () => {
    for (const st of QUEST[ID].steps) {
      const site = st.where?.site;
      if (!site) continue;
      expect(st.mark).toEqual({ spot: site });
      wick.me((g) => {
        const at = g.world.placeSpot!(site)!;
        const t = findTarget(st.mark as GoalTargetSpec, { px: at.x + 900, py: at.y, nodes: [], stations: [], monsters: [], spots: markerSpots(g.world) })!;
        expect([t.ref, t.label, Math.hypot(t.x - at.x, t.y - at.y) < 16]).toEqual([site, LAND[site].name, true]);
      });
    }
  });
});

describe('the pages of the lands', () => {
  it('every one has its text, by its own name', () => {
    for (const l of LANDS) expect(PLACE_LORE[l.id], l.id).toMatch(new RegExp(`^${l.name}: .+\\.$`));
  });

  it('a page opens with the first act there, not with the sight of it, and says its text', () => {
    const page = (id: string) => wick.me((g) => article(g, `place.${id}`));
    wick.me((g) => void delete mine(g).places);
    for (const l of LANDS) expect(page(l.id), l.id).toBeNull();
    wick.visit(REEDS);
    expect(page(REEDS), 'only looked at').toBeNull();
    expect(wick.land(REEDS, 'listen').err).toBeNull();
    expect(page(REEDS)).toMatchObject({ opening: PLACE_LORE[REEDS], under: 'In Mirefen.' });
    for (const l of LANDS) if (l.id !== REEDS) expect(page(l.id), l.id).toBeNull();
  });

  it('the find is said once, in the place\'s own words, never the page\'s', () => {
    wick.me((g) => void delete mine(g).places);
    const lines = vi.spyOn(o.host.game, 'system');
    for (let i = 0; i < 2; i++) {
      wick.visit(REEDS);
      expect(wick.land(REEDS, 'listen').err).toBeNull();
    }
    const told = lines.mock.calls.map((c) => c[0]).filter((t) => t.startsWith(LAND[REEDS].name));
    lines.mockRestore();
    expect(told).toHaveLength(1);
    expect(told).not.toContain(PLACE_LORE[REEDS]);
  });
});
