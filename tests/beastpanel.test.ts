// The Marchbook's ways in (docs/design/wiki.md §3.4, ticket X): the skills panel's buttons, "From:" on a good's tip, the L key and
// "Read about it", the toast that opens a page, "Mark on map" as the wardens' tally pins. No DOM: the UI's methods on stand-ins.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAT } from '../src/data/items';
import { LORE_BY_CURIO } from '../src/data/lore';
import { MONSTER } from '../src/data/monsters';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { SOLO_REF } from '../src/game/actor';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { setTownWire } from '../src/game/townkit';
import { article } from '../src/game/wiki';
import { UI } from '../src/ui/ui';
import { pageHtml } from '../src/ui/wiki';
import { articleAtElement, articleAtWorld, articleNamed } from '../src/ui/wikiways';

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
  it('the skills panel has no Lore tab: a button for the book, and one on the row of each skill that has been used', () => {
    const g = fresh();
    g.p.xp.logging = xpForLevel(3);
    const used = Object.entries(g.p.xp).filter(([, xp]) => xp > 0).map(([id]) => `skill.${id}`);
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
        const found = [...html.matchAll(new RegExp(`data-${key}="([^"]*)"`, 'g'))].map((m) => ({ dataset: { [key]: m[1] } }));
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
    expect([...html.matchAll(/data-read="(skill\.\w+)"/g)].map((m) => m[1]).sort()).toEqual(used.sort());
    expect(used).toContain('skill.logging');
    for (const b of made.filter((x) => 'read' in x.dataset)) b.onclick!();
    expect(readAbout.mock.calls.map((c) => c[0]).sort()).toEqual(['', ...used]);
  });

  it('a good\'s tip says what it is from once it has fallen from it, whatever the rank, and that L reads it; a curio says where from once found', () => {
    const g = fresh();
    const id = MONSTER.wolf.drops[0].id;
    touchless();
    const tip = () => proto.matTip.call({ g }, id) as string;
    expect(tip()).not.toContain('From:');
    expect(tip()).not.toContain('read about it');
    g.p.beasts = { wolf: 100 };
    g.p.felled = { wolf: [80, 0], 'wolf*': [1, 0], camp1: [1, 0] };
    expect(tip()).not.toContain('From:');
    g.p.spoils = { wolf: { [id]: [1, 1, 80] }, 'wolf*': { [id]: [1, 2, 1] }, camp1: { [id]: [1, 1, 1] } };
    g.p.got = { [id]: 4 };
    expect(tip()).toContain('From: Grey Wolf<');
    expect(tip()).toContain('L: read about it');
    const curio = 'cur_sapbeetle';
    const about = () => proto.matTip.call({ g }, curio) as string;
    expect(about()).not.toContain(LORE_BY_CURIO[curio].from);
    g.p.lore = { n: { tree_pine: 3 }, dry: {}, found: [curio] };
    expect(about()).toContain(LORE_BY_CURIO[curio].from);
    // no L on a touch screen: its long press has the line in its menu
    vi.stubGlobal('window', { ontouchstart: null });
    expect(tip()).not.toContain('read about it');
  });

  it('a thing in a window leads to its article, once it is open', () => {
    const g = fresh();
    const ui = { g, tipCache: new Map<string, () => string>(), tipGood: undefined as string | undefined };
    const goodOf = (tip: string) => proto.goodOfTip.call(ui, tip) as string | undefined;
    const at = (data: Record<string, string>) => articleAtElement(g, el(data), goodOf);
    ui.tipCache.set('t1', () => proto.matTip.call(ui, 'hide') as string);
    ui.tipCache.set('t2', () => '<div>gear</div>');
    touchless();
    const recipe = Object.values(RECIPE).find((r) => r.outMat && r.outMat.id !== 'hide' && r.skill !== 'mining')!;
    expect([at({ tip: 't1' }), at({ mat: 'hide' }), at({ recipe: recipe.id }), at({ pin: 'mining' })]).toEqual(['', '', '', null]); // ('': it has no page yet, and L says so)
    g.p.got = { hide: 1, [recipe.outMat!.id]: 1 };
    g.p.xp.mining = 50;
    expect([at({ tip: 't1' }), at({ mat: 'hide' }), at({ good: 'hide' }), at({ recipe: recipe.id }), at({ pin: 'mining' })]).toEqual(['item.hide', 'item.hide', 'item.hide', `item.${recipe.outMat!.id}`, 'skill.mining']);
    expect([at({ tip: 't2' }), at({ tip: 'hud:xp' }), at({})]).toEqual([null, null, null]);
    expect(at({ read: 'skill.cooking' })).toBe('skill.cooking'); // (the book itself sends one not open to its first page)
  });

  it('a foe under the mouse or the finger leads to its article after the first kill, a tree after the first harvest', () => {
    const g = fresh();
    const m = wolfOf(g);
    const foe = () => articleAtWorld(g, m.x, m.y - 0.3 * m.size, false);
    expect(foe()).toBe('');
    g.p.beasts = { wolf: 1 };
    expect(foe()).toBe('beast.wolf');
    const tree = g.world.nodes.find((n) => n.def.id === 'tree_pine' && !g.monsters.some((o) => Math.hypot(o.x - n.x, o.y - n.y) < 3))!;
    const at = () => articleAtWorld(g, tree.x + 0.5, tree.y + 0.5, false);
    expect(at()).toBe('');
    (g.p.lore ??= { n: {}, dry: {}, found: [] }).n.tree_pine = 1;
    expect(at()).toBe('res.tree_pine');
    tree.charges = 0; // (cut down, it is that tree still)
    expect(at()).toBe('res.tree_pine');
  });

  it('L reads what is under the mouse; with nothing there it shows the first page, or shuts the book', () => {
    const calls: string[] = [];
    const book = { isOpen: false, close: () => void calls.push('close') };
    const ui = { g: fresh(), root: { contains: () => false }, marchbook: book, readAbout: (id = '') => void calls.push(`read ${id}`) };
    vi.stubGlobal('document', { querySelectorAll: () => [] });
    proto.readKey.call(ui, () => null);
    proto.readKey.call(ui, () => 'beast.wolf');
    book.isOpen = true;
    proto.readKey.call(ui, () => 'res.tree_pine');
    proto.readKey.call(ui, () => null);
    expect(calls).toEqual(['read ', 'read beast.wolf', 'read res.tree_pine', 'close']);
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

  it('a row of "What it goes into" is named by what it makes, not by its recipe', () => {
    const g = fresh();
    const r = Object.values(RECIPE).find((x) => /tier \d/i.test(x.name) && x.outMat && !x.patron)!;
    const good = r.inputs[0].id;
    g.p.got = { [good]: 1 };
    g.p.xp[r.skill] = xpForLevel(r.level);
    const html = pageHtml(article(g, `item.${good}`)!, {}, { open: () => true, name: (id) => id });
    expect(html).toContain('What it goes into');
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
