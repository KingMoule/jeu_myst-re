// What the residents say to nobody in particular (src/render/townspeech.ts): who and what is chosen, and when the page
// says nothing. The words themselves: tests/townlines.test.ts.
import { describe, expect, it, vi } from 'vitest';
import { LINES } from '../src/data/townlines';
import { SEATS, type SeatId } from '../src/data/townsfolk';
import { priceEvents } from '../src/game/townanswers/trade';
import { setTownWire, type NewsRow } from '../src/game/townkit';
import { fill } from '../src/game/townvoice';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import { LabelSpace } from '../src/render/labelspace';
import { Residents } from '../src/render/townsfolk';
import {
  LINE_REST, SEAT_REST, SPEECH_CROWD, SPEECH_LINES, SPEECH_RANGE, SPEECH_SHOWN, SPEECH_SLOT, SPEECH_WIDE, TownSpeech, chooseSpeech, silentSlot,
  speechMemory, townEvents, wrapSpeech, type SpeechHost, type TownEvent,
} from '../src/render/townspeech';
import { Game } from '../src/game/game';
import { DAWN_AT, DUSK_AT, NIGHT_AT } from '../src/game/realm/townsfolk';
import { newGame } from '../src/game/save';
import { peopled } from './r2live-kit';

vi.mock('../src/game/townanswers/trade', async (actual) => {
  const m = await actual<typeof import('../src/game/townanswers/trade')>();
  return { ...m, priceEvents: vi.fn(m.priceEvents) };
});

/** Every seat has something to tell, new each time it is asked for. */
const all = (n: number): TownEvent[] => [
  { key: `a${n}`, tellers: [{ seat: 'trader', facts: { up: { price: '12g', mat: 'hide', was: '9g' } } }] },
  { key: `b${n}`, tellers: [{ seat: 'smith', facts: { rare: { who: 'Bram', item: 'Iron Sword' } } }] },
  { key: `c${n}`, tellers: [{ seat: 'innkeeper', facts: { gift: { who: 'Bram', mat: 'fish_trout' } } }] },
  { key: `d${n}`, tellers: [{ seat: 'apothecary', facts: { dear: { mat: 'herb_mirewort', price: '12g' } } }] },
];
const speaking = (from = 0) => {
  let slot = from;
  while (silentSlot(slot)) slot++;
  return slot;
};

describe('chooseSpeech', () => {
  it('about one slot in three is silent', () => {
    let n = 0;
    for (let s = 0; s < 3000; s++) if (silentSlot(s)) n++;
    expect(n / 3000).toBeGreaterThan(0.28);
    expect(n / 3000).toBeLessThan(0.39);
    let quiet = 0;
    while (!silentSlot(quiet)) quiet++;
    expect(chooseSpeech(quiet, SEATS, () => all(0), speechMemory())).toBeNull();
  });
  it('one speaker a slot, the same for two pages, whatever order they see them in', () => {
    const a = speechMemory(), b = speechMemory();
    const seats = new Set<SeatId>();
    for (let slot = 0; slot < 60; slot++) {
      const one = chooseSpeech(slot, SEATS, () => all(slot), a);
      expect(chooseSpeech(slot, [...SEATS].reverse(), () => all(slot), b)).toEqual(one);
      if (one) seats.add(one.seat);
    }
    expect(seats.size).toBeGreaterThan(2);
  });
  it('nothing true: silence, never a filler; nobody to hear: nothing is even read', () => {
    const slot = speaking();
    expect(chooseSpeech(slot, SEATS, () => [], speechMemory())).toBeNull();
    // (a reply's trigger is no bubble)
    expect(chooseSpeech(slot, SEATS, () => [{ key: 'x', tellers: [{ seat: 'trader', facts: { empty: {} } }] }], speechMemory())).toBeNull();
    const read = vi.fn(() => all(0));
    expect(chooseSpeech(slot, [], read, speechMemory())).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
  it('the same resident not twice in a row within 60 s', () => {
    const mem = speechMemory();
    const said: number[] = [];
    for (let slot = 0; slot < 200; slot++) if (chooseSpeech(slot, ['trader'], () => all(slot), mem)) said.push(slot);
    expect(said.length).toBeGreaterThan(1);
    for (let i = 1; i < said.length; i++) expect((said[i] - said[i - 1]) * SPEECH_SLOT).toBeGreaterThanOrEqual(SEAT_REST);
  });
  it('the same line not twice within ten minutes, the same news told once', () => {
    const mem = speechMemory();
    const heard = new Map<string, number>();
    for (let slot = 0; slot < 300; slot++) {
      const one = chooseSpeech(slot, SEATS, () => all(slot), mem);
      if (!one) continue;
      const text = one.line.map((l) => l.text).join(' ');
      expect((slot - (heard.get(text) ?? -1e9)) * SPEECH_SLOT, text).toBeGreaterThanOrEqual(LINE_REST);
      heard.set(text, slot);
    }
    // one event two could tell: one of them does, once
    const once = (): TownEvent[] => [{
      key: 'up:herb_mirewort',
      tellers: [
        { seat: 'trader', facts: { up: { price: '12g', mat: 'herb_mirewort', was: '9g' } } },
        { seat: 'apothecary', facts: { dear: { mat: 'herb_mirewort', price: '12g' } } },
      ],
    }];
    const fresh = speechMemory();
    let n = 0;
    for (let slot = 0; slot < LINE_REST / SPEECH_SLOT; slot++) if (chooseSpeech(slot, SEATS, once, fresh)) n++;
    expect(n).toBe(1);
  });
});

describe('what is only so', () => {
  const at = (phase: number): number => 1_800_000_000_000 + Math.round(((phase - dayPhase(1_800_000_000_000) + 1) % 1) * DAY_CYCLE_MS);
  /** A quiet town at that hour, `heads` at the Hearth. */
  const town = (phase: number, heads = 0, gather?: [number, number]) => {
    const g = peopled(3);
    g.wallClock = () => at(phase);
    g.s.market.orders = [];
    g.s.market.history = {};
    setTownWire(g, { beasts: [], pot: [0, []], marks: [], heads, news: [], fair: {}, ...(gather && { gather }) });
    return g;
  };
  const said = (g: Game, seat: SeatId) => chooseSpeech(speaking(), [seat], () => townEvents(g, g.now), speechMemory())?.line.map((l) => l.text).join(' ') ?? null;
  const noon = (DAWN_AT + 0.3) % 1;

  it('Linus at his locks at Dusk, and not when a gathering has him', () => {
    expect(said(town(DUSK_AT + 0.05), 'vault_clerk')).toMatch(/Locked|shut|lock/);
    expect(said(town(noon), 'vault_clerk')).toBeNull();
    expect(said(town(DUSK_AT + 0.05, 0, [0, 0]), 'vault_clerk')).toBeNull();
  });
  it('the wardens in the Night', () => {
    expect(said(town(NIGHT_AT + 0.1), 'gate_wardens')).not.toBeNull();
    expect(said(town(noon), 'gate_wardens')).toBeNull();
  });
  it('Ressa with six or more at the Hearth', () => {
    expect(said(town(noon, 9), 'innkeeper')).toMatch(/9/);
    expect(said(town(noon, SPEECH_CROWD - 1), 'innkeeper')).toBeNull();
  });
  it('comes after news and prices, whoever tells them', () => {
    const events = (): TownEvent[] => [
      { key: 'crowd', tellers: [{ seat: 'innkeeper', facts: { crowd: { n: 9 } } }], low: true },
      { key: 'none:fish_trout', tellers: [{ seat: 'innkeeper', facts: { noFish: { mat: 'fish_trout' } } }] },
      { key: 'night', tellers: [{ seat: 'gate_wardens', facts: { night: {} } }], low: true },
    ];
    const mem = speechMemory();
    const first = chooseSpeech(speaking(), ['gate_wardens', 'innkeeper'], events, mem)!;
    expect(first.seat).toBe('innkeeper');
    expect(first.line[0].text).toMatch(/Trout/);
    // the news told, the rest has its turn
    expect(chooseSpeech(speaking(speaking() + 1), ['gate_wardens', 'innkeeper'], events, mem)!.seat).toBe('gate_wardens');
  });
});

describe('wrapSpeech', () => {
  it('cuts at the spaces, 34 a line, three lines at most', () => {
    expect(wrapSpeech('"Fine Iron Sword, Bram."')).toEqual(['"Fine Iron Sword, Bram."']);
    const long = wrapSpeech(`"That's Bramblethorn's Raw Trout in the pot. Say thank you when you see them."`);
    expect(long).toEqual([`"That's Bramblethorn's Raw Trout`, 'in the pot. Say thank you when you', 'see them."']);
    for (const l of long) expect(l.length).toBeLessThanOrEqual(SPEECH_WIDE);
    const over = wrapSpeech(Array(40).fill('word').join(' '));
    expect(over).toHaveLength(SPEECH_LINES);
    expect(over[2].endsWith('…')).toBe(true);
    for (const l of [...over, ...wrapSpeech('x'.repeat(80))]) expect(l.length).toBeLessThanOrEqual(SPEECH_WIDE);
  });
  it('every bubble the residents have fits, with long names in it', () => {
    const slots = { who: 'Bramblethorn_42', item: 'Runed Steel Longsword', mat: 'fish_trout', price: '128.5g', was: '99.5g', beast: 'the Lamp-Eater', mob: 'Hedge Bandit', n: 24, who2: 'Maelis_the_Second' };
    for (const [seat, banks] of Object.entries(LINES))
      for (const [trigger, bank] of Object.entries(banks as Record<string, { kind: string; says: string }>)) {
        if (bank.kind !== 'b') continue;
        for (const says of bank.says.split(' / '))
          for (const part of fill(says, slots, '')!) expect(wrapSpeech(`"${part.text}"`).join(' '), `${seat} ${trigger}`).not.toContain('…');
      }
  });
});

/** A page whose screen is 1000 x 700 with the player in its middle, 48 px a tile. */
function page(seed = 3) {
  const g = peopled(seed);
  g.monsters.length = 0;
  g.wallClock = () => 1_800_000_000_000;
  g.s.market.orders = [];
  g.s.market.history = {};
  const residents = new Residents();
  // (stood by hand, each far from the others, the wardens side by side: `update` also draws their sprites, which wants a page)
  residents.list.forEach((r) => ([r.out, r.x, r.y] = [true, 100 + SEATS.indexOf(r.seat) * 60 + (r.body.key === 'gate_warden_2' ? 3 : 0), 100]));
  const host: SpeechHost = { zoom: 3, scale: 48, worldToScreen: (x, y) => [500 + (x - g.p.x) * 48, 350 + (y - g.p.y) * 48] };
  const news = (rows: NewsRow[]) => setTownWire(g, { beasts: [], pot: [0, []], marks: [], heads: 0, news: rows, fair: {} });
  const at = (slot: number, into = 1) => ((g.s.time = slot * SPEECH_SLOT + into), news([row(g.now)]));
  const by = (seat: SeatId) => residents.list.find((r) => r.seat === seat)!;
  const beside = (seat: SeatId, off = 1) => void ([g.p.x, g.p.y] = [by(seat).x + off, by(seat).y]);
  return { g, residents, host, news, at, by, beside };
}
const row = (now: number): NewsRow => ({ id: Math.floor(now), t: now - 1, kind: 'craft', at: 'forge', what: 'Iron Sword', who: ['Bram'] });

describe('TownSpeech', () => {
  const start = speaking(Math.ceil(1000 / SPEECH_SLOT));

  it('one a slot, up for five seconds, gone while a panel or the card covers the town', () => {
    const { g, residents, host, at, beside } = page();
    let shut = false;
    const speech = new TownSpeech(() => shut);
    beside('smith');
    at(start);
    const up = speech.step(g, residents.list, host, 1000, 700)!;
    expect(up).toHaveLength(1);
    expect(residents.list[up[0].body].seat).toBe('smith');
    expect(up[0].lines.join(' ')).toMatch(/^".*Iron Sword.*"$/);
    g.s.time += 2;
    expect(speech.step(g, residents.list, host, 1000, 700)).toBe(up);
    shut = true;
    expect(speech.step(g, residents.list, host, 1000, 700)).toBeNull();
    shut = false;
    g.s.time = start * SPEECH_SLOT + SPEECH_SHOWN;
    expect(speech.step(g, residents.list, host, 1000, 700)).toBeNull();
    // a slot that opens with the card up stays silent
    shut = true;
    const later = new TownSpeech(() => shut);
    at(start);
    expect(later.step(g, residents.list, host, 1000, 700)).toBeNull();
    shut = false;
    expect(later.step(g, residents.list, host, 1000, 700)).toBeNull();
  });
  it('nobody beyond 14 tiles, nor off the screen, nor zoomed out past the names', () => {
    const { g, residents, host, at, beside } = page();
    at(start);
    const step = (h: SpeechHost = host, cw = 2000) => new TownSpeech(() => false).step(g, residents.list, h, cw, 700);
    beside('smith', -(SPEECH_RANGE - 0.1));
    expect(step()).not.toBeNull();
    beside('smith', -(SPEECH_RANGE + 0.1));
    expect(step()).toBeNull();
    beside('smith', -12);
    expect(step(host, 1000)).toBeNull();
    beside('smith');
    expect(step({ ...host, zoom: 1.3 })).toBeNull();
  });
  it('the wardens speak each over their own head', () => {
    const { g, residents, host, news, beside } = page();
    const speech = new TownSpeech(() => false);
    g.s.time = start * SPEECH_SLOT + 1;
    news([{ id: 1, t: g.now - 1, kind: 'beast', at: 'wat', what: 'Wat Coppersmile', who: ['Bram'] }]);
    beside('gate_wardens');
    const up = speech.step(g, residents.list, host, 1000, 700)!;
    expect(up.map((b) => residents.list[b.body].body.key)).toEqual(['gate_warden_1', 'gate_warden_2']);
  });
  it('drawn over the plates: it moves up off a name already placed, or is left out', () => {
    const { g, residents, host, at, beside } = page();
    beside('smith');
    at(start);
    let corners: number[] = [];
    /** The lowest row drawn on, with those boxes taken before it. */
    const drawn = (taken: number) => {
      const rows: number[] = [];
      corners = [];
      const ctx = {
        canvas: { width: 1000, height: 700 }, save() {}, restore() {}, strokeText() {},
        measureText: (t: string) => ({ width: t.length * 6 }), fillText: (_: string, _x: number, y: number) => void rows.push(y),
        beginPath() {}, closePath() {}, fill() {}, moveTo: (_x: number, y: number) => void corners.push(y), lineTo: (_x: number, y: number) => void corners.push(y),
      };
      const placed = new LabelSpace();
      if (taken) placed.reserve(0, 350 - taken, 1000, 350);
      new TownSpeech(() => false).draw(ctx as unknown as CanvasRenderingContext2D, g, residents, placed, host, true);
      return rows.length ? Math.max(...rows) : null;
    };
    const free = drawn(0)!;
    // the dark ground lies under every line
    const top = Math.max(corners[0], corners[1]), foot = Math.min(corners[2], corners[3]);
    expect(top).toBeLessThan(free);
    expect(foot).toBeGreaterThan(free);
    // (a name just where its foot would be)
    const up = drawn(350 - free)!;
    expect(up).toBeLessThan(free);
    expect(drawn(400)).toBeNull();
  });
  it('reads the book once a slot at most', () => {
    const { g, residents, host, at, beside } = page();
    const speech = new TownSpeech(() => false);
    beside('smith');
    at(start);
    vi.mocked(priceEvents).mockClear();
    for (let i = 0; i < 100; i++) speech.step(g, residents.list, host, 1000, 700), (g.s.time += 0.05);
    expect(priceEvents).toHaveBeenCalledTimes(1);
    expect(townEvents(g, g.now)[0].key).toMatch(/^news:/);
  });
  it('the solo game never asks', () => {
    const g = new Game(newGame('Wren', 7), 7);
    const residents = new Residents();
    residents.on = true;
    residents.update(g, 0);
    const covered = vi.fn(() => false);
    const speech = new TownSpeech(covered);
    vi.mocked(priceEvents).mockClear();
    const host: SpeechHost = { zoom: 3, scale: 48, worldToScreen: () => [1, 1] };
    for (let i = 0; i < 50; i++) expect(speech.step(g, residents.list, host, 1000, 700)).toBeNull(), (g.s.time += 1);
    expect(priceEvents).not.toHaveBeenCalled();
    expect(covered).not.toHaveBeenCalled();
  });
});

describe('Ressa at supper (slice B2, ticket B2-11)', () => {
  const FIVE = ['Bram', 'Maelis', 'Corin', 'Tansy', 'Orrel'];
  /** A page with the smith three tiles from Ressa, something for him to tell, and that supper on the wire. */
  function supper(names = FIVE) {
    const p = page();
    const ressa = p.by('innkeeper'), smith = p.by('smith');
    [smith.x, smith.y] = [ressa.x + 3, ressa.y];
    p.beside('innkeeper');
    const wire = (slot: number, into = 1, began = 1003) => {
      p.g.s.time = slot * SPEECH_SLOT + into;
      setTownWire(p.g, { beasts: [], pot: [0, []], marks: [], heads: 9, news: [row(p.g.now)], fair: {}, supper: { at: began, look: 2, names } });
    };
    /** Who is up, and what, or null. */
    const step = (speech: TownSpeech) => {
      const up = speech.step(p.g, p.residents.list, p.host, 1000, 700);
      return up && { who: up.map((b) => p.residents.list[b.body].seat), text: up.map((b) => b.lines.join(' ')).join(' ') };
    };
    return { ...p, wire, step };
  }
  const bare = (text: string) => FIVE.reduce((t, name) => t.replace(name, '_'), text);

  it('a supper of five names that began at 1003: she alone, in the slots of 1068, 1080, 1092 and 1104; two pages hear the same; then the draw goes on', () => {
    const { wire, step } = supper();
    const a = new TownSpeech(() => false), b = new TownSpeech(() => false);
    const heard: string[] = [];
    for (const t of [1068, 1080, 1092, 1104]) {
      wire(t / SPEECH_SLOT);
      const up = step(a)!;
      expect(up.who, `${t}`).toEqual(['innkeeper']);
      expect(step(b)).toEqual(up);
      heard.push(up.text);
    }
    expect(heard[0]).toMatch(/Bram.*Maelis|Maelis.*Bram/);
    expect(heard[1]).toMatch(/Corin.*Tansy|Tansy.*Corin/);
    expect(bare(heard[1])).not.toBe(bare(heard[0]));
    expect(heard[2]).toBe(`"This one's Orrel's doing. Lift your cups."`);
    expect(heard[3]).toBe(`"${LINES.innkeeper.full.says}"`);
    // as before: silent slots are silent, and she rests from her last line as from any other (the crowd is hers to tell)
    let spoke = 0;
    for (let slot = 1116 / SPEECH_SLOT; slot * SPEECH_SLOT < 1104 + SEAT_REST; slot++) {
      wire(slot);
      const up = step(a);
      if (silentSlot(slot)) expect(up).toBeNull();
      if (!up) continue;
      expect(up.who).toEqual(['smith']);
      spoke++;
    }
    expect(spoke).toBeGreaterThan(0);
  });
  it('a silent slot does not stop the reading, and two tables running are not told alike', () => {
    let quiet = 0;
    const names = [...FIVE, 'Wenna'];
    const { wire, step } = supper(names);
    for (let first = 100; first < 160; first++) {
      const speech = new TownSpeech(() => false);
      let last = '';
      for (let slot = first; slot < first + 3; slot++) {
        wire(slot, 1, first * SPEECH_SLOT - 60);
        const text = names.reduce((t, name) => t.replace(name, '_'), step(speech)!.text.replace(/\s+/g, ' '));
        expect(text, `${slot}`).not.toBe(last);
        last = text;
        if (silentSlot(slot)) quiet++;
      }
    }
    expect(quiet).toBeGreaterThan(0);
  });
  it('out of earshot, or a window open: nothing, and nothing is said later instead', () => {
    const { g, wire, step, beside, by } = supper();
    const first = 1068 / SPEECH_SLOT;
    const speech = new TownSpeech(() => false);
    beside('innkeeper', -(SPEECH_RANGE + 1));
    for (let slot = first; slot < first + 2; slot++) {
      wire(slot);
      expect(step(speech)).toBeNull();
      // walking in during the slot brings nothing
      beside('innkeeper');
      g.s.time += 1;
      expect(step(speech)).toBeNull();
      beside('innkeeper', -(SPEECH_RANGE + 1));
    }
    // the next slot has its own words, not the missed ones
    beside('innkeeper');
    wire(first + 2);
    expect(step(speech)!.text).toContain("Orrel's doing");

    let shut = true;
    const later = new TownSpeech(() => shut);
    wire(first);
    expect(step(later)).toBeNull();
    shut = false;
    g.s.time += 1;
    expect(step(later)).toBeNull();
    wire(first + 1);
    expect(step(later)!.text).toMatch(/Corin/);
    // a page that comes to the slot once its line would be down says nothing
    wire(first, SPEECH_SHOWN);
    expect(step(new TownSpeech(() => false))).toBeNull();

    // whoever she is too far from hears the town as ever: the smith by himself
    by('smith').x = by('innkeeper').x + 40;
    beside('smith');
    let slot = first;
    while (silentSlot(slot)) slot++;
    expect(slot).toBeLessThan(first + 4);
    wire(slot);
    expect(step(new TownSpeech(() => false))!.who).toEqual(['smith']);
  });
});
