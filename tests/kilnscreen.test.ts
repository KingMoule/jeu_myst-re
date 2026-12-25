// @vitest-environment node
// Ticket 2.3: what the page shows of Kilncraft and the aims (ui/ui.ts) and what the residents know of the ware's rows.
import { describe, expect, it } from 'vitest';
import { xpForLevel } from '../src/data/skills';
import { blueWater } from '../src/game/aims';
import { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { placeOrder } from '../src/game/market';
import { GOALS } from '../src/game/goals';
import { newGame } from '../src/game/save';
import { sabeth } from '../src/game/townanswers/trade';
import type { Station } from '../src/game/world';
import { UI, aimChipsHtml, kilnCalls, onceASecond } from '../src/ui/ui';

const SEED = 2303;
const game = () => new Game(newGame('Potter', SEED), SEED);

/** The real UI's station window over a stand-in: its html, and the buttons the html holds. */
function windowOn(g: Game, kind: Station['id']) {
  let title = '';
  let html = '';
  const made = new Map<string, { dataset: Record<string, string>; onclick?: () => void }[]>();
  const el = {
    querySelector: () => null,
    querySelectorAll: (sel: string) => {
      const key = sel.slice(6, -1);
      const found = [...html.matchAll(new RegExp(`data-${key}(?:="([^"]*)")?`, 'g'))].map((m) => ({ dataset: { [key]: m[1] ?? '' } }));
      made.set(key, found);
      return found;
    },
  };
  const ui = Object.assign(Object.create(UI.prototype) as object, {
    g,
    stationKind: kind,
    yardTab: 'yard',
    dirty: { station: false },
    hideTip() {},
    regTip: () => 't0',
    matTip: () => '',
    outpostStation: () => null,
    stationShell: (t: string, body: string) => ((title = t), (html = body), el),
  }) as unknown as { renderStation(): void; kilnShown(): boolean };
  const s = g.world.station(kind === 'kiln' ? 'yard' : kind);
  [g.p.x, g.p.y] = [s.x + 0.5, s.y + 0.5];
  ui.renderStation();
  const tab = (id: string) => made.get('yt')!.find((b) => b.dataset.yt === id)!.onclick!();
  return { ui, tab, title: () => title, html: () => html };
}

describe('kiln screens', () => {
  it('the yard opens on its Kiln tab when a ware is on the fire or the goal in hand asks for one', () => {
    const p = game().p;
    expect(kilnCalls(p)).toBe(false);
    const upToFire = GOALS.slice(0, GOALS.findIndex((x) => x.id === 'fire')).map((x) => x.id);
    expect(kilnCalls({ ...p, goalsDone: upToFire })).toBe(true);
    expect(kilnCalls({ ...p, goalsDone: [...upToFire, 'fire'] })).toBe(false);
    expect(kilnCalls({ ...p, kiln: { ...p.kiln, w: { id: 'x' } } as never })).toBe(true);
  });
  it("solo: the Mason's Yard has two tabs, the second is the Kiln", () => {
    const w = windowOn(game(), 'yard');
    expect(w.html()).toContain('data-yt="yard" class="on"');
    expect(w.html()).not.toContain('class="kiln ');
    expect(w.ui.kilnShown()).toBe(false);
    w.tab('kiln');
    expect(w.title()).toContain("Mason's Yard");
    expect(w.title()).toContain('Kilncraft 1');
    expect(w.html()).toContain('data-yt="kiln" class="on"');
    expect(w.html()).toContain('class="kiln ');
    expect(w.ui.kilnShown()).toBe(true);
    w.tab('yard');
    expect(w.html()).not.toContain('class="kiln ');
  });

  it('the station kiln opens the window, with no tabs', () => {
    const w = windowOn(game(), 'kiln');
    expect(w.title()).toContain('Kiln');
    expect(w.html()).toContain('class="kiln ');
    expect(w.html()).not.toContain('data-yt');
    expect(w.ui.kilnShown()).toBe(true);
  });

  it('chips while gathering: the plain catch and the aims, a locked one with its level', () => {
    const g = game();
    expect(aimChipsHtml(g)).toBe('');
    const work = (id: string) => (g.action = { type: 'gather', node: g.world.nodes.find((n) => n.def.id === id && !blueWater(g.world, n))!, timer: 0 });
    work('fish_minnow');
    expect(aimChipsHtml(g)).toContain('<span class="aim-for">Fishing for:</span>');
    expect(aimChipsHtml(g)).toContain('data-aim="fish_minnow" class="on" aria-pressed="true">Raw Minnow<');
    expect(aimChipsHtml(g)).toContain('data-aim="fish_perch" disabled>Raw Silt Perch <span class="fs-xs">Lv 6</span>');
    g.p.xp.fishing = xpForLevel(6);
    g.p.aims = { fish_minnow: 'fish_perch' };
    expect(aimChipsHtml(g)).toContain('data-aim="fish_perch" class="on" aria-pressed="true">Raw Silt Perch<');
    expect(aimChipsHtml(g)).toContain('data-aim="fish_eel" disabled>Raw Bank Eel <span class="fs-xs">Lv 11</span>');
    expect(aimChipsHtml(g).match(/disabled/g)).toHaveLength(1);
    // nothing to choose: no chips
    work('rock_copper');
    expect(aimChipsHtml(g)).toBe('');
  });

  it("the fire's breath is asked for at most once a second", () => {
    let t = 5000;
    const asked: number[] = [];
    const ask = onceASecond((heat) => (asked.push(heat), true), () => t);
    expect(ask(1)).toBe(true);
    t += 999;
    expect(ask(2)).toBe(false);
    t += 1;
    expect(ask(3)).toBe(true);
    expect(asked).toEqual([1, 3]);
  });

  it('Sabeth knows the rows that use a ware', () => {
    const g = game();
    addMat(g.p.inv, 'herb_dawnpetal', 8);
    placeOrder(g.s.market, g.settlement, g.now, 'a1', 'buy', 'herb_dawnpetal', 5, 8);
    placeOrder(g.s.market, g.settlement, g.now, 'a2', 'buy', 'pot_heal_1', 40, 6);
    // only brew_flask_1 makes six tonics of eight petals; the plain row's four would fetch a third less
    placeOrder(g.s.market, g.settlement, g.now, 'a3', 'sell', 'ware_flask', 6, 1);
    expect(sabeth(g, g.now).facts).toMatchObject({ craft: { items: expect.stringContaining('6 ') } });
  });
});
