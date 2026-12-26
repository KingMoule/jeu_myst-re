// What can be read in Brindlehollow (docs/design/town/ui.md §6, quests2.md §7 T1): the words and where they hang, a click on
// them, the card's pages as strings, the names a quest leaves, and what the wire carries of them.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { escapeHtml } from '../src/core/util';
import { CLOSED_TALK } from '../src/data/realmclosed';
import { CARD_IDS, TOWN_CARDS, type CardId, type CardLine, type CardSide } from '../src/data/towncards';
import { BRINDLEHOLLOW as PLAN } from '../src/data/towns/brindlehollow';
import { homeLine } from '../src/data/townhomes';
import type { XY } from '../src/data/towns/types';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { setTownWire, type TownWire } from '../src/game/townkit';
import { actTown, clickAt, pickTown, setTownReads, touchPad, townMenuLabel, type ClickUi, type TownReads } from '../src/game/townpick';
import { newHoverHit, pickHover, townOpts } from '../src/render/hover';
import { dressTown } from '../src/render/three/kit/dress';
import { buildKit } from '../src/render/three/kit/kit';
import {
  TownCard, boxOf, cardPages, liveOf, nearCard, pageHtml, pageLabel, townCardHtml, walkedOff,
  type Box, type CardLive, type PageKey, type Word,
} from '../src/ui/towncard';
import { UI } from '../src/ui/ui';
import { peopled } from './r2live-kit';
import { barHtml, headHtml } from '../src/ui/kit/kit';

// (what is drawn under a card needs a real page: looked at in pictures)
vi.mock('../src/ui/leafcard', () => ({ onLeaf: () => {}, overChat: () => {} }));

afterEach(() => {
  setTownReads(null);
  vi.unstubAllGlobals();
});

const ids = (test: (id: CardId) => boolean) => CARD_IDS.filter(test);
const text = (l: CardLine) => (typeof l === 'string' ? l : l.seen);
// a side as one string: its lines, then its names (the stone's) as one list
const flatSide = (side: CardSide) => [...side.lines.map(text), ...(side.names ? [`${side.names.join(', ')}.`] : [])].join(' ');

const wire = (g: Game, over: Partial<TownWire> = {}): void => setTownWire(g, { beasts: [], pot: [0, []], marks: [], heads: 0, news: [], fair: {}, ...over });
const live = (over: Partial<CardLive> = {}): CardLive => ({ lamps: 33, pot: [], thanks: new Map(), me: 'Wren', ...over });
const thanked = (quest: string, n: number, names: string[]): CardLive['thanks'] => new Map([[quest, { n, names }]]);
const NAMES_OF_EIGHT = ['q_fair_day', 'q_left_over', 'q_no_name', 'q_old_patient', 'q_three_answers', 'q_tibs_list', 'q_truer_note', 'q_twenty_three'];
/** The buttons of a card's foot. */
const feet = (html: string) => [...html.matchAll(/<button data-page="(\w+)">([^<]*)<\/button>/g)].map((m) => [m[1], m[2]]);

/** An element as far as the card uses one: its html, the two places of the card and the foot's buttons. No DOM in tests. */
let focused: El | null = null;
class El {
  id = '';
  className = '';
  tabIndex = 0;
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  handlers: Record<string, (e: unknown) => void> = {};
  private own = '';
  private readonly kids = new Map<string, El>();
  private readonly classes = new Set<string>();
  classList = { add: (c: string) => void this.classes.add(c), remove: (c: string) => void this.classes.delete(c), contains: (c: string) => this.classes.has(c) };
  constructor(private readonly parent?: El) {}
  get innerHTML(): string {
    return this.own;
  }
  set innerHTML(v: string) {
    this.own = v;
    this.kids.clear();
  }
  private kid(key: string, make: (k: El) => void): El {
    let k = this.kids.get(key);
    if (!k) (this.kids.set(key, (k = new El(this))), make(k));
    return k;
  }
  querySelector(sel: string): El | null {
    if (sel === '.tc-page' || sel === '.tc-foot') {
      const m = /<div class="tc-page"[^>]*>([\s\S]*)<\/div><div class="tc-foot row">([\s\S]*)<\/div><\/div>$/.exec(this.own);
      return m ? this.kid(sel, (k) => (k.own = m[sel === '.tc-page' ? 1 : 2])) : null;
    }
    if (sel === '.tc-foot button') return this.querySelector('.tc-foot')?.querySelector('button') ?? null;
    const want = /data-page="(\w+)"/.exec(sel)?.[1];
    const page = [...this.own.matchAll(/<button data-page="(\w+)">/g)].map((m) => m[1]).find((x) => !want || x === want);
    return page ? this.kid(`page:${page}`, (k) => (k.dataset = { page })) : null;
  }
  contains(x: El | null): boolean {
    for (let e: El | undefined = x ?? undefined; e; e = e.parent) if (e === this) return true;
    return false;
  }
  focus() {
    focused = this;
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    this.handlers[type] = fn;
  }
  setAttribute() {}
  appendChild() {}
}

/** The real TownCard over a stand-in page and UI, as tests/slates.test.ts makes its document. */
function stage(g: Game) {
  const station = new El();
  const open = { modal: false, coarse: false };
  focused = null;
  vi.stubGlobal('document', {
    createElement: () => new El(),
    getElementById: (id: string) => (id === 'station' ? station : null),
    querySelector: (sel: string) => (sel === '.modal-back' ? (open.modal ? new El() : null) : new El()),
    querySelectorAll: () => [],
    get activeElement() {
      return focused;
    },
    addEventListener: () => {},
  });
  vi.stubGlobal('matchMedia', () => ({ matches: open.coarse }));
  const resident = { isOpen: false, close: vi.fn(() => void (resident.isOpen = false)), leave: () => {}, update: () => {} };
  const profile = { isOpen: false, close: vi.fn(() => void (profile.isOpen = false)) };
  const ui = {
    root: { appendChild() {} },
    resident,
    profile,
    chatFocused: false,
    openStation: vi.fn(() => station.classList.remove('open')),
    hideTip: vi.fn(),
    clearOf: vi.fn(),
    underFrame: vi.fn(),
  };
  const said: (Word | null)[] = [];
  const card = new TownCard(ui as unknown as UI, g, (w) => void said.push(w));
  const el = card.el as unknown as El;
  const page = () => el.querySelector('.tc-page')!.innerHTML;
  const foot = () => el.querySelector('.tc-foot')!.innerHTML;
  /** A click on a button of the card: a page's, or the ✕. */
  const press = (to: PageKey | 'close') => {
    const b = { hasAttribute: (a: string) => to === 'close' && a === 'data-close', dataset: to === 'close' ? {} : { page: to } };
    el.handlers.click({ target: { closest: () => b } });
  };
  /** Frames of a quarter second. */
  const pass = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.25) card.update(0.25);
  };
  return { card, el, ui, resident, profile, station, open, said, page, foot, press, pass };
}

/** The capital with nobody about. */
function capital() {
  const g = peopled(3);
  g.monsters.length = 0;
  for (const a of g.s.agents) a.online = false;
  const t = g.world.towns![0];
  const stand = (dx: number, dy: number) => void ([g.p.x, g.p.y] = [t.x + dx, t.y + dy]);
  stand(0.5, 0.5);
  return { g, t, stand };
}

// voice.md §5, a side in one string. The fire-watch board is left out: its page runs over 120 characters (eight streets and
// their order), so nothing of it is entered; the high tier decides how it is cut.
const WORDS: Partial<Record<CardId, string[]>> = {
  broken_axle: ['THE AXLE. IT BROKE. WE STAYED.', "Notches up one side, each with a child's name. The top one says STOP GROWING, NED."],
  first_winter_stone: [
    'TWENTY-TWO CAME DOWN THE ROAD. Aldith Toll, Bram Toll, Wilmot Thrupp, Ede Thrupp, Hob Tilling, Jennet Tilling, Old Marrow, Cass Harrow, Perrin Harrow, Gib Osgood, Maud Osgood, Sim Barker, Annis Pell, Rafe Pell, Dickon Stott, Lettice Stott, Joan Plumb, Tam Stroud, Ibbot Stagg, Emmot Lanner, Hew Ault, and a baby, not yet named.',
    'Low down, smaller, in another hand: AND ONE WHO WAS HERE.',
  ],
  well: ['One bucket each. Then one for whoever is behind you.', 'The rim is ours. Below it the stones are dark, squared, and fit without mortar.'],
  fingerpost: ['ASK ANYONE. FAILING THAT, ASK ME.', 'One arm has been sawn off short. It pointed east, by Stair Street.'],
  wardens_notice: ['NO TOLL IS TAKEN ON THE BRIDGE ROAD. IF SOMEBODY TOOK YOURS, TELL US HOW HE SMILED.', 'Under it, three hands: Wide. Shiny. Copper, the lot of them.'],
  toll_token: ['PAID.', 'PAID AGAIN. And a grin, scratched in, every tooth filled with copper.'],
  toll_plate: ['DOWN, ONE GOLD. UP, FREE.', "A keeper's tally: DOWN 31. UP 32."],
  lamp_slate: ['LAMPS IN MY CARE: {lamps}.', 'Beneath, written and rubbed out more than once: and one.'],
  green_lamp: ['No ladder mark on the post. Two dried leaves beneath.', 'Scratched in the tin: HESK MADE ME.'],
  pot_slate: ['IN THE POT TODAY, WITH THANKS: {names}.'],
  bridge_sign: ['COME BACK THE SAME WAY.', "IN THE COLD, DON'T KNOCK."],
  kindling_sign: ['WHAT YOU CARRY IS YOURS. WHAT YOU CART, WE COUNT.'],
  fell_sign: ['THE FELL, AS THE CROW GOES. NOT A CROW? BRIDGE GATE.'],
  forge_sign: ['IF IT IS HOT IT IS NOT YOURS YET.'],
  records_sign: ['RUBBINGS BOUGHT. Not from here.'],
  tannery_fence: ['YOU GET USED TO IT. You do not.'],
  quiet_sign: ['Hush, please. The baker is asleep.'],
  runestone_chalk: ['Shoes, please. V.A.'],
  garden_gatepost: ['Take a bean. Leave a bean.'],
  long_wait_bench: ['He said an hour.'],
  osgood_shutter: ['LOST: one cat, grey. FOUND: one cat, grey. SAME CAT. LEAVE HER BE.'],
};

describe('the cards and the plan', () => {
  it('twenty-two texts and seven places of names; every spot is in the plan, but two that stand nowhere yet', () => {
    expect(CARD_IDS).toHaveLength(29);
    expect(ids((id) => TOWN_CARDS[id].at === null)).toEqual(['toll_token', 'long_wait_bench']);
    const plots = PLAN.plots.map((p) => p.id);
    const props = PLAN.props.map((p) => p.id);
    for (const id of CARD_IDS) {
      const at = TOWN_CARDS[id].at;
      if (!at) continue;
      if ('prop' in at) expect(props, id).toContain(at.prop);
      else if ('gate' in at) expect(PLAN.gates.find((g) => g.id === at.gate)?.shut, id).toBe(at.sign ? undefined : true);
      else if ('door' in at) expect([...plots, ...props], id).toContain(at.plot);
      else if ('plot' in at) {
        const p = PLAN.plots.find((q) => q.id === at.plot)!;
        // (a house with a door is townpick's, a building without one has its own box)
        expect([p.service, p.door === null], id).toEqual([undefined, at.up !== undefined]);
      } else if ('lamp' in at) expect(PLAN.lamps[at.lamp], id).toBeDefined();
    }
    expect((TOWN_CARDS.green_lamp.at as { lamp: number }).lamp).toBe(PLAN.lamps.length - 1);
  });

  it('the board of a gate hangs where the kit draws it', () => {
    const { bodies } = dressTown(PLAN);
    for (const id of CARD_IDS) {
      const at = TOWN_CARDS[id].at;
      if (!at || !('gate' in at) || !at.sign) continue;
      const b = bodies.find((q) => q.id === `gate_${at.gate}`)!;
      const { pos } = buildKit(b.spec, b.w, b.h) as unknown as { pos: number[] };
      // (its lower edge is the only thing of a gate 1.02 up; the kit's heights are drawn VS times)
      const heights = [...new Set(pos.filter((_, i) => i % 3 === 1).map((y) => y.toFixed(4)))].map(Number);
      const edge = heights.find((y) => Math.abs(y / 1.1917536 - 1.02) < 1e-3)!;
      let [x, y, n] = [0, 0, 0];
      for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i + 1] - edge) < 1e-3) ((x += pos[i] - b.w / 2), (y += pos[i + 2] - b.h / 2), n++);
      const [c, s] = [Math.cos(b.rot ?? 0), Math.sin(b.rot ?? 0)];
      expect(Math.hypot(b.x + b.w / 2 + (x / n) * c + (y / n) * s - at.sign[0], b.y + b.h / 2 - (x / n) * s + (y / n) * c - at.sign[1]), id).toBeLessThan(0.15);
    }
  });

  it('eleven quests leave names, each in one place, and never on a mystery', () => {
    const thanks = CARD_IDS.flatMap((id) => TOWN_CARDS[id].thanks?.quest ?? []);
    expect([...thanks].sort()).toEqual([...NAMES_OF_EIGHT, 'q_listen_first', 'q_one_too_many', 'q_priced_to_go'].sort());
    expect(ids((id) => !!TOWN_CARDS[id].mystery)).toEqual(['first_winter_stone', 'toll_plate', 'green_lamp']);
    expect(ids((id) => !!TOWN_CARDS[id].mystery && !!TOWN_CARDS[id].thanks)).toEqual([]);
    expect(TOWN_CARDS.first_winter_stone.sides[0].names).toHaveLength(22);
  });

  it('words: each card has its sides as voice.md §5 has them; the seven places of names have none', () => {
    expect(ids((id) => TOWN_CARDS[id].sides.length === 0)).toEqual(['market_sign', 'alembic_jar', 'vault_step', 'bell_frame', 'anvil_blocks', 'stall_snare', 'oddment_shelf']);
    // (the fire watch's seven streets stand in columns: they are a list to run a finger down)
    expect(TOWN_CARDS.fire_board.sides).toEqual([{ lines: ['SHOUT THE COLOUR, NOT THE STREET.'], names: ['Wagon Row, red', 'Tailboard Lane, plum', 'Quiet Street, ochre', 'Linen Lane, moss', 'Nosebag Lane, straw', 'Axle Street, tawny', 'Candle Row, bone'] }]);
    for (const [id, sides] of Object.entries(WORDS)) expect(TOWN_CARDS[id as CardId].sides.map(flatSide), id).toEqual(sides);
  });
  it('a card has `more` exactly when it has two sides; no side runs over 120 characters, its names and slots apart; no line is empty', () => {
    for (const id of CARD_IDS) {
      const { sides, more } = TOWN_CARDS[id];
      expect(!!more, id).toBe(sides.length === 2);
      for (const side of sides) {
        const texts = side.lines.map(text);
        expect(texts.every((t) => t.trim().length > 0), id).toBe(true);
        expect(texts.join(' ').replace(/\{\w+\}/g, '').length, id).toBeLessThanOrEqual(120);
      }
    }
  });
  it('the only slots are {lamps} on lamp_slate and {names} on pot_slate; no head of a names page holds a CLOSED_TALK word', () => {
    const slots = CARD_IDS.flatMap((id) =>
      TOWN_CARDS[id].sides.flatMap((side) => side.lines.flatMap((l) => [...text(l).matchAll(/\{(\w+)\}/g)].map((m) => `${id}:${m[1]}`))),
    );
    expect(slots).toEqual(['lamp_slate:lamps', 'pot_slate:names']);
    for (const id of CARD_IDS) {
      const head = TOWN_CARDS[id].thanks?.head;
      if (head) expect(CLOSED_TALK.test(head), head).toBe(false);
    }
  });
});

describe('a click on something to read', () => {
  /** The capital with nobody about, and a stand-in for the cards: a thing round the well's tile, words on the Lamp-House. */
  function town() {
    const g = peopled(3);
    g.monsters.length = 0;
    for (const a of g.s.agents) a.online = false;
    const t = g.world.towns![0];
    [g.p.x, g.p.y] = [t.x + 0.5, t.y + 0.5];
    const reads: TownReads = {
      at: (_, wx, wy, grow) => (Math.hypot(wx - t.x - 4.5, wy - t.y - 2.5) < 0.5 + grow ? { id: 'first_winter_stone', x: t.x + 4.5, y: t.y + 2.5 } : null),
      plot: (id) => (id === 'lamp_house' ? 'lamp_slate' : null),
      title: (id) => TOWN_CARDS[id as CardId].title,
      act: (id) => TOWN_CARDS[id as CardId].act,
    };
    const sent: number[] = [];
    g.clickWorld = (x) => void sent.push(x);
    const opened: string[] = [];
    const ui: ClickUi = { post: () => true, profile: (id) => void opened.push(id), read: (id) => void opened.push(id) };
    return { g, t, reads, sent, opened, ui };
  }

  it('opens its card from anywhere, sends nothing, and the hover says so; without the cards the click is as it was', () => {
    const { g, t, reads, sent, opened, ui } = town();
    const at: [number, number] = [t.x + 4.5, t.y + 2.5];
    expect(pickTown(g, ...at, townOpts(g, true))).toHaveLength(0);
    setTownReads(reads);
    expect(clickAt(g, ...at, townOpts(g, true), ui)).toBe(true);
    expect([opened, sent]).toEqual([['first_winter_stone'], []]);
    expect(pickHover(g, ...at, newHoverHit(), true)).toMatchObject({ kind: 'friend', label: 'The First Winter Stone · click to read' });
  });

  it('a person before it goes first, and the menu has both', () => {
    const { g, t, reads, opened, ui } = town();
    setTownReads(reads);
    const a = g.s.agents[0];
    [a.x, a.y, a.online] = [t.x + 4.5, t.y + 2.9, true];
    expect(pickTown(g, a.x, a.y - 0.4, townOpts(g, true)).map((h) => h.kind)).toEqual(['agent', 'read']);
    const menu = pickTown(g, a.x, a.y - 0.4, townOpts(g, true, 0, 1.2));
    const read = { ...menu.find((h) => h.kind === 'read')! };
    expect(townMenuLabel(g, read)).toBe('Read the First Winter Stone');
    actTown(g, read, ui);
    expect(opened).toEqual(['first_winter_stone']);
  });

  it('a house with words is read, its roof included; any other says whose it is', () => {
    const { g, t, reads } = town();
    setTownReads(reads);
    const kinds = (dx: number, dy: number) => pickTown(g, t.x + dx, t.y + dy, townOpts(g, true)).map((h) => h.kind);
    expect([kinds(4, 7), kinds(4, 4.6), kinds(33, -5)]).toEqual([['read'], ['read'], ['home']]);
  });

  it("boxOf: every spot but `door` and a plot with a door gives a box, which holds its thing; no two boxes overlap; none holds a door, a stand, a seat's spot or a gate's way", () => {
    const boxes: [CardId, Box][] = [];
    for (const id of CARD_IDS) {
      const at = TOWN_CARDS[id].at;
      if (!at) continue;
      const box = boxOf(PLAN, at);
      if ('door' in at || ('plot' in at && at.up === undefined)) {
        expect(box, id).toBeNull();
        continue;
      }
      expect(box, id).not.toBeNull();
      const [x0, y0, x1, y1] = box!;
      const holds = (x: number, y: number, w = 0, h = 0) => expect(x >= x0 && y >= y0 && x + w <= x1 && y + h <= y1, id).toBe(true);
      if ('prop' in at) holds(...(PLAN.props.find((p) => p.id === at.prop)!.rect as [number, number, number, number]));
      else if ('plot' in at) holds(...(PLAN.plots.find((p) => p.id === at.plot)!.rect as [number, number, number, number]));
      else if ('lamp' in at) holds(...(PLAN.lamps[at.lamp] as [number, number]), 1, 1);
      else if ('spot' in at) holds(...(at.spot as [number, number]));
      // (a gate's board hangs over its foot, which one walks under)
      else if (at.sign) expect([(x0 + x1) / 2, y1 < at.sign[1]], id).toEqual([at.sign[0], true]);
      else holds(...(PLAN.gates.find((g) => g.id === at.gate)!.at as [number, number]));
      boxes.push([id, box!]);
    }
    expect(boxOf(PLAN, { prop: 'nothing', up: 1 })).toBeNull();
    expect(boxOf(PLAN, { gate: 'nothing' })).toBeNull();
    expect(boxOf(PLAN, { lamp: 99 })).toBeNull();

    const overlap = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    for (const [i, [a, box]] of boxes.entries()) for (const [b, other] of boxes.slice(i + 1)) expect(overlap(box, other), `${a} ${b}`).toBe(false);

    const tiles: XY[] = [
      ...PLAN.plots.flatMap((p) => (p.door ? [p.door] : [])),
      ...PLAN.props.flatMap((p) => (p.stand ? [p.stand] : [])),
      ...Object.values(PLAN.seats).flatMap((q) => [...q.work, q.rain, ...q.dusk, ...(q.night ? [q.night] : [])]),
      ...PLAN.gates.filter((g) => !g.shut).map((g) => g.at),
      // the bridge's road
      ...[48, 49].flatMap((x) => [-1, 0, 1].map((y): XY => [x, y])),
    ];
    for (const [id, box] of boxes) for (const [x, y] of tiles) expect(overlap(box, [x, y, x + 1, y + 1]), `${id} at ${x},${y}`).toBe(false);
  });
  it('with the real TownCard over 500 seeded points of the town: the hover and the click name the same card, and no service, resident or fingerpost loses a point it had', () => {
    const { g, t, sent } = town();
    wire(g, { thanks: NAMES_OF_EIGHT.map((q) => [q, 1, ['Wick']]) });
    const { card } = stage(g);
    const read: string[] = [];
    const ui: ClickUi = { post: () => true, profile: () => {}, read: (id) => void read.push(id) };
    // half over the whole plan, half about the things and the houses that have words
    const [ox, oy] = PLAN.origin;
    const about: XY[] = CARD_IDS.flatMap((id): XY[] => {
      const at = TOWN_CARDS[id].at;
      if (!at || 'door' in at) return [];
      const box = boxOf(PLAN, at);
      if (box) return [[(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]];
      if (!('plot' in at)) return [];
      const [x, y, w, h] = PLAN.plots.find((p) => p.id === at.plot)!.rect;
      return [[x + w / 2, y + h / 2]];
    });
    const dice = new RNG(41);
    const rng = () => dice.next();
    const reached = new Set<string>();
    const kept = new Set<string>();
    const out = newHoverHit();
    for (let i = 0; i < 500; i++) {
      const [ax, ay] = i % 2 ? about[(i >> 1) % about.length] : [ox + rng() * PLAN.rows[0].length, oy + rng() * PLAN.rows.length];
      // (each of them at its middle first)
      const spread = i % 2 && i >> 1 >= about.length ? 4 : 0;
      const wx = t.x + ax + (rng() - 0.5) * spread;
      const wy = t.y + ay + (rng() - 0.5) * spread;
      const three = rng() < 0.5;
      setTownReads(null);
      const was = pickTown(g, wx, wy, townOpts(g, three))[0];
      const before = was && { kind: was.kind, station: was.station, body: was.body };
      setTownReads(card);
      if (before && ['service', 'post', 'resident'].includes(before.kind)) {
        const now = pickTown(g, wx, wy, townOpts(g, three))[0];
        expect({ kind: now.kind, station: now.station, body: now.body }, `${wx},${wy}`).toEqual(before);
        kept.add(before.kind);
      }
      read.length = 0;
      sent.length = 0;
      const label = pickHover(g, wx, wy, out, three).label;
      clickAt(g, wx, wy, townOpts(g, three), ui);
      expect(label?.endsWith('click to read') ? label : null, `${wx},${wy}`).toBe(read[0] ? `${TOWN_CARDS[read[0] as CardId].title} · click to read` : null);
      if (read[0]) {
        expect([card.has(read[0]), sent.length]).toEqual([true, 0]);
        reached.add(read[0]);
      }
    }
    expect([...kept].sort()).toEqual(['post', 'resident', 'service']);
    // (all but those reached from a window or the post's list, and those that stand nowhere)
    const street = CARD_IDS.filter((id) => TOWN_CARDS[id].at && !('door' in TOWN_CARDS[id].at!) && id !== 'fingerpost');
    expect([...reached].sort()).toEqual([...street].sort());
  });
  it("at(): a finger's grow reaches a lamp from a tile away; a thing with no page is never hit", () => {
    const { g, t } = town();
    const { card } = stage(g);
    const at = (dx: number, dy: number, grow: number) => card.at(t, t.x + dx, t.y + dy, grow)?.id ?? null;
    // the green lamp's tile is [-14, 28]
    expect([at(-13.5, 28.5, 0), at(-15, 28.5, touchPad(2.5)), at(-14.5, 28.5, touchPad(2.5)), at(-15, 28.5, touchPad(1.25))]).toEqual(['green_lamp', null, 'green_lamp', 'green_lamp']);
    expect(card.at(t, t.x - 13.5, t.y + 28.5, 0)).toMatchObject({ x: t.x - 13.5, y: t.y + 28.5 });
    // the bell's frame has only names
    expect(at(17, -2.5, 1.2)).toBeNull();
    wire(g, { thanks: [['q_truer_note', 1, []]] });
    expect(at(17, -2.5, 1.2)).toBeNull();
    wire(g, { thanks: [['q_truer_note', 1, ['Wick']]] });
    expect(at(17, -2.5, 0)).toBe('bell_frame');
  });
  it('doorHtml: a button in the windows of hearth, forge, tannery and runestone; market, alembic and vault only once their quest has a name; none outside the town', () => {
    const { g, stand } = capital();
    const { card, station, ui } = stage(g);
    for (const [kind, id] of [['hearth', 'pot_slate'], ['forge', 'forge_sign'], ['tannery', 'tannery_fence'], ['runestone', 'runestone_chalk']] as const)
      expect(card.doorHtml(kind)).toBe(`<div class="tc-door"><button class="small" data-read="${id}">${TOWN_CARDS[id].act}</button></div>`);
    const names = ['market', 'alembic', 'vault'] as const;
    expect(names.map((k) => card.doorHtml(k))).toEqual(['', '', '']);
    wire(g, { thanks: NAMES_OF_EIGHT.map((q) => [q, 1, ['Wick']]) });
    expect(names.map((k) => /data-read="(\w+)"/.exec(card.doorHtml(k))?.[1])).toEqual(['market_sign', 'alembic_jar', 'vault_step']);
    expect([card.doorHtml('contracts'), card.doorHtml('nothing')]).toEqual(['', '']);
    // the button opens the card, and the window gives way
    for (const id of ['pot_slate', 'runestone_chalk', 'market_sign', 'alembic_jar', 'vault_step', 'forge_sign', 'tannery_fence']) {
      station.handlers.click({ target: { closest: () => ({ dataset: { read: id } }) } });
      expect(card.el.innerHTML).toContain(`>${escapeHtml(TOWN_CARDS[id as CardId].place)}<`);
    }
    expect(ui.openStation).toHaveBeenLastCalledWith(null);
    // a forge of another hub: the player is not in the town
    stand(400, 0);
    expect(['forge', 'hearth', 'market'].map((k) => card.doorHtml(k))).toEqual(['', '', '']);
  });
});

describe('the card', () => {
  it('cardPages: sides then names; nobody in live.thanks: no names page, and the places of names have no page at all', () => {
    for (const id of CARD_IDS) expect(cardPages(id, live()).map((p) => p.key), id).toEqual(['front', 'back'].slice(0, TOWN_CARDS[id].sides.length));
    const some = live({ thanks: new Map(CARD_IDS.flatMap((id) => TOWN_CARDS[id].thanks?.quest ?? []).map((q) => [q, { n: 1, names: ['Wick'] }])) });
    for (const id of CARD_IDS)
      expect(cardPages(id, some).map((p) => p.key), id).toEqual([...['front', 'back'].slice(0, TOWN_CARDS[id].sides.length), ...(TOWN_CARDS[id].thanks ? ['names'] : [])]);
    // (a count with no name written is nobody there)
    expect(cardPages('bell_frame', live({ thanks: thanked('q_truer_note', 3, []) }))).toEqual([]);
    const { g } = capital();
    const { card } = stage(g);
    for (const id of ['toll_token', 'long_wait_bench'] as const) {
      expect([cardPages(id, liveOf(g)).length > 0, card.has(id)], id).toEqual([true, false]);
      card.open(id);
      expect(card.isOpen).toBe(false);
    }
    expect([card.has('well'), card.has('bell_frame'), card.has('nothing'), card.plot('lamp_house'), card.plot('bridge_tower'), card.plot('forge')]).toEqual([true, false, false, 'lamp_slate', null, null]);
  });
  it('slots: lamp_slate says 33; pot_slate names who gave, or a spoon', () => {
    const { g } = capital();
    const lines = (id: CardId) => cardPages(id, liveOf(g))[0].lines;
    expect(lines('lamp_slate')).toEqual(['LAMPS IN MY CARE: 33.']);
    expect(lines('pot_slate')).toEqual(['IN THE POT TODAY:', 'a spoon.']);
    wire(g, { pot: [12, ['Bryn', 'Wick']] });
    expect(lines('pot_slate')).toEqual(['IN THE POT TODAY, WITH THANKS:', 'Bryn, Wick.']);
  });
  it('names page: the head, 8 names newest first, the player\'s own in gold, how many came before', () => {
    const names = ['Ash', 'Bryn', 'Wren', 'Dell', 'Elm', 'Fay', 'Gil', 'Hob'];
    const page = (n: number) => cardPages('fingerpost', live({ thanks: thanked('q_no_name', n, names) })).at(-1)!;
    expect(page(12)).toEqual({ key: 'names', lines: ['READ TO KIT BY'], names, more: 4 });
    expect(pageHtml(page(12), 'Wren')).toBe(
      `<p class="tc-cut">READ TO KIT BY</p><ul class="tc-names">${names.map((n) => `<li${n === 'Wren' ? ' class="gold"' : ''}>${n}</li>`).join('')}</ul><p class="tc-seen">And 4 before them.</p>`,
    );
    expect(pageHtml(page(8), 'Wren')).toMatch(/<\/ul>$/);
    // the stone's names stand between its first line and the rest
    expect(pageHtml(cardPages('first_winter_stone', live())[0], 'Wren')).toMatch(/^<p class="tc-cut">TWENTY-TWO CAME DOWN THE ROAD\.<\/p><ul class="tc-names"><li>Aldith Toll<\/li>/);
  });
  it('townCardHtml: title, place, a close button; one button for every page but the one shown; every name escaped; home said last', () => {
    const html = townCardHtml('well', cardPages('well', live()), 'front', 'Wren');
    expect(html).toContain(barHtml(headHtml({ title: 'The well', sub: 'Well Square' })));
    expect(html).toContain('<div class="tc-page" aria-live="polite"><p class="tc-cut">One bucket each.</p>');
    const at = (id: CardId, key: PageKey, l = live()) => feet(townCardHtml(id, cardPages(id, l), key, 'Wren'));
    expect([at('well', 'front'), at('well', 'back')]).toEqual([[['back', 'Look closer']], [['front', 'Step back']]]);
    expect([at('first_winter_stone', 'front'), at('first_winter_stone', 'back')]).toEqual([[['back', 'Turn it over']], [['front', 'Turn it back']]]);
    const seen = live({ thanks: thanked('q_tibs_list', 1, ['<b>x</b>']) });
    expect(at('wardens_notice', 'front', seen)).toEqual([['back', 'Look closer'], ['names', 'Read the names']]);
    expect(at('wardens_notice', 'names', seen)).toEqual([['front', 'Step back'], ['back', 'Look closer']]);
    expect(pageLabel('records_sign', 'front')).toBe('Step back');
    expect(townCardHtml('quiet_sign', cardPages('quiet_sign', live()), 'front', 'Wren')).toContain('<div class="tc-foot row"></div>');
    const names = townCardHtml('wardens_notice', cardPages('wardens_notice', seen), 'names', 'Wren');
    expect(names).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(names).not.toContain('<b>');
    const pot = townCardHtml('pot_slate', cardPages('pot_slate', live({ pot: ['<i>y</i>'] })), 'front', 'Wren');
    expect(pot).toContain('&lt;i&gt;y&lt;/i&gt;.');
    expect(pot).not.toContain('<i>');

    expect(townCardHtml('osgood_shutter', cardPages('osgood_shutter', live()), 'front', 'Wren', 'A <b> lives here.')).toContain('<div class="tc-foot row"><div class="tc-home">A &lt;b&gt; lives here.</div></div>');
    // opened in the town: the houses with a door say whose they are, the tower and the services do not
    const { g } = capital();
    const { card, foot } = stage(g);
    card.open('osgood_shutter');
    expect(foot()).toBe(`<div class="tc-home">${escapeHtml(homeLine(PLAN.plots.find((p) => p.id === 'osgoods_stores')!.key))}</div>`);
    for (const id of ['fire_board', 'forge_sign', 'well']) {
      card.open(id);
      expect(card.el.innerHTML, id).not.toContain('tc-home');
    }
  });
  it('walkedOff: 4 tiles farther than where it was opened, never within 9', () => {
    expect([walkedOff(2, 9), walkedOff(2, 9.1), walkedOff(30, 34), walkedOff(30, 34.1)]).toEqual([false, true, false, true]);
  });
  it('nearCard: the nearest thing within reach; never a mystery, nor one that is known', () => {
    const near = (x: number, y: number, known: CardId[] = []) => nearCard(PLAN, x, y, live(), new Set(known));
    expect([near(-4, 5.5), near(-2.4, 3), near(-2.6, 3)]).toEqual(['well', 'fingerpost', 'well']);
    for (const id of ['first_winter_stone', 'toll_plate', 'green_lamp'] as const) {
      const [x0, y0, x1, y1] = boxOf(PLAN, TOWN_CARDS[id].at!)!;
      expect(near((x0 + x1) / 2, (y0 + y1) / 2), id).not.toBe(id);
    }
    expect(near(-4, 5.5, ['well'])).toBeNull();
    // (a house is its door tile)
    expect(near(4.5, 11)).toBe('lamp_slate');
    expect(near(-30, -8)).toBeNull();
    // a place of names has a word only once somebody is written there
    expect(near(17, -1)).toBeNull();
    expect(nearCard(PLAN, 17, -1, live({ thanks: thanked('q_truer_note', 1, ['Wick']) }), new Set())).toBe('bell_frame');
  });
  it("TownCard: open closes the resident's card, the profile and the station; the same card again changes nothing; Escape, death, link and walking away close it", () => {
    const { g, stand } = capital();
    const { card, el, ui, resident, profile, page, foot, press, pass } = stage(g);
    [resident.isOpen, profile.isOpen] = [true, true];
    stand(-3, 5.5);
    card.open('well');
    expect([card.isOpen, el.classList.contains('open'), resident.isOpen, profile.isOpen, focused === el]).toEqual([true, true, false, false, true]);
    expect([ui.openStation.mock.calls, ui.underFrame.mock.calls.length, ui.clearOf.mock.calls.length]).toEqual([[[null]], 1, 1]);
    expect(page()).toContain('One bucket each.');

    // a page is written in place, the keyboard goes to the foot
    const frame = el.innerHTML;
    press('back');
    expect(page()).toContain('tc-seen');
    expect([feet(foot()), focused?.dataset.page, el.innerHTML]).toEqual([[['front', 'Step back']], 'front', frame]);
    card.open('well');
    expect([ui.openStation.mock.calls.length, page().includes('tc-seen')]).toEqual([1, true]);
    press('front');
    expect([page().includes('One bucket each.'), focused?.dataset.page]).toEqual([true, 'back']);
    press('close');
    expect([card.isOpen, el.classList.contains('open'), el.innerHTML]).toEqual([false, false, '']);

    // once a second the words are read again; the button that had the keyboard keeps it
    card.open('fingerpost');
    el.querySelector('.tc-foot button')!.focus();
    wire(g, { thanks: [['q_no_name', 1, ['Wick']]] });
    pass(0.75);
    expect(feet(foot())).toHaveLength(1);
    pass(0.25);
    expect([feet(foot()).map((b) => b[0]), focused?.dataset.page]).toEqual([['back', 'names'], 'back']);
    press('names');
    expect(page()).toContain('<li>Wick</li>');
    // (the names page gone: the first)
    wire(g);
    pass(1);
    expect([page().includes('ASK ANYONE'), feet(foot()).map((b) => b[0]), focused?.dataset.page]).toEqual([true, ['back'], 'back']);

    for (const other of [resident, profile]) {
      card.open('well');
      pass(0.25);
      expect(card.isOpen).toBe(true);
      other.isOpen = true;
      pass(0.25);
      expect(card.isOpen).toBe(false);
      other.isOpen = false;
    }

    const escape = Object.assign(Object.create(UI.prototype) as object, { menu: { close: () => false }, reads: card, resident: null, profile, book: { isOpen: false }, hideTip() {}, hideCtx() {}, stationKind: null }) as unknown as UI;
    card.open('well');
    expect([escape.closeAll(), card.isOpen]).toEqual([true, false]);
    expect(escape.closeAll()).toBe(false);
    for (const [ev, arg] of [['death', undefined], ['link', false]] as const) {
      card.open('well');
      g.emit(ev, arg);
      expect(card.isOpen, ev).toBe(false);
    }

    // walking: the well's middle is at [-4, 3.5]; opened 2 tiles off, it stays to 9
    stand(-4, 5.5);
    card.open('well');
    stand(-4, 12.4);
    pass(0.25);
    expect(card.isOpen).toBe(true);
    stand(-4, 12.6);
    pass(0.25);
    expect(card.isOpen).toBe(false);

    ui.chatFocused = true;
    focused = null;
    card.open('well');
    expect([card.isOpen, focused]).toEqual([true, null]);
  });
  it('TownCard.update: the word shows after 0.6 s of standing, goes with the first step, with anything open, and not for a card that was read', () => {
    const { g, t, stand } = capital();
    const { card, resident, profile, station, open, said, press, pass } = stage(g);
    const word = () => said.at(-1) ?? null;
    stand(-3, 5.5);
    pass(0.75);
    expect(said).toEqual([]);
    pass(0.5);
    expect(said).toEqual([{ text: 'The well · click to read', x: t.x - 4, y: t.y + 5.4 }]);
    pass(2);
    expect(said).toHaveLength(1);
    stand(-3.1, 5.5);
    card.update(0.02);
    expect(word()).toBeNull();
    pass(1);
    expect(word()?.text).toBe('The well · click to read');

    const covers: [string, (on: boolean) => void][] = [
      ['window', (on) => (on ? station.classList.add('open') : station.classList.remove('open'))],
      ['dialog', (on) => void (open.modal = on)],
      ['resident', (on) => void (resident.isOpen = on)],
      ['profile', (on) => void (profile.isOpen = on)],
    ];
    for (const [what, set] of covers) {
      set(true);
      pass(0.25);
      expect(word(), what).toBeNull();
      set(false);
      pass(0.25);
      expect(word()?.text, what).toBe('The well · click to read');
    }
    open.coarse = true;
    stand(-3, 5.5);
    pass(1.25);
    expect(word()?.text).toBe('The well · click to read');

    // another card open: no word; the well was not read, its word comes back
    card.open('quiet_sign');
    expect(word()).toBeNull();
    pass(1);
    expect(word()).toBeNull();
    press('close');
    pass(1);
    expect(word()?.text).toBe('The well · click to read');
    card.open('well');
    press('close');
    said.length = 0;
    stand(-3.1, 5.5);
    pass(3);
    expect(said).toEqual([]);
  });
});

// (who is thanked, saves and the wire: tests/townthanks.test.ts)

describe('the solo game', () => {
  it('nothing that main.ts reaches by a plain import is the words or the card; main.ts loads it only behind `g.chunked`', () => {
    const sources = import.meta.glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const seen = new Set<string>();
    const queue = ['../src/main.ts'];
    while (queue.length) {
      const key = queue.pop()!;
      if (seen.has(key)) continue;
      seen.add(key);
      for (const m of sources[key].matchAll(/^(?:import|export)\s+(type\s+)?(?:([^'";]*?)\s*from\s*)?'(\.[^']+)'/gm)) {
        // (types are erased: `import type`, or braces holding types only)
        const braces = /^\{([^}]*)\}$/.exec(m[2] ?? '')?.[1];
        if (m[1] || braces?.split(',').every((s) => !s.trim() || s.trim().startsWith('type '))) continue;
        const base = new URL(m[3], `file:///x/${key.slice(3)}`).pathname.replace('/x/', '../');
        const hit = [base, `${base}.ts`, `${base}/index.ts`].find((k) => k in sources);
        if (hit) queue.push(hit);
      }
    }
    for (const reached of ['../src/ui/ui.ts', '../src/ui/fingerpost.ts', '../src/game/townpick.ts', '../src/render/hover.ts']) expect(seen).toContain(reached);
    expect([...seen].filter((k) => /\/(data\/towncards|ui\/towncard)\.ts$/.test(k))).toEqual([]);
    const loads = Object.entries(sources).flatMap(([file, code]) => code.split('\n').filter((l) => /import\(\s*'[^']*\/towncards?'/.test(l)).map((l) => [file, l.trim()]));
    expect(loads).toHaveLength(1);
    expect(loads[0][0]).toBe('../src/main.ts');
    expect(loads[0][1]).toMatch(/^if \(g\.chunked\) void import\('\.\/ui\/towncard'\)/);
  });
  it('a solo Game has no town: 200 seeded clicks and hovers are the same with the cards set and without', () => {
    const g = new Game(newGame('Wren', 7), 7);
    expect(g.world.towns).toBeUndefined();
    const run = () => {
      const dice = new RNG(9);
      const rng = () => dice.next();
      const out: unknown[] = [];
      g.clickWorld = (x, y) => void out.push(['walk', x, y]);
      g.clickAgent = (id) => (out.push(['agent', id]), true);
      const ui: ClickUi = { post: () => true, profile: (id) => void out.push(id), read: (id) => void out.push(['read', id]) };
      const hit = newHoverHit();
      for (let i = 0; i < 200; i++) {
        const [x, y] = [g.p.x + (rng() - 0.5) * 60, g.p.y + (rng() - 0.5) * 60];
        const { kind, label } = pickHover(g, x, y, hit, i % 2 === 0);
        out.push([kind, label, clickAt(g, x, y, townOpts(g, i % 2 === 0), ui)]);
      }
      return out;
    };
    const without = run();
    const { card } = stage(g);
    const at = vi.spyOn(card, 'at');
    expect(run()).toEqual(without);
    expect(at).not.toHaveBeenCalled();
    card.open('well');
    expect([card.isOpen, card.doorHtml('forge')]).toEqual([false, '']);
  });
});
