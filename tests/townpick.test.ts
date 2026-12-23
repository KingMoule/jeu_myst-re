// What a click means in Brindlehollow (docs/design/town/ui.md §2): the order of what lies under a point, the roofs in
// 3D, the person on a door, the menu of whoever is behind, and that the hover says what the click does.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MONSTERS } from '../src/data/monsters';
import { Game } from '../src/game/game';
import { pickAgent } from '../src/game/profile';
import { newGame } from '../src/game/save';
import { MENU_REACH, actTown, clickAt, pickTown, touchPad, townMenuLabel, type ClickUi } from '../src/game/townpick';
import type { Monster } from '../src/game/game';
import type { AgentState } from '../src/game/state';
import type { Station } from '../src/game/world';
import { newHoverHit, pickHover, townOpts, townRows } from '../src/render/hover';
import { TOWN_BODIES } from '../src/data/townsfolk';
import { DAWN_AT, NIGHT_AT } from '../src/game/realm/townsfolk';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import { peopled } from './r2live-kit';

/** The capital with a few adventurers, none online until placed, and no monster; the player out in the square. */
function town() {
  const g = peopled(3);
  g.monsters.length = 0;
  const t = g.world.towns![0];
  for (const a of g.s.agents) a.online = false;
  [g.p.x, g.p.y] = [t.x + 0.5, t.y + 0.5];
  const sent: [number, number][] = [];
  g.clickWorld = (x, y) => void sent.push([x, y]);
  const opened: string[] = [];
  const ui: ClickUi = { post: (x, y) => (opened.push(`post ${x - t.x},${y - t.y}`), true), profile: (id) => void opened.push(id) };
  const station = (id: Station['id']) => g.world.stations.find((s) => s.id === id)!;
  /** An adventurer online with their feet at (x, y). */
  const put = (i: number, x: number, y: number) => {
    const a = g.s.agents[i];
    [a.x, a.y, a.online] = [x, y, true];
    return a;
  };
  const pick = (wx: number, wy: number, three = true, pad = 0, reach = 0) =>
    pickTown(g, wx, wy, townOpts(g, three, pad, reach)).map((h) => h.agent?.id ?? h.station?.id ?? h.kind);
  const click = (wx: number, wy: number, three = true, pad = 0) => ((sent.length = 0), (opened.length = 0), clickAt(g, wx, wy, townOpts(g, three, pad), ui));
  return { g, t, sent, opened, ui, station, put, pick, click };
}
const door = (s: Station): [number, number] => [s.x + 0.5, s.y + 0.5];
const slime = (x: number, y: number): Monster => ({ id: 1, x, y, size: 1, dead: false, def: MONSTERS[0], target: null }) as unknown as Monster;

describe('a click in a drawn town', () => {
  it('a person on a door gives way to it, tile and body; two tiles aside, their profile', () => {
    const { station, put, pick, click, sent, opened } = town();
    const f = station('forge');
    const a = put(0, ...door(f));
    for (const y of [a.y, a.y - 0.4, a.y - 0.9]) {
      expect(pick(a.x, y)).toEqual(['forge', a.id]);
      click(a.x, y);
      expect([sent, opened]).toEqual([[door(f)], []]);
    }
    // (beside the door tile, still on their body: the circle is theirs, the door has it)
    put(0, f.x + 0.9, f.y + 0.5);
    expect(pick(f.x + 1.2, f.y + 0.2)).toEqual(['forge', a.id]);
    put(0, f.x + 2.5, f.y + 0.5);
    expect(pick(a.x, a.y - 0.4)).toEqual([a.id]);
    click(a.x, a.y - 0.4);
    expect([sent, opened]).toEqual([[], [a.id]]);
  });

  it("every service is at its door, stand and footprint, and the point sent is its door", () => {
    const { g, station, pick, click, sent } = town();
    const ids = ['alembic', 'board', 'contracts', 'field', 'forge', 'guildhall', 'hearth', 'lodge', 'market', 'runestone', 'tannery', 'vault', 'vendor', 'workbench', 'yard'] as const;
    for (const id of ids) {
      const s = station(id);
      expect(pick(...door(s))[0], id).toBe(id);
      click(...door(s));
      expect(sent, id).toEqual([door(s)]);
      if (id !== 'field') expect(pick(s.bx + 0.5, s.by + 0.5)[0], id).toBe(id);
    }
    expect(g.world.stations.length).toBeGreaterThanOrEqual(ids.length);
  });

  it("in 3D the roof rows are the building's; not from behind it, and not in 2D", () => {
    const { g, station, pick, click, sent } = town();
    const v = station('vault');
    const at: [number, number] = [v.bx + 1.5, v.by - 1.5];
    expect(townRows(g, v)).toBeGreaterThanOrEqual(2);
    expect(pick(...at)[0]).toBe('vault');
    click(...at);
    expect(sent).toEqual([door(v)]);
    expect(pick(...at, false)).toEqual([]);
    click(...at, false);
    expect(sent).toEqual([at]);
    [g.p.x, g.p.y] = [v.bx + 2.5, v.by - 0.5];
    expect(townRows(g, v)).toBe(0);
    expect(pick(...at)).toEqual([]);
    // the boards and the ring of stones: one row
    for (const id of ['contracts', 'board', 'runestone'] as const) {
      const s = station(id);
      expect([pick(s.bx + 0.5, s.by - 0.5)[0], pick(s.bx + 0.5, s.by - 1.5)[0] === id], id).toEqual([id, false]);
    }
  });

  it('the Tilled Field is walked on: an adventurer in it, its profile; on its stand, the field', () => {
    const { station, put, pick, click, sent } = town();
    const f = station('field');
    const a = put(0, f.bx + 0.5, f.by + 0.5);
    expect(pick(a.x, a.y - 0.4)).toEqual([a.id]);
    click(a.x + 3, a.y);
    expect(sent).toEqual([[a.x + 3, a.y]]);
    put(0, ...door(f));
    expect(pick(a.x, a.y - 0.4)).toEqual(['field', a.id]);
  });

  it("the croft: only what blocks there, and the point sent is not its open gate", () => {
    const { g, station, put, pick, click, sent } = town();
    const c = station('homestead');
    const a = put(0, ...door(c));
    expect(pick(a.x, a.y - 0.4)).toEqual([a.id]);
    a.online = false;
    expect(pick(a.x, a.y)).toEqual([]);
    const at: [number, number] = [c.bx + 0.3, c.by + 4.7];
    expect(pick(...at)).toEqual(['homestead']);
    click(...at);
    expect(sent).toEqual([[c.bx + 0.5, c.by + 4.5]]);
    expect(g.world.walkable(c.bx, c.by + 4)).toBe(false);
  });

  it('a monster on a door takes the click', () => {
    const { g, station, pick, click, sent } = town();
    const f = station('forge');
    g.monsters.push(slime(...door(f)));
    expect(pick(f.x + 0.5, f.y + 0.3)).toEqual([]);
    click(f.x + 0.5, f.y + 0.3);
    expect(sent).toEqual([[f.x + 0.5, f.y + 0.3]]);
  });

  it('two adventurers close together: the nearer first', () => {
    const { t, put, pick } = town();
    const a = put(0, t.x + 0.5, t.y - 2.5);
    const b = put(1, a.x + 0.3, a.y);
    expect(pick(a.x + 0.1, a.y - 0.4)).toEqual([a.id, b.id]);
    expect(pick(a.x + 0.2, a.y - 0.4)).toEqual([b.id, a.id]);
  });

  it("a finger's circle: 1.1 tiles at zoom 1.25, 0.55 at 2.5; the post's box grows by as much, no door does", () => {
    const { t, station, put, pick } = town();
    expect([touchPad(1.25), touchPad(2.5), touchPad(1)]).toEqual([1.1, 0.55, 1.1]);
    const a = put(0, t.x + 0.5, t.y - 2.5);
    expect([pick(a.x + 1, a.y - 0.4), pick(a.x + 1, a.y - 0.4, true, touchPad(1.25))]).toEqual([[], [a.id]]);
    a.online = false;
    const post: [number, number] = [t.x - 2 - 0.9, t.y + 3];
    expect([pick(...post), pick(...post, true, touchPad(2.5)), pick(...post, true, touchPad(1.25))]).toEqual([[], [], ['post']]);
    const f = station('forge');
    expect(pick(f.x - 0.5, f.y + 0.5, false, touchPad(1.25))).toEqual([]);
  });

  it('the fingerpost opens, over an adventurer; a home sends to its door, under one', () => {
    const { g, t, put, pick, click, sent, opened } = town();
    const a = put(0, t.x - 1.5, t.y + 3.8);
    expect(pick(a.x, a.y - 0.4)).toEqual(['post', a.id]);
    expect(click(a.x, a.y - 0.4)).toBe(true);
    expect([sent, opened]).toEqual([[], ['post -1.5,3.5']]);
    // the lamp house: footprint, and in 3D its roof
    const h = g.world.houses!.find((s) => s.plot === 'lamp_house')!;
    a.online = false;
    for (const [x, y] of [[h.bx + 1.5, h.by + 1.5], [h.bx + 1.5, h.by - 0.5]]) {
      expect(pick(x, y)).toEqual(['house']);
      click(x, y);
      expect(sent).toEqual([door(h)]);
    }
    expect(pick(h.bx + 1.5, h.by - 0.5, false)).toEqual([]);
    put(0, h.bx + 1.5, h.by + 1.9);
    expect(pick(a.x, a.y - 0.4)).toEqual([a.id, 'house']);
  });

  it('the menu of the person behind: everything within 1.2 tiles, in order, six at most', () => {
    const { g, station, put, pick, ui, sent, opened } = town();
    const v = station('vault');
    const a = put(0, v.bx + 1.5, v.by - 0.2);
    expect(pick(a.x, a.y - 0.4, true, 0, MENU_REACH)).toEqual(['vault', a.id]);
    const hits = pickTown(g, a.x, a.y - 0.4, townOpts(g, true, 0, MENU_REACH)).map((h) => ({ ...h }));
    expect(hits.map((h) => townMenuLabel(g, h))).toEqual(['Open the Vault', `${a.name} · Lv ${g.sim.combatLevel(a)}`]);
    for (const h of hits) actTown(g, h, ui);
    expect([sent, opened]).toEqual([[door(v)], [a.id]]);
    const post = pickTown(g, v.x + 0.5, v.y + 0.5, townOpts(g, true, 0, MENU_REACH));
    expect(post.map((h) => townMenuLabel(g, h))).toEqual(['Open the Vault']);
    const many = g.s.agents.slice(0, 3);
    many.forEach((_, i) => put(i, v.x + 0.3 + i * 0.1, v.y + 0.5));
    for (let i = 3; i < 8; i++) g.s.agents[i] = { ...many[0], id: `more${i}` } as AgentState;
    expect(pickTown(g, v.x + 0.5, v.y + 0.2, townOpts(g, true, 0, MENU_REACH))).toHaveLength(6);
  });

  it('the hover says what the click does, on 500 points of the town', () => {
    const { g, t, station, put, sent, opened, click } = town();
    // two on doors, one in the open
    ['forge', 'vault'].forEach((id, i) => put(i, ...door(station(id as Station['id']))));
    put(2, t.x + 0.5, t.y - 2.5);
    const spots = [g.s.agents[0], g.s.agents[1], g.s.agents[2], { x: t.x - 1.5, y: t.y + 3.5 }];
    const r = new RNG(11);
    const out = newHoverHit();
    const seen = new Set<string>();
    for (let n = 0; n < 500; n++) {
      // (half of the points round the adventurers and the post, the rest anywhere in the walls)
      const b = n % 2 ? spots[(n >> 1) % spots.length] : null;
      const wx = b ? b.x + r.range(-1, 1) : t.x + r.range(-34, 46);
      const wy = b ? b.y + r.range(-1.6, 0.6) : t.y + r.range(-32, 28);
      const three = n % 4 < 2;
      const h = pickHover(g, wx, wy, out, three);
      const { kind, obj, label } = h;
      click(wx, wy, three);
      const at = `${wx - t.x},${wy - t.y}`;
      if (label && !kind) {
        // a home: whose it is, and its door
        expect(g.world.houses!.some((s) => sent[0][0] === s.x + 0.5 && sent[0][1] === s.y + 0.5), at).toBe(true);
        seen.add('home');
      } else if (label?.endsWith('?"')) {
        expect(g.residentUnder(...sent[0]), at).not.toBeNull();
        seen.add('resident');
      } else if (label?.startsWith('Fingerpost')) (expect(opened[0], at).toMatch(/^post/), seen.add('post'));
      else if (label) {
        // the door; or, on the field's ground and a front row, the point itself, which clickWorld gives that station
        const s = obj as Station;
        const [tx, ty] = [Math.floor(wx), Math.floor(wy)];
        const own = tx >= s.bx && tx < s.bx + s.w && ty >= s.by && ty <= s.by + s.h;
        const raw = own && sent[0]?.[0] === wx && sent[0]?.[1] === wy;
        expect(sent, at).toEqual([raw ? [wx, wy] : door(s)]);
        expect(kind).toBe('friend');
        seen.add('service');
      }
      else if (kind === 'ally') (expect(opened, at).toEqual([(obj as AgentState).id]), seen.add('agent'));
      else (expect(opened, at).toEqual([]), expect(sent, at).toHaveLength(1), seen.add('other'));
    }
    expect([...seen].sort()).toEqual(['agent', 'home', 'other', 'post', 'resident', 'service']);
  });

  it('the hover line: the name, the plan street where there is one, at the foot of the door', () => {
    const { g, t, station } = town();
    const out = newHoverHit();
    const f = station('forge');
    expect(pickHover(g, ...door(f), out, true)).toMatchObject({ kind: 'friend', obj: f, label: 'Forge · Bell Yard · click to open', lx: f.x + 0.5, ly: f.y + 1.4 });
    expect(pickHover(g, ...door(station('contracts')), out, true).label).toBe('Contract Board · click to open');
    expect(pickHover(g, ...door(station('alembic')), out, true).label).toBe('Alembic · Slack Lane · click to open');
    expect(pickHover(g, t.x - 1.5, t.y + 3.5, out, true)).toMatchObject({ kind: 'friend', obj: null, label: 'Fingerpost · click to find your way', lx: t.x - 1.5, ly: t.y + 4.4 });
    const h = g.world.houses!.find((s) => s.plot === 'lamp_house')!;
    expect(pickHover(g, h.bx + 1.5, h.by + 1.5, out, true)).toMatchObject({ kind: null, label: 'The Lamp-House. The only window in town with no shutter.' });
  });
});

describe('the last words', () => {
  it('General Goods and the croft take no "the" in the menu', () => {
    const { g, station } = town();
    const c = station('homestead');
    const label = (wx: number, wy: number) => pickTown(g, wx, wy, townOpts(g, true, 0, MENU_REACH)).map((h) => townMenuLabel(g, h));
    expect(label(...door(station('vendor')))).toContain('Open General Goods');
    expect(label(c.bx + 0.5, c.by + 4.5)).toContain(`Open ${c.name}`);
    expect(label(...door(station('forge')))).toContain('Open the Forge');
  });

  it("the field's ground and a front row say what they open", () => {
    const { g, station } = town();
    const out = newHoverHit();
    const f = station('field');
    expect(pickHover(g, f.bx + 1.5, f.by + 0.5, out, true)).toMatchObject({ kind: 'friend', label: 'Tilled Field · click to open', lx: f.x + 0.5, ly: f.y + 1.4 });
    const s = station('forge');
    expect(s.bx + 0.5).not.toBe(s.x + 0.5);
    expect(pickHover(g, s.bx + 0.5, s.by + s.h + 0.5, out, true)).toMatchObject({ kind: 'friend', label: 'Forge · Bell Yard · click to open', lx: s.x + 0.5, ly: s.y + 1.4 });
  });
});

describe('a click outside a drawn town', () => {
  it('the solo game: no town hit, and the picks and clicks of always', () => {
    const g = new Game(newGame('Tester', 1));
    g.monsters.length = 0;
    const s = g.world.stations.find((q) => q.id === 'forge')!;
    const a = g.s.agents[0];
    for (const b of g.s.agents) b.online = b === a;
    [a.x, a.y] = door(s);
    const sent: [number, number][] = [];
    g.clickWorld = (x, y) => void sent.push([x, y]);
    const opened: string[] = [];
    const ui: ClickUi = { post: () => false, profile: (id) => void opened.push(id) };
    expect(pickTown(g, a.x, a.y - 0.4, townOpts(g, true))).toEqual([]);
    expect(pickTown(g, a.x, a.y - 0.4, townOpts(g, true, 1.1, MENU_REACH))).toEqual([]);
    expect(pickAgent(g, a.x, a.y - 0.4)).toBe(a);
    expect(pickHover(g, a.x, a.y - 0.4, newHoverHit(), true)).toMatchObject({ kind: 'ally', obj: a, label: null });
    clickAt(g, a.x, a.y - 0.4, townOpts(g, true), ui);
    expect([sent, opened]).toEqual([[], [a.id]]);
    clickAt(g, s.bx + 0.5, s.by - 0.5, townOpts(g, true), ui);
    expect(sent).toEqual([[s.bx + 0.5, s.by - 0.5]]);
  });
});

describe('the residents and the homes', () => {
  /** The people of the town at noon, where the game has them. */
  function noon() {
    const k = town();
    const from = 1_800_000_000_000;
    k.g.wallClock = () => from + Math.round(((((DAWN_AT + 0.3) % 1) - dayPhase(from) + 1) % 1) * DAY_CYCLE_MS);
    const who = (key: string) => ({ ...k.g.residentAt(key)! });
    return { ...k, who };
  }

  it('each is picked at their body, before an adventurer; the point sent is one the game finds them at', () => {
    const { g, put, pick, click, sent, who } = noon();
    for (const { seat, body } of TOWN_BODIES) {
      const at = who(body.key);
      const a = put(0, at.x + 0.2, at.y);
      expect(pick(at.x, at.y - 0.5), body.key).toEqual(['resident', a.id]);
      a.online = false;
      click(at.x, at.y - 0.5);
      expect(g.residentUnder(...sent[0])?.seat, body.key).toBe(seat);
    }
  });

  it('whoever works under a wall is picked at their head too, over that wall; a wall beside them stays the wall', () => {
    const { station, pick, who } = noon();
    for (const [key, id] of [['vault_clerk', 'vault'], ['apothecary', 'alembic'], ['innkeeper', 'hearth']] as const) {
      const at = who(key);
      const s = station(id);
      expect(at.y - 0.9, key).toBeLessThan(s.by + s.h);
      for (const three of [true, false]) {
        expect(pick(at.x, at.y - 0.9, three)[0], key).toBe('resident');
        expect(pick(at.x + (at.x < s.x + 0.5 ? -1 : 1), at.y - 0.9, three)[0], key).not.toBe('resident');
      }
      expect(pick(...door(s))[0]).toBe(id);
    }
  });

  it('the door beside them stays the door; a finger reaches further; the menu names them', () => {
    const { g, station, pick, who } = noon();
    const v = station('vault');
    expect(pick(...door(v))[0]).toBe('vault');
    const s = who('trader');
    expect(pick(s.x + 1, s.y - 0.5)[0]).not.toBe('resident');
    expect(pick(s.x + 1, s.y - 0.5, true, 1.1)[0]).toBe('resident');
    const names = (key: string) => {
      const at = who(key);
      return pickTown(g, at.x, at.y, townOpts(g, true, 0, MENU_REACH)).map((h) => townMenuLabel(g, h));
    };
    expect(names('smith')).toContain('Hilde Toll, smith');
    expect(names('gate_warden_2')).toContain('Tib Lanner, gate warden');
  });

  it('the hover says who, and their question; a home whose it is, and a click on it too', () => {
    const { g, t, ui, who } = noon();
    const at = who('smith');
    const out = pickHover(g, at.x, at.y - 0.5, newHoverHit(), true);
    expect([out.kind, out.label]).toEqual(['friend', 'Hilde Toll, smith · "What should I wear next?"']);
    const said: string[] = [];
    ui.say = (text) => void said.push(text);
    for (const [key, line] of [['p', /^Wilf and Tib live here/], ['1', /^Hilde Toll lives here/], ['u', /^Nobody you know lives here/]] as const) {
      const p = t.plan.plots.find((q) => q.key === key)!;
      const [x, y] = [t.x + p.rect[0] + 1.5, t.y + p.rect[1] + p.rect[3] - 0.5];
      const h = pickHover(g, x, y, newHoverHit(), true);
      expect([h.kind, h.label]).toEqual([null, expect.stringMatching(line)]);
      clickAt(g, x, y, townOpts(g, true), ui);
      expect(said.pop()).toBe(h.label);
    }
  });

  it('indoors at night there is nobody to pick', () => {
    const { g, who, pick } = noon();
    const at = who('trader');
    const day = g.wallClock();
    g.wallClock = () => day + Math.round(((NIGHT_AT + 0.15 - DAWN_AT - 0.3 + 2) % 1) * DAY_CYCLE_MS);
    expect(g.residentAt('trader')).toBeNull();
    expect(pick(at.x, at.y - 0.5)).not.toContain('resident');
  });
});
