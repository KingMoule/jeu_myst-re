import { describe, expect, it } from 'vitest';
import { boardZ, FADE_COVER, hidesPlayer, houseDims, silhouetteTop, LABEL_MIN_PX, SERVICE_MIN_PX, serviceLabel, SMALL_ROOF, stationLabelAnchor, stationLabelPx, stationTop } from '../src/render/three/buildings3d';
import type { Station } from '../src/game/world';

const st = (id: string, bx: number, by: number, w: number, h: number) => ({ id, name: id, bx, by, w, h }) as unknown as Station;
const at = () => ({ x: 0, y: 0, h: 0 });

describe('station name labels in 3D', () => {
  it("a house's name lies on its own front roof slope, between eave and ridge", () => {
    const s = st('vendor', 91, 97, 3, 2);
    const a = stationLabelAnchor(s, at());
    const { wall, rise } = houseDims(s);
    expect(a.x).toBe(92.5);
    // in front of the ridge (mid-depth), behind the front eave
    expect(a.y).toBeGreaterThan(s.by + s.h / 2);
    expect(a.y).toBeLessThan(s.by + s.h + 0.18);
    // below the top of its own roof: never floated over onto the house behind
    expect(a.h).toBeGreaterThan(wall);
    expect(a.h).toBeLessThan(wall + rise);
    expect(a.h).toBeLessThan(stationTop(s));
  });

  it('a board wears its name just over its own top, in its own plane (not on the wall behind it)', () => {
    for (const s of [st('board', 106, 97, 2, 1), st('contracts', 106, 102, 2, 1), st('scorch_board', 46, 39, 3, 1)]) {
      const a = stationLabelAnchor(s, at());
      expect(a.x).toBe(s.bx + s.w / 2);
      // the board stands in its own tile, near the front: its name does too, in the board's plane
      expect(a.y).toBe(boardZ(s));
      expect(a.y).toBeGreaterThan(s.by);
      expect(a.y).toBeLessThan(s.by + s.h);
      expect(a.h).toBeGreaterThan(stationTop(s));
      expect(a.h).toBeLessThan(stationTop(s) + 0.35);
    }
  });

  it('non-houses keep their name a little above their top', () => {
    for (const s of [st('runestone', 92, 108, 4, 2), st('homestead', 73, 90, 9, 7), st('scorch_well', 43, 43, 2, 2)]) {
      const a = stationLabelAnchor(s, at());
      expect(a.y).toBe(s.by + s.h / 2);
      expect(a.h).toBeCloseTo(stationTop(s) + 0.35);
    }
  });

  it('fills the given object (no allocation per label)', () => {
    const o = at();
    expect(stationLabelAnchor(st('forge', 104, 91, 5, 4), o)).toBe(o);
  });
});

describe('station name size in 3D (stationLabelPx)', () => {
  it('a name that fits its roof keeps its size, at any zoom', () => {
    expect(stationLabelPx(13, 60, 2, 1.25)).toBe(13);
    expect(stationLabelPx(18, 200, 5, 4)).toBe(18);
  });

  it('zoomed out, a name wider than a small roof shrinks to fit it', () => {
    const room = (SMALL_ROOF + 1) * 16 * 1.25;
    const px = stationLabelPx(13, 110, 2, 1.25);
    expect(px).toBeLessThan(13);
    expect(px).toBeGreaterThanOrEqual(LABEL_MIN_PX);
    expect((110 * px) / 13).toBeLessThanOrEqual(room);
    // the same name zoomed in has room again
    expect(stationLabelPx(17, 140, 2, 3.5)).toBe(17);
  });

  it('a wide station gives its name the room of its own width', () => {
    expect(stationLabelPx(13, 110, 9, 1.25)).toBe(13);
  });

  it('a name that would be smaller than the minimum is hidden', () => {
    expect(stationLabelPx(13, 400, 2, 1.25)).toBe(0);
  });
});

describe("a drawn town's service names (serviceLabel)", () => {
  const widths = (name: string) => (px: number) => name.length * 0.6 * px;

  it("keeps today's size when it fits", () => {
    expect(serviceLabel('Forge', widths('Forge'), 8, 2.5)).toEqual({ px: 15, lines: ['Forge'] });
  });

  it('shrinks, no further than 11 px', () => {
    // room for 4 tiles at zoom 1.5: 96 px
    const l = serviceLabel('Contract Board', widths('Contract Board'), 2, 1.5);
    expect(l).toEqual({ px: 11, lines: ['Contract Board'] });
    expect(serviceLabel('General Goods', widths('General Goods'), 2, 1.5)).toEqual({ px: 12, lines: ['General Goods'] });
  });

  it('breaks at the space rather than hide', () => {
    expect(serviceLabel('Contract Board', widths('Contract Board'), 2, 1.25)).toEqual({ px: 11, lines: ['Contract', 'Board'] });
  });

  it('gives every service 11 px or more, in its width (3 tiles at least) plus one, at any zoom', () => {
    const services: [string, number][] = [
      ['Trading Post', 9], ['General Goods', 6], ['Vault', 7], ['Contract Board', 2], ['Forge', 8], ["Mason's Yard", 7], ['Workbench', 7],
      ['Tannery', 7], ['Hearth', 8], ['Alembic', 6], ['Guild Hall', 11], ['Trophy Lodge', 7], ['Realm Ledger', 2], ['Runestone Circle', 4],
      ['Tilled Field', 6], ['Thistledown Croft', 3], ['Fingerpost', 1],
    ];
    for (let zoom = 1.25; zoom <= 4; zoom += 0.05)
      for (const [name, w] of services) {
        const l = serviceLabel(name, widths(name), w, zoom);
        expect(l.px).toBeGreaterThanOrEqual(SERVICE_MIN_PX);
        for (const line of l.lines) expect(widths(line)(l.px)).toBeLessThanOrEqual((Math.max(w, 3) + 1) * 16 * zoom);
      }
  });
});

describe('buildings fade only when they hide the player', () => {
  const workbench = st('workbench', 104, 104, 5, 3);
  const contracts = st('contracts', 106, 102, 2, 1);

  it('the Contract Board clears the Workbench roof in front of it (it was half hidden, and seen through the fade)', () => {
    // a board's bottom shows at its depth on screen; the Workbench's top (its back eave) must be below that
    expect(boardZ(contracts)).toBeLessThan(silhouetteTop(workbench));
  });

  it('a player behind a house, feet well under its roof line, fades it', () => {
    expect(hidesPlayer(workbench, 106.5, 105.5)).toBe(true);
    expect(hidesPlayer(workbench, 106.5, silhouetteTop(workbench) + FADE_COVER + 0.05)).toBe(true);
  });

  it('a player above the roof line on screen, beside it, or in front of it does not', () => {
    // north of the house: in plain sight above the roof (it faded from 2.4 tiles out before)
    expect(hidesPlayer(workbench, 106.5, 102.5)).toBe(false);
    expect(hidesPlayer(workbench, 106.5, silhouetteTop(workbench) + FADE_COVER - 0.05)).toBe(false);
    expect(hidesPlayer(workbench, 102.5, 105.5)).toBe(false);
    expect(hidesPlayer(workbench, 106.5, 107.5)).toBe(false);
  });

  it('a board fades only for a player right behind it', () => {
    expect(hidesPlayer(contracts, 107, boardZ(contracts) - 0.2)).toBe(true);
    expect(hidesPlayer(contracts, 107, boardZ(contracts) + 0.5)).toBe(false);
    expect(hidesPlayer(contracts, 107, boardZ(contracts) - 2)).toBe(false);
  });
});
