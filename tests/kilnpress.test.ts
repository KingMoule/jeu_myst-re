// @vitest-environment node
// The Kiln's window is drawn again each second in place (ui/patch.ts): a press that spans a redraw counts, the keyboard's
// focus and the paint's fade stay, and a fire just lit brings its mouth into view.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { addMat, removeMat } from '../src/game/inventory';
import { newGame } from '../src/game/save';
import { patchHtml } from '../src/ui/patch';
import { UI } from '../src/ui/ui';

vi.mock('../src/ui/cut/sheets', async (real) => ({ ...(await real<object>()), dress() {} }));

/** As much of a page as the window needs: elements, text, attributes, simple selectors. */
class El {
  childNodes: El[] = [];
  parentNode: El | null = null;
  nodeValue: string | null = null;
  attributes?: { name: string; value: string }[];
  dataset: Record<string, string>;
  scrollTop = 0;
  onclick?: () => void;
  constructor(public nodeName: string, attrs?: { name: string; value: string }[]) {
    this.attributes = attrs;
    this.dataset = new Proxy({} as Record<string, string>, { get: (_, k) => this.getAttribute(`data-${String(k)}`) ?? undefined, set: (_, k, v) => (this.setAttribute(`data-${String(k)}`, v), true) }) as Record<string, string>;
  }
  get content() { return this; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get nextSibling(): El | null { const kin = this.parentNode!.childNodes; return kin[kin.indexOf(this) + 1] ?? null; }
  get isConnected(): boolean { return this === station || !!this.parentNode?.isConnected; }
  /** (the window's own drawing, `dress`, is not under test here) */
  get classList() {
    const now = () => (this.getAttribute('class') ?? '').split(' ').filter(Boolean);
    const set = (c: string[]) => this.setAttribute('class', c.join(' '));
    return { add: (...n: string[]) => set([...new Set([...now(), ...n])]), remove: (...n: string[]) => set(now().filter((c) => !n.includes(c))), contains: (n: string) => now().includes(n) };
  }
  get disabled() { return this.hasAttribute('disabled'); }
  getAttribute(name: string) { return this.attributes?.find((a) => a.name === name)?.value ?? null; }
  hasAttribute(name: string) { return this.getAttribute(name) !== null; }
  removeAttribute(name: string) { this.attributes = this.attributes!.filter((a) => a.name !== name); }
  setAttribute(name: string, value: string) { (this.removeAttribute(name), this.attributes!.push({ name, value })); }
  removeChild(c: El) { (this.childNodes.splice(this.childNodes.indexOf(c), 1), (c.parentNode = null)); }
  insertBefore(c: El, at: El | null) {
    c.parentNode?.removeChild(c);
    this.childNodes.splice(at ? this.childNodes.indexOf(at) : this.childNodes.length, 0, c);
    c.parentNode = this;
  }
  contains(c: El | null): boolean { return !!c && (c === this || this.contains(c.parentNode)); }
  focus() { focused = this; }
  get textContent(): string { return this.nodeValue ?? this.childNodes.map((c) => c.textContent).join(''); }
  get outerHTML(): string {
    return this.nodeValue ?? `<${this.nodeName}${this.attributes!.map((a) => ` ${a.name}="${a.value}"`).sort().join('')}>${this.innerHTML}</${this.nodeName}>`;
  }
  get innerHTML(): string { return this.childNodes.map((c) => c.outerHTML).join(''); }
  set innerHTML(html: string) {
    for (const c of [...this.childNodes]) this.removeChild(c);
    let into: El = this;
    for (const [, shut, tag, attrs, self, text] of html.matchAll(/<(\/?)(\w+)((?:[^>"]|"[^"]*")*?)(\/?)>|([^<]+)/g)) {
      const el = tag ? new El(tag, [...(attrs ?? '').matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, name, value]) => ({ name, value: value ?? '' }))) : new El('#text');
      if (shut) {
        into = into.parentNode!;
        continue;
      }
      if (text) el.nodeValue = text;
      into.insertBefore(el, null);
      if (tag && !self) into = el;
    }
  }
  private is(sel: string): boolean {
    if (!this.attributes) return false;
    const plain = sel.replace(/:not\(([^)]*)\)/g, (_, s: string) => (this.is(s) ? '!' : ''));
    if (plain.includes('!')) return false;
    if (plain === ':disabled') return this.disabled;
    return [...plain.matchAll(/([.[]?)([\w-]+)\]?/g)].every(([, k, w]) => (k === '.' ? (this.getAttribute('class') ?? '').split(' ').includes(w) : k ? this.hasAttribute(w) : this.nodeName === w));
  }
  querySelectorAll(sel: string): El[] {
    const [first, ...rest] = sel.split(' ');
    const all = this.childNodes.flatMap((c): El[] => [...(c.is(first) ? [c] : []), ...c.querySelectorAll(first)]);
    return rest.length ? all.flatMap((c) => c.querySelectorAll(rest.join(' '))) : all;
  }
  querySelector(sel: string): El | null { return this.querySelectorAll(sel)[0] ?? null; }
}
let station: El;
let focused: El | null;

beforeEach(() => {
  station = new El('div', []);
  focused = null;
  vi.stubGlobal('document', {
    createElement: (tag: string) => new El(tag, []),
    querySelector: () => station,
    get activeElement() { return focused?.isConnected ? focused : null; },
  });
  vi.stubGlobal('window', { ontouchstart: null });
});
afterEach(() => void vi.unstubAllGlobals());

const SEED = 2304;
/** The real window on the solo yard's second tab, a potter with clay and logs beside it. */
function atKiln(mats: Record<string, number> = { clay_red: 16, log_pine: 5, log_oak: 5 }, introSub: string | null = null) {
  const g = new Game(newGame('Potter', SEED), SEED);
  g.p.xp.kilncraft = xpForLevel(4);
  for (const [id, n] of Object.entries(mats)) addMat(g.p.inv, id, n);
  const s = g.world.station('yard');
  [g.p.x, g.p.y] = [s.x + 0.5, s.y + 0.5];
  const ui = Object.assign(Object.create(UI.prototype) as object, { g, stationKind: 'yard', yardTab: 'kiln', introSub, dirty: { station: false }, hideTip() {} }) as unknown as { renderStation(): void };
  ui.renderStation();
  const find = (sel: string) => station.querySelector(sel)!;
  /** `n` seconds, each drawn as the open window is. */
  const pass = (n = 1) => {
    for (let i = 0; i < n; i++) ((g.s.time += 1), ui.renderStation());
  };
  /** A press as a page counts it: down and up on the same element, still there. */
  const press = (sel: string, between = () => {}) => {
    const down = find(sel);
    between();
    if (down.isConnected && find(sel) === down && !down.disabled) down.onclick!();
    ui.renderStation();
  };
  /** "Tend it", with the logs a fire asks to see in the bags, which are then taken out again: the test brings its own. */
  const light = () => {
    addMat(g.p.inv, 'log_pine', 40);
    ui.renderStation();
    press('[data-kset]');
    removeMat(g.p.inv, 'log_pine', 40);
    ui.renderStation();
  };
  return { g, ui, find, pass, press, light };
}

describe('the Kiln, drawn again in place', () => {
  it('a press on a log that spans a redraw throws the log', () => {
    const k = atKiln();
    k.press('[data-kset]');
    expect(k.g.p.kiln?.w).toBe('ware_flask');
    k.press('[data-kfeed]', () => k.pass(2));
    expect(k.g.p.kiln?.f).toBe(1);
    // so do Draw and Clear
    k.press('[data-kclear]', () => k.pass());
    expect(k.g.p.kiln?.w).toBeFalsy();
  });

  it('a redraw in place says what a fresh window would, through a whole fire', () => {
    const k = atKiln({ clay_red: 16, log_pine: 3, log_oak: 1 });
    k.light();
    for (let s = 0; s < 60; s++) {
      if (s % 9 === 0 && k.find('[data-kfeed]')) k.press('[data-kfeed]');
      const kept = station.innerHTML;
      expect(kept).toContain('class="kiln lit"');
      (k.ui as unknown as { kilnDrawn: boolean }).kilnDrawn = false;
      k.ui.renderStation();
      expect(station.innerHTML).toBe(kept);
      k.pass();
    }
  });

  it('the focus stays on the log through its burning, and goes on to the logs when a fire is lit', () => {
    const k = atKiln();
    k.find('[data-kset]').focus();
    k.press('[data-kset]');
    expect(focused).toBe(k.find('[data-kfeed]'));
    k.press('[data-kfeed]');
    const pine = k.find('[data-kfeed]');
    expect(pine.getAttribute('aria-disabled')).toBe('true');
    expect(pine.disabled).toBe(false);
    k.pass(7);
    expect(k.find('[data-kfeed]')).toBe(pine);
    expect(focused).toBe(pine);
    expect(pine.hasAttribute('aria-disabled')).toBe(false);
    // it rings: Draw is next. Never Clear
    k.g.p.kiln!.q = 40;
    k.pass();
    expect(focused).toBe(k.find('[data-kdraw]'));
  });

  it('the last log of a kind keeps its place until it has burnt; out of logs, the focus is not on Clear', () => {
    const k = atKiln({ clay_red: 8, log_pine: 1 });
    k.light();
    k.find('[data-kfeed]').focus();
    k.press('[data-kfeed]');
    expect(k.find('[data-kfeed]').textContent).toContain('×0');
    k.pass(6);
    expect(k.find('[data-kfeed]')).toBeNull();
    expect(focused).toBe(k.find('.kiln'));
  });

  it('lighting scrolls to the mouth, once', () => {
    const k = atKiln();
    k.find('.body').scrollTop = 220;
    k.pass();
    expect(k.find('.body').scrollTop).toBe(220);
    k.press('[data-kset]');
    expect(k.find('.body').scrollTop).toBe(0);
    k.find('.body').scrollTop = 90;
    k.pass(3);
    expect(k.find('.body').scrollTop).toBe(90);
  });

  it("the Kiln's tab does not open on the yard's line about stone", () => {
    atKiln({}, 'yard');
    expect(station.innerHTML).not.toContain('intro-sub');
    const ui = Object.assign(Object.create(UI.prototype) as object, { introSub: 'yard', stationKind: 'yard', yardTab: 'yard', g: {} }) as unknown as { shellHtml(t: string, b: string): string };
    expect(ui.shellHtml('', '')).toContain('intro-sub');
  });

  it('patchHtml: new things come in at their place, gone ones leave, the rest are the same elements', () => {
    const el = new El('div', []);
    el.innerHTML = '<p class="a">one</p><button data-x="1">x</button><i>t</i> tail';
    const [p, b] = el.childNodes;
    const to = '<p class="a" title="t">two</p>word<b>new</b><button data-x="0">w</button><button data-x="1">y</button> end';
    patchHtml(el as unknown as Element, to);
    expect(el.childNodes[0]).toBe(p);
    expect(el.childNodes[4]).toBe(b);
    const fresh = new El('div', []);
    fresh.innerHTML = to;
    expect(el.innerHTML).toBe(fresh.innerHTML);
  });
});
