// R2-live W2.2 (docs/design/r2-live.md §8): what a realm's page shows of its adventurers, and what it no longer offers.
// Headless: a stand-in for the few DOM calls these windows make, their HTML read back as text.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ZONES } from '../src/data/monsters';
import { PERSONALITIES } from '../src/data/names';
import { CLOSED_ECON, CLOSED_PROFILE } from '../src/data/realmclosed';
import { xpForLevel } from '../src/data/skills';
import { OUTPOST_ID } from '../src/data/outpost';
import { mine } from '../src/game/actor';
import { activeCaravan, startCaravan } from '../src/game/caravans';
import { TITLE_PERKS, tickContracts } from '../src/game/contracts';
import { GOAL_ORDER } from '../src/game/goals';
import type { RealmGameWorld } from '../src/game/realm/harness';
import { currentSeason, festivalAt, seasonTick } from '../src/game/seasons';
import { Game } from '../src/game/game';
import type { RosterRow } from '../src/game/realm/folkkit';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { newGame } from '../src/game/save';
import { FolkView } from '../src/net/folkview';
import { ProfilePanel } from '../src/ui/profile';
import { caravanBoardOpen, updateCaravanHud } from '../src/ui/caravan';
import { fieldHtml } from '../src/ui/field';
import { guildsTabHtml } from '../src/ui/guildui';
import { bookHtml, questbookModel } from '../src/ui/questbook';
import { chronicleHtml, econHtml } from '../src/ui/realmEcon';
import { emptyHtml } from '../src/ui/kit/kit';
import { RealmMap } from '../src/ui/realmmap';
import { hubCard } from '../src/ui/realmmapdata';
import { seasonRealmHtml, updateSeasonHud } from '../src/ui/seasons';
import { worldBossRealmHtml } from '../src/ui/worldboss';
import * as board from '../src/ui/panels/contracts';
import { UI } from '../src/ui/ui';

/** An element as far as these windows use one: its HTML, and a child for each `[data-…]` the HTML holds. */
class El {
  private html = '';
  private readonly kids = new Map<string, El>();
  textContent = '';
  id = '';
  className = '';
  dataset: Record<string, string> = {};
  style = { display: '', setProperty: (k: string, v: string) => void ((this.style as unknown as Record<string, string>)[k] = v) };
  private readonly classes = new Set<string>();
  classList = { add: (c: string) => void this.classes.add(c), remove: (c: string) => void this.classes.delete(c), contains: (c: string) => this.classes.has(c), toggle: (c: string, on?: boolean) => void (on === false ? this.classes.delete(c) : this.classes.add(c)) };
  title = '';
  offsetTop = 0;
  offsetHeight = 0;
  offsetWidth = 0;
  private up?: El;
  get parentElement(): El {
    return (this.up ??= new El());
  }
  getAttribute() {
    return null;
  }
  setAttribute() {}
  removeAttribute() {}
  get innerHTML() {
    return this.html;
  }
  set innerHTML(v: string) {
    this.html = v;
    this.kids.clear();
  }
  querySelector(sel: string): El | null {
    const attr = /^\[(data-[a-z-]+)\]$/.exec(sel)?.[1];
    if (!attr || !new RegExp(`${attr}(?![a-z-])`).test(this.html)) return null;
    let k = this.kids.get(attr);
    if (!k) this.kids.set(attr, (k = new El()));
    return k;
  }
  querySelectorAll(): El[] {
    return [];
  }
  appendChild() {}
  prepend() {}
  addEventListener() {}
}

const realmWindow = new El();

beforeAll(() => {
  vi.stubGlobal('document', { createElement: () => new El(), createElementNS: () => new El(), querySelector: (s: string) => (s === '#realm' ? realmWindow : null), activeElement: null });
  // (key hints ask whether the screen is touched)
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  // (the drawn sheet under a window is laid when the window has a size, which it never has here)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} });
});
afterAll(() => void vi.unstubAllGlobals());

/** `UI.updateHud` alone: what its rift banner reads. */
function riftBanner(g: Game): El {
  const els = new Map<string, El>();
  const before = globalThis.document;
  vi.stubGlobal('document', { querySelector: (s: string) => els.get(s) ?? (els.set(s, new El()), els.get(s)), documentElement: new El(), createElement: () => new El(), createElementNS: () => new El() });
  g.s.rift = { ...g.s.rift, active: true, bossName: 'The Maw', level: 9, x: g.p.x + 5, y: g.p.y, zone: 1, bossHp: 50, bossMaxHp: 100, closesAt: g.now + 600 };
  const ui = { g, isNight: () => false, fighting: () => false, pageNews: { tick: () => {} }, root: { querySelector: (s: string) => globalThis.document.querySelector(s) }, r: { drawMinimap: () => {}, pinging: false, dayOverride: null }, hudSkillId: 'combat', hudHp: 1, hudXp: 0, hudXpKey: '', xpGain: false, zoneHtml: '', mapTimer: 100, realmTimer: 100, menu: { sync: () => {} }, renderHotbar: () => {}, aimBar: () => {}, realmMap: null };
  (UI.prototype as unknown as { updateHud(): void }).updateHud.call(ui);
  vi.stubGlobal('document', before);
  return els.get('#rift')!;
}

/** A private piece of the UI's HTML (the station windows' cards). */
const piece = (g: Game, name: 'gatheringHtml' | 'grandHtml' | 'patronsHtml'): string =>
  board[name]({ g, regTip: () => 't0', patronsOpen: false } as unknown as UI);

function helpHtml(g: Game): string {
  let html = '';
  UI.prototype.help.call({ g, modal: (h: string) => void (html = h) } as unknown as UI);
  return html;
}

/** A world time inside a season's festival. */
function festivalTime(): number {
  let t = 3600;
  while (!festivalAt(t)) t += 3600;
  return t;
}

/** The season's HUD line. */
function seasonLine(g: Game): El {
  const el = new El();
  updateSeasonHud(g, el as unknown as HTMLElement);
  return el;
}

/** The Questbook's Timed tab for a character past the guided path, on a realm's page or in the solo game. */
function notices(g: Game, done: string[], phone = false) {
  g.p.goalsDone = done;
  g.p.xp.combat = xpForLevel(60);
  g.p.quests = { v: 1, a: {}, d: ['q_bread_bristles'], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
  return bookHtml(questbookModel(g), 'notices', () => (phone ? false : null));
}

/** The server's row: [n, name, personality, combat, total, gold, kills, deepest, online, act, where]. */
const ROW: RosterRow = [1, 'Walker', 'hunter', 12, 40, 500, 3, 0, 1, 'gather', 'Brindlehollow'];

/** A realm's page that has been told of one adventurer. */
function page(row: RosterRow = ROW): Game {
  const cfg = harnessRealm();
  const g = new Game(harnessState('Page', 7), 7, cfg, buildHarnessWorld(cfg));
  new FolkView().roster(g, [row]);
  return g;
}

/** The solo game, with one adventurer in the realm and online. */
function solo() {
  const g = new Game(newGame('Tester', 1104), 1104);
  const a = g.s.agents[0];
  g.sim.setOnline(a, true);
  return { g, a };
}

function card(g: Game, id: string) {
  const ui = { root: new El(), regTip: () => 't0', itemTip: () => '', hideTip: () => {}, chatFocused: false };
  const panel = new ProfilePanel(ui as unknown as UI, g);
  panel.open(id);
  const el = panel.el as unknown as El;
  const part = (s: string) => el.querySelector(s)!;
  return { panel, el, name: part('[data-pname]'), party: part('[data-pparty]'), body: part('[data-pbody]') };
}

/** `UI.renderRealm` alone, on a tab: the whole window's HTML. */
function realmHtml(g: Game, tab: 'online' | 'economy'): string {
  const ui = { g, realmTab: tab, chatFocused: false, toggle: () => {}, renderRealm: () => {} };
  UI.prototype.renderRealm.call(ui as unknown as UI);
  return realmWindow.innerHTML;
}

/** The window that asks where to begin below ground. */
function delveHtml(g: Game): string {
  let html = '';
  const ui = { g, modal: (h: string) => void (html = h) };
  UI.prototype.delveChoice.call(ui as unknown as UI, [1]);
  return html;
}

describe('R2-live: the page and its adventurers', () => {
  it("a ghost's card shows what the list told, and that they are known by sight", () => {
    const g = page();
    const c = card(g, 'a1');
    const role = PERSONALITIES.find((p) => p.id === 'hunter')!.label;
    expect(c.name.textContent).toBe('Walker');
    expect(c.body.innerHTML.replace(/\n\s*/g, '')).toBe(
      `<div class="pf-who"><div><div>${role}</div></div><div class="pf-lv"><b>12</b><span>Combat</span><span class="dim">Total 40</span></div></div>` +
        `<div class="row pf-head"><span class="dim">Doing:</span> <span>Gathering</span><span class="spacer"></span><span class="dim">Purse:</span> <span class="gold">Modest</span></div>` +
        `<div class="dim fs-xs">3 kills</div>` +
        `<p class="dim">${CLOSED_PROFILE}</p>`,
    );
  });

  it('their guild is on the card, and one who is away is Offline', () => {
    const g = page([1, 'Walker', 'hunter', 12, 40, 500, 1, 0, 0, 'idle', 'Brindlehollow']);
    g.sim.guilds.guildOf = () => ({ name: 'The Quill', tag: 'QL', color: '#fff' }) as never;
    const html = card(g, 'a1').body.innerHTML;
    expect(html).toContain('&lt;QL&gt;');
    expect(html).toContain('<span class="dim">of The Quill</span>');
    expect(html).toContain('<span>Offline</span>');
    expect(html).toContain('>1 kill<');
  });

  it("no closed action is offered on a ghost's card: no whisper, invite, challenge, loan or favour", () => {
    const g = page();
    const c = card(g, 'a1');
    expect(c.party.innerHTML).toBe('');
    expect(c.party.style.display).toBe('none');
    expect(c.el.innerHTML).not.toMatch(/pf-whisper|<input|data-wsend/);
    expect(c.el.innerHTML.match(/<button/g)).toHaveLength(1); // the closing cross
    expect(c.body.innerHTML).not.toMatch(/<button|<input|pf-skills|pf-gear|Friends:|Goal:|Recent deeds|Challenge/);
    c.panel.render();
    expect(c.body.innerHTML).toContain(CLOSED_PROFILE);
  });

  it("the solo game's card is as before: skills, gear, bonds, deeds, the whisper line and the invite", () => {
    const { g, a } = solo();
    const c = card(g, a.id);
    expect(c.el.innerHTML).toContain(`      <div class="cut-scroll" data-pbody></div>\n      <div class="row pf-whisper"><input data-win maxlength="120" placeholder="Whisper ${a.name}…" /><button data-wsend>Whisper</button></div>`);
    expect(c.party.innerHTML).toContain('<button class="primary" data-pinv>Invite to party</button>');
    for (const part of ['pf-skills', 'Equipped', 'Thinks of you:', 'Recent deeds']) expect(c.body.innerHTML).toContain(part);
    expect(c.body.innerHTML).not.toContain(CLOSED_PROFILE);
  });

  it("the Online tab: a ghost's row has no group diamond and no solo zone", () => {
    const g = page([...ROW.slice(0, 10), 'The North Road'] as unknown as RosterRow); // (the capital has the solo town's name)
    g.sim.parties.colorOf = () => '#ff0000';
    const row = /<tr><td><span class="alink" data-agent="a1">.*?<\/tr>/.exec(realmHtml(g, 'online'))![0];
    expect(row).toContain('<td>12</td><td>40</td><td class="dim nx">Hunter</td><td>Gathering</td>');
    expect(row).not.toContain('◆');
    for (const z of ZONES) expect(row).not.toContain(z.name);
  });

  it("the Online tab of the solo game is as before: the diamond, the doing and the zone", () => {
    const { g, a } = solo();
    g.sim.parties.colorOf = (id: string) => (id === a.id ? '#ff0000' : null) as never;
    a.task = { kind: 'gather', until: g.now + 100 };
    expect(realmHtml(g, 'online')).toContain(
      `data-agent="${a.id}" title="Group: click to ask to join" style="color:#ff0000;text-decoration:none">◆</span></td><td>${g.sim.combatLevel(a)}</td>`,
    );
    expect(realmHtml(g, 'online')).toContain(`<td>Gathering</td><td class="dim">${ZONES[g.world.zoneAt(a.x, a.y)].name}</td></tr>`);
  });

  it("the Online tab's Where comes from the list, a dash when it does not say", () => {
    expect(realmHtml(page(), 'online')).toContain('<td class="dim">Brindlehollow</td></tr>');
    expect(realmHtml(page([...ROW.slice(0, 10), ''] as unknown as RosterRow), 'online')).toContain('<td class="dim">—</td></tr>');
  });

  it('the economy tab reads that the ledgers are closed; the solo one keeps its charts', () => {
    expect(econHtml(page(), '<table></table>')).toBe(`<p class="dim">${CLOSED_ECON}</p>`);
    expect(realmHtml(page(), 'economy')).toContain(CLOSED_ECON);
    const html = econHtml(solo().g, '<table></table>');
    expect(html).toContain('Coin in circulation');
    expect(html).toContain('Material prices');
    expect(html).not.toContain(CLOSED_ECON);
  });

  it('nobody is asked along below ground on a realm page; the solo game asks as before', () => {
    const g = page();
    expect(delveHtml(g)).not.toMatch(/data-invite|Companions/);
    const s = solo();
    s.a.xp.combat = xpForLevel(5);
    s.a.x = s.g.p.x;
    s.a.y = s.g.p.y;
    expect(delveHtml(s.g)).toMatch(new RegExp(`<button[^>]* data-invite="${s.a.id}">.*Invite</span></button>`));
  });

  it('no world boss card, rift banner or caravan on a realm page; the solo game shows each as before', () => {
    const g = page();
    const s = solo();
    expect(worldBossRealmHtml(g)).toBe('');
    expect(realmHtml(g, 'online')).not.toMatch(/wb-realm|world boss/i);
    expect(realmHtml(s.g, 'online')).toContain('<div class="wb-realm"><details');
    expect(riftBanner(g).style.display).toBe('none');
    const rb = riftBanner(s.g);
    expect(rb.style.display).toBe('block');
    expect(rb.innerHTML).toContain('closes in');
    s.g.p.x = s.g.world.stations[0].x;
    s.g.p.y = s.g.world.stations[0].y;
    expect(startCaravan(s.g, 1)).not.toBeNull();
    const hud = (game: Game) => {
      const el = new El();
      updateCaravanHud(game, el as unknown as HTMLElement, []);
      return el;
    };
    const cv = activeCaravan(s.g)!;
    s.g.p.x = cv.x;
    s.g.p.y = cv.y;
    expect(hud(s.g).innerHTML).toContain('Rolls out in');
    // (far off it takes no room, a share in it or not)
    s.g.p.x = cv.x + 67;
    expect(hud(s.g).innerHTML).toBe('');
    s.g.p.x = cv.x;
    (s.g.sim as { mirrored: boolean }).mirrored = true;
    expect(hud(s.g).innerHTML).toBe('');
  });

  it('the caravan tab of a found stockade: shut on a realm page, open in the solo game', () => {
    const g = page();
    const s = solo();
    for (const game of [g, s.g]) mine(game).outpost = { found: [OUTPOST_ID] } as never;
    expect(caravanBoardOpen(g)).toBe(false);
    expect(caravanBoardOpen(s.g)).toBe(true);
  });

  it('no Moot, gathering, sponsor or host perk on the Contract Board of a realm page', () => {
    const s = solo();
    tickContracts(s.g.s, s.g.roster);
    const g = page();
    g.s.contracts = s.g.s.contracts;
    expect(piece(g, 'grandHtml')).toBe('');
    expect(piece(g, 'gatheringHtml')).toBe('');
    expect(piece(s.g, 'grandHtml')).toContain('Grand Contract of');
    expect(piece(s.g, 'gatheringHtml')).toContain('gathering');
    const host = Object.keys(TITLE_PERKS).find((id) => TITLE_PERKS[id] === 'host')!;
    expect(piece(g, 'patronsHtml')).not.toContain('gatherings');
    expect(piece(g, 'patronsHtml')).toContain('Perk');
    expect(piece(s.g, 'patronsHtml').match(/ Perk</g)!.length).toBe(piece(g, 'patronsHtml').match(/ Perk</g)!.length + Object.values(TITLE_PERKS).filter((k) => k === 'host').length);
    expect(host).toBeDefined();
  });

  it('the season keeps its name and loses its countdown, its turn and its feast', () => {
    const t = festivalTime();
    const s = solo();
    s.g.s.time = t;
    seasonTick(s.g);
    const g = page();
    g.s.time = t;
    g.s.season = s.g.s.season;
    const def = currentSeason(g).def;
    // (what the line says; its html shows the season's sign drawn)
    expect(seasonLine(g).innerHTML).toContain(def.name);
    expect(seasonLine(g).dataset.says).toBe(`${def.icon} ${def.name}`);
    expect(seasonLine(g).title).not.toContain('Festival');
    const card = seasonRealmHtml(g);
    expect(card).toContain(def.name);
    expect(card).not.toMatch(/ left|then |Festival|data-fest|data-weave|flourish/i);
    expect(seasonRealmHtml(s.g)).toMatch(/ left<[\s\S]*Festival: /);
    expect(seasonLine(s.g).dataset.says).toContain(def.fest.name);
    s.g.s.time = t + 20 * 3600;
    expect(seasonLine(s.g).dataset.says).toContain('left');
  });

  it('no Granary at the field, no crowns column, no party line in the help; the solo game keeps them', () => {
    const g = page();
    const s = solo();
    expect(fieldHtml(g)).not.toMatch(/Granary|data-order/);
    expect(fieldHtml(s.g)).toContain('Granary orders');
    for (const game of [g, s.g]) {
      game.p.gold = 100_000;
      game.sim.guilds.found('The Quills');
    }
    for (const game of [g, s.g]) expect(game.sim.guilds.list.length).toBeGreaterThan(0);
    expect(guildsTabHtml(g)).not.toContain('👑');
    expect(guildsTabHtml(s.g)).toContain('<th title="World bosses where the guild dealt the most damage">👑</th>');
    expect(helpHtml(g)).not.toContain('invite that adventurer');
    expect(helpHtml(s.g)).toContain('<p><span class="good">◆</span> before a name:');
  });

  it('the Chronicle promises no issue and prints nothing closed; the rest stays', () => {
    const g = page();
    const s = solo();
    expect(chronicleHtml(g)).toBe(emptyHtml('📰', 'The scribes of the Realm Chronicle are still gathering news.'));
    expect(chronicleHtml(s.g)).toContain('The first issue goes to press');
    const issue = { no: 1, t: 0, from: 0, headline: 'The Earth Stills: World Boss Slain', stories: ['Colossi — a colossus fell.', 'Slayers — Walker felled 9 foes.'] };
    for (const game of [g, s.g]) game.s.chronicle = { issues: [issue], nextAt: 0, no: 1 };
    expect(chronicleHtml(g)).toContain('Slayers — Walker felled 9 foes.');
    expect(chronicleHtml(g)).not.toMatch(/colossus|World Boss/i);
    expect(chronicleHtml(s.g)).toContain('World Boss Slain');
    expect(chronicleHtml(s.g)).toContain('Colossi —');
  });

  it('the Timed tab: no bounties, no season countdown, no Long Round waiting on the Stair', () => {
    const done = GOAL_ORDER.map((x) => x.id).filter((id) => id !== 'stair');
    for (const phone of [false, true]) {
      const html = notices(page(), done, phone);
      expect(html).toContain('This season');
      expect(html).not.toMatch(/Bounties|with the season|Leaves in|next rite|The Long Round|Hollow Stair/);
    }
    const html = notices(solo().g, done);
    expect(html).toContain('Bounties');
    expect(html).toContain('Leaves with the season, in ');
    expect(html).toContain('Opens once you have been down the Hollow Stair');
  });

  it('a hub card of a realm page offers no ride and lists no escort', () => {
    const g = page();
    const plan = (g.world as RealmGameWorld).big.plan;
    const hub = plan.hubs().find((h) => h.residents.some((r) => r.escort))!;
    expect(hubCard(plan, hub, 10, null, false).needs.some((n) => n.includes('escort'))).toBe(true);
    expect(hubCard(plan, hub, 10, null, false, true).needs.some((n) => n.includes('escort'))).toBe(false);
    const show = (game: Game) => {
      let html = '';
      const card = { hidden: true, set innerHTML(v: string) { html = v; }, querySelector: () => ({}) };
      const map = { g: game, plan, card, el: new El(), cardHtml: '', roadTo: () => null, w: { guide: { pin: null } }, notice: null };
      (RealmMap.prototype as unknown as { showCard(p: unknown, fresh: boolean): void }).showCard.call(map, { kind: 'hub', hub }, false);
      return html;
    };
    expect(show(g)).not.toMatch(/data-ride|Rides are not|escort/);
    const before = page();
    (before.sim as { mirrored: boolean }).mirrored = false;
    expect(show(before)).toContain('<button data-ride disabled');
  });
});
