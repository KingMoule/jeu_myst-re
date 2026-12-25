// S3.5b (docs/design/server-s3.md "Build plan S3.5b" §3, ticket W1.2): the croft's window: whose croft, and a visitor's view.
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CROP as CROPS_BY_ID } from '../src/data/crops';
import { DECORS, KEEPSAKES, SMOKE_RECIPES, STRUCT, TROPHIES, UPGRADES } from '../src/data/homestead';
import { MAT } from '../src/data/items';
import { CURIO_IDS } from '../src/data/lore';
import { tellCroftVisits, type CroftFace } from '../src/game/croftvisit';
import { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { WORLD_SEED, newGame } from '../src/game/save';
import { bindHomestead, homesteadHtml, homesteadTitle } from '../src/ui/homestead';
import { UI } from '../src/ui/ui';
import { pinNumbers, pinZone } from './tzpin';

const T0 = 1_700_000_000_000;
const CROP = 'crop_hearthroot';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  pinZone();
  pinNumbers();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** A solo game at the croft's yard; `claimed`: a croft with something in every part of the window. */
function solo(claimed = true): Game {
  const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
  g.wallClock = () => T0;
  const c = g.world.croft!;
  g.p.x = c.bx + 4.5;
  g.p.y = c.by + 4.5;
  g.p.gold = 5000;
  addMat(g.p.inv, CROP, 7);
  if (claimed)
    g.s.homestead = {
      at: 0,
      lv: { cottage: 2, storehouse: 1, smokehouse: 1, trophywall: 1 },
      store: { log_pine: 12, [CROP]: 3 },
      rack: { raw: SMOKE_RECIPES[0].raw, n: 3, at: T0 - 5000 },
      ready: { [SMOKE_RECIPES[0].out]: 2 },
      visits: 3,
      wall: [TROPHIES[0].id, KEEPSAKES[0].id],
      shelf: [CURIO_IDS[0]],
      garden: [{ crop: CROP, at: T0 - 1000 }, null],
      stall: { id: CROP, n: 4, price: 12 },
      sold: { n: 1200, gold: 34000 },
      hive: { at: T0 - 1000, combs: 1 },
      coop: { at: T0 - 1000, eggs: 2 },
      up: [UPGRADES[0].id],
      decor: [DECORS[0].id],
    };
  return g;
}

const unescapeHtml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

interface Btn {
  dataset: Record<string, string>;
  onclick?: () => void;
}
/** The window bound to a stand-in element (no DOM here): its buttons with `data-*`, ready to click. */
function bound(g: Game): Btn[] {
  const buttons: Btn[] = [...homesteadHtml(g).matchAll(/<button\b([^>]*)>/g)].map((m) => ({
    dataset: Object.fromEntries([...m[1].matchAll(/data-([a-z]+)="([^"]*)"/g)].map((a) => [a[1], unescapeHtml(a[2])])),
  }));
  const el = {
    querySelector: () => null,
    querySelectorAll: (sel: string) => {
      const key = sel.slice('[data-'.length, -1);
      return buttons.filter((b) => key in b.dataset);
    },
  };
  bindHomestead(el as unknown as HTMLElement, g, () => {});
  return buttons;
}
const openTab = (g: Game, id: string) => bound(g).find((b) => b.dataset.hstab === id)!.onclick!();

/** Every part of the window, the title first. */
function wholeWindow(g: Game): string {
  if (!g.s.homestead) return `${homesteadTitle(g)}\n${homesteadHtml(g)}`;
  const parts = [homesteadTitle(g)];
  for (const id of ['garden', 'smoke', 'store', 'trophies', 'curios', 'decor', 'build']) {
    openTab(g, id);
    parts.push(homesteadHtml(g));
  }
  return parts.join('\n');
}
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');

describe('the croft window, solo', () => {
  it("solo: the window's HTML is unchanged", () => {
    // (re-pinned for the kit's dress; the second again for the curio shelf, which lists what has been found and nothing else, and once more when a curio's
    // emoji there became its drawn picture: the one line that changed; both when the title and the tabs went through the kit's builders; the second when a cell lost its tier figure: one number a cell)
    const pinned = ['d594692c9540f488e7b12212a1b100e40391a07e', '0068a97d74be460da46edc09431b4303fa6c2d37'];
    const both = () => [sha1(wholeWindow(solo(false))), sha1(wholeWindow(solo()))];
    expect(both()).toEqual(pinned);
    // the realm has the plot but nobody else is there
    const alone = [solo(false), solo()].map((g) => (tellCroftVisits(g, { owners: [], face: null }), sha1(wholeWindow(g))));
    expect(alone).toEqual(pinned);
  });
});

/** Another's croft as the server tells it. */
const faceOf = (owner: string): CroftFace => ({
  owner,
  home: {
    at: 0,
    lv: { cottage: 2 },
    store: {},
    ready: {},
    visits: 4,
    wall: [TROPHIES[0].id, KEEPSAKES[0].id],
    shelf: [CURIO_IDS[0]],
    garden: [{ crop: CROP, at: T0 - 1000 }, null],
    stall: { id: CROP, n: 6, price: 9 },
    up: [UPGRADES[0].id],
  },
});
const whoRow = (html: string) => /<div class="croft-who">.*?<\/div>/.exec(html)?.[0] ?? '';
const rowButtons = (html: string) => [...whoRow(html).matchAll(/<button data-croft="([^"]*)" class="([^"]*)">([^<]*)<\/button>/g)].map((m) => [m[1], m[2], m[3]]);

describe('the croft window on the realm', () => {
  it('two owners: three buttons, the shown one on', () => {
    for (const claimed of [false, true]) {
      const g = solo(claimed);
      tellCroftVisits(g, { owners: ['Wick', 'Bryn'], face: null });
      const html = homesteadHtml(g);
      expect(html.startsWith('<div class="croft-who">')).toBe(true);
      expect(rowButtons(html)).toEqual([['', 'on', 'Your croft'], ['Wick', '', 'Wick'], ['Bryn', '', 'Bryn']]);
      expect(html.slice(whoRow(html).length)).toContain(claimed ? 'data-hstab' : 'hs-claim');
      tellCroftVisits(g, { owners: ['Wick', 'Bryn'], face: faceOf('Bryn') });
      expect(rowButtons(homesteadHtml(g))).toEqual([['', '', 'Your croft'], ['Wick', '', 'Wick'], ['Bryn', 'on', 'Bryn']]);
    }
  });

  it("visiting: no data-act or input besides the row, and the owner's croft is read out", () => {
    const g = solo();
    const own = JSON.stringify(g.s.homestead);
    tellCroftVisits(g, { owners: ['Wick'], face: faceOf('Wick') });
    expect(homesteadTitle(g)).toContain("<span class=\"k-title\">Wick's croft</span>");
    const html = homesteadHtml(g);
    const rest = html.slice(whoRow(html).length);
    expect(rest).not.toMatch(/<button|<input|<select|data-/);
    const text = rest.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    const cottage = STRUCT.cottage.levels[1].name;
    const shed = STRUCT.storehouse.levels[0].name;
    for (const part of [cottage, `${shed} Not built`, UPGRADES[0].name, `Bed 1: ${CROPS_BY_ID[CROP].name}`, 'Bed 2: Empty', `6 ${MAT[CROP].name} at 9g each`, '2 on the wall', '1 on the shelf']) expect(text).toContain(part);
    expect(text).not.toContain(UPGRADES[1].name);
    expect(text).not.toMatch(/Beehive|Hen Coop/);
    const f = faceOf('Wick');
    tellCroftVisits(g, { owners: ['Wick'], face: { ...f, home: { ...f.home, hive: { at: 0, combs: 0 }, coop: { at: 0, eggs: 0 } } } });
    expect(homesteadHtml(g)).toMatch(/Beehive.*Hen Coop/);
    expect(JSON.stringify(g.s.homestead)).toBe(own);
  });

  it("the window's first-open line speaks of claiming at one's own plot, not at another's croft", () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const g = solo(false);
    const sub = () => UI.prototype.introSubHtml.call({ g, introSub: 'homestead' } as unknown as UI, 'homestead');
    expect(sub()).toContain('Claim the plot, then build');
    tellCroftVisits(g, { owners: ['Wick'], face: null });
    expect(sub()).toContain('Claim the plot, then build');
    tellCroftVisits(g, { owners: ['Wick'], face: faceOf('Wick') });
    expect(sub()).toBe('');
    vi.unstubAllGlobals();
  });

  it('a name with < is escaped', () => {
    const g = solo();
    tellCroftVisits(g, { owners: ['<b>"x'], face: faceOf('<b>"x') });
    for (const html of [homesteadHtml(g), homesteadTitle(g)]) {
      expect(html).not.toContain('<b>"x');
      expect(html).toContain('&lt;b&gt;&quot;x');
    }
    expect(bound(g).map((b) => b.dataset.croft)).toEqual(['', '<b>"x']);
  });

  it("a click sends homeLook with the name, 'Your croft' without", () => {
    const g = solo();
    const sent: [string, unknown[]][] = [];
    g.remoteOp = (op, args) => (sent.push([op, args]), true);
    tellCroftVisits(g, { owners: ['Wick'], face: null });
    const [mineBtn, wick] = bound(g).filter((b) => 'croft' in b.dataset);
    wick.onclick!();
    mineBtn.onclick!();
    expect(sent).toEqual([['homeLook', ['Wick']], ['homeLook', [null]]]);
  });
});
