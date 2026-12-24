// The crafting window on a realm's page: the order leaves with the click, the craft comes back with a later message. The
// window drawn in between has no bar; it must be drawn again when the craft starts, ends or starts over.
import { describe, expect, it, vi } from 'vitest';
import { RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { newGame } from '../src/game/save';
import { RealmView, bindGame } from '../src/net/realmview';
import { UI } from '../src/ui/ui';

const CLOCK = 1_800_000_000_000;
const R = RECIPES.find((r) => r.station === 'forge' && r.outMat && r.level === 1)!;

/** The forge's window on `g`, its html kept: only what the DOM would do is stood in for. */
function forge(g: Game) {
  let html = '';
  let made: { dataset: Record<string, string>; onclick?: () => void }[] = [];
  let stop: { onclick?: () => void } | null = null;
  const el = {
    querySelector: (sel: string) => (sel === '#stopc' ? stop : null),
    querySelectorAll: (sel: string) => (sel === '[data-c]' ? made : []),
  };
  const draw = vi.fn((_: string, body: string) => {
    html = body;
    made = [...body.matchAll(/data-c="([^"]*)" data-n="([^"]*)"/g)].map((m) => ({ dataset: { c: m[1], n: m[2] } }));
    stop = body.includes('id="stopc"') ? {} : null;
    return el;
  });
  const quiet = { update() {} };
  const ui = Object.assign(Object.create(UI.prototype) as object, {
    g,
    stationKind: 'forge',
    yardTab: 'yard',
    dirty: { inv: false, char: false, skills: false, goals: false, realm: false, station: false },
    hudTimer: Infinity,
    panelTimer: 0,
    chatIdle: { important: 0, fade: 0 },
    profile: quiet,
    fingerpost: quiet,
    book: quiet,
    bookNews: { tick: () => [] },
    marchbook: { isOpen: false, update() {} },
    introTick() {},
    markAsked() {},
    hideTip() {},
    regTip: () => 't0',
    matTip: () => '',
    outpostStation: () => null,
    stationShell: draw,
  }) as unknown as UI;
  ui.renderStation();
  return {
    /** A quarter of a second of the page's own redraws. */
    tick: () => ui.update(0.25),
    make: () => made.find((b) => b.dataset.c === R.id)!.onclick!(),
    stop: () => stop!.onclick!(),
    busy: () => html.includes('cr-busy') && html.includes('id="stopc"'),
    left: () => Number(/(\d+) left</.exec(html)?.[1]),
    draws: () => draw.mock.calls.length,
  };
}

function ready(g: Game, at: { x: number; y: number }) {
  g.wallClock = () => CLOCK;
  [g.p.x, g.p.y] = [at.x + 0.5, at.y + 0.5];
  g.p.xp[R.skill] = xpForLevel(R.level);
  for (const i of R.inputs) addMat(g.p.inv, i.id, i.qty * 5);
}

/** A page of the realm at a forge; the server's word on the action is `ac`, heard at the next step. */
function page() {
  const cfg = harnessRealm();
  const g = new Game(harnessState('Page', 7), 7, cfg, buildHarnessWorld(cfg));
  for (let i = 0; i < 40; i++) g.update(0.1);
  const st = g.world.stationNear!('forge', Math.floor(g.p.x), Math.floor(g.p.y))!;
  ready(g, st);
  const v = new RealmView();
  v.clock = () => 0;
  Object.assign(v.me, { x: g.p.x, y: g.p.y, hp: 100 });
  const op = vi.fn(() => true);
  const send = vi.fn();
  const { step } = bindGame(g, v, { send, op });
  step(1 / 60);
  const hear = (ac: unknown[] | 0) => ((v.me.ac = ac), step(1 / 60));
  return { g, op, send, hear, w: forge(g) };
}

describe('the crafting window waits for the realm', () => {
  it('shows the bar and Stop when the craft comes after the redraw the click asked for', () => {
    const { op, hear, w } = page();
    w.make();
    expect(op).toHaveBeenCalledTimes(1);
    w.tick(); // (the click's own redraw: the server has not answered)
    expect(w.busy()).toBe(false);
    hear(['craft', R.id, 1, 0.1]);
    w.tick();
    expect(w.busy()).toBe(true);
    // nothing new: not drawn again (the bar runs by itself)
    const n = w.draws();
    for (const t of [0.3, 0.5, 0.8]) (hear(['craft', R.id, 1, t]), w.tick());
    expect(w.draws()).toBe(n);
  });

  it('takes them away when the stop comes late, and follows a craft begun again', () => {
    const { send, hear, w } = page();
    hear(['craft', R.id, 3, 0.4]);
    w.tick();
    expect([w.busy(), w.left()]).toEqual([true, 3]);
    hear(['craft', R.id, 2, 0]);
    w.tick();
    expect(w.left()).toBe(2);
    hear(['craft', R.id, 2, 0.9]);
    w.tick();
    // the same order again: as many left, from the start
    const n = w.draws();
    hear(['craft', R.id, 2, 0.1]);
    w.tick();
    expect(w.draws()).toBe(n + 1);
    w.stop();
    expect(send).toHaveBeenCalledWith({ t: 'stop' });
    w.tick();
    expect(w.busy()).toBe(true);
    hear(0);
    w.tick();
    expect(w.busy()).toBe(false);
  });

  it('solo: one redraw for the click, as ever', () => {
    const g = new Game(newGame('Solo', 1122), 1122);
    ready(g, g.world.station('forge'));
    const w = forge(g);
    w.make();
    w.tick();
    expect(w.busy()).toBe(true);
    const n = w.draws();
    g.update(0.1);
    w.tick();
    expect(w.draws()).toBe(n);
  });
});
