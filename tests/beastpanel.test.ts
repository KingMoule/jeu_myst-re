// The Marchbook's ways in (docs/design/wiki2.md §5): the skills panel's buttons, "From:" on a good's tip, the L key and
// "Look it up", the toast that opens a page, "Mark on map" as the wardens' tally pins. No DOM: the UI's methods on stand-ins.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAT } from '../src/data/items';
import { LORE_BY_CURIO } from '../src/data/lore';
import { MONSTER } from '../src/data/monsters';
import { placeSite } from '../src/game/places';
import { TITLES } from '../src/data/wiki/site';
import { LOOK_IT_UP } from '../src/data/wikidefs';
import { RECIPE } from '../src/data/recipes';
import { SKILLS, xpForLevel } from '../src/data/skills';
import { SOLO_REF } from '../src/game/actor';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { setTownWire } from '../src/game/townkit';
import { article } from '../src/game/wiki';
import { UI } from '../src/ui/ui';
import { pageHtml } from '../src/ui/wiki/page';
import { known } from '../src/game/wikiknown';
import { page as leaf } from '../src/game/wikipages';
import { articleNamed, thingAtElement, thingAtWorld, type What } from '../src/ui/wikiways';
import { openDoor } from './fixtures/bookdoor';

type Proto = Record<string, (...a: unknown[]) => unknown>;
const proto = UI.prototype as unknown as Proto;
const fresh = () => new Game(newGame('Wick', 3), 3);
const wolfOf = (g: Game) => g.monsters.find((o) => !o.dead && o.def.id === 'wolf' && !o.boss && !o.elite && !o.leader)!;
/** An element as the finder reads one: what it, or what holds it, says in `data-*`. */
const el = (data: Record<string, string>) => ({ closest: (sel: string) => (sel.slice(6, -1) in data ? { dataset: data } : null) }) as unknown as Element;
const touchless = () => {
  vi.stubGlobal('window', {});
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
};
afterEach(() => void vi.unstubAllGlobals());

describe('the Marchbook: the ways in', () => {
  it('the skills panel has no Lore tab: a button for the book, and one on the row of each skill, begun or not', () => {
    const g = fresh();
    g.p.xp.logging = xpForLevel(3);
    const all = SKILLS.map((s) => `skill.${s.id}`);
    const made: { dataset: Record<string, string>; onclick?: () => void }[] = [];
    let html = '';
    const panel = {
      scrollTop: 0,
      contains: () => false,
      set innerHTML(v: string) {
        html = v;
      },
      querySelector: () => ({}),
      querySelectorAll: (sel: string) => {
        const key = sel.slice(6, -1);
        const found = [...html.matchAll(new RegExp(`data-${key}="([^"]*)"(?: data-row="([^"]*)")?`, 'g'))].map((m) => ({ dataset: { [key]: m[1], ...(m[2] && { row: m[2] }) } }));
        made.push(...found);
        return found;
      },
    };
    touchless();
    vi.stubGlobal('document', { querySelector: () => panel, activeElement: null, createElement: () => ({}) });
    const readAbout = vi.fn();
    proto.renderSkills.call({ g, dirty: {}, hudSkillId: 'logging', pinnedSkill: null, regTip: () => 't0', xpRate: {}, readAbout });
    expect(html).toContain('Open the Marchbook');
    expect(html).not.toMatch(/data-sk=|data-lore|Lore</);
    expect([...html.matchAll(/data-read="(skill\.\w+)"/g)].map((m) => m[1]).sort()).toEqual([...all].sort());
    for (const b of made.filter((x) => 'read' in x.dataset)) b.onclick!();
    expect(readAbout.mock.calls.map((c) => c[0]).sort()).toEqual(['', ...all].sort());
    // (at the line of the level table where the player stands)
    expect(readAbout.mock.calls.filter((c) => c[0]).every((c) => c[2] === 'you')).toBe(true);
  });

  it('a good\'s tip says what it is from once it has fallen from it, whatever the rank, and that L looks it up; a curio says where from once found', async () => {
    const g = fresh();
    const id = MONSTER.wolf.drops[0].id;
    touchless();
    const { door } = await openDoor(g);
    const tip = () => (door.touch(), door.find({ mat: id }, true), proto.matTip.call({ g, marchbook: door }, id)) as string;
    expect(tip()).not.toContain('From:');
    g.p.beasts = { wolf: 100 };
    g.p.felled = { wolf: [80, 0], 'wolf*': [1, 0], camp1: [1, 0] };
    expect(tip()).not.toContain('From:');
    g.p.spoils = { wolf: { [id]: [1, 1, 80] }, 'wolf*': { [id]: [1, 2, 1] }, camp1: { [id]: [1, 1, 1] } };
    g.p.got = { [id]: 4 };
    expect(tip()).toContain('From: Grey Wolf<');
    expect(tip()).toContain('L: look it up');
    const curio = 'cur_sapbeetle';
    const about = () => proto.matTip.call({ g, marchbook: door }, curio) as string;
    expect(about()).not.toContain('look it up'); // (it has no page yet)
    expect(about()).not.toContain(LORE_BY_CURIO[curio].from);
    g.p.lore = { n: { tree_pine: 3 }, dry: {}, found: [curio] };
    expect(about()).toContain(LORE_BY_CURIO[curio].from);
    // no L on a touch screen: its long press has the line in its menu
    vi.stubGlobal('window', { ontouchstart: null });
    expect(tip()).not.toContain('look it up');
  });

  it('a thing in a window is named by what it is: a good, a piece of gear, a recipe at its row, a trade, a page', () => {
    const g = fresh();
    const ui = { g, tipCache: new Map<string, () => string>(), tipThing: undefined as What | undefined };
    const at = (data: Record<string, string>) => thingAtElement(el(data), (tip) => proto.goodOfTip.call(ui, tip) as What | undefined);
    ui.tipCache.set('t1', () => proto.matTip.call(ui, 'hide') as string);
    ui.tipCache.set('t2', () => ((ui.tipThing = { gear: 'sword' }), ''));
    ui.tipCache.set('t3', () => '<div>a rate</div>');
    touchless();
    const recipe = Object.values(RECIPE).find((r) => r.outMat && r.outMat.id !== 'hide' && r.skill !== 'mining')!;
    ui.tipCache.set('made', () => proto.matTip.call(ui, recipe.outMat!.id) as string);
    expect([at({ tip: 't1' }), at({ mat: 'hide' }), at({ good: 'hide' }), at({ tip: 't2' })]).toEqual([{ mat: 'hide' }, { mat: 'hide' }, { mat: 'hide' }, { gear: 'sword' }]);
    // (the row's own making is the row; what it takes is that good)
    expect([at({ recipe: recipe.id }), at({ recipe: recipe.id, tip: 'made' }), at({ recipe: recipe.id, tip: 't1' })]).toEqual([{ recipe: recipe.id }, { recipe: recipe.id }, { mat: 'hide' }]);
    expect([at({ pin: 'mining' }), at({ pin: 'mining', tip: 't3' }), at({ read: 'skill.cooking', row: 'you' })]).toEqual([{ skill: 'mining' }, { skill: 'mining' }, { id: 'skill.cooking', row: 'you' }]);
    expect([at({ tip: 't3' }), at({ tip: 'hud:xp' }), at({})]).toEqual([null, null, null]);
  });

  it('a foe under the mouse or the finger leads to its page after the first kill, a tree from the first day, a bench to its list', async () => {
    const g = fresh();
    const { door } = await openDoor(g);
    const find = (what: What | null) => (door.touch(), what && door.find(what, true));
    const m = wolfOf(g);
    const foe = () => find(thingAtWorld(g, m.x, m.y - 0.3 * m.size, false));
    // (a foe that lies as a heap of stones is nothing to look up until it stirs)
    m.heaped = true;
    expect(thingAtWorld(g, m.x, m.y - 0.3 * m.size, false)).toBeNull();
    m.heaped = undefined;
    expect(foe()).toBeNull();
    g.p.beasts = { wolf: 1 };
    expect(foe()).toEqual({ id: 'beast.wolf' });
    const tree = g.world.nodes.find((n) => n.def.id === 'tree_pine' && !g.monsters.some((o) => Math.hypot(o.x - n.x, o.y - n.y) < 3))!;
    const at = () => find(thingAtWorld(g, tree.x + 0.5, tree.y + 0.5, false));
    expect(at()).toEqual({ id: 'res.tree_pine' });
    tree.charges = 0; // (cut down, it is that tree still)
    expect(at()).toEqual({ id: 'res.tree_pine' });
    const forge = g.world.stations.find((s) => s.id === 'forge')!;
    expect(find(thingAtWorld(g, forge.x + 0.5, forge.y + 0.5, false))).toEqual({ id: 'list.making.forge' });
    // a place not found is nothing at all
    const den = placeSite(g, 'gw_den')!;
    expect(thingAtWorld(g, den.x + 0.5, den.y + 0.5, false)?.place).toBeUndefined();
  });

  it('L reads what is under the mouse; with nothing there it shows the first page, or shuts the book', () => {
    const calls: string[] = [];
    const book = { isOpen: false, close: () => void calls.push('close'), find: (w: What) => (w.mob ? { id: `beast.${w.mob}` } : null) };
    const ui = { g: fresh(), root: { contains: () => false }, marchbook: book, readAbout: (id = '') => void calls.push(`read ${id}`), lookUp: (w: What) => void calls.push(`look up ${w.mob ?? w.node}`) };
    vi.stubGlobal('document', { querySelectorAll: () => [] });
    const press = (w: What | null) => proto.readKey.call(ui, () => w);
    press(null);
    press({ mob: 'wolf' });
    press({ node: 'tree_pine' }); // (no page of it: the first page says so)
    book.isOpen = true;
    press({ mob: 'wolf' });
    press({ node: 'tree_pine' });
    press(null);
    expect(calls).toEqual(['read ', 'look up wolf', 'look up tree_pine', 'look up wolf', 'close', 'close']);
  });

  it('a menu has the line only for what has a page', () => {
    const lookUp = vi.fn();
    const ui = { marchbook: { find: (w: What) => (w.mob ? { id: 'x' } : w.node ? undefined : null) }, lookUp };
    const line = (w: What | null) => proto.lookLine.call(ui, w) as [string, () => void][];
    expect([line(null), line({ mat: 'hide' }), line({ node: 'tree_pine' })]).toEqual([[], [], []]);
    const [[text, go]] = line({ mob: 'wolf' });
    expect(text).toBe(LOOK_IT_UP);
    go();
    expect(lookUp).toHaveBeenCalledWith({ mob: 'wolf' });
  });

  it('a new game\'s first kill opens a page, its toast leads there when pressed, and two sections more come within 15 kills', () => {
    const g = fresh();
    const said: string[] = [];
    g.on('toast', (t: string) => said.push(t));
    const m = wolfOf(g);
    const kill = () => {
      ((m.dead = false), (m.hp = m.maxHp), (m.x = g.p.x), (m.y = g.p.y));
      m.contrib.clear();
      m.contrib.set(SOLO_REF, m.maxHp);
      g.killMonster(m, SOLO_REF);
    };
    kill();
    const news = said.find((t) => t.startsWith('📜'))!;
    expect(articleNamed(news)).toBe('beast.wolf');
    expect(articleNamed('You slew a Grey Wolf.')).toBeNull();
    expect(articleNamed('📜 Pine lore: Acquainted!')).toBeNull();
    const opened = () => {
      const a = article(g, 'beast.wolf')!;
      return a.steps.filter((s) => s.at <= a.have && ['look', 'signs', 'life', 'tale', 'truth'].includes(s.what)).length;
    };
    expect(opened()).toBe(1);
    for (let i = 1; i < 15; i++) kill();
    expect(opened()).toBeGreaterThanOrEqual(2);

    const d = { style: {} as Record<string, string>, onclick: undefined as (() => void) | undefined, remove: vi.fn() };
    vi.stubGlobal('document', { createElement: () => d, querySelector: () => ({ appendChild: () => {}, children: [] }) });
    const press = vi.fn();
    proto.toast.call({}, news, '#fff', 50, press);
    expect(d.style.pointerEvents).toBe('auto');
    d.onclick!();
    expect(press).toHaveBeenCalledTimes(1);
    expect(d.remove).toHaveBeenCalled();
  });

  it('a row of what a good is for is named by what it makes, not by its recipe', () => {
    const g = fresh();
    const r = Object.values(RECIPE).find((x) => /tier \d/i.test(x.name) && x.outMat && !x.patron)!;
    const good = r.inputs[0].id;
    g.p.got = { [good]: 1 };
    g.p.xp[r.skill] = xpForLevel(r.level);
    const html = pageHtml(leaf(g, `item.${good}`, known(g))!);
    expect(html).toContain(TITLES.uses);
    expect(html).toContain(MAT[r.outMat!.id].name);
    expect(html).not.toContain(r.name);
  });

  it('"Mark on map" pins the nearest ground of the kind for the road guide', () => {
    const g = fresh();
    g.p.beasts = { wolf: 20 };
    const setGround = vi.fn();
    const toast = vi.fn();
    Object.defineProperty(g.world, 'guide', { value: { setGround, update: () => {} }, configurable: true });
    proto.markBeast.call({ g, toast }, 'wolf');
    expect(setGround).not.toHaveBeenCalled();
    setTownWire(g, { hunts: { wolf: [['Alder Reach', 120, 80, 4, 9, 33]] } } as never);
    proto.markBeast.call({ g, toast }, 'wolf');
    expect(setGround).toHaveBeenCalledWith({ x: 120, y: 80, name: 'Grey Wolf', band: [4, 9] });
    expect(toast).toHaveBeenCalledWith('Pinned. Follow the gold arrow.');
  });
});
