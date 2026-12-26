// @vitest-environment node
// The season's work in the Yard's window, and its words (docs/design/works2.md 6 and 7; src/ui/seasonwork.ts,
// src/data/seasonworktext.ts). The rules are faked here: the window is asked for what it says of a given state.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOSED_TALK } from '../src/data/realmclosed';
import { MAT } from '../src/data/items';
import { SEASON_GOODS, SEASON_WORKS } from '../src/data/seasonwork';
import { goodsWord, SEASON_CHAT, SEASON_REFUSED, SEASON_SAID, SEASON_WORK_DESC, seasonLine, seasonSiteLabel, type SeasonChatKey } from '../src/data/seasonworktext';
import { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import * as ops from '../src/game/ops';
import { canCall } from '../src/game/raising';
import { newGame } from '../src/game/save';
import { mySeasonWork, seasonWork, spareGoods, type SeasonWorkView } from '../src/game/seasonwork';
import { atSeasonSite } from '../src/game/worksite';
import { bindSeasonWork, seasonWorkHtml, waitWords } from '../src/ui/seasonwork';

vi.mock('../src/game/seasonwork', async (original) => ({
  ...(await original<typeof import('../src/game/seasonwork')>()),
  seasonWork: vi.fn(() => null),
  spareGoods: vi.fn(() => []),
  mySeasonWork: vi.fn(),
}));
vi.mock('../src/game/raising', async (original) => ({ ...(await original<typeof import('../src/game/raising')>()), canCall: vi.fn() }));
vi.mock('../src/game/worksite', async (original) => ({ ...(await original<typeof import('../src/game/worksite')>()), atSeasonSite: vi.fn(() => true) }));

const SEED = 2212;
const [ARCH, STACK] = SEASON_WORKS;
type My = ReturnType<typeof mySeasonWork>;
const my = (o: Partial<My> = {}) => vi.mocked(mySeasonWork).mockReturnValue({ marks: 0, ribbon: 0, ribbons: {}, down: false, ...o });
const call = (ok: boolean, why: ReturnType<typeof canCall>['why'] = null, wait = 0) => vi.mocked(canCall).mockReturnValue({ ok, why, wait });
function stand(o: Partial<SeasonWorkView> = {}): SeasonWorkView {
  const pts = o.pts ?? [183, 180, 132, 174];
  const v: SeasonWorkView = { idx: 0, def: ARCH, pts, fill: pts.reduce((a, b) => a + b, 0) / 1200, ready: 2, raised: 2, boon: 6, chest: 11_000, last: 'Maren', ...o };
  vi.mocked(seasonWork).mockReturnValue(v);
  return v;
}
function game(mats: Record<string, number> = {}, realm = false): Game {
  const g = new Game(newGame('Probe', SEED), SEED);
  g.p.inv.fill(null); // (a new character carries a few meals, which the work takes)
  for (const [id, n] of Object.entries(mats)) addMat(g.p.inv, id, n);
  if (realm) g.sim.mirrored = true;
  return g;
}
/** What is read on the page (unfolded, the head line keeps its short word to itself). */
const text = (html: string) => (html.includes('<details open>') ? html.replace(/<span class="sw-short">.*?<\/span>/s, '') : html).replace(/<[^>]+>/g, ' ').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').replace(/ ([.,:])/g, '$1');
const says = (g: Game) => text(seasonWorkHtml(g));
/** The html's buttons as the page would find them (`data-sw-good` is `swGood`). */
function page(html: string) {
  const camel = (k: string) => k.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
  const buttons = [...html.matchAll(/<(?:button|summary)([^>]*)>(.*?)<\/(?:button|summary)>/gs)].map(([, a, inner]) => ({
    disabled: / disabled/.test(a),
    primary: a.includes('primary'),
    words: text(inner).trim(),
    dataset: Object.fromEntries([...a.matchAll(/data-([\w-]+)="([^"]*)"/g)].map((m) => [camel(m[1]), m[2]])),
    onclick: null as null | (() => void),
  }));
  const el = {
    querySelectorAll: (sel: string) => buttons.filter((b) => camel(sel.slice(6, -1)) in b.dataset),
    querySelector: (sel: string) => (sel === '.sw' ? {} : null),
    getClientRects: () => [1],
  } as unknown as HTMLElement;
  return { buttons, el, find: (key: string, value: string) => buttons.find((b) => b.dataset[key] === value) };
}

beforeEach(() => {
  vi.useFakeTimers();
  my();
  call(true);
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.mocked(seasonWork).mockReturnValue(null);
  vi.mocked(spareGoods).mockReturnValue([]);
  vi.mocked(atSeasonSite).mockReturnValue(true);
});

describe("the season's work: the words", () => {
  const KEYS = Object.keys(SEASON_CHAT) as SeasonChatKey[];
  const VARS: Record<SeasonChatKey, Record<string, string | number>> = {
    gave: { n: 5, good: 'log_pine', work: 'Green Arch' },
    bought: { n: 5, good: 'log_pine', work: 'Green Arch' },
    wage: { gold: 1200, work: 'Green Arch' },
    crew: { n: 7, work: 'Green Arch' },
    crowned: { work: 'Green Arch', player: 'Maren' },
    beside: { player: 'Maren', work: 'Green Arch' },
  };

  it('each bank has its count, no two lines alike, and each line says every word it was given', () => {
    expect(Object.fromEntries(KEYS.map((k) => [k, SEASON_CHAT[k].length]))).toEqual({ gave: 8, bought: 4, wage: 6, crew: 8, crowned: 6, beside: 5 });
    const all = KEYS.flatMap((k) => SEASON_CHAT[k]);
    expect(new Set(all).size).toBe(all.length);
    for (const k of KEYS) for (const l of SEASON_CHAT[k]) expect([...l.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), l).toEqual(Object.keys(VARS[k]).sort());
  });

  it('a line comes with its words in, the same for the same event, and every line of a bank is met', () => {
    for (const k of KEYS) {
      const met = new Set(Array.from({ length: 400 }, (_, i) => seasonLine(k, i, VARS[k])));
      expect(met.size, k).toBe(SEASON_CHAT[k].length);
      for (const l of met) expect(l).not.toMatch(/[{}]|undefined/);
      expect(seasonLine(k, 31, VARS[k])).toBe(seasonLine(k, 31, VARS[k]));
    }
    expect(seasonLine('gave', 3, VARS.gave)).toContain('pine logs');
    expect(seasonLine('gave', 3, { ...VARS.gave, good: 'Pine Log' })).toBe(seasonLine('gave', 3, VARS.gave));
    expect(seasonLine('wage', 3, VARS.wage)).toContain('1,200 gold');
    expect([goodsWord(1, 'log_pine'), goodsWord(6, 'st_fenslate'), goodsWord(6, 'fish_minnow'), goodsWord(6, 'constructor')]).toEqual(['pine log', 'fenslate', 'raw minnows', 'constructor']);
  });

  it('nothing anywhere names what the realm keeps closed, with any good in it', () => {
    const lines = KEYS.flatMap((k) => (k === 'gave' || k === 'bought' ? SEASON_GOODS.map((x) => x.id) : ['']).flatMap((good) => SEASON_CHAT[k].map((_, i) => seasonLine(k, i * 7, good ? { ...VARS[k], good } : VARS[k]))));
    lines.push(...KEYS.flatMap((k) => SEASON_CHAT[k]), ...Object.values(SEASON_REFUSED).flatMap((r) => Object.values(r)));
    for (const d of SEASON_WORKS) {
      expect(SEASON_WORK_DESC[d.id]).toMatch(/^[A-Z].*\.$/);
      lines.push(SEASON_WORK_DESC[d.id], seasonSiteLabel(d), SEASON_SAID.crowned(d), SEASON_SAID.crowned(d, 'Maren'), SEASON_SAID.story(d, true, 'Maren'), SEASON_SAID.story(d, false));
      for (const realm of [true, false]) for (const carried of [true, false]) lines.push(SEASON_SAID.begun(d, realm, carried));
      for (const n of [1, 2, 3]) lines.push(SEASON_SAID.ready(d, n), SEASON_SAID.ready(d, n, 'Maren'), SEASON_SAID.raised(d, n));
    }
    lines.push(SEASON_SAID.ribbon('The Sapwake'), SEASON_SAID.gilded('Sapwake'), SEASON_SAID.rope(0, 10), SEASON_SAID.rope(6, 10));
    for (const l of lines) {
      expect(l).toBeTruthy();
      expect(l).not.toMatch(CLOSED_TALK);
      expect(l).not.toMatch(/undefined|wears? away|failed/i);
    }
  });

  it('the system lines read as the plan has them, and the realm hears nothing of what the pile left', () => {
    expect(SEASON_SAID.begun(STACK, true, true)).toBe("The Cinder Stack is staked out by the Mason's Yard. It wants stone, metal, wood and food.");
    expect(SEASON_SAID.begun(STACK, false, true)).toContain(' What was left of the pile went to the first stakes.');
    expect(SEASON_SAID.begun(STACK, true, true)).not.toMatch(/season|day|hour|left/i);
    expect(SEASON_SAID.ready(STACK, 3, 'Maren')).toBe('The Cinder Stack: the crown is ready to raise. Last load: Maren.');
    expect([0, 1, 6, 14].map((n) => SEASON_SAID.rope(n, 10))).toEqual(['Held a rope: +10 marks.', 'Held a rope with one other: +10 marks.', 'Held a rope with six others: +10 marks.', 'Held a rope with 14 others: +10 marks.']);
    expect(SEASON_SAID.ribbon('The Sapwake')).toMatch(/^Sapwake ribbon earned\./);
  });
});

describe("the season's work: the window", () => {
  it('no work, no window, and nothing bound', () => {
    const g = game();
    expect(seasonWorkHtml(g)).toBe('');
    bindSeasonWork(page('').el, g, () => {});
    expect(vi.getTimerCount()).toBe(0);
  });

  it('from the top: what it is, one main button, my marks, the four bars, the boon, the crew', () => {
    const g = game({ log_pine: 14, hide: 5 });
    stand();
    vi.mocked(spareGoods).mockReturnValue([{ mat: 'log_pine', n: 14, pts: 14 }, { mat: 'hide', n: 5, pts: 5 }]);
    const t = says(g);
    const order = ['The Green Arch', 'A tall arch', '2 of 3 raised', 'The crown is ready at 80% of all goods.', 'Last load: Maren', 'Give what you can spare +19 marks', 'Takes 14 pine logs and 5 rough hides.', '0 marks. The ribbon at 25.', 'Wood 61%', 'Herbs 60%', 'Hides 44%', 'Food 58%', 'Everyone gathers wood with +6% xp while the crew has goods.', 'Next, +10% once the crown is raised and the goods are at 65%.', '11,000 gold in the chest', 'Call the crew', 'Or one good at a time'];
    const at = order.map((w) => t.indexOf(w));
    expect(at, t).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(t).toContain('+14 in your bags');
    expect(page(seasonWorkHtml(g)).buttons.filter((b) => b.primary).map((b) => b.dataset.sw)).toEqual(['give']);
    expect(t).not.toMatch(/wears? away|failed|too late/i);
  });

  it('stage by stage: staked out, ready, two at once, crowned', () => {
    const g = game();
    stand({ pts: [0, 0, 0, 0], ready: 0, raised: 0, boon: 0, chest: 0, last: undefined });
    expect(says(g)).toContain('Staked out. It wants its first load.');
    expect(says(g)).toContain('Everyone gathers wood with +3% xp once stage 1 is raised and the goods are at 10%.');
    expect(says(g)).toContain('The chest is empty.');
    expect(says(g)).not.toContain('Last load');
    stand({ ready: 2, raised: 0, boon: 0 });
    expect(says(g)).toContain('Stage 1 is ready to raise. It waits for the crew.');
    expect(says(g)).toContain('+3% xp once stage 1 is raised.');
    stand({ ready: 3, raised: 3, boon: 6 });
    expect(says(g)).toContain('Crowned.');
    expect(says(g)).toContain('Next, +10% once the goods are at 65%.');
    stand({ pts: [240, 240, 240, 240], ready: 3, raised: 3, boon: 10 });
    expect(says(g)).not.toContain('Next,');
  });

  it('marks and ribbons', () => {
    const g = game();
    stand();
    my({ marks: 1 });
    expect(says(g)).toContain('1 mark. The ribbon at 25.');
    my({ marks: 40, ribbon: 1, ribbons: { sapwake: [3, 1], greyrun: [1, 0] } });
    expect(says(g)).toContain('40 marks. The ribbon is yours for good. Gilded at 100, once the work is crowned.');
    expect(says(g)).toContain('Sapwake ribbon ×3, 1 gilded');
    expect(says(g)).toContain('Greyrun ribbon ×1');
    my({ marks: 130, ribbon: 1 });
    expect(says(g)).toContain('gilded once the work is crowned');
    my({ marks: 130, ribbon: 2 });
    expect(says(g)).toContain('Your ribbon is gilded, for good.');
  });

  it('one good at a time: finer and made goods, only what fits, nothing for a line it has not', () => {
    const g = game({ plank_iron: 20, log_ash: 2, blk_slate: 9, food_pike: 3 });
    stand({ pts: [200, 180, 132, 300] });
    const p = page(seasonWorkHtml(g));
    // (100 points of room: six ironbark planks at 16; no stone in the Arch; food is full)
    expect(p.buttons.filter((b) => b.dataset.swGood).map((b) => [b.dataset.swGood, b.dataset.n, b.words])).toEqual([
      ['log_ash', '1', '1'],
      ['log_ash', '2', 'All (2)'],
      ['plank_iron', '1', '1'],
      ['plank_iron', '6', 'All that fit (6)'],
    ]);
    expect(p.find('sw', 'give')).toBeUndefined();
    expect(says(g)).toContain('go in one at a time, below');
    expect(says(g)).toMatch(/Food 100% full/);
  });

  it('nothing to give: it says what to bring, and shows no button for it', () => {
    const g = game();
    stand();
    expect(says(g)).toContain('Bring any of the four');
    expect(says(g)).toContain('logs, planks');
    expect(page(seasonWorkHtml(g)).buttons.map((b) => b.dataset.sw).filter(Boolean)).toEqual(['call']);
    stand({ pts: [300, 300, 300, 300] });
    expect(says(g)).toContain('Every line is full.');
  });

  it('the crew: ready makes its button the main one; else it is grey and says why', () => {
    const g = game({ log_pine: 5 });
    vi.mocked(spareGoods).mockReturnValue([{ mat: 'log_pine', n: 5, pts: 5 }]);
    stand({ ready: 3 });
    expect(page(seasonWorkHtml(g)).buttons.filter((b) => b.primary).map((b) => b.words)).toEqual(['Call the crew']);
    expect(says(g)).toContain('Up to 6 adventurers');
    call(false, 'rest', 2350);
    expect(page(seasonWorkHtml(g)).buttons.find((b) => b.disabled)?.words).toBe('The crew rests, 40 min');
    call(false, 'empty');
    expect(page(seasonWorkHtml(g)).buttons.find((b) => b.disabled)?.words).toBe('Call the crew');
    expect(says(g)).toContain('500 gold in the chest');
  });

  it('a raising: a rope to take at the site, once', () => {
    const g = game();
    stand({ raise: { at: g.now - 60, until: g.now + 180, crew: ['a1'], ropes: [] } });
    expect(says(g)).toContain('The crew is hauling, 3 min more.');
    expect(page(seasonWorkHtml(g)).find('sw', 'rope')).toMatchObject({ primary: true, words: 'Take a rope +10 marks' });
    vi.mocked(atSeasonSite).mockReturnValue(false);
    expect(page(seasonWorkHtml(g)).find('sw', 'rope')).toBeUndefined();
    expect(says(g)).toContain('Walk up to it');
    my({ down: true });
    expect(says(g)).toContain('You hold a rope: +10 marks at the end.');
  });

  it("the realm's: Dusk with its minutes, my name down, and not a word of a season's end", () => {
    const g = game({ log_pine: 3 }, true);
    stand({ ready: 3 });
    call(true, null, 650);
    expect(page(seasonWorkHtml(g)).find('sw', 'call')?.words).toBe('Call them for Dusk, 11 min');
    const pages = [says(g)];
    call(false, 'down', 650);
    expect(page(seasonWorkHtml(g)).find('sw', 'call')).toBeUndefined();
    expect(says(g)).toContain('Your name is down for Dusk, in 11 min');
    for (const def of SEASON_WORKS) for (const raised of [0, 1, 2, 3]) (stand({ def, raised, ready: Math.min(3, raised + 1), boon: [0, 3, 6, 10][raised], left: 90_000 }), pages.push(says(g)));
    for (const t of pages) {
      expect(t).not.toMatch(/season|festival|the next work|\d d \d/i);
      expect(t).not.toMatch(CLOSED_TALK);
    }
  });

  it('solo says how long it stands; and a name is never read as html', () => {
    const g = game();
    stand({ left: 28 * 3600 + 70, last: '<img src=x>' });
    expect(says(g)).toContain('It stands 1 d 4 h more');
    expect(seasonWorkHtml(g)).not.toContain('<img src=x');
    expect([waitWords(5), waitWords(3599), waitWords(7300)].map((w) => w.replace(/\u00a0/g, ' '))).toEqual(['1 min', '60 min', '2 h']);
  });

  it('its buttons send their op, a refusal is told, and the window is drawn again', () => {
    const g = game({ log_pine: 14, bar_star: 1, plank_oak: 12 });
    stand({ ready: 3 });
    vi.mocked(spareGoods).mockReturnValue([{ mat: 'log_pine', n: 14, pts: 14 }]);
    const sent = vi.spyOn(ops, 'act').mockImplementation(((_g: Game, op: string) => (op === 'callCrew' ? 'rest' : 14)) as never);
    const toast = vi.spyOn(g, 'toast').mockImplementation(() => {});
    const again = vi.fn();
    const p = page(seasonWorkHtml(g));
    bindSeasonWork(p.el, g, again);
    p.find('sw', 'give')!.onclick!();
    p.buttons.find((b) => b.dataset.swGood === 'plank_oak' && b.dataset.n === '10')!.onclick!();
    expect(toast).not.toHaveBeenCalled();
    p.find('sw', 'call')!.onclick!();
    expect(sent.mock.calls.map((c) => c.slice(1))).toEqual([['giveSeason'], ['giveSeasonGood', 'plank_oak', 10], ['callCrew']]);
    expect(toast).toHaveBeenCalledWith(SEASON_REFUSED.callCrew.rest, expect.any(String));
    expect(again).toHaveBeenCalledTimes(3);
  });

  it('open, it looks again by itself and is drawn anew only when it would say something else; closed, it stops', () => {
    const g = game();
    stand();
    const again = vi.fn();
    const p = page(seasonWorkHtml(g));
    let open = true;
    Object.assign(p.el, { getClientRects: () => (open ? [1] : []) });
    bindSeasonWork(p.el, g, again);
    vi.advanceTimersByTime(20_000);
    expect(again).not.toHaveBeenCalled();
    stand({ last: 'Wick' });
    vi.advanceTimersByTime(5000);
    expect(again).toHaveBeenCalledTimes(1);
    open = false;
    vi.advanceTimersByTime(5000);
    expect([again.mock.calls.length, vi.getTimerCount()]).toEqual([1, 0]);
  });

  it('the fold: open the first time, then as it was left; something new to be done opens it, never while the window stands', () => {
    let changed = () => {};
    let shut = false;
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    vi.stubGlobal('MutationObserver', class { constructor(cb: () => void) { changed = cb; } observe() {} });
    const g = game();
    const isOpen = () => seasonWorkHtml(g).includes('<details open>');
    const again = vi.fn();
    let p = page('');
    const openWindow = () => {
      shut = false;
      p = page(seasonWorkHtml(g));
      Object.assign(p.el, { classList: { contains: () => !shut } });
      bindSeasonWork(p.el, g, again);
      return isOpen();
    };
    const close = () => ((shut = true), changed());
    const fold = () => p.find('swFold', '1')!.onclick!();
    stand();
    expect(openWindow()).toBe(true);
    fold();
    expect(isOpen()).toBe(false);
    expect(says(g)).toContain('2 of 3 raised, 55% of all goods');
    expect(JSON.parse(store.get('hollowmarch.seasonwork')!)).toEqual({ open: false, done: '' });
    vi.advanceTimersByTime(20_000);
    expect(again).not.toHaveBeenCalled();
    // (a stage is ready while somebody crafts: the head line says so, nothing jumps; it is open at the next visit)
    stand({ ready: 3 });
    expect(isOpen()).toBe(false);
    expect(says(g)).toContain('The crown is ready to raise');
    close();
    expect(openWindow()).toBe(true);
    // (folded with that in sight: it stays so, until the next thing)
    fold();
    close();
    expect(openWindow()).toBe(false);
    close();
    stand({ ready: 3, raise: { at: g.now, until: g.now + 200, crew: [], ropes: [] } });
    expect(openWindow()).toBe(true);
    close();
    my({ down: true });
    expect(openWindow()).toBe(false);
    // (opened by hand: it stays open)
    fold();
    close();
    stand();
    expect(openWindow()).toBe(true);
    vi.unstubAllGlobals();
  });

  it('every good has a name to show', () => {
    for (const x of SEASON_GOODS) expect(MAT[x.id]?.name, x.id).toBeTruthy();
  });
});
