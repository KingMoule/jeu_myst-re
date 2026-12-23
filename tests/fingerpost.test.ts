// The fingerpost of Brindlehollow (docs/design/town/ui.md §1): its list as a pure model, the way it shows on the goal
// marker, when that way is over, and that none of it touches the save.
import { afterEach, describe, expect, it } from 'vitest';
import { REALM2_HUBS } from '../src/data/realm2';
import { BRINDLEHOLLOW } from '../src/data/towns/brindlehollow';
import { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { findTarget, pageGoals } from '../src/game/goalmarker';
import { GOAL_ORDER } from '../src/game/goals';
import { accept, markerSpec, offer, ownMarker, pinQuest, readWelcome } from '../src/game/quests';
import { harnessRealm, harnessState } from '../src/game/realm/harness';
import { newGame } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import { Fingerpost, LEAVE, fingerpostHtml, fingerpostRows, fpFirst, fpStep, postAt, townAt, wayOver, type FpRow } from '../src/ui/fingerpost';
import type { UI } from '../src/ui/ui';

const ORDER = ['market', 'bank', 'vendor', 'board', 'forge', 'workbench', 'hearth', 'alembic', 'runestone', 'tannery', 'lodge', 'mason_yard', 'kiln', 'field', 'guild_hall', 'ledger', 'croft'];
const def = REALM2_HUBS.find((h) => h.id === 'brindlehollow')!;

/** A realm character in the capital, its chunks awake. */
function realm() {
  const g = new Game(harnessState('Tester', 7), 7, harnessRealm());
  const town = g.world.towns![0];
  g.world.follow!(town.x, town.y, Infinity);
  [g.p.x, g.p.y] = [town.x + 0.5, town.y + 0.5];
  const hub = { x: town.x, y: town.y, services: def.services };
  const rows = (stations = g.world.stations, player: { x: number; y: number } = g.p) => fingerpostRows(town.plan, hub, stations, player, ownMarker(g)?.spec, pageGoals.way);
  const toasts: string[] = [];
  const ui = { toast: (t: string) => toasts.push(t), root: { querySelector: () => null } } as unknown as UI;
  return { g, town, rows, toasts, post: new Fingerpost(ui, g) };
}
const row = (rows: FpRow[], service: string) => rows.find((r) => r.service === service)!;
/** Every goal before `id` done. */
const upTo = (id: string) => GOAL_ORDER.slice(0, GOAL_ORDER.findIndex((x) => x.id === id)).map((x) => x.id);

afterEach(() => (pageGoals.way = null));

describe('the fingerpost: its list', () => {
  it('the seventeen services once each, in the fixed order, each open with its door; the plan and the hub agree', () => {
    const planned = [...BRINDLEHOLLOW.plots, ...BRINDLEHOLLOW.props].flatMap((p) => (p.service ? [p.service] : []));
    expect([...planned, 'croft'].sort()).toEqual([...def.services].sort());
    const { rows, town } = realm();
    const list = rows();
    expect(list.map((r) => r.service)).toEqual(ORDER);
    expect(list.every((r) => r.at && r.arrow && r.street && r.what && r.what !== 'Not open.')).toBe(true);
    const forge = row(list, 'forge');
    expect([forge.name, forge.icon, forge.street, forge.what]).toEqual(['Forge', '🔨', 'Bell Yard', 'smelt ore, forge arms']);
    expect(row(list, 'alembic').street).toBe('Slack Lane');
    expect(forge.at).toEqual({ station: 'forge', x: town.x + 12, y: town.y - 3 });
    expect([row(list, 'board').street, row(list, 'croft').street, row(list, 'croft').at!.station]).toEqual(['Well Square', 'Past Croft Gate', 'homestead']);
  });

  it('no croft station: not open, and nothing to press', () => {
    const { g, rows } = realm();
    const list = rows(g.world.stations.filter((s) => s.id !== 'homestead'));
    const croft = row(list, 'croft');
    expect([croft.at, croft.what, croft.name]).toEqual([null, 'Not open.', 'Thistledown Croft']);
    const html = fingerpostHtml(def.name, list);
    expect(html.match(/<button data-show|<button class="primary" data-show/g)).toHaveLength(16);
    expect(html).toContain('recipe locked');
    expect(html).toContain('Not open.');
  });

  it("at the Forge's door one is there", () => {
    const { g, town, rows } = realm();
    const list = rows(g.world.stations, { x: town.x + 12.5, y: town.y - 2.5 });
    expect(row(list, 'forge').here).toBe(true);
    expect(row(list, 'forge').arrow).toBe('');
    expect(row(list, 'market').here).toBe(false);
    expect(fingerpostHtml(def.name, list)).toContain('You are here');
    expect(fingerpostHtml(def.name, list)).not.toContain('Show me: Forge');
  });

  it('the goal marks its row, which stays fifth and takes the first focus', () => {
    const { g, rows } = realm();
    g.p.goalsDone = upTo('smelt');
    const list = rows();
    expect(list.findIndex((r) => r.goal)).toBe(4);
    expect(list.filter((r) => r.goal).map((r) => r.service)).toEqual(['forge']);
    expect(fpFirst(list)).toBe(4);
    expect(fingerpostHtml(def.name, list)).toContain('Your goal leads here');
    // with no goal at a door: the one being shown, else the first
    g.p.goalsDone = upTo('chop');
    expect(fpFirst(rows())).toBe(0);
    pageGoals.way = row(rows(), 'hearth').at;
    expect(fpFirst(rows())).toBe(ORDER.indexOf('hearth'));
  });

  it('a plan with no service: the arms are bare; no plan: no rows', () => {
    const bare = { ...BRINDLEHOLLOW, plots: [], props: [] };
    expect(fingerpostRows(bare, { x: 0, y: 0, services: [] }, [], { x: 0, y: 0 }, null, null)).toEqual([]);
    expect(fingerpostHtml('Nowhere', [])).toContain('The arms are bare. Nobody trades here.');
    expect(fingerpostRows(null, { x: 0, y: 0, services: def.services }, [], { x: 0, y: 0 }, null, null)).toEqual([]);
  });

  it('a service the table does not know goes last', () => {
    const plan = { ...BRINDLEHOLLOW, props: [...BRINDLEHOLLOW.props, { id: 'x', kind: 'x', rect: [0, 0, 1, 1] as const, solid: true, service: 'bath_house', stand: [0, 1] as const }] };
    const list = fingerpostRows(plan, { x: 0, y: 0, services: def.services }, [], { x: 0, y: 0 }, null, null);
    expect(list.at(-1)).toMatchObject({ service: 'bath_house', icon: '📍', what: 'Not open.' });
  });

  it('the arrows move along the buttons without wrapping', () => {
    expect([fpStep('ArrowDown', -1, 3), fpStep('ArrowDown', 2, 3), fpStep('ArrowUp', 0, 3), fpStep('ArrowUp', 2, 3)]).toEqual([0, 2, 0, 1]);
    expect([fpStep('Home', 2, 3), fpStep('End', 0, 3), fpStep('Enter', 0, 3), fpStep('End', -1, 0)]).toEqual([0, 2, null, null]);
  });
});

describe('the fingerpost: the way it shows', () => {
  it('"Show me" takes the marker from a goal; a second choice replaces the first; "Stop" gives the goal back', () => {
    const { g, rows, post, toasts } = realm();
    g.p.goalsDone = upTo('smelt');
    addMat(g.p.inv, 'ore_copper', 2);
    const goal = markerSpec(g);
    expect(goal).toEqual({ key: 'smelt', spec: { station: 'forge' } });
    post.show(row(rows(), 'alembic'));
    expect(toasts).toEqual(['Alembic: follow the gold arrow.']);
    expect(markerSpec(g)).toEqual({ key: 'way:alembic', spec: { station: 'alembic' } });
    expect(row(rows(), 'forge').goal).toBe(true);
    expect(row(rows(), 'alembic').shown).toBe(true);
    expect(fingerpostHtml(def.name, rows())).toContain('aria-label="Stop: Alembic"');
    post.show(row(rows(), 'forge'));
    expect(markerSpec(g)!.key).toBe('way:forge');
    expect(rows().filter((r) => r.shown).map((r) => r.service)).toEqual(['forge']);
    post.stop();
    expect(markerSpec(g)).toEqual(goal);
  });

  it('it goes over a pinned quest too, and the arrow finds the door', () => {
    const { g, rows, post } = realm();
    g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
    g.p.xp.combat = xpForLevel(10);
    readWelcome(g);
    // (the first quest on offer here whose first step marks the world)
    const id = offer(g).map((d) => d.id).find((q) => (accept(g, q), pinQuest(g, q), !!markerSpec(g)?.spec))!;
    expect(markerSpec(g)!.key).toBe(`q:${id}:0`);
    post.show(row(rows(), 'croft'));
    const spec = markerSpec(g)!;
    expect(spec).toEqual({ key: 'way:homestead', spec: { station: 'homestead' } });
    const st = g.world.stations.find((s) => s.id === 'homestead')!;
    expect(findTarget(spec.spec, { px: g.p.x, py: g.p.y, nodes: [], monsters: [], stations: g.world.stations })).toMatchObject({ x: st.x + 0.5, y: st.y + 0.5, label: st.name });
  });

  it('it is over at the door or far outside the town', () => {
    const { g, town } = realm();
    const way = { station: 'forge' as const, x: town.x + 12, y: town.y - 3 };
    const door = { x: way.x + 0.5, y: way.y + 0.5 };
    expect(wayOver(way, { x: door.x + 2.5, y: door.y }, true)).toBe(true);
    expect(wayOver(way, { x: door.x + 2.7, y: door.y }, true)).toBe(false);
    // west of the outline's westmost point
    const west = (d: number) => !!townAt(g.world.towns, town.x + 0.5 - 38.6 - d, town.y + 0.5 + 25, LEAVE);
    expect([west(19), west(21)]).toEqual([true, false]);
    expect(wayOver(way, { x: door.x - 80, y: door.y }, west(21))).toBe(true);
  });

  it('it ends by itself: its window, a fall, the far road, the door; another window does not end it', () => {
    const { g, town, rows, post } = realm();
    const ask = () => post.show(row(rows(), 'forge'));
    const forge = g.world.stations.find((s) => s.id === 'forge')!;
    ask();
    g.emit('station', g.world.stations.find((s) => s.id === 'hearth'));
    g.emit('station', null);
    post.update();
    expect(pageGoals.way).not.toBeNull();
    g.emit('station', forge);
    expect(pageGoals.way).toBeNull();
    ask();
    g.emit('death');
    expect(pageGoals.way).toBeNull();
    ask();
    [g.p.x, g.p.y] = [town.x - 90, town.y + 0.5];
    post.update();
    expect(pageGoals.way).toBeNull();
    [g.p.x, g.p.y] = [town.x + 0.5, town.y + 0.5];
    ask();
    [g.p.x, g.p.y] = [forge.x + 0.5, forge.y + 1.5];
    post.update();
    expect(pageGoals.way).toBeNull();
  });

  it('nothing of it is saved', () => {
    const { g, rows, post } = realm();
    const before = JSON.stringify(g.s);
    post.show(row(rows(), 'market'));
    markerSpec(g);
    post.update();
    post.stop();
    expect(JSON.stringify(g.s)).toBe(before);
  });
});

describe('the fingerpost: where it is', () => {
  it('a click round the post is on it, from anywhere; the town is the ground inside the outline', () => {
    const { g, town, post, toasts } = realm();
    const [x, y] = [town.x - 2, town.y + 3];
    expect(postAt(g.world.towns, x + 0.5, y - 1.4)).toBe(town);
    expect(postAt(g.world.towns, x - 0.4, y + 0.9)).toBe(town);
    for (const [wx, wy] of [[x - 0.6, y], [x + 1.6, y], [x, y - 1.6], [x, y + 1.1]]) expect(postAt(g.world.towns, wx, wy)).toBeNull();
    expect(post.tap(town.x + 20, town.y)).toBe(false);
    expect(townAt(g.world.towns, town.x, town.y)).toBe(town);
    [g.p.x, g.p.y] = [town.x + 90, town.y];
    post.key();
    expect(toasts).toEqual(['The fingerpost only knows the town.']);
  });

  it('the solo game has none: F says nothing, a click is no post', () => {
    const g = new Game(newGame('Q', 4242), 4242);
    const toasts: string[] = [];
    const post = new Fingerpost({ toast: (t: string) => toasts.push(t) } as unknown as UI, g);
    post.key();
    post.places();
    expect(post.tap(g.p.x, g.p.y)).toBe(false);
    expect(toasts).toEqual([]);
  });
});
