import { describe, expect, it } from 'vitest';
import { BODY_LOD, CROWD_CAP, LINE_REST, PAL_PRIO, PARTY_PRIO, RESIDENT_NAME, RESIDENT_PRIO, TAG_RADIUS, crowdCap, crowdRoom, crowdTagged, lineRest, palsOf, pickLabels, plainBody, secondLine } from '../src/render/crowdlod';
import { LABEL_NEAR } from '../src/render/seethrough';
import { LabelSpace } from '../src/render/labelspace';
import { Renderer } from '../src/render/renderer';
import { TOWN_PLANS } from '../src/data/towns';
import { RNG } from '../src/core/rng';

// Scale 4 (phase 0): the crowd level-of-detail rules the renderer's label pass and drawAgent apply, in both views.
describe('crowd LOD', () => {
  it('keeps crisp nearby names and only drops ones past the fade start', () => {
    expect(TAG_RADIUS).toBeGreaterThan(LABEL_NEAR);
    expect(crowdTagged(LABEL_NEAR, false)).toBe(true);
    expect(crowdTagged(TAG_RADIUS, false)).toBe(true);
    expect(crowdTagged(TAG_RADIUS + 0.5, false)).toBe(false);
  });

  it('partymates, the hovered and pinned adventurers keep their tags at any distance', () => {
    expect(crowdTagged(200, true)).toBe(true);
    expect(crowdRoom(false, 10_000)).toBe(true);
  });

  it('caps ordinary names per frame, nearest first, while important labels always pass', () => {
    // a plaza crowd: 300 ordinary adventurers 0-30 tiles away, plus the player, a partymate and a hovered one far off
    const list: { prio: number; d: number; crowd: boolean; id: string }[] = [];
    for (let i = 0; i < 300; i++) {
      const d = (i * 7919) % 300 / 10;
      list.push({ prio: d, d, crowd: true, id: 'a' + i });
    }
    list.push({ prio: -1000, d: 0, crowd: false, id: 'p' });
    list.push({ prio: -150 + 40, d: 40, crowd: false, id: 'party' });
    list.push({ prio: -400 + 25, d: 25, crowd: false, id: 'hovered' });
    const shown = pickLabels(list);
    const crowd = shown.filter((l) => l.crowd);
    expect(crowd.length).toBe(CROWD_CAP);
    expect(crowd.every((l) => l.d <= TAG_RADIUS)).toBe(true);
    // the nearest ones won the places
    const nearest = list.filter((l) => l.crowd).sort((a, b) => a.d - b.d).slice(0, CROWD_CAP);
    expect(new Set(crowd.map((l) => l.id))).toEqual(new Set(nearest.map((l) => l.id)));
    for (const id of ['p', 'party', 'hovered']) expect(shown.some((l) => l.id === id)).toBe(true);
  });

  it('a small group is untouched', () => {
    const list = [3, 6, 12].map((d) => ({ prio: d, d, crowd: true }));
    expect(pickLabels(list).length).toBe(3);
  });

  it('draws far adventurers plainer, never a partymate or the hovered one', () => {
    expect(plainBody(BODY_LOD - 1, false)).toBe(false);
    expect(plainBody(BODY_LOD + 1, false)).toBe(true);
    expect(plainBody(BODY_LOD + 50, true)).toBe(false);
    // bodies simplify only beyond where names already left
    expect(BODY_LOD).toBeGreaterThanOrEqual(TAG_RADIUS);
  });
});

// Names in a crowded square (docs/design/town/ui.md §3): the renderer's own label pass in the capital's square, with
// the drawing recorded instead of painted.

const PLAN = TOWN_PLANS.brindlehollow;
const NAMES: Record<string, string> = {
  market: 'Trading Post', vendor: 'General Goods', bank: 'Vault', board: 'Contract Board', forge: 'Forge', workbench: 'Workbench',
  hearth: 'Hearth', alembic: 'Alembic', runestone: 'Runestone Circle', tannery: 'Tannery', lodge: 'Trophy Lodge',
  mason_yard: "Mason's Yard", field: 'Tilled Field', guild_hall: 'Guild Hall', ledger: 'Realm Ledger', croft: 'Thistledown Croft', kiln: 'Kiln',
};
const stations = () => {
  const gate = PLAN.gates.find((g) => g.id === 'croft')!;
  return [...PLAN.plots, ...PLAN.props, { service: 'croft', rect: [gate.at[0] - 1, gate.at[1], 3, 1], door: gate.at }].flatMap((p) => {
    const q = p as { service?: string; rect: readonly number[]; door?: readonly number[] | null; stand?: readonly number[] };
    const at = q.door ?? q.stand;
    return q.service && at ? [{ id: q.service, name: NAMES[q.service], x: at[0], y: at[1], bx: q.rect[0], by: q.rect[1], w: q.rect[2], h: q.rect[3] }] : [];
  });
};
const WELL = { x: -4, y: 4 };

interface Drawn { text: string; x: number; y: number; px: number }

/** A renderer that lays out names and records them: no canvas. `at`: where the player stands. */
function square(zoom: number, cw = 390, ch = 844, at = { x: -3, y: 5 }) {
  const drawn: Drawn[] = [];
  const ctx = {
    font: '',
    globalAlpha: 1,
    measureText(t: string) {
      return { width: t.length * 0.55 * Number(/(\d+)px/.exec(this.font)![1]) };
    },
    save() {},
    restore() {},
  };
  const r = Object.create(Renderer.prototype);
  Object.assign(r, {
    g: { p: at, delve: null, world: { towns: [{ plan: PLAN, x: 0, y: 0 }], stations: stations() } },
    zoom, ctx, canvas: { width: cw, height: ch }, camX: at.x, camY: at.y, three: null, decalMode: false, hover: null, inTown: true, farZo: 0,
    labels: [], labelPool: [], badgeRoom: [], placed: new LabelSpace(), seenKeys: new Set(), labelAlpha: new Map(), lines: [], lineAlpha: new Map(), lineUntil: new Map(), held: { dx: 0, dy: 0, edge: 0 }, nameHud: [], signBoxes: [], signKeys: [], signBoxN: 0, signSee: new Map(), standBoxes: [], bodyN: 0, pals: new Set(), palFeet: [], palN: 0, lifts: new Map(), calm: false, feet: [0, 0, 0, 0], feetN: 0, frameDt: 1, hotKey: '', crowdN: 0, crowdEased: 0, nameUntil: new Map(), sightAt: new Map(), reach: 19, viewHW: 99, viewHH: 99, frontBoxes: [], frontN: 0, chip: null, hudRects: () => [], t: 0,
    signs: [], signN: 0, signText: new WeakMap(), stationFonts: [], textWidths: new Map(), textWidthN: 0, textSprites: new Map(),
    tagSprites: new Map(), labelFont: '', tagKey: '', shelf: { x: 0, y: 0, h: 0 }, atlas: null, atlasCtx: null,
    labelStats: { queued: 0, tests: 0, drawn: 0, plain: 0 },
  });
  r.outlinedText = (_f: string, px: number, _c: string, text: string, x: number, y: number) => drawn.push({ text, x, y, px });
  r.tagText = (_f: string, px: number, _s: string, spx: number, lh: number, _c: string, text: string, sub: string, x: number, y: number) =>
    drawn.push({ text, x, y, px }, { text: sub, x, y: y + lh, px: spx });
  const lh = Math.round(11 + zoom);
  /** A drawn line's box, as the label pass books it. */
  const box = (d: Drawn) => {
    const half = (d.text.length * 0.55 * d.px) / 2 + 2;
    return [d.x - half, d.y - lh + (d.text.startsWith('Lv ') ? 3 : 0), d.x + half, d.y + 3];
  };
  const tag = (x: number, y: number, text: string, sub?: string, color = '#9fd8ff', prio = 0) => r.nameTag(x, y, text, color, sub, text, prio);
  /** One frame: the services' names, then `people`'s, eased all the way at once. */
  const frame = (people: () => void) => {
    drawn.length = r.labels.length = r.badgeRoom.length = 0;
    r.townNames(cw, ch);
    people();
    r.flushLabels(1);
  };
  return { r, drawn, box, tag, frame, lh, scale: 16 * zoom };
}
const touch = (a: number[], b: number[]) => a[0] < b[2] - 1e-6 && a[2] > b[0] + 1e-6 && a[1] < b[3] - 1e-6 && a[3] > b[1] + 1e-6;
const boxes = (flat: number[]) => Array.from({ length: flat.length / 4 }, (_, i) => flat.slice(i * 4, i * 4 + 4));

const crowd = () => {
  const rng = new RNG(5);
  return Array.from({ length: 40 }, (_, i) => {
    const a = rng.next() * Math.PI * 2;
    const d = Math.sqrt(rng.next()) * 8;
    return { x: WELL.x + Math.cos(a) * d, y: WELL.y + Math.sin(a) * d, name: `Walker_${i}`, sub: `Lv ${i + 1} · Smith` };
  });
};

describe('names in a crowded square', () => {
  it('caps ordinary names by the screen', () => {
    expect(crowdCap(390, 844)).toBe(8);
    expect(crowdCap(768, 1024)).toBe(20);
    expect(crowdCap(1920, 1080)).toBe(24);
    expect(crowdCap(200, 200)).toBe(6);
    expect(crowdRoom(true, 8, 8)).toBe(false);
    expect(crowdRoom(false, 80, 8)).toBe(true);
  });

  it('gives second lines by the zoom in a drawn town, and as ever elsewhere', () => {
    expect(secondLine(true, 3, false)).toBe(true);
    expect(secondLine(true, 2.9, false)).toBe(false);
    expect(secondLine(true, 1.6, true)).toBe(true);
    expect(secondLine(false, 2.5, false)).toBe(true);
    expect(secondLine(false, 2.2, true)).toBe(false);
  });

  it.each([2.5, 1.6, 3])('keeps forty names off each other and off the services (390 x 844, zoom %s)', (zoom) => {
    const s = square(zoom);
    // all seventeen in sight at once, two rows of them down the screen
    const all = stations();
    expect(all.length).toBe(17);
    s.r.g.world.stations = all.map((st, i) => ({ ...st, x: WELL.x - 3 + 4 * (i % 2), y: WELL.y - 7 + 2 * (i >> 1), bx: WELL.x - 3 + 4 * (i % 2), by: WELL.y - 7 + 2 * (i >> 1), w: 1, h: 1 }));
    const folk = crowd();
    s.frame(() => {
      s.tag(-3, 3.75, 'You_Yourself', undefined, '#ffd75a', -1000);
      for (const f of folk) s.tag(f.x, f.y - 1.25, f.name, secondLine(true, zoom, false) ? f.sub : undefined);
    });
    const people = s.drawn.map(s.box);
    const named = s.drawn.filter((d) => d.text.startsWith('Walker_'));
    expect(named.length).toBeGreaterThan(1);
    expect(named.length).toBeLessThanOrEqual(8);
    for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) expect(touch(people[i], people[j])).toBe(false);
    const services = boxes(s.r.badgeRoom);
    expect(services.length).toBeGreaterThanOrEqual(zoom < 3 ? 17 : 8);
    s.drawn.forEach((d, i) => {
      if (d.text !== 'You_Yourself') for (const b of services) expect(touch(people[i], b)).toBe(false);
    });
  });

  it('names every service and the fingerpost at any zoom, under 1.6 with nobody else', () => {
    const s = square(1.25, 3000, 3000);
    s.frame(() => s.tag(-3, 3.75, 'Walker', undefined));
    expect(s.r.signN).toBe(18);
    expect(s.r.labels.length).toBe(0);
    s.drawn.length = 0;
    s.r.drawTownNames();
    expect(s.drawn.map((d) => d.text)).toContain('Fingerpost');
    expect(s.drawn.every((d) => d.px >= 11)).toBe(true);
  });

  it('a resident beats a nearer adventurer', () => {
    const s = square(3);
    s.tag(-3 + 1.5, 5, 'Nearer_Walker');
    s.tag(-3 + 2, 5, 'Hilde Toll', 'smith', RESIDENT_NAME, RESIDENT_PRIO);
    s.r.flushLabels(1);
    expect(s.drawn.map((d) => d.text)).toEqual(['Hilde Toll', 'smith']);
  });

  it("an adventurer's level line gives way before a farther adventurer's name", () => {
    const s = square(3);
    s.tag(-3, 7, 'Near_Walker', 'Lv 3');
    s.tag(-3, 7 + 17.5 / s.scale, 'Far_Walker', 'Lv 4');
    s.r.flushLabels(1);
    expect(s.drawn.map((d) => d.text)).toEqual(['Near_Walker', 'Far_Walker', 'Lv 4']);
  });

  it("a resident's trade gives way before their name", () => {
    const s = square(3);
    s.tag(-3, 7 + 17.5 / s.scale, 'Party_Friend', 'Lv 9', '#9fd8ff', PARTY_PRIO);
    s.tag(-3, 7, 'Hilde Toll', 'smith', RESIDENT_NAME, RESIDENT_PRIO);
    s.r.flushLabels(1);
    expect(s.drawn.map((d) => d.text)).toEqual(['Party_Friend', 'Lv 9', 'Hilde Toll']);
  });

  it('the company is the party without the player, and the mates of the outing', () => {
    const out = new Set(['a9']);
    expect([...palsOf(out, 'player', ['a4', 'player', 'a7'], undefined)]).toEqual(['a4', 'a7']);
    expect([...palsOf(out, 'player', undefined, [{ n: 12 }, { n: 3 }])]).toEqual(['a12', 'a3']);
    expect(palsOf(out, 'player', undefined, undefined).size).toBe(0);
  });

  it("the company's names stand over a service's, which fades there; nobody else's do", () => {
    const at = (who: 'mate' | 'party of others' | 'elite') => {
      const s = square(3);
      const forge = { ...stations()[0], x: -3, y: 2, bx: -3, by: 2, w: 1, h: 1 };
      s.r.g.world.stations = [forge];
      s.r.townNames(390, 844);
      const [sign] = s.r.signs;
      expect(sign.edge).toBe(1);
      const [x, y] = [(sign.sx - 195) / s.scale - 3, (sign.sy - 422) / s.scale + 5];
      s.r.labels.length = s.r.badgeRoom.length = 0;
      if (who === 'mate') s.r.pals.add('a5');
      expect(s.r.company('a5', x, y + 1.25)).toBe(who === 'mate');
      s.r.nameTag(x, y, 'Walker', '#ffcf60', undefined, 'aa5', who === 'mate' ? PAL_PRIO : who === 'elite' ? -200 : PARTY_PRIO);
      s.r.standing();
      s.r.townNames(390, 844);
      s.r.flushLabels(1);
      return [s.drawn.some((d) => d.text === 'Walker'), s.r.signs[0].edge < 1];
    };
    expect(at('mate')).toEqual([true, true]);
    expect(at('party of others')).toEqual([false, false]);
    expect(at('elite')).toEqual([false, false]);
  });

  it("a companion's name goes up over the player's instead of out, stays there, and comes down with room to spare", () => {
    const s = square(3);
    const step = (dx: number) => {
      s.drawn.length = s.r.labels.length = 0;
      s.tag(-3, 5, 'You_Yourself', undefined, '#ffd75a', -1000);
      s.tag(-3 + dx, 5, 'Companion', undefined, '#ffcf60', PAL_PRIO);
      s.r.flushLabels(1);
      return s.drawn.find((d) => d.text === 'You_Yourself')!.y - (s.drawn.find((d) => d.text === 'Companion')?.y ?? NaN);
    };
    expect(step(1.7)).toBe(0);
    expect(step(0.5)).toBe(s.lh + 3);
    expect(step(1.7)).toBe(s.lh + 3);
    expect(step(1.8)).toBe(0);
  });

  it.each([0, PAL_PRIO, -200])('names the one under the pointer before a neighbour nearer the player (its priority: %s)', (prio) => {
    const s = square(3);
    s.r.hover = { wx: -1, wy: 6.3 };
    s.r.hotKey = 'Under_Pointer';
    s.tag(-1.4, 5.2, 'Neighbour', undefined, '#ffcf60', prio);
    s.tag(-1, 5.2, 'Under_Pointer');
    s.r.flushLabels(1);
    expect(s.drawn[0].text).toBe('Under_Pointer');
    expect(s.drawn.length).toBe(prio === PAL_PRIO ? 2 : 1); // (a companion's goes up)
  });

  it('a level line that lost its room rests before it comes back, one that never showed does not', () => {
    expect(lineRest(true, 1, 0, 10)).toBe(0);
    expect(lineRest(false, 0, 0, 10)).toBe(0); // it was not there: free to come at once
    const until = lineRest(false, 0.9, 0, 10);
    expect(until).toBe(10 + LINE_REST);
    expect(lineRest(false, 0.2, until, 10.2)).toBe(until); // faded out: the rest runs from its last sight
    expect(lineRest(true, 0, until, 11)).toBe(until);
  });
});
