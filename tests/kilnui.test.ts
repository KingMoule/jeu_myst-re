// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sfx } from '../src/audio/sfx';
import { WARE, WARE_ROWS } from '../src/data/kiln';
import { KILN_RECIPES, STATION_NAMES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { startHeat } from '../src/game/kiln';
import { fireAt } from '../src/game/kilnfire';
import { refusalOf } from '../src/game/ops';
import { newGame } from '../src/game/save';
import type { KilnSave } from '../src/game/state';
import { bindKiln, fireLine, kilnHtml } from '../src/ui/kiln';

// (where a fire starts is the game's to say: the window only repeats its lines)
vi.mock('../src/game/kiln', async (original) => ({
  ...(await original<typeof import('../src/game/kiln')>()),
  startHeat: vi.fn(() => ({ heat: 22, why: [] as string[] })),
}));
afterEach(() => vi.mocked(startHeat).mockImplementation(() => ({ heat: 22, why: [] })));

const SEED = 1106;
function game(level = 1, mats: Record<string, number> = {}) {
  const g = new Game(newGame('Potter', SEED), SEED);
  g.p.xp.kilncraft = xpForLevel(level);
  for (const [id, n] of Object.entries(mats)) addMat(g.p.inv, id, n);
  return g;
}
/** A ware on the fire as it was `ago` seconds ago, `heat` in degrees. */
const light = (g: Game, w: string, heat: number, more: Partial<KilnSave> = {}, ago = 0) => (g.p.kiln = { w, at: Math.floor(g.now) - ago, h: heat * 3, ...more });
const word = (html: string) => /<p class="kiln-word" aria-live="polite">([^<]*)<\/p>/.exec(html)?.[1];
const row = (html: string, ware: string) => html.split('<div class="kiln-ware').find((r) => r.includes(`data-ware="${ware}"`))!;
/** The html's buttons as the page would find them. */
function page(html: string) {
  const buttons = [...html.matchAll(/<button([^>]*)>/g)].map(([, a]) => ({
    disabled: / (aria-)?disabled/.test(a),
    dataset: Object.fromEntries([...a.matchAll(/data-(\w+)(?:="([^"]*)")?/g)].map((m) => [m[1], m[2] ?? ''])),
    onclick: null as null | (() => void),
  }));
  const el = { querySelectorAll: (sel: string) => buttons.filter((b) => sel.slice(6, -1) in b.dataset) } as unknown as HTMLElement;
  const find = (key: string, value = '') => buttons.find((b) => b.dataset[key] === value);
  return { buttons, el, find };
}

const line = (ware: string, heat: number, f?: 1) => fireLine(fireAt({ w: ware, at: 0, h: heat * 3, f }, WARE[ware], WARE[ware].level, 0), ware);

describe('kilnui', () => {
  it('the words under the mouth', () => {
    expect(line('ware_flask', 20)).toBe('Dull. It wants cherry.');
    // (a log is answered at once, long before the colour turns)
    expect(line('ware_flask', 20, 1)).toBe('Dull, but climbing. It wants cherry.');
    expect(line('ware_flask', 50)).toBe('Cherry. Hold it there.');
    expect(line('ware_flask', 44)).toBe('Cherry, and sinking.');
    expect(line('ware_flask', 60, 1)).toBe('Cherry, and climbing.');
    expect(line('ware_flask', 63)).toBe('Orange. Too hot for a flask: let it fall.');
    expect(line('ware_crucible', 60)).toBe('Orange, and sinking.');
    expect(fireLine({ word: 'cherry', cue: '', done: true, trueFired: true }, 'ware_flask')).toBe('It rings. True-fired.');
    expect(fireLine({ word: 'dull', cue: 'low', done: true, trueFired: false }, 'ware_flask')).toBe('It rings. Plain, and sound.');
  });

  it("a sweep of heats 0 to 100 for three wares: the word in the html is fireAt's, and no digit of heat is there", () => {
    for (const id of ['ware_flask', 'ware_crucible', 'ware_flask_glazed']) {
      const ware = WARE[id];
      const g = game(ware.level, { log_pine: 40 });
      // two heats that say and do the same are the very same html, but for the mark on the scale of colours
      const seen = new Map<string, string>();
      for (let heat = 0; heat <= 100; heat++) {
        for (const f of [undefined, 1] as const) {
          for (const q of [0, ware.hold]) {
            const k = light(g, id, heat, { f, q });
            const fire = fireAt(k, ware, ware.level, g.now);
            const shown = kilnHtml(g);
            const mark = /(<i class="kiln-at (?:up|down)" style="left:)(\d+)%/.exec(shown);
            expect(mark ? +mark[2] : null).toBe(fire.done ? null : Math.round(fire.heat / 3));
            const html = shown.replace(/(<i class="kiln-at (?:up|down)" style="left:)\d+%/, '$1');
            expect(word(html)).toBe(fireLine(fire, id));
            expect(word(html)).not.toMatch(/\d/);
            const key = [fire.word, fire.cue, fire.burning > 0, fire.done, !!f].join();
            if (seen.has(key)) expect(html, `${id} at ${heat}`).toBe(seen.get(key));
            else seen.set(key, html);
          }
        }
      }
      expect(seen.size).toBeLessThan(40);
    }
  });

  it('the mouth: the paint of the word, fading from one to the next; embers when sinking', () => {
    const g = game();
    light(g, 'ware_flask', 40, {}, 1);
    expect(kilnHtml(g)).toContain('class="kiln-glow p-dull"');
    expect(kilnHtml(g)).not.toContain('kiln-embers');
    light(g, 'ware_flask', 44);
    expect(kilnHtml(g)).toContain('class="kiln-glow p-cherry"');
    expect(kilnHtml(g)).toContain('kiln-embers');
    g.p.kiln = undefined;
    expect(kilnHtml(g)).toContain('kiln-hole');
    expect(word(kilnHtml(g))).toBeUndefined();
    const css = readFileSync(new URL('../src/ui/kiln.css', import.meta.url), 'utf8');
    for (const paint of ['#5a2018', '#c83a28', '#f07828', '#ffd070', '#fff6e0']) expect(css).toContain(paint);
    expect(css).toContain('transition: fill 0.5s');
  });

  it('the shelf: cost, level, "true 7 of 10", who wants it (WARE_ROWS), a locked ware says its level', () => {
    const g = game(5, { clay_red: 8 });
    g.p.kiln = { w: '', at: 0, h: 0, t: { ware_flask: 7, ware_crock: 25 } };
    const html = kilnHtml(g);
    const flask = row(html, 'ware_flask');
    for (const text of ['Clay Flask', 'Lv 1', '8× Red Clay', 'wants cherry', 'true 7 of 10']) expect(flask).toContain(text);
    expect(flask).toContain('The Alembic: eight petals and a flask make six tonics where four came.');
    expect(row(html, 'ware_crock')).toContain('true 10 of 10');
    for (const use of WARE_ROWS) {
      const recipe = KILN_RECIPES.find((r) => r.id === use.row);
      if (recipe) expect(row(html, use.ware)).toContain(`The ${STATION_NAMES[recipe.station]}: `);
    }
    expect(row(html, 'ware_crucible_blue')).toContain('The Forge: eight iron ore and a blue crucible make six iron bars where four came.');
    const glazed = row(html, 'ware_flask_glazed');
    expect(glazed).toContain(' locked');
    expect(glazed).toContain('Lv 16');
    expect(glazed).toContain('4× Pine Resin');
    expect(page(html).find('kset', 'ware_flask_glazed')!.disabled).toBe(true);
    expect(page(html).find('kset', 'ware_flask')!.disabled).toBe(false);
    // 16 clay for a crock, 8 in the bags
    expect(page(html).find('kset', 'ware_crock')!.disabled).toBe(true);
    // banking takes 4 pine logs
    expect(page(html).find('kbank', 'ware_flask')!.disabled).toBe(true);
    addMat(g.p.inv, 'log_pine', 4);
    expect(page(kilnHtml(g)).find('kbank', 'ware_flask')!.disabled).toBe(false);
  });

  it("the lines before a fire are startHeat's", () => {
    const why = ['Rain on the brick.', 'Still warm from your last fire.'];
    vi.mocked(startHeat).mockImplementation(() => ({ heat: 30, why }));
    const g = game();
    const said = (html: string) => [...html.matchAll(/<p class="kiln-why dim">([^<]*)<\/p>/g)].map((m) => m[1]);
    expect(said(kilnHtml(g))).toEqual(why);
    expect(kilnHtml(g)).toContain('kiln-mouth warm');
    light(g, 'ware_flask', 30);
    expect(said(kilnHtml(g))).toEqual(why);
    light(g, 'ware_flask', 30, { f: 1 });
    expect(said(kilnHtml(g))).toEqual([]);
    expect(kilnHtml(g)).not.toContain('warm');
    light(g, 'ware_flask', 50, { q: 40 });
    expect(said(kilnHtml(g))).toEqual([]);
  });

  it('no logs carried: it says what will feed it', () => {
    const g = game();
    light(g, 'ware_flask', 40);
    const said = 'No logs in your bags. Pine, oak or pitchwood will feed it.';
    expect(kilnHtml(g)).toContain(said);
    addMat(g.p.inv, 'log_oak', 1);
    expect(kilnHtml(g)).not.toContain(said);
  });

  it('the first firing: how it is done, and a warning before the logs run out', () => {
    const g = game(1, { log_pine: 8 });
    const how = 'Keep it cherry until it rings, under a minute: a log when it sinks, none while it climbs.';
    const warn = 'Too few logs left to finish it. The ware will wait in the kiln while you fetch more.';
    light(g, 'ware_flask', 20);
    expect(kilnHtml(g)).toContain(how);
    expect(kilnHtml(g)).not.toContain(warn);
    g.p.inv.fill(null);
    addMat(g.p.inv, 'log_pine', 2);
    expect(kilnHtml(g)).toContain(warn);
    expect(kilnHtml(g)).not.toContain(how);
    // (it rings by itself on what already burns)
    light(g, 'ware_flask', 55, { q: 36 });
    expect(kilnHtml(g)).not.toContain(warn);
    // the second time they know
    light(g, 'ware_flask', 20, { n: 1 });
    addMat(g.p.inv, 'log_pine', 8);
    expect(kilnHtml(g)).not.toContain(how);
  });

  it('Tend it says the logs it takes, in red while short, and can be pressed to hear why', () => {
    const g = game(1, { clay_red: 8 });
    const cost = () => /data-kset="ware_flask" >Tend it <span class="fs-xs (dim|bad)">(\d+)× Pine Log/.exec(kilnHtml(g))!.slice(1);
    expect(cost()).toEqual(['bad', '5']);
    addMat(g.p.inv, 'log_pine', 5);
    expect(cost()).toEqual(['dim', '5']);
  });

  it('above Wares: tend against bank, and the next shelf place', () => {
    const how = (level: number) => kilnHtml(game(level)).split('<div class="kiln-how')[1].split('<h3>Wares</h3>')[0];
    expect(how(1)).toContain('Tend: hold the colour for ten pieces, not eight. Bank: eight in 4 minutes, even while you are away; ten once you have fired that ware true 10 times. One or the other at a time.');
    expect(how(1)).toContain('Next: level 10, a second shelf place.');
    expect(how(30)).toContain('Next: level 40, a fifth shelf place.');
    expect(how(50)).toContain('Next: level 60, a seventh and an eighth shelf place.');
    expect(how(60)).not.toContain('Next:');
  });

  it('the log buttons rest while a log burns, one for each fuel carried', () => {
    const g = game(1, { log_pine: 5, log_oak: 2 });
    expect(page(kilnHtml(g)).find('kfeed', 'log_pine')).toBeUndefined();
    light(g, 'ware_flask', 40, { f: 1 }, 5);
    // (at rest, not `disabled`: the keyboard keeps its place)
    expect(kilnHtml(g)).not.toMatch(/data-kfeed="[^"]*" disabled/);
    let p = page(kilnHtml(g));
    expect(p.find('kfeed', 'log_pine')!.disabled).toBe(true);
    expect(p.find('kfeed', 'log_oak')!.disabled).toBe(true);
    expect(p.find('kfeed', 'log_pitch')).toBeUndefined();
    light(g, 'ware_flask', 40, { f: 1 }, 6);
    p = page(kilnHtml(g));
    expect(p.find('kfeed', 'log_pine')!.disabled).toBe(false);
    expect(p.find('kfeed', 'log_oak')!.disabled).toBe(false);
    light(g, 'ware_flask', 50, { q: 40 });
    expect(page(kilnHtml(g)).find('kfeed', 'log_pine')).toBeUndefined();
  });

  it('Draw, Clear and the banked batches with their minutes', () => {
    const g = game(10, { clay_red: 8, log_pine: 4 });
    const shown = () => {
      const p = page(kilnHtml(g));
      return [!!p.find('kdraw'), !!p.find('kclear')];
    };
    expect(shown()).toEqual([false, false]);
    expect(kilnHtml(g)).not.toContain('Banked');
    light(g, 'ware_flask', 40);
    expect(shown()).toEqual([false, true]);
    light(g, 'ware_flask', 50, { q: 40 });
    expect(shown()).toEqual([true, false]);
    g.p.kiln = { w: '', at: 0, h: 0, b: [['ware_flask', g.now - 1], ['ware_crock', g.now + 150]] };
    expect(shown()).toEqual([true, true]);
    const banked = kilnHtml(g).split('<h3>Banked</h3>')[1].split('<h3>')[0];
    expect(banked).toMatch(/Clay Flask.*ready.*Hearth Crock.*3 min/);
    // a batch still firing: nothing to tend, and two stand banked at level 10
    expect(page(kilnHtml(g)).find('kset', 'ware_flask')!.disabled).toBe(true);
    expect(page(kilnHtml(g)).find('kbank', 'ware_flask')!.disabled).toBe(true);
    g.p.kiln.b = [['ware_flask', g.now - 1]];
    expect(shown()).toEqual([true, false]);
    expect(page(kilnHtml(g)).find('kset', 'ware_flask')!.disabled).toBe(false);
    expect(page(kilnHtml(g)).find('kbank', 'ware_flask')!.disabled).toBe(false);
  });

  it('closed and opened again in mid-fire: the same html', () => {
    const g = game(1, { log_pine: 5 });
    light(g, 'ware_flask', 40, { f: 1, q: 12, o: 2 }, 3);
    g.p.kiln!.b = [['ware_flask', g.now + 90]];
    const html = kilnHtml(g);
    expect(kilnHtml(g)).toBe(html);
    expect(kilnHtml(new Game(JSON.parse(JSON.stringify(g.s)), SEED))).toBe(html);
  });

  it('each button sends its op', () => {
    const g = game(1, { clay_red: 8, log_pine: 4 });
    const sent: unknown[][] = [];
    let answer = 'ok';
    g.remoteOp = (op: string, args: unknown[]) => (sent.push([op, ...args]), answer);
    const toast = vi.spyOn(g, 'toast');
    const redraw = vi.fn();
    const breath = vi.spyOn(sfx, 'kilnFire');
    const press = (key: string, value = '') => {
      const p = page(kilnHtml(g));
      bindKiln(p.el, g, redraw);
      p.find(key, value)!.onclick!();
      return sent.at(-1);
    };
    expect(press('kset', 'ware_flask')).toEqual(['kilnSet', 'ware_flask']);
    expect(press('kbank', 'ware_flask')).toEqual(['kilnBank', 'ware_flask']);
    expect(breath).not.toHaveBeenCalled();
    light(g, 'ware_flask', 50);
    expect(press('kfeed', 'log_pine')).toEqual(['kilnFeed', 'log_pine']);
    expect(breath).toHaveBeenLastCalledWith(150, 'steady');
    expect(press('kclear')).toEqual(['kilnClear']);
    light(g, 'ware_flask', 50, { q: 40 });
    expect(press('kdraw')).toEqual(['kilnDraw']);
    expect(redraw).toHaveBeenCalledTimes(5);
    expect(toast).not.toHaveBeenCalled();
    answer = 'bags';
    press('kdraw');
    expect(toast).toHaveBeenLastCalledWith(refusalOf(g, 'kilnDraw', 'bags'), '#ff8080');
    breath.mockRestore();
  });

  it("`lit` until the ware is drawn (a phone's bags wait), `full` when it has rung and they have no room", () => {
    const g = game();
    const state = () => /^<div class="kiln (\w+)"/.exec(kilnHtml(g))![1];
    expect(state()).toBe('cold');
    light(g, 'ware_flask', 50);
    expect(state()).toBe('lit');
    light(g, 'ware_flask', 50, { q: 40 });
    expect(state()).toBe('lit');
    g.p.inv.forEach((e, i) => e ?? (g.p.inv[i] = { kind: 'mat', id: 'hide', qty: 1 }));
    expect(state()).toBe('full');
  });

  it('44 px buttons on a phone', () => {
    const css = readFileSync(new URL('../src/ui/kiln.css', import.meta.url), 'utf8');
    expect(css).toMatch(/@media \(max-width: 700px\)[^{]*\{\s*\.kiln button \{ min-height: 44px; \}/);
  });
});
