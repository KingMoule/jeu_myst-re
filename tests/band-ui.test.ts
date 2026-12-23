// Ticket B1.7 (docs/design/realm-parties.md §4): src/ui/bandui.ts, with `setBand(g, mirror())` and `g.emit("band")`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Game } from '../src/game/game';
import { setBand, type BandMirror, type MateDoing } from '../src/game/realm/bandkit';
import { mountBandUI } from '../src/ui/bandui';
import type { UI } from '../src/ui/ui';
import { mirror } from './band-kit';

/** An element that keeps what it is given; what is looked up in it is made then. */
class El {
  id = '';
  className = '';
  textContent = '';
  disabled = false;
  writes = 0;
  style: Record<string, string> = {};
  attrs: Record<string, string> = {};
  onclick: (() => void) | null = null;
  readonly kids = new Map<string, El>();
  readonly on = new Set<string>();
  private html = '';
  get innerHTML() { return this.html; }
  set innerHTML(v: string) { this.html = v; this.writes++; }
  classList = { toggle: (c: string, yes: boolean) => void (yes ? this.on.add(c) : this.on.delete(c)) };
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  appendChild() {}
  querySelector(sel: string): El {
    let k = this.kids.get(sel);
    if (!k) this.kids.set(sel, (k = new El()));
    return k;
  }
  /** A press, as the browser gives it: none on a disabled button. */
  press() { if (!this.disabled) this.onclick?.(); }
}

let made: Map<string, El>;
let ops: unknown[][];
let g: Game;
let ui: UI;

function open(phone: boolean, m: BandMirror | null): void {
  const root = { querySelector: () => null, insertBefore: (el: El) => void made.set(el.id, el) };
  vi.stubGlobal('document', { createElement: () => new El(), head: new El(), getElementById: (id: string) => (id === 'ui' ? root : null) });
  vi.stubGlobal('window', { matchMedia: () => ({ matches: phone }) });
  const heard: (() => void)[] = [];
  g = {
    on: (ev: string, fn: () => void) => void (ev === 'band' && heard.push(fn)),
    emit: () => heard.forEach((f) => f()),
    remoteOp: (op: string, args: unknown[]) => void ops.push([op, ...args]),
  } as unknown as Game;
  setBand(g, m);
  mountBandUI(g, (ui = {} as UI));
}
const tell = (m: BandMirror | null) => (setBand(g, m), g.emit('band'));
const frame = () => made.get('bandframe')!;
const card = () => made.get('bandend')!;
const at = (el: El, k: string) => el.querySelector(`[data-${k}]`);
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const rows = () => text(at(frame(), 'rows').innerHTML);
const summed = () => text(at(card(), 'sum').innerHTML);

beforeEach(() => {
  made = new Map();
  ops = [];
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('company: band-ui', () => {
  it('the frame: each mate\'s name, health, what they do, tiles; `Done.`; nothing without a company', () => {
    open(false, null);
    expect(frame().on.has('on')).toBe(false);
    expect(card().on.has('on')).toBe(false);

    const m = mirror();
    tell(m);
    expect(frame().on.has('on')).toBe(true);
    expect(rows()).toBe('Mara with you Toma coming, 18 tiles');
    expect(at(frame(), 'rows').innerHTML).toContain('width:82%');
    expect(at(frame(), 'rows').innerHTML).toContain('width:34%');
    expect(text(at(frame(), 'goal').innerHTML)).toBe('Hedge Bandits');

    // the same again writes nothing: a press is not lost to a redraw
    const n = at(frame(), 'rows').writes;
    tell(structuredClone(m));
    expect(at(frame(), 'rows').writes).toBe(n);

    m.run!.done = 1;
    m.run!.mates = [{ ...m.run!.mates[0], doing: 'coming', far: 1 }];
    tell(m);
    expect(rows()).toBe('Mara coming, 1 tile');
    expect(text(at(frame(), 'goal').innerHTML)).toBe('Done. Mara stays a little while.');

    tell({ ...m, run: null });
    expect(frame().on.has('on')).toBe(false);
    tell(null);
    expect(card().on.has('on')).toBe(false);
  });

  it('it folds into a chip on a phone', () => {
    open(true, mirror());
    const chip = at(frame(), 'chip');
    expect(frame().on.has('folded')).toBe(true);
    expect(chip.attrs['aria-expanded']).toBe('false');
    expect(text(chip.innerHTML)).toBe('With you 2 ▸');
    // Toma is at 34: the chip shows it
    expect(chip.innerHTML).toContain('Low on health');

    chip.press();
    expect(frame().on.has('folded')).toBe(false);
    expect(chip.attrs['aria-expanded']).toBe('true');
    // opened, it stays so through the outing
    tell(mirror());
    expect(frame().on.has('folded')).toBe(false);

    const one = mirror();
    one.run!.mates.length = 1;
    one.run!.done = 1;
    tell({ ...one, run: null });
    tell(one);
    expect(frame().on.has('folded')).toBe(true);
    expect(text(chip.innerHTML)).toBe('With you Mara Done. ▸');

    // on a desk it starts open
    open(false, mirror());
    expect(frame().on.has('folded')).toBe(false);
  });

  it('one press, one op: `bandPart`, `bandSeen`', () => {
    open(false, mirror());
    const part = at(frame(), 'part');
    part.press();
    part.press();
    expect(ops).toEqual([['bandPart']]);
    // refused: it can be pressed again after a while; parted: at the next outing
    vi.advanceTimersByTime(5000);
    part.press();
    expect(ops).toHaveLength(2);
    tell({ ...mirror(), run: null });
    tell(mirror());
    expect(part.disabled).toBe(false);

    ops.length = 0;
    at(card(), 'close').press();
    at(card(), 'close').press();
    expect(ops).toEqual([['bandSeen', 3]]);
  });

  it('the end card once for each id; no line of a next step past the last', () => {
    open(false, mirror());
    expect(card().on.has('on')).toBe(true);
    expect(summed()).toContain('An outing with Mara and Toma');
    expect(summed()).toContain('12 beasts 5m 12s time 5,400 xp 143 gold 2 gear');
    expect(summed()).toContain('Mara 5 beasts · 61 gold Mara is warm to you. About 3 more outings to a friendship.');
    expect(summed()).toContain('Toma 4 beasts · 48 gold Fell, and woke at home. Toma hardly knows you yet. About 1 more outing until they warm to you.');
    expect(summed()).toContain('They will remember this.');

    at(card(), 'close').press();
    expect(card().on.has('on')).toBe(false);
    // the realm has not heard yet, and tells it again
    tell(mirror());
    expect(card().on.has('on')).toBe(false);

    const m = mirror();
    m.end = { ...m.end!, id: 4, key: 'beast:hackthorn', mob: 'hackthorn', secs: 100, mates: [{ name: 'Bram', kills: 1, gold: 9, bond: 'Devoted', next: null, more: 0, fell: 0, kept: 0 }] };
    tell(m);
    expect(card().on.has('on')).toBe(true);
    expect(summed()).toContain('An outing with Bram Hackthorn 12 beasts');
    expect(summed()).toContain('Bram 1 beast · 9 gold Bram is devoted to you.');
    expect(summed()).not.toContain('more outing');
    // not written down for him: not promised
    expect(summed()).not.toContain('remember');
    // of two, only the one it was written for
    const one = mirror().end!;
    m.end = { ...one, id: 5, mates: [one.mates[0], { ...one.mates[1], kept: 0 }] };
    tell(m);
    expect(summed()).toContain('Mara will remember this.');
    // Escape closes it, once
    expect([ui.bandEnd!.close(), card().on.has('on'), ui.bandEnd!.close()]).toEqual([true, false, false]);
    expect(ops.at(-1)).toEqual(['bandSeen', 5]);
  });

  it('names are escaped; no banned word', () => {
    const banned = /\b(weight|present|purpose|lead)\b|65|%/i;
    const said: string[] = [];
    const look = () => {
      for (const el of [frame(), card()]) said.push(...[el, ...el.kids.values()].flatMap((e) => [text(e.innerHTML), ...Object.values(e.attrs), ...[...e.innerHTML.matchAll(/(?:title|aria-label)="([^"]*)"/g)].map((t) => t[1])]));
    };
    const m = mirror();
    m.run!.mates[0].name = m.end!.mates[0].name = '<img src=x>"&';
    for (const phone of [false, true]) {
      open(phone, m);
      const all = [...frame().kids.values(), ...card().kids.values()].map((e) => e.innerHTML).join('');
      expect(all).not.toContain('<img');
      expect(all).toContain('&lt;img src=x&gt;&quot;&amp;');
      look();
    }
    const doing: MateDoing[] = ['coming', 'with', 'fighting', 'sitting', 'waiting', 'leaving'];
    let id = 10;
    for (const d of doing)
      for (const [bond, next] of [['Devoted', null], ['Friendly', 'devoted'], ['Warm', 'friend'], ['Neutral', 'warm'], ['Cool', 'warm'], ['Rival', 'warm'], ['Nemesis', 'warm']] as const) {
        const x = mirror();
        for (const r of x.run!.mates) r.doing = d;
        x.run!.done = id % 2 ? 1 : 0;
        x.end!.id = id++;
        for (const r of x.end!.mates) ((r.bond = bond), (r.next = next));
        tell(x);
        look();
      }
    expect(said.length).toBeGreaterThan(200);
    for (const t of said) expect(t).not.toMatch(banned);
    expect(said.join(' ')).not.toMatch(/undefined|NaN/);
  });
});
