// The small places of the wild between the towns (docs/design/wild2.md §4), in the server realm: where they stand, their
// cards, plates and pictures; the Answering Reeds played through. The Wreckers' Lamp: wild-lamp.test.ts.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { LAND, LANDS } from '../src/data/lands';
import { MAT } from '../src/data/items';
import { PLACES } from '../src/data/places';
import { REALM2_PLACES } from '../src/data/realm2';
import { REED_CALLS, REED_FINDS, REED_NOTES, WILD_LANDS } from '../src/data/wildlands';
import { mine } from '../src/game/actor';
import { landAct, landCard, landPlate } from '../src/game/firstlands';
import type { Game } from '../src/game/game';
import type { AgentState } from '../src/game/state';
import { countMat } from '../src/game/inventory';
import { ensurePlaces, placeSpent, usePlace } from '../src/game/places';
import { reedCall, reedNotes } from '../src/game/wildplaces/reeds';
import { waysideAnswerHtml } from '../src/ui/waysidecard';
import { WILD_HEIGHT, WILD_LOOKS, wildLook } from '../src/render/wildlands';
import { by } from './wild-kit';

describe('the two of them', () => {
  it('each has its row in the realm, a card, a plate and a picture for every state; none is in the solo list', () => {
    expect(new Set(LANDS.map((l) => l.id)).size).toBe(LANDS.length);
    for (const def of WILD_LANDS) {
      expect(LAND[def.id]).toBe(def);
      expect(REALM2_PLACES.filter((p) => p.id === def.id).length, def.id).toBe(1);
      expect(PLACES.some((p) => p.id === def.id), def.id).toBe(false);
      const { g, site } = by(def.id);
      expect(site, def.id).toBeTruthy();
      expect(usePlace(g, site)).toBe('card');
      expect(landPlate(g, def.id)).toEqual({ name: def.name, line: def.hint, spent: false });
      expect(Object.keys(WILD_LOOKS[def.kind])).toContain(wildLook(g, def.id, def.kind));
      for (const look of Object.values(WILD_LOOKS[def.kind])) expect(look().length / 16).toBeGreaterThanOrEqual(WILD_HEIGHT[def.kind] - 0.4);
    }
    expect(LAND.constructor).toBeUndefined();
  });
  it('every act of a card has its button on it, the fourth of the Reeds too', () => {
    for (const { id } of WILD_LANDS) {
      const { g } = by(id);
      const card = landCard(g, id)!;
      const html = waysideAnswerHtml(card);
      for (const a of card.acts) expect(html, `${id} ${a.act}`).toContain(`>${a.label}</button>`);
    }
    expect(landCard(by('wl_reeds').g, 'wl_reeds')!.acts.length).toBe(1 + REED_NOTES.length);
  });
  it('every kind of place is drawn as one, and no other standing thing has its name', () => {
    const src = readFileSync(new URL('../src/render/renderer.ts', import.meta.url), 'utf8').replace(/\r/g, '');
    const block = /((?: +case '\w+':\n)+) +return this\.drawPlace\(/.exec(src)![1];
    for (const { kind } of LANDS) {
      expect(block, kind).toContain(`case '${kind}':`);
      expect(src.split(`      case '${kind}':\n`).length - 1, kind).toBe(1);
    }
  });
});

describe('the Answering Reeds', () => {
  const ID = 'wl_reeds';
  /** Blows back the call that hangs in the air. */
  const answer = (g: Game) => {
    const c = reedCall(g)!;
    for (const n of reedNotes(g, c.round, c.heard)) expect(landAct(g, ID, REED_NOTES[n])).toBe(true);
  };

  it('nothing to answer before a call; the call is told once, never on the card', () => {
    const { g, heard } = by(ID);
    const cues: string[] = [];
    g.on('sfx', (kind: string, arg: string) => kind === 'reed' && cues.push(arg));
    expect(landAct(g, ID, 'low')).toMatch(/Listen first/);
    expect(landAct(g, ID, 'listen')).toBe(true);
    const notes = reedNotes(g, 0, 0).map((n) => REED_NOTES[n]);
    expect(notes.length).toBe(REED_CALLS[0]);
    expect(heard.at(-1)).toContain(notes.join(', '));
    expect(cues).toEqual([reedNotes(g, 0, 0).join('')]);
    // each reed sounds its own note, the last of a call before the next one
    answer(g);
    const own = reedNotes(g, 0, 0).map(String);
    expect(cues.slice(1)).toEqual([...own.slice(0, -1), `${own.at(-1)}-${reedNotes(g, 1, 1).join('')}`]);
    expect(JSON.stringify(landCard(g, ID))).not.toContain(notes.join(', '));
  });

  it('a wrong note ends it at no cost, and the next call starts over', () => {
    const { g, heard } = by(ID);
    landAct(g, ID, 'listen');
    answer(g);
    expect(reedCall(g)).toMatchObject({ round: 1, right: 0 });
    const c = reedCall(g)!;
    landAct(g, ID, REED_NOTES[(reedNotes(g, c.round, c.heard)[0] + 1) % 3]);
    expect(reedCall(g)).toBeNull();
    expect(heard.at(-1)).toMatch(/not it/);
    landAct(g, ID, 'listen');
    expect(reedCall(g)).toMatchObject({ round: 0, right: 0 });
  });

  it('listening again gives another call, not the same one', () => {
    const { g } = by(ID);
    const calls = new Set<string>();
    for (let i = 0; i < 8; i++) {
      landAct(g, ID, 'listen');
      const c = reedCall(g)!;
      calls.add(reedNotes(g, c.round, c.heard).join());
    }
    expect(calls.size).toBeGreaterThan(2);
  });

  it('three calls answered: one find on the bank, once a realm day; the save keeps where it was', () => {
    const { g } = by(ID);
    landAct(g, ID, 'listen');
    answer(g);
    const was = reedCall(g);
    ensurePlaces(mine(g));
    expect(reedCall(g)).toEqual(was);
    const saw = vi.spyOn(g.sim.chatter, 'saw');
    const near = { name: 'Near' } as AgentState;
    vi.spyOn(g.sim.chatter, 'onlooker').mockReturnValue(near);
    answer(g);
    expect(saw).not.toHaveBeenCalled();
    answer(g);
    expect(saw.mock.calls.map((c) => [c[0], c[1], c[3]])).toEqual([['wild.sung', near, { p: g.p.name }]]);
    const got = REED_FINDS.filter((f) => countMat(g.p.inv, f.id) === f.qty);
    expect(got.length).toBe(1);
    expect(placeSpent(g, ID)).toBe(true);
    expect(landAct(g, ID, 'listen')).toMatch(/enough for today/);
    expect(mine(g).places!.found).toContain(ID);
  });

  it('is worth a detour and no more: 6 to 20 gold whatever is left', () => {
    for (const f of REED_FINDS) expect(MAT[f.id].baseValue * f.qty, f.id).toBeGreaterThanOrEqual(6);
    for (const f of REED_FINDS) expect(MAT[f.id].baseValue * f.qty, f.id).toBeLessThanOrEqual(20);
  });
});
