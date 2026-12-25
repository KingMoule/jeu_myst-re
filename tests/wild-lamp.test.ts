// The Wreckers' Lamp (docs/design/wild2.md §4.2), played through in the server realm.
import { describe, expect, it, vi } from 'vitest';
import { MAT } from '../src/data/items';
import { LAMP_BURNS, LAMP_FINDS } from '../src/data/wildlands';
import { mine } from '../src/game/actor';
import { goods } from '../src/game/firstlands/common';
import { landAct, landCard, landPlate } from '../src/game/firstlands';
import { dawnsAt } from '../src/game/firstlands/weir';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { mailboxOf } from '../src/game/mail';
import { ensurePlaces, placeSpent, usePlace } from '../src/game/places';
import { buildHarnessWorld, harnessRealm } from '../src/game/realm/harness';
import { RUIN_DAY } from '../src/game/ruins';
import { migrate, newGame, saveJson } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import { wildLook } from '../src/render/wildlands';
import { by } from './wild-kit';

const ID = 'wl_lamp';
const T0 = 1_800_000_000_000;
/** A wall clock at `phase` of the first day after T0. */
const atPhase = (phase: number) => T0 + Math.round(((phase - dayPhase(T0) + 1) % 1) * DAY_CYCLE_MS);
const NOON = atPhase(0.3);
const NIGHT = NOON + (0.75 - 0.3) * DAY_CYCLE_MS;
const DAWN = NOON + (0.94 - 0.3) * DAY_CYCLE_MS;

/** A player by the lamp, two nights' Pitchwood in the bags, the wall clock in hand. */
function stage(wall = NIGHT) {
  const s = by(ID);
  let now = wall;
  s.g.wallClock = () => now;
  addMat(s.g.p.inv, LAMP_BURNS.id, 2 * LAMP_BURNS.qty);
  return { ...s, clock: (ms: number) => (now = ms) };
}
const why = (g: Game, act: string) => landCard(g, ID)!.acts.find((a) => a.act === act)!.why;
const wood = (g: Game) => countMat(g.p.inv, LAMP_BURNS.id);
/** What of the flotsam's rows is in the bags. */
const found = (g: Game) => LAMP_FINDS.filter((f) => countMat(g.p.inv, f.id) > 0).map((f) => ({ id: f.id, qty: countMat(g.p.inv, f.id) }));
/** One row of the flotsam, whole, and nothing of the others. */
const oneNight = (g: Game) => {
  const got = found(g);
  expect(got.length).toBe(1);
  expect(got[0].qty).toBe(LAMP_FINDS.find((f) => f.id === got[0].id)!.qty);
  return got;
};

describe("the Wreckers' Lamp", () => {
  it('by day it cannot be lit, and says when it can', () => {
    const { g, site, clock } = stage(NOON);
    expect(usePlace(g, site)).toBe('card');
    const [light, gather] = landCard(g, ID)!.acts;
    expect([light.act, light.label, light.cost, light.gain]).toEqual(['light', 'Light the lamp', goods(LAMP_BURNS.id, LAMP_BURNS.qty), 'What comes in by Dawn']);
    expect([gather.act, gather.label, gather.cost, gather.gain]).toEqual(['gather', 'Search the shingle', '', 'Whatever the sea believed']);
    const min = Math.ceil(((0.7 - 0.3) * DAY_CYCLE_MS) / 60_000);
    expect(landAct(g, ID, 'light')).toBe(`By daylight it is only a lamp. Night is in ${min} min.`);
    expect(landAct(g, ID, 'gather')).toBe('The lamp is cold. Nothing was called in.');
    clock(NOON + (0.6 - 0.3) * DAY_CYCLE_MS);
    expect(why(g, 'light')).toMatch(/Night is in \d+ min/);
    expect(wood(g)).toBe(4);
    expect(mine(g).places?.found ?? []).not.toContain(ID);
  });

  it('its fuel is a stuff, not a thing to count: no plural', () => {
    expect([1, 2].map((n) => goods(LAMP_BURNS.id, n))).toEqual(['1 Pitchwood', '2 Pitchwood']);
  });

  it('at Night two Pitchwood light it; a second is refused, and nothing is taken', () => {
    const { g, heard } = stage();
    const system = vi.spyOn(g, 'system');
    expect(wildLook(g, ID, 'wrecklamp')).toBe('cold');
    g.p.inv.fill(null);
    addMat(g.p.inv, LAMP_BURNS.id, 1);
    expect(landAct(g, ID, 'light')).toBe('It burns Pitchwood, 2 a night. You carry too little.');
    expect(wood(g)).toBe(1);
    addMat(g.p.inv, LAMP_BURNS.id, 3);
    expect(landAct(g, ID, 'light')).toBe(true);
    expect(wood(g)).toBe(2);
    expect(mine(g).places!.n![ID]).toBe(dawnsAt(NIGHT) + 1);
    expect(mine(g).places!.found).toContain(ID);
    expect(system.mock.calls.filter((c) => c[0].startsWith("The Wreckers' Lamp:")).length).toBe(1);
    expect(heard.at(-1)).toMatch(/^Burning\. Whatever sees it will be in by Dawn \(\d+ min\)\.$/);
    expect(landPlate(g, ID)).toEqual({ name: "The Wreckers' Lamp", line: expect.stringMatching(/by Dawn \(\d+ min\)$/), spent: true });
    expect(wildLook(g, ID, 'wrecklamp')).toBe('lit');
    expect(landAct(g, ID, 'light')).toBe('It is lit.');
    expect(landAct(g, ID, 'gather')).toMatch(/^Nothing yet\. Dawn is in \d+ min\.$/);
    expect(wood(g)).toBe(2);
  });

  it('from the next Dawn the flotsam can be gathered, once a realm day; the lamp is cold again', () => {
    const { g, heard, clock } = stage();
    expect(landAct(g, ID, 'light')).toBe(true);
    clock(DAWN);
    expect(landPlate(g, ID)).toEqual({ name: "The Wreckers' Lamp", line: 'Something is in. Click to search the shingle', spent: false });
    expect(why(g, 'light')).toBe('It is lit.');
    expect(landAct(g, ID, 'gather')).toBe(true);
    const got = oneNight(g);
    expect(heard.at(-1)).toMatch(/^Up on the shingle, and nobody drowned for it: /);
    expect(mine(g).places!.n![ID]).toBe(0);
    expect(wildLook(g, ID, 'wrecklamp')).toBe('cold');
    expect(placeSpent(g, ID)).toBe(false);
    expect(landAct(g, ID, 'gather')).toMatch(/cold/);
    // the same day twice: it may be lit again, and what comes in keeps until tomorrow
    clock(NIGHT + DAY_CYCLE_MS);
    expect(landAct(g, ID, 'light')).toBe(true);
    clock(DAWN + DAY_CYCLE_MS);
    expect(landAct(g, ID, 'gather')).toBe('You searched it today. The rest will keep.');
    expect(found(g)).toEqual(got);
    g.s.time += RUIN_DAY;
    expect(landAct(g, ID, 'gather')).toBe(true);
    expect(mine(g).places!.n![ID]).toBe(0);
  });

  it('lit, it is told once to one adventurer near by (chatter.saw wild.lit), and to nobody on a page of the server', () => {
    const { g, clock } = stage();
    const saw = vi.spyOn(g.sim.chatter, 'saw');
    const near = { name: 'Near' } as AgentState;
    vi.spyOn(g.sim.chatter, 'onlooker').mockReturnValue(near);
    expect(landAct(g, ID, 'light')).toBe(true);
    expect(landAct(g, ID, 'light')).toBe('It is lit.');
    clock(DAWN);
    expect(landAct(g, ID, 'gather')).toBe(true);
    expect(saw.mock.calls.map((c) => [c[0], c[1], c[3]])).toEqual([['wild.lit', near, { p: g.p.name }]]);
    g.remoteOp = () => undefined;
    clock(NIGHT + DAY_CYCLE_MS);
    expect(landAct(g, ID, 'light')).toBe(true);
    expect(saw).toHaveBeenCalledTimes(1);
  });

  it('left for days, the flotsam is still there and has not grown', () => {
    const { g, clock } = stage();
    landAct(g, ID, 'light');
    clock(DAWN + 7 * DAY_CYCLE_MS);
    g.s.time += 7 * RUIN_DAY;
    expect(landAct(g, ID, 'gather')).toBe(true);
    oneNight(g);
    expect(landAct(g, ID, 'gather')).toMatch(/cold/);
    expect(wood(g)).toBe(2);
  });

  it('with the bags full at the reward, the flotsam waits in the mailbox: nothing is lost', () => {
    const { g, clock } = stage();
    landAct(g, ID, 'light');
    clock(DAWN);
    for (const id of Object.keys(MAT)) if (g.p.inv.includes(null) && !LAMP_FINDS.some((f) => f.id === id)) addMat(g.p.inv, id, 1);
    expect(g.p.inv.includes(null)).toBe(false);
    const sent = () => LAMP_FINDS.map((f) => mailboxOf(g).mats[f.id] ?? 0);
    const before = sent();
    expect(landAct(g, ID, 'gather')).toBe(true);
    expect(found(g)).toEqual([]);
    const gained = sent().map((n, i) => n - before[i]);
    expect(gained.filter((n) => n !== 0)).toEqual([LAMP_FINDS[gained.findIndex((n) => n !== 0)].qty]);
  });

  it('saved and loaded while lit, it is still lit, and gives at Dawn', () => {
    const { g, site } = stage();
    landAct(g, ID, 'light');
    const cfg = harnessRealm();
    const again = new Game(migrate(JSON.parse(saveJson(g.s))), 7, cfg, buildHarnessWorld(cfg));
    let now = NIGHT;
    again.wallClock = () => now;
    again.p.x = site.x + 0.5;
    again.p.y = site.y + 1.5;
    again.world.follow?.(again.p.x, again.p.y, 99);
    expect(ensurePlaces(mine(again)).n![ID]).toBe(dawnsAt(NIGHT) + 1);
    expect(landAct(again, ID, 'light')).toBe('It is lit.');
    now = DAWN;
    expect(landAct(again, ID, 'gather')).toBe(true);
    oneNight(again);
  });

  it('is each player\'s own: one lights it while another looks on, who can neither gather it nor is held back by it', () => {
    const { g, clock } = stage();
    const ch = newGame('Bryn', 7).player;
    ch.x = g.p.x;
    ch.y = g.p.y;
    ch.inv.fill(null);
    addMat(ch.inv, LAMP_BURNS.id, LAMP_BURNS.qty);
    const b = g.addActor('bryn', 'p:Bryn', ch);
    expect(landAct(g, ID, 'light')).toBe(true);
    g.withActor(b, () => {
      expect(landPlate(g, ID)!.spent).toBe(false);
      expect(wildLook(g, ID, 'wrecklamp')).toBe('cold');
    });
    clock(DAWN);
    g.withActor(b, () => {
      expect(landAct(g, ID, 'gather')).toBe('The lamp is cold. Nothing was called in.');
      expect(found(g)).toEqual([]);
    });
    clock(NIGHT + DAY_CYCLE_MS);
    g.withActor(b, () => expect(landAct(g, ID, 'light')).toBe(true));
    // the first one's flotsam is still theirs; the second's comes at the next Dawn
    expect(landAct(g, ID, 'gather')).toBe(true);
    oneNight(g);
    clock(DAWN + DAY_CYCLE_MS);
    g.withActor(b, () => {
      expect(landAct(g, ID, 'gather')).toBe(true);
      oneNight(g);
    });
  });

  it('the solo world has no lamp', () => {
    const g = new Game(newGame('T', 7), 7);
    expect((g.world.places ?? []).some((p) => p.id === ID)).toBe(false);
    addMat(g.p.inv, LAMP_BURNS.id, LAMP_BURNS.qty);
    expect(landAct(g, ID, 'light')).toBe('Go closer first.');
    expect(wood(g)).toBe(LAMP_BURNS.qty);
  });
});
