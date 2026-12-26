import { dress } from './cut/sheets';
import { tip as tipSheet } from './cut/sheets/tip';
import { vault } from './cut/sheets/vault';
import { TOWN } from './cut/sheets/index';
import { REFUSAL, act } from '../game/ops';
import { ProfilePanel } from './profile';
import { latestNews, newsPanel, newsStore } from './news';
import { UI_SCALES, applyUiScale, uiScale, uiScaleLabel } from './uiscale';
import { EnchantPanel } from './enchant';
import { updateWorldBossHud } from './worldboss';
import { bannerAttrs, mountBannerHints, syncBannerHints } from './bannerhints';
import { updateCaravanHud } from './caravan';
import { updateSeasonHud } from './seasons';
import { updateDayHud } from './dayhud';
import { dayPhase, timeOfDay } from '../render/daylight';
import { escapeHtml, fmtDuration, fmtGold, fmtNum } from '../core/util';
import { BASE, MAT, type Item, type Slot } from '../data/items';
import { ZONES } from '../data/monsters';
import { bindFactor, factorHtml, factorTitle } from './factor';
import { RECIPE, STATION_NAMES, type StationId } from '../data/recipes';
import { MAX_LEVEL, SKILL_BY_ID, levelProgress } from '../data/skills';
import { XpRate, hudSkill, savedPin, skillXpLine, xpRateLine } from './skillrow';
import { recipeMakes } from './text';
import { LORE_COLOR } from '../data/lore';
import { HELP_DESK, LOOK_IT_UP } from '../data/wikidefs';
import { lookOf, lookOver, lookTarget } from '../game/look';
import { BookDoor } from './book';
import { BookNews, newsSource } from './wikinews';
import { canWait, FightNews, inFight, LOW_HEALTH, oneLine } from './fightnews';
import { articleNamed, thingAtElement, type TipThing, type What } from './wikiways';
import { FerryBox } from './ferrydialog';
import { Fingerpost } from './fingerpost';
import type { ResidentCard } from './townsfolk';
import type { TownCard } from './towncard';
import type { WaysideCard } from './waysidecard';
import type { BoardTab, Slates } from './slates';
import type { SeatId } from '../data/townsfolk';
import { bindKiln, kilnHtml } from './kiln';
import { patchHtml } from './patch';
import { matIcon } from './maticon';
import { WARE } from '../data/kiln';
import { sfx } from '../audio/sfx';
import { KILN_OPEN } from '../data/kilnopen';
import { aimOf, aimsAt, blueWater } from '../game/aims';
import { MENU_CALM, heroBox, placeBeside, placeMenu, placeTip } from './tipplace';
import { SideCards, ViewLines } from './sidecard';
import { watchIconLabels } from './a11y';
import { type ChatMsg, type Game } from '../game/game';
import { FOLK_INTRO, INTRO, IntroQueue, introNear, introSeen, keepIntros, loadIntros, markIntro, settleKnownIntros, takePanelIntro, unmarkCard } from '../game/intros';
import { KEY_HINT, hintInTheWay, hintNow, knowBook, settleHints, type HintView } from '../game/keyhints';
import { windingUp } from '../game/behaviors';
import { telegraphs } from '../game/worldboss';
import { placeHint, placeSpot, placesHtml } from './chatplaces';
import { playerLineHtml } from './playerline';
import { currentGoal, goalCount, pageGoals } from '../game/goalmarker';
import { goalTally } from '../game/goals';
import { goalFolded, goalKept, goalWords } from './goalcard';
import { countMat, freeSlots } from '../game/inventory';
import { totalLevel } from '../game/state';
import { affinity, opinionLabel } from '../game/bonds';
import type { AgentState } from '../game/state';
import { ALLY_CUT, ALLY_MAX, inviteCandidates, invitedAllies } from '../game/delveallies';
import { DELVE_MODS, DELVE_NAME, SIGIL, delveAdvice, biomeFor, biomeLabel, isSigil, ownedSigils, sigilBiome } from '../game/dungeon';
import type { Renderer } from '../render/renderer';
import { type Station, soloMap } from '../game/world';
import { guildTagHtml } from './guildui';
import { setBadge } from './badge';
import { clearLane, fitToasts } from './lane';
import { mountSafe } from './cut/safe';
import { chatIsIdle, chatLineWeight, engageChat, newChatIdle, noteChatLine, tickChatIdle } from './chatidle';
import { mountHotbar } from './hotbar';
import { bindField, fieldHtml, fieldTitle } from './field';
import { bindCampBarter } from './campbarter';
import { bindHomestead, homesteadHtml, homesteadTitle } from './homestead';
import { nearCroft } from '../game/homestead';
import { shownCroft } from '../game/croftvisit';
import { reportModal } from './report';
import { Questbook, bookBadge, hudQuest, hudQuestHtml } from './questbook';
import { bookOpen } from '../game/quests';
import { moonLine } from '../game/ruins';
import { itemTip, matTip } from './panels/tips';
import { renderInv, confirmDestroy, listDialog } from './panels/bags';
import { renderChar } from './panels/character';
import { markBeast, renderSkills } from './panels/skills';
import { renderRealm } from './panels/realm';
import { CREST, craftMoved, renderCrafting } from './panels/crafting';
import { renderVendor } from './panels/vendor';
import { renderVault } from './panels/vault';
import { renderContracts } from './panels/contracts';
import { renderMarket, pickGood } from './panels/market';
import { barHtml, goodIcon, gridStep, headHtml, keepFocus, sectHtml, tabsHtml, wayHtml, winHead } from './kit/kit';
import './panels/plain.css';
import { bigMapHtml, layBigMap } from './bigmap';
import { unstirred } from '../game/wild/cairn';
import { lineSigns, signIcon, signs, skillIcon } from './kit/signs';
import { watchSlides } from './kit/slides';
import { watchMore } from './kit/more';
import { modalBack, type MenuId } from './kit/menus';
const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
// Keep the old button out of renderSkills' closure scope. Otherwise each
// replacement's handlers can retain the previous generation of controls.

function hudText(selector: string, value: string) {
  const el = $(selector);
  if (el.textContent !== value) el.textContent = value;
}

/** Aims this many levels ahead are not shown yet. */
const CHIP_AHEAD = 13;
/**
 * The chips over the action bar while gathering (docs/design/skills-next.md §4): the plain catch, then the node's aims, a
 * locked one with its level, one that wants gear with how much of it is in the bags. '' where there is nothing to choose (and while Kilncraft is closed: `aimsAt` has nothing).
 */
export function aimChipsHtml(g: Game): string {
  const a = g.action;
  if (a?.type !== 'gather') return '';
  const def = a.node.def;
  const blue = blueWater(g.world, a.node);
  const lvl = g.level(def.skill);
  const aims = aimsAt(def.id, blue).filter((x) => x.level <= lvl + CHIP_AHEAD);
  if (!aims.length) return '';
  const on = aimOf(g.p, def, blue).yields;
  const chip = (id: string, level: number, gear?: string) => {
    const held = gear ? countMat(g.p.inv, gear) : 1;
    const note = lvl < level ? `Lv ${level}` : !gear ? '' : held ? `${matIcon(gear)} ${held}` : `wants a ${MAT[gear].name}`;
    return `<button${gear && !held ? ` title="Fired at the Kiln (Kilncraft ${WARE[gear].level}), or bought at the Trading Post"` : ''} data-aim="${id}"${id === on ? ' class="on" aria-pressed="true"' : ''}${lvl < level || !held ? ' disabled' : ''}>${MAT[id].name}${note ? ` <span class="fs-xs">${note}</span>` : ''}</button>`;
  };
  return `<span class="aim-for">${SKILL_BY_ID[def.skill].name} for:</span>${chip(def.yields, def.level)}${aims.map((x) => chip(x.id, x.level, x.gear)).join('')}`;
}

/** The Kiln is what the Mason's Yard is come for: a ware is on the fire, or the goal in hand asks for one. */
export const kilnCalls = (p: Pick<Game['p'], 'kiln' | 'goalsDone'>): boolean => !!p.kiln?.w || currentGoal(p.goalsDone)?.id === 'fire';

/** `ask`, let through at most once a second of `clock` (ms); false when it is held back. */
export function onceASecond<A extends [heat: number, ...more: unknown[]]>(ask: (...a: A) => boolean, clock: () => number): (...a: A) => boolean {
  let last = -Infinity;
  return (...a) => {
    const t = clock();
    if (t - last < 1000) return false;
    last = t;
    return ask(...a);
  };
}
// the Kiln's window asks for its fire's breath on every redraw, and bags or buttons redraw it between two seconds
if (KILN_OPEN) sfx.kilnFire = onceASecond(sfx.kilnFire.bind(sfx), () => performance.now());






/** The Help window's lines: the keys on their blocks, then what they do. */
const helpKeys = (lines: readonly (readonly [string, string])[]): string => lines.map(([keys, words]) => `<div class="hk"><span class="hk-k">${keys.split('|').map((k) => `<span class="kbd">${k}</span>`).join('')}</span><span>${words}</span></div>`).join('');
/** A line of the Settings that is on or off. */
const setRow = (id: string, label: string, on: boolean, note = ''): string => `<label class="set-row"><span>${label}${note && `<small>${note}</small>`}</span><input type="checkbox" class="sw" id="${id}" ${on ? 'checked' : ''}></label>`;

/** What scrolls in a station's window. */
const SCROLLS = ['.body', '.mk .list'];

export class UI {
  root: HTMLElement;
  chatFilter: 'all' | 'trade' | 'loot' = 'all';
  dirty = { inv: true, char: true, skills: true, goals: true, realm: true, station: true };
  /** First-visit intro cards (game/intros.ts): waiting their turn behind goal changes and toasts, on the UI's clock. */
  introQ = new IntroQueue();
  introClock = 0;
  introScan = 0;
  introShown: string | null = null;
  /** The station whose window shows its first-open line right now. */
  introSub: string | null = null;
  hudTimer = 0;
  panelTimer = 0;
  stationKind: Station['id'] | null = null;
  mk = { tab: 'commodities' as 'commodities' | 'gear' | 'mine' | 'caravan', mat: 'log_pine', slot: 'all' as Slot | 'all', buyQ: 1, sellQ: 1, buyP: 0, sellP: 0 };
  realmTab: 'online' | 'top' | 'guilds' | 'economy' | 'chronicle' = 'online';
  ferry = new FerryBox();
  /** A drawn town's list of its services (fingerpost.ts). */
  fingerpost!: Fingerpost;
  /** A resident's card (townsfolk.ts); none until somebody is met, so never in the solo game or a town without them. */
  resident: ResidentCard | null = null;
  /** The town's reading cards (towncard.ts): a realm's page only (main.ts loads them). */
  reads: TownCard | null = null;
  /** The waysiders' and the first lands' cards (waysidecard.ts), loaded the same way. */
  wayside: WaysideCard | null = null;
  /** The row a card asked to see in a station's window; `seen`: it has been marked there once. */
  asked: { kind: Station['id']; sel: string; seen?: boolean } | null = null;
  /** The town board's slates (slates.ts): none until that board is first open. */
  slates: Slates | null = null;
  /** The board's tab, and the one a resident's foot button asked it to open on. */
  boardTab: BoardTab = 'notices';
  boardAsked: BoardTab = 'notices';
  /** What a slate's tab has in the window: it is written again only when that changes. */
  slateDrawn = '';
  vaultTab = 0;
  patronsOpen = false;
  lastSkill = 'combat';
  /** A skill pinned to the health frame from the skills panel (saved in the settings); null follows the last skill trained. */
  get pinnedSkill(): string | null {
    return savedPin(this.g.s.settings.hudSkill);
  }
  /** The skill the health frame's XP bar shows. */
  get hudSkillId(): string {
    return hudSkill(this.pinnedSkill, this.lastSkill);
  }
  /** Recent XP per hour for the tooltips (skillrow.ts). */
  xpRate = new XpRate();
  chatFocused = false;
  /** The chat box's idle (light) state, chatidle.ts. */
  chatIdle = newChatIdle();
  profile: ProfilePanel;
  enchant!: EnchantPanel;
  /** The Questbook (questbook.ts): its panel, the HUD quest line's flash, the riddle cards and quest toasts. */
  /** A card that stays until closed: the welcome, the lookout's view. */
  side!: SideCards;
  book!: Questbook;
  /** The Marchbook, the game's own encyclopedia, by its door (book.ts: the window itself loads later), its news and what has been read (wikinews.ts). */
  marchbook!: BookDoor;
  bookNews!: BookNews;
  /** A page's news: one line, and never over a fight. */
  pageNews = new FightNews(({ text, color, page }) => (page ? this.toast(text, color, 6000, () => this.readAbout(page), $('#toasts'), 'one') : this.toast(text, color)));
  /** When the hero's health last fell, as this page saw it. */
  hudHurt = -99;
  fighting = () => inFight(this.g.now, Math.max(this.g.lastHurt, this.hudHurt), this.g.action?.type === 'attack');
  /** Something the open book counts has changed: it is written again with the panels. */
  bookDirty = false;
  /** What the last tooltip made was about (panels/tips.ts). */
  tipThing: TipThing | undefined;
  /** A bench's window has been opened since the start: the time to tell of the book. */
  benchSeen = false;

  constructor(
    public g: Game,
    public r: Renderer,
  ) {
    this.root = $('#ui');
    applyUiScale(this.root, this.g.s.settings.uiScale);
    window.addEventListener('resize', () => applyUiScale(this.root, this.g.s.settings.uiScale));
    this.root.innerHTML = this.layout();
    mountSafe(this.root);
    this.hudTips.set('hud:xp', () => this.xpTip());
    mountBannerHints(g, this.root, this.hudTips, (id, x, y) => this.showTip(id, x, y), () => this.hideTip());
    this.renderHotbar = mountHotbar(g, $('#hotbar'), this.hudTips);
    this.bind();
    watchIconLabels(document.body);
    this.profile = new ProfilePanel(this, g);
    this.enchant = new EnchantPanel(this, g);
    this.fingerpost = new Fingerpost(this, g);
    this.book = new Questbook(
      g,
      {
        toast: (t, c, ms) => this.toast(t, c, ms),
        note: (t, c, ms) => this.note(t, c, ms),
        modal: (h, b, c) => this.modal(h, b, c, 'riddle'),
        goalsDirty: () => (this.dirty.goals = true),
        beforeOpen: () => this.soleSheet('quests'),
      },
      $('#quests'),
    );
    this.mountBook();
    this.side = new SideCards(this.root, '#inv');
    this.mountGoalTip();
    const view = new ViewLines();
    g.on('chat', (m: ChatMsg) => {
      this.appendChat(m);
      const lines = m.kind === 'system' && !m.from ? view.hear(m.text, performance.now()) : null;
      if (lines) this.side.show({ id: 'view', icon: '🔭', title: 'From the Old Lookout', lines, foot: `The hidden corners are marked on your map (M).` });
    });
    // (the first goal done: they have found their feet)
    g.on('goals', () => g.p.goalsDone.length && this.side.close('welcome'));
    // (what a resident answers is said on their card while it is open, never over it)
    g.on('toast', (t: string, c: string, from?: string, of?: string) => {
      if (from && (this.resident?.hears(t, from, of) || this.wayside?.hears(t, from, of))) return;
      // (a beast's news opens its article when pressed)
      const page = articleNamed(t);
      if (page) this.pageNews.tell({ text: oneLine(t), color: c, page }, this.fighting());
      else if (canWait(t)) this.pageNews.tell({ text: t, color: c }, this.fighting());
      else this.toast(t, c);
    });
    g.on('inv', () => ((this.dirty.inv = true), (this.dirty.station = true), (this.dirty.goals = true)));
    g.on('equip', () => (this.dirty.char = true));
    g.on('gold', () => (this.dirty.station = true));
    g.on('xp', (s: string, amount: number) => {
      this.dirty.skills = true;
      this.lastSkill = s;
      if (amount > 0) this.xpGain = true;
    });
    g.on('levelup', () => ((this.dirty.char = true), (this.dirty.skills = true)));
    g.on('goals', () => ((this.dirty.goals = true), this.stationKind === 'market' && (this.dirty.station = true), this.introQ.hold(this.introClock)));
    g.on('station', (st: Station | null) => this.openStation(st));
    g.on('resident', (seat: SeatId) => void this.meet(seat));
    // (the connection to the realm went or came back: nobody answers what the card asked)
    g.on('link', () => this.resident?.close());
    g.on('contracts', () => (this.dirty.station = true));
    g.on('field', () => (this.dirty.station = true));
    // Scorchwell's board moves when anyone trades at the counter (haulers too): the open panel follows
    g.on('factor', () => (this.dirty.station = true));
    g.on('homestead', () => (this.dirty.station = true));
    g.on('works', () => (this.dirty.station = true));
    g.on('snares', () => (this.dirty.skills = true));
    g.on('lore', () => (this.dirty.skills = this.dirty.char = true));
    g.on('delveChoice', (depths: number[]) => this.delveChoice(depths));
    g.on('campBarter', (site: number) => {
      if (!document.querySelector('.campbarter')) this.modal('', (m, close) => bindCampBarter(m, g, site, close), undefined, 'barter');
    });
    for (const m of g.chat) this.appendChat(m);
    engageChat(this.chatIdle); // history lines from before this visit are not unread
    // first-visit intros: an older save's familiar stations are settled at once; nothing shows in the first moments
    if (g.remoteOp) loadIntros(g.s, newsStore());
    settleKnownIntros(g);
    settleHints(g);
    if (this.bookNews.known) knowBook(g.s);
    this.introQ.hold(0, 5);
    watchSlides(this.root);
    watchMore(this.root);
  }

  layout() {
    return `
    <div id="pframe" class="frame">
      <div class="row"><span class="name title" id="pf-name"></span><span class="spacer"></span><span id="pf-lvl" class="dim"></span></div>
      <div class="bar hp" style="margin-top:5px"><i id="pf-hpc" class="chip"></i><i id="pf-hp"></i><span id="pf-hpt"></span><b class="pf-low">Low</b></div>
      <div class="bar xp" data-tip="hud:xp"><i id="pf-xp"></i></div>
      <div class="row" style="margin-top:5px"><span class="gold pf-purse">${signIcon('💰')} <span id="pf-gold"></span><i class="k-g" id="pf-unit">g</i></span><span class="spacer"></span><span class="dim fs-xs pf-skill" data-tip="hud:xp"><span id="pf-xpi"></span> <span id="pf-xpt"></span></span></div>
    </div>
    <div id="rift" class="frame" ${bannerAttrs('rift')} style="display:none"></div>
    <div id="wboss" class="frame" ${bannerAttrs('wboss')} style="display:none"></div>
    <div id="cvhud" class="frame" ${bannerAttrs('cvhud')} style="display:none"></div>
    <div id="menubar" role="group" aria-label="Menu">
      <button data-open="inv" title="Bags (B)" aria-label="Bags">${signIcon('🎒')}<span class="k">B</span></button>
      <button data-open="char" title="Character (C)" aria-label="Character">${signIcon('🛡')}<span class="k">C</span></button>
      <button data-open="skills" title="Skills (K)" aria-label="Skills">${signIcon('📜')}<span class="k">K</span></button>
      <button data-open="realm" title="Realm (R)" aria-label="Realm">${signIcon('🌍')}<span class="k">R</span></button>
      <button data-open="marchbook" title="Marchbook (L)" aria-label="Marchbook">${signIcon('📔')}<span class="k">L</span></button>
      <button data-open="quests" title="Questbook (J)" aria-label="Questbook" style="display:none">${signIcon('📖')}<span class="k">J</span></button>
      <button id="btn-settings" title="Settings" aria-label="Settings">${signIcon('⚙')}</button>
      <button id="btn-help" title="Help (H)" aria-label="Help">${signIcon('❔')}<span class="k">H</span></button>
      <button id="btn-report" title="Report a bug or give feedback" aria-label="Report a bug or give feedback">${signIcon('🐞')}</button>
    </div>
    <div id="hudright">
      <div id="mapbox" class="frame"><canvas id="minimap" width="184" height="184" title="Open map (M)" role="button" aria-label="Open map"></canvas><canvas id="daysky" width="44" height="44"></canvas><div class="zone title" id="zone"></div><div class="dim fs-xs" id="online" style="text-align:center"></div><div id="season" class="fs-xs" style="text-align:center;cursor:help"></div></div>
      <div id="goals" class="frame"></div>
    </div>
    <div id="actionbar"></div>${KILN_OPEN ? '<div id="aimbar"></div>' : ''}
    <div id="hotbar" class="frame"></div>
    <div id="chat" class="frame" data-menu="chat">
      <div class="tabs"><button data-cf="all" class="on">All</button><button data-cf="trade">Trade</button><button data-cf="loot">Loot</button></div>
      <div class="log" id="chatlog"></div>
      <input id="chatin" maxlength="160" placeholder="Press Enter to chat" />
    </div>
    <div id="inv" class="panel frame" data-menu="bags"></div>
    <div id="char" class="panel frame" data-menu="character"></div>
    <div id="skills" class="panel frame" data-menu="skills"></div>
    <div id="realm" class="panel frame" data-menu="realm"></div>
    <div id="quests" class="panel frame" data-menu="quests" role="dialog" aria-label="Questbook"></div>
    <div id="station" class="panel frame" data-menu="station"></div>
    <div id="notes" role="status" aria-live="polite" aria-relevant="additions"></div>
    <div id="toasts" role="status" aria-live="polite" aria-relevant="additions"></div>
    <div id="tip" class="frame" data-menu="tip"></div>
    <div id="ctx" class="frame" data-menu="context"></div>
    <div id="bigmap" role="dialog" aria-label="World map">${bigMapHtml()}</div>
    `;
  }

  bind() {
    this.root.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((b) => (b.onclick = () => this.toggle(b.dataset.open!)));
    this.root.querySelectorAll<HTMLButtonElement>('[data-cf]').forEach(
      (b) =>
        (b.onclick = () => {
          this.chatFilter = b.dataset.cf as any;
          this.root.querySelectorAll('[data-cf]').forEach((x) => x.classList.toggle('on', x === b));
          this.rebuildChat();
        }),
    );
    $('#ctx').onkeydown = (e) => { this.ctxKey(e); };
    const input = $<HTMLInputElement>('#chatin');
    input.onfocus = () => (this.chatIdle.hover || this.chatDown(), this.learnt('chat'), (this.chatFocused = true), (this.chatIdle.focus = true), engageChat(this.chatIdle), this.syncChatIdle());
    input.onblur = () => ((this.chatFocused = false), (this.chatIdle.focus = false));
    const chat = $('#chat');
    chat.addEventListener('pointerenter', () => (this.chatFocused || this.chatDown(), (this.chatIdle.hover = true), engageChat(this.chatIdle), this.syncChatIdle()));
    chat.addEventListener('pointerleave', () => (this.chatIdle.hover = false));
    chat.addEventListener('pointerdown', () => (engageChat(this.chatIdle), this.syncChatIdle()));
    input.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const t = input.value.trim();
        // L2: on the server's realm the line goes to its players, who read it from there
        if (this.g.realmTalk) {
          const did = t ? this.g.realmTalk.typed(t) : null;
          if (did === 'unsent') return; // (it stays in the box)
          if (did === 'redraw') this.rebuildChat();
          input.value = '';
          return input.blur();
        }
        const w = /^\/w(?:hisper)?\s+(\S+)\s+(.+)$/i.exec(t);
        const wa = w && this.g.s.agents.find((a) => a.name.toLowerCase() === w[1].toLowerCase());
        if (w && wa) this.g.sim.whisper(wa, w[2]);
        else if (w) this.g.system(`Nobody called ${w[1]} is in the realm.`);
        else if (t) {
          this.g.say(this.g.p.name, t, 'me');
          this.g.sim.onPlayerChat(t);
        }
        input.value = '';
        input.blur();
      } else if (e.key === 'Escape') input.blur();
    };
    $('#chatlog').addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-place]');
      const at = el ? placeSpot(this.g, el.dataset.place!) : null;
      if (at) this.r.pingMap(at.x, at.y);
    });
    // (a press on a slot of the hotbar is the key learnt)
    $('#hotbar').addEventListener('click', (e) => {
      const slot = (e.target as HTMLElement).closest<HTMLElement>('.slot-ab');
      if (slot) this.learnt(slot.dataset.eat ? 'eat' : slot.dataset.pot ? 'drink' : 'strike');
    });
    $('#minimap').onclick = () => this.toggleMap();
    $('#bigmap').onclick = () => this.toggleMap();
    $('#btn-settings').onclick = () => this.settings();
    $('#btn-help').onclick = () => this.help();
    $('#btn-report').onclick = () => reportModal((h, b) => this.modal(h, b, undefined, 'report'), this.g, __APP_VERSION__);
    document.addEventListener('click', () => this.hideCtx());
    // tooltips (delegated)
    this.root.addEventListener('mousemove', (e) => {
      const el = (e.target as HTMLElement).closest('[data-tip]') as HTMLElement | null;
      // holding Shift pins the open tooltip (full comparison): leaving the item keeps it, another item replaces it
      if (!el) return this.tipShift && this.tipShown ? undefined : this.hideTip();
      this.showTip(el.dataset.tip!, e.clientX, e.clientY);
    });
    this.root.addEventListener('mouseleave', () => !this.tipShift && this.hideTip());
    // the keyboard's way to the same tooltips: what has the focus in a window shows its own
    this.root.addEventListener('focusin', (e) => {
      const at = e.target as HTMLElement;
      const el = at.matches(':focus-visible') ? at.closest<HTMLElement>('.panel:not(#skills) [data-tip]') : null;
      if (!el) return;
      const r = at.getBoundingClientRect();
      this.showTip(el.dataset.tip!, r.right, r.bottom);
    });
    this.root.addEventListener('focusout', () => !this.tipShift && this.hideTip());
    // a good with no menu of its own (the vault, the market, a recipe): right-click or a long press offers its article
    for (const id of ['station', 'skills', 'char', 'inv', 'realm']) $(`#${id}`).oncontextmenu = (e) => this.readMenu(e);
    // a scrolled panel keeps its header on top, with a backdrop once the content slides under it
    this.root.addEventListener(
      'scroll',
      (e) => {
        const el = e.target as HTMLElement;
        if (el.classList?.contains('panel')) el.classList.toggle('scrolled', el.scrollTop > 0);
      },
      true,
    );
    const shift = (e: KeyboardEvent) => {
      if (e.key !== 'Shift' || this.tipShift === (e.type === 'keydown')) return;
      this.tipShift = e.type === 'keydown';
      if (this.tipShown) this.showTip(this.tipShown.id, this.tipShown.x, this.tipShown.y); // redraw expanded / compact
    };
    window.addEventListener('keydown', shift);
    window.addEventListener('keyup', shift);
    window.addEventListener('blur', () => (this.tipShift = false));
  }

  // ------------------------------------------------------------------ helpers
  /** The bags came with a station's window: they go with it. (Opened, or closed and opened, by the player: they stay.) */
  bagsCame = false;

  /** One sheet at a time in the middle of the page (a second would lie on the first one's title): the others close. */
  private soleSheet(id: string) {
    for (const other of ['char', 'skills', 'realm']) if (other !== id) $('#' + other).classList.remove('open');
    if (id !== 'quests') this.book.toggle(false);
  }

  toggle(id: string, force?: boolean) {
    if (force === undefined && (id === 'inv' || id === 'skills')) this.learnt(id === 'inv' ? 'bags' : 'skills'); // (by their own hand)
    if (id === 'inv') this.bagsCame = false;
    if (id === 'quests') {
      this.book.toggle(force);
      if (force === undefined && this.book.isOpen) this.enter($('#quests'));
      return void this.hideTip();
    }
    if (id === 'marchbook') return (force ?? !this.marchbook.isOpen) ? this.readAbout() : this.marchbook.close();
    const el = $('#' + id);
    // (the bags wait unseen while a person's card and a wide sheet fill the width: asked for by hand, they come and the card goes)
    const waits = id === 'inv' && force === undefined && this.profile.isOpen && getComputedStyle(el).visibility === 'hidden';
    if (waits) this.profile.close();
    const open = force ?? (waits || !el.classList.contains('open'));
    if (open && (id === 'char' || id === 'skills' || id === 'realm')) this.soleSheet(id);
    el.classList.toggle('open', open);
    if (open) requestAnimationFrame(() => el.classList.toggle('scrolled', el.scrollTop > 0)); // (read once the page is laid out, not to have it laid out)
    if (open && force === undefined) this.enter(el);
    (this.dirty as any)[id] = true;
    this.hideTip();
    this.hideCtx(); // a stale right-click menu would keep tooltips suppressed
  }

  /** Beside a resident: their card, its module loaded the first time. */
  async meet(seat: SeatId) {
    const { ResidentCard } = await import('./townsfolk');
    this.reads?.close();
    this.wayside?.close();
    (this.resident ??= new ResidentCard(this, this.g)).open(seat);
    // (who has met one needs no word about them)
    markIntro(this.g.s, 'card', FOLK_INTRO.id);
    this.introQ.drop(FOLK_INTRO.id);
    if (this.introShown === FOLK_INTRO.id) (this.introQ.dismiss(), this.introTick(0));
  }

  /** Closes the bags where they would lie under a card (`el`, just opened), as on a low window. */
  clearOf(el: HTMLElement) {
    const bags = $('#inv');
    if (!bags.classList.contains('open')) return;
    const [a, b] = [el.getBoundingClientRect(), bags.getBoundingClientRect()];
    if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) this.toggle('inv', false);
  }

  /** A card in the column on the left, under the player's frame, the party's and the company's: clear of the map and of the one spoken to. */
  underFrame(el: HTMLElement) {
    let top = 0;
    for (const id of ['pframe', 'partyframe', 'bandframe']) {
      const a = document.getElementById(id);
      if (a?.offsetHeight) top = Math.max(top, a.offsetTop + a.offsetHeight + 8);
      }
    el.style.top = top ? `${top}px` : '';
    el.style.maxHeight = top ? `calc(100 * var(--vh) - ${top + 20}px)` : '';
  }

  /** A station's window from afar: at once within reach of its door, else after walking there. `tab`: the board's. */
  goToStation(st: Station, tab: BoardTab = 'notices') {
    const g = this.g;
    // (as near as its recipes ask, `nearStation`: from further off, the player walks up to it first)
    const near = Math.hypot(g.p.x - st.x - 0.5, g.p.y - st.y - 0.5) <= 3.2;
    if (!near) g.clickWorld(st.x + 0.5, st.y + 0.5);
    // (set after: setting off closes the window and drops what was asked before)
    this.boardAsked = tab;
    if (near) this.openStation(st);
  }

  /** A resident's "Show it" / "Make it": the station's window with that listing or recipe marked. */
  showInStation(what: 'listing' | 'recipe', id: string | number) {
    let kind: Station['id'];
    let sel: string;
    if (what === 'listing') {
      const l = this.g.s.market.listings.find((x) => x.id === Number(id));
      if (!l) return this.toast(REFUSAL.gone, 'var(--bad)');
      [kind, sel] = ['market', `[data-buyl="${l.id}"]`];
      this.mk.tab = 'gear';
      this.mk.slot = BASE[l.item.base].slot;
    } else {
      const r = RECIPE[String(id)];
      if (!r) return;
      [kind, sel] = [r.station, `[data-recipe="${r.id}"]`];
    }
    // (the town's own, not an outpost's: the nearest of its kind to the player, who stands in town)
    const far = (st: Station) => Math.hypot(st.x - this.g.p.x, st.y - this.g.p.y);
    const st = this.g.world.stations.filter((s) => s.id === kind).sort((a, b) => far(a) - far(b))[0];
    if (!st) return;
    this.asked = null;
    this.goToStation(st);
    // (set after: setting off closes whatever window is open)
    this.asked = { kind, sel };
    // (standing by it, its window is open already, on the choice left there last time: drawn anew, the row is in it)
    if (this.stationKind === kind) this.renderStation();
    this.markAsked();
  }

  markAsked() {
    const a = this.asked;
    if (!a || this.stationKind !== a.kind) return;
    const row = $('#station').querySelector(a.sel)?.closest<HTMLElement>('.recipe, tr');
    if (!row) return;
    row.classList.add(row.tagName === 'TR' ? 'me' : 'nd-reserved');
    if (!a.seen) row.scrollIntoView({ block: 'nearest' });
    a.seen = true;
  }

  closeAll(): boolean {
    // (a menu lies over its window: Escape puts the menu away first)
    if ($('#ctx').style.display === 'block') return (this.hideCtx(), true);
    let any = false;
    if (this.reads?.isOpen) {
      any = true;
      this.reads.close();
    }
    if (this.resident?.isOpen) {
      any = true;
      this.resident.leave();
    }
    if (this.wayside?.isOpen) {
      any = true;
      this.wayside.leave();
    }
    if (this.profile.isOpen) {
      any = true;
      this.profile.close();
    }
    if (this.book.isOpen) {
      any = true;
      this.book.toggle(false);
    }
    if (this.marchbook?.isOpen) {
      any = true;
      this.marchbook.close();
    }
    for (const id of ['inv', 'char', 'skills', 'realm', 'station']) {
      const el = $('#' + id);
      if (el.classList.contains('open')) {
        any = true;
        id === 'station' ? this.clearStation() : el.classList.remove('open');
      }
    }
    if ($('#bigmap').classList.contains('open')) {
      any = true;
      $('#bigmap').classList.remove('open');
    }
    if (this.realmMap?.close()) any = true;
    if (this.bandEnd?.close()) any = true;
    if (this.dismissModal()) any = true;
    this.stationKind = null;
    this.hideTip();
    this.hideCtx();
    return any;
  }

  /**
   * A chunked realm's world map (realmmap.ts, R1.8), set by main.ts when the realm loads: M and the minimap
   * open it instead of the solo map (which stays as it is everywhere else).
   */
  realmMap: { toggle(): void; close(): boolean; tick(): void } | null = null;

  /** The card that sums an outing up (bandui.ts sets it, on a page of the realm). `close`: true if it was open. */
  bandEnd: { close(): boolean } | null = null;

  toggleMap() {
    this.learnt('map');
    this.marchbook?.close(); // (the map would open under it)
    if (this.realmMap) return this.realmMap.toggle();
    const el = $('#bigmap');
    el.classList.toggle('open');
    this.drawBigMap();
  }
  private drawBigMap() {
    const el = $('#bigmap');
    if (el.classList.contains('open')) layBigMap(el, soloMap(this.g.world), (c, land) => this.r.drawMinimap(c, true, land));
  }

  /** The lane, while a quest's news is up in it. */
  private newsUp: HTMLElement | null = null;
  /** The toasts' box, once one has been shown. */
  private toastsUp: HTMLElement | null = null;

  /** A quest's news: beside the play and not over it, while nothing else stands there (lane.ts); else a toast. */
  note(text: string, color?: string, ms?: number) {
    const side = (this.newsUp = $('#notes'));
    this.toast(text, color, ms, undefined, side);
    clearLane(side, (this.toastsUp = $('#toasts')));
  }

  toast(text: string, color = 'var(--gilt)', ms = 3000, press?: () => void, box: HTMLElement = $('#toasts'), kind = '') {
    const d = document.createElement('div');
    d.className = kind ? 'toast ' + kind : 'toast';
    d.style.color = color;
    d.style.animationDuration = ms + 'ms';
    // (a sum of gold keeps its small g: the block face has capitals only)
    d.innerHTML = lineSigns(escapeHtml(text).replace(/(\d[\d.,]*[KMB]?)g\b/g, '$1<i class="k-g">g</i>'));
    // (the toasts let the pointer through to the world; one that leads somewhere takes it)
    if (press) {
      d.style.pointerEvents = 'auto';
      d.style.cursor = 'pointer';
      d.onclick = () => (d.remove(), press());
    }
    box.appendChild(d);
    fitToasts(box);
    if (box !== this.newsUp) this.toastsUp = box;
    setTimeout(() => d.remove(), ms);
  }

  // ------------------------------------------------------------------ tooltips
  hudTips = new Map<string, () => string>();
  tipCache = new Map<string, () => string>();
  tipId = 0;
  /** Shift held: tooltips show the full comparison and stay pinned. */
  tipShift = false;
  tipShown: { id: string; x: number; y: number } | null = null;
  regTip(fn: () => string): string {
    const id = 't' + this.tipId++;
    this.tipCache.set(id, fn);
    if (this.tipCache.size > 3000) {
      const first = this.tipCache.keys().next().value!;
      this.tipCache.delete(first);
    }
    return id;
  }
  showTip(id: string, x: number, y: number) {
    const fn = id.startsWith('pl:') ? () => this.placeTip(id.slice(3)) : this.hudTips.get(id) ?? this.tipCache.get(id);
    if (!fn) return;
    // one floating menu at a time: no tooltip under/over an open right-click menu
    if ($('#ctx').style.display === 'block') return this.hideTip();
    const tip = $('#tip');
    this.tipShown = { id, x, y };
    tip.innerHTML = signs(fn());
    tip.style.display = 'block';
    // (positions inside #ui are in its own, zoomed units: window pixels divided by the interface size)
    const z = uiScale();
    dress(tip, tipSheet);
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const at = placeTip(x / z, y / z, w, h, window.innerWidth / z, window.innerHeight / z);
    // (a slip about something in a window stands beside that window, not on the rows being compared)
    const boxes = [...this.root.querySelectorAll<HTMLElement>(':scope > .panel.open')].map((p) => { const b = p.getBoundingClientRect(); return { left: b.left / z, right: b.right / z, top: b.top / z, bottom: b.bottom / z }; });
    const own = boxes.filter((b) => x / z >= b.left && x / z <= b.right && y / z >= b.top && y / z <= b.bottom).pop();
    if (own) Object.assign(at, placeBeside(y / z, w, h, window.innerWidth / z, window.innerHeight / z, own, boxes.filter((b) => b !== own), heroBox(window.innerWidth / z, window.innerHeight / z)));
    tip.style.left = at.left + 'px';
    tip.style.top = at.top + 'px';
  }
  /** A place named in chat: its zone, and the way from you once it is on your map. */
  placeTip(key: string): string {
    const h = placeHint(this.g, key);
    if (!h) return '';
    return `<div class="nm gold">📍 ${escapeHtml(h.name)}</div>${h.lines.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}${h.ping ? `<div class="dim fs-xs" style="margin-top:3px">Click: show it on the minimap</div>` : ''}`;
  }
  hideTip() {
    this.tipShown = null;
    $('#tip').style.display = 'none';
  }

  // ------------------------------------------------------------------ the panels (ui/panels/*.ts: one file each)
  itemTip(it: Item, extra = ''): string {
    return itemTip(this, it, extra);
  }
  matTip(id: string, extra = ''): string {
    return matTip(this, id, extra);
  }
  renderInv() {
    renderInv(this);
  }
  confirmDestroy(i: number) {
    confirmDestroy(this, i);
  }
  listDialog(i: number) {
    listDialog(this, i);
  }
  renderChar() {
    renderChar(this);
  }
  markBeast(kind: string) {
    markBeast(this, kind);
  }
  renderSkills() {
    renderSkills(this);
  }
  renderRealm() {
    renderRealm(this);
  }
  renderCrafting(st: StationId) {
    renderCrafting(this, st);
  }
  renderVendor() {
    renderVendor(this);
  }
  renderVault() {
    renderVault(this);
  }
  renderContracts() {
    renderContracts(this);
  }
  renderMarket() {
    renderMarket(this);
  }
  pickGood(mat: string) {
    pickGood(this, mat);
  }

  // ------------------------------------------------------------------ context menu
  /** What had the focus when a menu was opened with the keyboard: it gets it back. */
  private ctxFrom: HTMLElement | null = null;
  ctxMenu(x: number, y: number, items: [string, () => void][]) {
    const el = $('#ctx');
    this.hideCtx();
    const had = document.activeElement;
    this.ctxFrom = had instanceof HTMLElement && had !== document.body && had.matches(':focus-visible') ? had : null;
    // (pressed with Enter, a cell has no place of its own to give: the menu comes at its middle)
    if (this.ctxFrom && !x && !y) {
      const at = this.ctxFrom.getBoundingClientRect();
      [x, y] = [at.left + at.width / 2, at.top + at.height / 2];
    }
    const since = performance.now();
    el.innerHTML = '';
    for (const [label, fn] of items) {
      const d = document.createElement('div');
      d.innerHTML = signs(escapeHtml(label));
      d.setAttribute('role', 'menuitem');
      d.tabIndex = -1;
      d.onclick = (e) => {
        e.stopPropagation();
        if (performance.now() - since < MENU_CALM) return; // (the second of a double-click, never meant for a line of it)
        this.hideCtx();
        fn();
      };
      el.appendChild(d);
    }
    this.hideTip();
    // (its ink is the window's it was called from)
    const from = document.elementFromPoint(x, y)?.closest('.panel');
    if (from) el.style.setProperty('--print', getComputedStyle(from).getPropertyValue('--print'));
    else el.style.removeProperty('--print');
    el.style.display = 'block';
    const z = uiScale();
    const at = placeMenu(x / z, y / z, el.offsetWidth, el.offsetHeight, window.innerWidth / z, window.innerHeight / z);
    el.style.left = at.left + 'px';
    el.style.top = at.top + 'px';
    if (this.ctxFrom) (el.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true });
  }
  hideCtx() {
    const el = $('#ctx');
    const back = this.ctxFrom && el.contains(document.activeElement) ? this.ctxFrom : null;
    this.ctxFrom = null;
    el.style.display = 'none';
    if (back?.isConnected) back.focus({ preventScroll: true });
  }
  /** The keyboard in the menu: the arrows go about its lines, Enter or Space takes one, Escape or Tab puts it away. */
  private ctxKey(e: KeyboardEvent) {
    const lines = [...$('#ctx').children] as HTMLElement[];
    const i = lines.indexOf(e.target as HTMLElement);
    if (i < 0) return;
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Tab') this.hideCtx();
    else if (e.key === 'Enter' || e.key === ' ') e.repeat || lines[i].click();
    else {
      const to = gridStep(e.key, i, lines.length, 1);
      if (to === undefined) return;
      lines[to].focus();
    }
    e.preventDefault();
  }
  /** A window opened by hand has the focus, so that Tab goes to its first control and not to the page's. */
  private enter(el: HTMLElement) {
    if (document.activeElement?.closest('input, textarea, select, .modal-back')) return;
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------------ the Marchbook (docs/design/wiki.md §3.4)
  mountBook() {
    const g = this.g;
    const news = (this.bookNews = new BookNews(newsSource(g), newsStore(), {
      toast: (text, id) => this.pageNews.tell({ text: oneLine(text), color: LORE_COLOR, page: id }, this.fighting()),
      sound: () => void g.emit('sfx', 'levelup'),
    }));
    this.marchbook = new BookDoor(
      g,
      news,
      {
        mark: (kind) => this.markBeast(kind),
        act: ({ act, arg }) => (act === 'way' ? this.showWay(arg) : (this.marchbook.close(), this.showInStation('recipe', arg))),
        tip: (id) => this.matTip(id),
        ferry: () => (this.hideTip(), this.ferry.open(this, g)),
        night: () => this.isNight(),
      },
      this.root,
      () => this.toast('The Marchbook did not load. Try again in a moment.', 'var(--bad)'),
    );
    for (const ev of ['spoils', 'got', 'lore', 'beasts', 'xp', 'inv', 'equip', 'levelup', 'goals', 'quests']) g.on(ev, () => ((this.bookDirty = true), this.marchbook.touch()));
    this.marchbook.preload();
  }

  /** The book, at a page (and a line of it); at its first page when none is given or it is not open yet. */
  readAbout(id = '', missing = false, row?: string) {
    this.hideTip();
    this.hideCtx();
    this.marchbook.go({ id, row }, missing);
    this.learntBook();
  }
  /** The book, at the page of a thing; at its first page, which says so, when it has none. */
  lookUp(what: What) {
    this.hideTip();
    this.hideCtx();
    this.marchbook.seek(what);
    this.learntBook();
  }
  private learntBook() {
    this.learnt('book');
    knowBook(this.g.s);
  }

  /**
   * L: the page of what is under the mouse, in a window or in the world (`world`); for one that has none yet the first page, which says so.
   * With nothing there, the first page. The book is shut if it is up and there is nothing to turn to.
   */
  readKey(world: () => What | null) {
    const hovered = document.querySelectorAll(':hover');
    const el = hovered[hovered.length - 1];
    const what = el && this.root.contains(el) ? thingAtElement(el, (tip) => this.goodOfTip(tip)) : world();
    if (this.marchbook.isOpen && (!what || !this.marchbook.find(what, true))) this.marchbook.close();
    else if (what) this.lookUp(what);
    else this.readAbout();
  }

  /** What a tooltip is about: a good, a piece of gear, or neither. */
  goodOfTip(id: string): TipThing | undefined {
    this.tipThing = undefined;
    this.tipCache.get(id)?.();
    return this.tipThing;
  }

  /** The line of a menu that looks a thing up; none for what has no page. */
  lookLine(what: What | null): [string, () => void][] {
    return what && this.marchbook.find(what) ? [[LOOK_IT_UP, () => this.lookUp(what)]] : [];
  }

  /** "Look it up" for what a window shows under the pointer. */
  readMenu(e: MouseEvent) {
    if (e.defaultPrevented) return;
    // (a long press sends this from the window itself: what is under the finger is found by its point)
    const win = e.currentTarget as HTMLElement;
    const el = document.elementsFromPoint(e.clientX, e.clientY).find((x) => win.contains(x));
    const line = this.lookLine(el ? thingAtElement(el, (tip) => this.goodOfTip(tip)) : null);
    if (!line.length) return;
    e.preventDefault();
    this.ctxMenu(e.clientX, e.clientY, line);
  }

  /** "Show me the way" of a page: the gold arrow, to the nearest of its kind in sight. Asked again, it is put away. */
  showWay(arg: string) {
    const look = lookOf(arg);
    if (!look) return;
    this.marchbook.close();
    if (pageGoals.look?.key === look.key) {
      pageGoals.look = null;
      return this.toast(`${look.name}: the arrow is put away.`);
    }
    const near = lookTarget(this.g, look);
    // (the small world is all there is of it; of the realm the page has only what lies around)
    if (!near && !this.g.chunked) return this.toast(`${look.name}: none is to be found just now.`);
    this.fingerpost.stop();
    pageGoals.look = look;
    this.toast(near ? `${look.name}: follow the gold arrow.` : `${look.name}: none in sight from here. The arrow will show the first one you come near.`, undefined, near ? undefined : 5000);
  }

  // ------------------------------------------------------------------ chat
  chatLine(m: ChatMsg): string {
    const mins = Math.floor((this.g.now % 86400) / 60);
    const ts = `<span class="t">${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}</span>`;
    if (m.plr) return playerLineHtml(m, this.g.p.name, ts);
    const txt = placesHtml(m.text).replace(/\[([^\]]+)\]/g, `<b style="color:${m.color ?? 'var(--shine)'}">[$1]</b>`);
    if (m.kind === 'system' || m.kind === 'event' || m.kind === 'loot') return `<div class="sys" style="${m.color ? `color:${m.color};font-style:normal` : ''}">${ts}${txt}</div>`;
    if (m.kind === 'whisper') return `<div class="wh">${ts}${m.out ? `To <span class="n" data-name="${escapeHtml(m.from)}">[${escapeHtml(m.from)}]</span>` : `<span class="n" data-name="${escapeHtml(m.from)}">[${escapeHtml(m.from)}]</span> whispers`}: ${txt}</div>`;
    if (m.kind === 'me') return `<div>${ts}<span class="me">[${escapeHtml(m.from)}]</span>: ${txt}</div>`;
    if (m.kind === 'guild') return `<div class="guild" style="color:${m.color ?? 'var(--good)'}">${ts}[Guild] <span class="n" data-name="${escapeHtml(m.from)}">[${escapeHtml(m.from)}]</span>: ${txt}</div>`;
    if (m.kind === 'party') return `<div class="party" style="color:${m.color ?? 'var(--teal)'}">${ts}[Party] ${guildTagHtml(this.g, m.from)}<span class="n" data-name="${escapeHtml(m.from)}">[${escapeHtml(m.from)}]</span>: ${txt}</div>`;
    return `<div class="${m.kind === 'trade' ? 'trade' : ''}">${ts}${guildTagHtml(this.g, m.from)}<span class="n" data-name="${escapeHtml(m.from)}">[${escapeHtml(m.from)}]</span>: ${txt}</div>`;
  }
  passes(m: ChatMsg) {
    if (this.g.realmTalk?.mutes(m)) return false;
    if (this.chatFilter === 'all' || m.kind === 'whisper' || m.plr) return true;
    if (this.chatFilter === 'trade') return m.kind === 'trade';
    return m.kind === 'loot' || m.kind === 'event';
  }
  appendChat(m: ChatMsg) {
    if (this.g.realmTalk?.mutes(m)) return;
    // (a player's line wakes the box, as one's own does)
    const w = chatLineWeight(m.plr && m.kind === 'world' ? 'me' : m.kind, m.from === this.g.p.name, m.out);
    if (w === 'important' || this.passes(m)) noteChatLine(this.chatIdle, w);
    if (!this.passes(m)) return;
    const log = $('#chatlog');
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 30;
    log.insertAdjacentHTML('beforeend', lineSigns(this.chatLine(m)));
    log.lastElementChild?.classList.add('ln');
    while (log.children.length > 150) log.firstChild!.remove();
    if (atBottom) log.scrollTop = log.scrollHeight;
  }
  /** After dark, and below ground: the chalk of every sheet goes a shade down (kit.css). */
  isNight(): boolean {
    return !!this.g.delve || timeOfDay(this.r.dayOverride ?? dayPhase(this.g.wallClock())).part === 'Night';
  }
  /** The talk opens on its last line. */
  chatDown() {
    const log = $('#chatlog');
    log.scrollTop = log.scrollHeight;
  }
  /** Show the chat box's idle (light) state; touches the DOM on change. */
  syncChatIdle() {
    const chat = $('#chat');
    const idle = chatIsIdle(this.chatIdle);
    if (chat.classList.contains('idle') !== idle) {
      chat.classList.toggle('idle', idle);
      this.chatDown();
    }
  }
  rebuildChat() {
    const log = $('#chatlog');
    log.innerHTML = this.g.chat.filter((m) => this.passes(m)).map((m) => lineSigns(this.chatLine(m))).join('');
    for (const line of log.children) line.classList.add('ln');
    log.scrollTop = log.scrollHeight;
  }

  // ------------------------------------------------------------------ per-frame
  update(dt: number) {
    this.hudTimer -= dt;
    this.profile.update(dt);
    this.resident?.update(dt);
    this.wayside?.update(dt);
    this.reads?.update(dt);
    tickChatIdle(this.chatIdle, dt);
    this.panelTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1;
      this.xpRate.sample(this.g.p.xp, this.g.now);
      this.updateHud();
      this.syncChatIdle();
    }
    this.introTick(dt);
    if (this.panelTimer <= 0) {
      this.panelTimer = 0.25;
      if (this.newsUp) {
        clearLane(this.newsUp, $('#toasts')); // (a window opened over the news)
        if (!this.newsUp.children.length) this.newsUp = null;
      }
      if (this.toastsUp) fitToasts(this.toastsUp); // (nor over its title, those already up)
      // (news of the Marchbook looks every 2 s; what stands open there is written again when what it counts has moved)
      if (this.bookNews.tick(this.introClock).length) this.bookDirty = true;
      if (this.bookDirty) ((this.bookDirty = false), this.marchbook.render());
      // (a server's page runs no Game.update, which leads the road's arrow elsewhere)
      if (this.g.remoteOp) this.g.world.guide?.update(this.g.p.x, this.g.p.y, this.g.now);
      this.fingerpost.update();
      if (pageGoals.look && (this.g.delve || this.g.p.hp <= 0 || lookOver(this.g, pageGoals.look))) pageGoals.look = null;
      if (this.dirty.inv && $('#inv').classList.contains('open')) this.renderInv();
      if (this.dirty.char && $('#char').classList.contains('open')) this.renderChar();
      if (this.dirty.skills && $('#skills').classList.contains('open')) this.renderSkills();
      if (this.dirty.goals) this.renderGoals();
      // (a craft begins and ends when the realm says so, not when its button is pressed)
      if (this.stationKind && !this.kilnShown() && craftMoved(this.g, this.stationKind as StationId)) this.dirty.station = true;
      if (this.dirty.station && this.stationKind) (this.renderStation(), this.markAsked());
      this.book.update(0.25);
    }
    // growth timers tick on the Tilled Field panel (and the croft's smokehouse on its own); a slate follows the town
    if (this.stationKind === 'field' || this.stationKind === 'homestead' || (this.stationKind === 'contracts' && this.boardTab !== 'notices')) {
      this.fieldTimer -= dt;
      if (this.fieldTimer <= 0) ((this.fieldTimer = 1), (this.dirty.station = true));
    }
    // the Kiln's fire too: drawn here and now, so two of its seconds are never under one apart
    if (this.kilnShown()) {
      this.fieldTimer -= dt;
      if (this.fieldTimer <= 0) ((this.fieldTimer = 1), this.renderStation());
    }
  }

  realmTimer = 0;
  hudHp = 1;
  zoneHtml = '';
  hudXp = 0;
  hudXpKey = '';
  hudXpIcon = '';
  /** Set by an XP gain: the HUD's XP bar glints once on its next refresh. */
  xpGain = false;
  fieldTimer = 0;
  mapTimer = 0;
  /** Hover text of the HUD's XP bar: the skill being trained and exactly how far its next level is. */
  xpTip(): string {
    const id = this.hudSkillId as keyof typeof SKILL_BY_ID;
    const sk = SKILL_BY_ID[id];
    const lp = levelProgress(this.g.p.xp[id]);
    const fmt = (n: number) => Math.floor(n).toLocaleString('en-US');
    const next = `<div>${skillXpLine(lp, fmt)}</div>`;
    const rate = xpRateLine(this.xpRate.perHour(id, this.g.now), lp.need - lp.cur, fmt);
    return `<div class="nm gold">${skillIcon(sk.id)} ${sk.name} ${lp.level}</div>${next}${rate ? `<div class="dim">${rate}</div>` : ''}<div class="dim">${this.pinnedSkill ? 'Pinned from the skills panel (click its row again to unpin).' : 'Shows the last skill you trained.'} Total level ${totalLevel(this.g.p.xp)}.</div>`;
  }

  updateHud() {
    const g = this.g;
    const p = g.p;
    hudText('#pf-name', p.name);
    const name = $('#pf-name');
    if (name.title !== p.name) name.title = p.name;
    hudText('#pf-lvl', `Combat ${g.level('combat')}`);
    const hpPct = Math.max(0, p.hp / g.stats.maxHp);
    // (the bars are scaled, not widened: health comes back all the time, and a width on the move draws the page anew at each frame)
    $('#pf-hp').style.transform = `scaleX(${Math.min(1, hpPct)})`;
    // the chip trails behind a hit, then drains; heals and level-ups snap without sliding backwards
    const chip = $('#pf-hpc');
    chip.classList.toggle('snap', hpPct >= this.hudHp);
    chip.style.transform = `scaleX(${Math.min(1, hpPct)})`;
    if (hpPct < this.hudHp) this.hudHurt = g.now;
    this.hudHp = hpPct;
    $('#pframe').classList.toggle('low', hpPct < LOW_HEALTH);
    this.pageNews.tick(this.fighting(), g.now);
    hudText('#pf-hpt', `${Math.ceil(Math.max(0, p.hp))} / ${g.stats.maxHp}`);
    const hs = this.hudSkillId;
    const lp = levelProgress(p.xp[hs as keyof typeof p.xp]);
    const xpEl = $('#pf-xp');
    const xpKey = hs + ':' + lp.level;
    xpEl.classList.toggle('snap', xpKey !== this.hudXpKey || lp.pct < this.hudXp);
    xpEl.style.transform = `scaleX(${lp.pct})`;
    this.hudXp = lp.pct;
    this.hudXpKey = xpKey;
    if (this.xpGain) {
      this.xpGain = false;
      // restart the glint so a steady stream of gains keeps it alive
      const bar = xpEl.parentElement!;
      bar.classList.remove('gain');
      void bar.offsetWidth;
      bar.classList.add('gain');
    }
    const sk = SKILL_BY_ID[hs as keyof typeof SKILL_BY_ID];
    if (hs !== this.hudXpIcon) $('#pf-xpi').innerHTML = skillIcon((this.hudXpIcon = hs));
    hudText('#pf-xpt', `${sk.name} ${lp.level} · ${lp.need ? `${Math.floor(lp.pct * 100)}%` : 'max'}`);
    const [, sum, unit] = /^(.+?) ?(g|gold)$/.exec(fmtGold(Math.floor(p.gold)))!;
    hudText('#pf-gold', sum);
    hudText('#pf-unit', unit);
    const z = ZONES[g.world.zoneAt(p.x, p.y)];
    // (a chunked realm, R1.5: the hub or land and its district's band)
    const band = g.world.placeName ? g.world.bandAt(p.x, p.y) : null;
    const zone = g.delve ? g.zoneName() : band ? `${g.zoneName()} <span class="dim fs-xs">(${band[0]}-${band[1]})</span>` : `${z.name}${z.id ? ` <span class="dim fs-xs">(${z.minLevel}-${z.maxLevel})</span>` : ''}`;
    if (this.zoneHtml !== zone) {
      $('#zone').innerHTML = zone;
      this.zoneHtml = zone;
    }
    const on = g.sim.onlineCount();
    hudText('#online', on ? `${on + 1} adventurers online` : '1 adventurer online');
    document.documentElement.classList.toggle('night', this.isNight());
    updateSeasonHud(g, $('#season'));
    // menu badges: full bags
    setBadge($('#menubar [data-open="inv"]'), freeSlots(p.inv) ? null : '!');
    // the Questbook's entry shows once the book is open; "!" for its welcome page and new offers
    const qb = $('#menubar [data-open="quests"]');
    const qOpen = bookOpen(g);
    if ((qb.style.display === 'none') === qOpen) qb.style.display = qOpen ? '' : 'none';
    setBadge(qb, bookBadge(g));
    // (a gilt dot, not a badge: it asks for nothing)
    if (this.bookNews) {
      const book = $('#menubar [data-open="marchbook"]');
      if (book.hasAttribute('data-gilt') !== this.bookNews.unread()) book.toggleAttribute('data-gilt');
    }
    this.mapTimer -= 0.1;
    if (this.mapTimer <= 0 || this.r.pinging) {
      this.mapTimer = 0.25;
      this.r.drawMinimap($<HTMLCanvasElement>('#minimap'));
      updateDayHud($<HTMLCanvasElement>('#daysky'), g.delve ? null : this.r.dayOverride ?? dayPhase(g.wallClock()), moonLine(g.wallClock()));
      this.drawBigMap();
      this.realmMap?.tick();
    }
    // rift
    const R = g.s.rift;
    const rb = $('#rift');
    // (R2-live: no rifts on a realm's page)
    if (R.active && !g.sim.mirrored) {
      rb.style.display = 'block';
      const d = Math.hypot(p.x - R.x, p.y - R.y);
      const dir = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'][Math.round((Math.atan2(R.y - p.y, R.x - p.x) / (Math.PI * 2)) * 8 + 8) % 8];
      rb.innerHTML = `<div class="title" style="color:var(--rift)">Rift: ${escapeHtml(R.bossName)} <span class="dim">Lv ${R.level}</span></div>
        <div class="bar" style="margin:4px 0"><i style="width:${(R.bossHp / R.bossMaxHp) * 100}%"></i><span>${fmtNum(R.bossHp)} / ${fmtNum(R.bossMaxHp)}</span></div>
        <div class="dim fs-xs">${ZONES[R.zone].name} · ${Math.round(d)} tiles ${dir} · closes in ${fmtDuration(R.closesAt - g.now)}</div>`;
    } else rb.style.display = 'none';
    updateWorldBossHud(g, $('#wboss'), rb);
    updateCaravanHud(g, $('#cvhud'), [rb, $('#wboss')]);
    syncBannerHints(g, this.root, this.tipShown?.id, () => this.hideTip());
    // hotbar
    this.renderHotbar();
    // action text
    const a = g.action;
    let at = '';
    if (a?.type === 'gather') at = `${SKILL_BY_ID[a.node.def.skill].name}: ${a.node.def.name} (${a.node.charges} left)`;
    else if (a?.type === 'craft') at = `Crafting ${recipeMakes(a.recipe)}: ${a.left} left`;
    else if (a?.type === 'attack') at = unstirred(a.monster) ? 'Striking a heap of stones' : `Fighting ${a.monster.name} (Lv ${a.monster.level})`;
    hudText('#actionbar', at);
    if (KILN_OPEN) this.aimBar();
    this.realmTimer -= 0.1;
    if (this.realmTimer <= 0 && $('#realm').classList.contains('open')) {
      this.realmTimer = 2;
      this.renderRealm();
    }
  }

  aimHtml = '';
  /** What a gatherer is after: the chips are written again only when what they say changes. */
  aimBar() {
    const g = this.g;
    const html = aimChipsHtml(g);
    if (html === this.aimHtml) return;
    this.aimHtml = html;
    const el = $('#aimbar');
    el.innerHTML = html;
    const a = g.action;
    if (a?.type !== 'gather') return;
    const node = a.node.def.id;
    el.querySelectorAll<HTMLElement>('[data-aim]').forEach((b) => (b.onclick = () => void act(g, 'setAim', node, b.dataset.aim!)));
  }

  renderHotbar: () => void;

  // ------------------------------------------------------------------ goals
  /**
   * First-visit intros: every half second, the nearest new station within reach joins the queue (once the first
   * goals are behind the player, so the opening path speaks alone); the queue shows one card at a time in the goal
   * card's own slot, never while a toast is up or right after a goal changed. A key or gesture that would help now
   * (game/keyhints.ts) waits behind the place one stands by, and never shows under an open window.
   */
  introTick(dt: number) {
    this.introClock += dt;
    this.introScan -= dt;
    const busy = $('#toasts').children.length + $('#notes').children.length > 0;
    if (this.introScan <= 0) {
      this.introScan = 0.5;
      const done = this.g.p.goalsDone.length;
      const d = done >= 2 ? introNear(this.g) : null;
      // (the third goal sends one into the town: its people are told of on the way in)
      const place = d && (done >= 3 || d === FOLK_INTRO) ? d.id : null;
      const v = this.hintView();
      const hint = this.windowOpen() ? null : hintNow(this.g, v);
      if (hintInTheWay(this.g, this.introShown, v)) {
        const unread = this.introQ.withdraw(this.introClock);
        if (unread) unmarkCard(this.g.s, unread);
      }
      if (hint?.urgent) {
        this.introQ.near(hint.id, true);
        // (a tip that can wait makes room at once, and comes back later if it was only just up; a place's card is let finish)
        const up = this.introShown ? KEY_HINT[this.introShown] : undefined;
        const unread = up && !up.urgent && !busy ? this.introQ.giveWay(this.introClock) : null;
        if (unread) unmarkCard(this.g.s, unread);
      } else this.introQ.near(place ?? hint?.id ?? null);
      if (this.g.remoteOp) keepIntros(this.g.s, newsStore());
    }
    const id = this.introQ.tick(this.introClock, busy);
    if (id === this.introShown) return;
    this.introShown = id;
    if (id) markIntro(this.g.s, 'card', id);
    this.renderGoals();
  }

  hintHp = 0;
  hurtAt = -Infinity;
  zoom0 = 0;
  windowOpen() {
    return this.chatFocused || !!document.querySelector('.modal-back, #ui .panel.open, #bigmap.open, #realmmap.open');
  }
  /** What the player has been doing since the last look (what they did by themselves needs no hint). */
  hintView(): HintView {
    const g = this.g;
    if (g.p.hp < this.hintHp - 0.5) this.hurtAt = this.introClock;
    this.hintHp = g.p.hp;
    if (g.path.length || g.keys.x || g.keys.y) this.learnt('walk');
    if (this.r.zoom !== (this.zoom0 ||= this.r.zoom)) this.learnt('zoom');
    const near = (x: number, y: number) => Math.hypot(x - g.p.x, y - g.p.y) < 14;
    const marked = telegraphs(g).length > 0 || g.monsters.some((m) => !m.dead && near(m.x, m.y) && windingUp(g.now, m));
    return { open: this.introClock, sinceHurt: this.introClock - this.hurtAt, marked, page: this.benchSeen };
  }

  /** The player just did what the key hint `id` teaches: it is not told any more, and leaves at once if it is up. */
  learnt(id: string) {
    const key = `key:${id}`;
    if (this.introShown === key) (this.introQ.dismiss(), this.introTick(0));
    if (introSeen(this.g.s, 'card', key)) return;
    markIntro(this.g.s, 'card', key);
    this.introQ.drop(key);
  }

  /** The goal's card folded to its title (the bags beside a station, cut/hud.css): the pointer on it shows its words. */
  mountGoalTip() {
    const el = $('#goals');
    this.hudTips.set('hud:goal', () => goalWords([...el.querySelectorAll('.g-title, .g-say, .g-how, .q-step')].map((e) => [e.classList.contains('g-title'), e.textContent ?? ''])));
    el.addEventListener('pointerenter', () => {
      if (goalFolded(this.root.dataset.on, this.root.hasAttribute('data-roomy'), !el.matches('.intro, .quest'))) el.dataset.tip = 'hud:goal';
      else delete el.dataset.tip;
    });
  }
  goalsHtml = '';
  renderGoals() {
    this.dirty.goals = false;
    const g = this.g;
    const next = currentGoal(g.p.goalsDone);
    const el = $('#goals');
    const key = this.introShown ? KEY_HINT[this.introShown] : null;
    const intro = this.introShown ? INTRO[this.introShown] ?? key : null;
    const hq = hudQuest(g);
    el.classList.toggle('intro', !!intro);
    if (intro) {
      el.style.display = 'block';
      this.goalsHtml = '';
      // (what the player is on, and what to do for it, stays readable above the tip)
      const kept = next ? goalKept('🎯', next.title, goalTally(g, next), next.hint) : hq.place === 'slot' ? goalKept(hq.icon, hq.title, hq.count, hq.step && escapeHtml(hq.step)) : '';
      el.innerHTML = `${signs(kept)}<div class="g-title">${signIcon(intro.icon)} ${escapeHtml(intro.name)} <span class="intro-new">${intro.tag ?? 'New place'}</span></div><div class="g-say">${key ? escapeHtml(key.card) : escapeHtml(intro.card)}</div><div class="dim fs-xs" style="margin-top:3px">Click to dismiss</div>`;
      el.onclick = () => (this.introQ.dismiss(), this.introTick(0));
      return;
    }
    // the guided goal keeps the slot; a pinned quest is a second line under it, or takes the slot once the path is done
    const keyHint = ' (J)';
    const quest = hudQuestHtml(hq, keyHint);
    el.classList.toggle('quest', !next && hq.place === 'slot');
    if (!next && hq.place !== 'slot') {
      el.style.display = 'none';
      this.goalsHtml = '';
      return;
    }
    el.style.display = 'block';
    const count = goalCount(g.p.goalsDone);
    const tally = next && goalTally(g, next);
    const html = next
      ? `<div class="g-title">🎯 ${next.title}${tally ? ` <span class="g-n">${tally}</span>` : ''}</div><div class="g-say">${next.hint}</div><div class="dim" style="margin-top:3px">Reward: ${next.reward}g · ${count.done}/${count.of} done</div>${quest}`
      : quest;
    if (html !== this.goalsHtml) {
      el.innerHTML = signs(html);
      this.goalsHtml = html;
    }
    if (this.book.flash) {
      this.book.flash = false;
      const line = el.querySelector('.q-line');
      if (line) {
        line.classList.remove('flash');
        void (line as HTMLElement).offsetWidth;
        line.classList.add('flash');
      }
    }
    el.onclick = (e) => {
      const q = (e.target as HTMLElement).closest<HTMLElement>('[data-qline]');
      if (q) this.book.toggle(true, q.dataset.qline || undefined);
    };
    el.onkeydown = (e) => {
      const q = (e.target as HTMLElement).closest<HTMLElement>('[data-qline]');
      if (q && (e.key === 'Enter' || e.key === ' ')) (e.preventDefault(), e.stopPropagation(), this.book.toggle(true, q.dataset.qline || undefined));
    };
  }

  // ------------------------------------------------------------------ stations
  openStation(st: Station | null) {
    const el = $('#station');
    if (!st) {
      this.shutStation();
      if (this.asked?.seen) this.asked = null;
      this.boardAsked = 'notices';
      return;
    }
    this.resident?.close();
    this.wayside?.close();
    this.reads?.close();
    if (this.asked && this.asked.kind !== st.id) this.asked = null;
    // (a click on the board shows the notices; a resident's foot button, their slate)
    this.boardTab = st.id === 'contracts' ? this.boardAsked : 'notices';
    this.boardAsked = 'notices';
    this.slateDrawn = '';
    if (st.id === 'board') {
      this.toggle('realm', true);
      this.realmTab = 'top';
      this.renderRealm();
      return;
    }
    if (st.id === 'guildhall') {
      this.toggle('realm', true);
      this.realmTab = 'guilds';
      this.renderRealm();
      return;
    }
    this.stationKind = st.id;
    if (st.id in CREST) this.benchSeen = true;
    this.kilnDrawn = this.kilnLit = false;
    // (a resident's "Make it" at the yard is on its own tab, not the Kiln's)
    if (this.asked?.kind === 'yard') this.yardTab = 'yard';
    // (with a ware on the fire, or the goal that asks for one in hand, it is the Kiln that is come for)
    else if (st.id === 'yard' && kilnCalls(this.g.p)) this.yardTab = 'kiln';
    // its first opening: a plain-word line under the title, and no card for it any more (the window says it now)
    this.introSub = takePanelIntro(this.g.s, st.id) ? st.id : null;
    this.introQ.drop(st.id);
    if (this.introShown === st.id) (this.introQ.dismiss(), this.introTick(0));
    this.soleSheet('station');
    if (!this.root.hasAttribute('data-roomy')) this.profile.close(); // (the station would wait unseen under the card)
    el.classList.add('open');
    const came = this.bagsCame || !$('#inv').classList.contains('open');
    this.toggle('inv', true);
    this.bagsCame = came;
    this.dirty.station = true;
    this.renderStation();
    this.enter(el);
    this.markAsked();
  }

  /** The station's window goes, and its rows with it: opened again, the old ones would be styled and laid out before the new. */
  clearStation() {
    const el = $('#station');
    if (el.firstChild) this.leftAt = SCROLLS.map((s) => el.querySelector(s)?.scrollTop ?? 0);
    el.classList.remove('open');
    el.replaceChildren();
  }
  shutStation() {
    this.clearStation();
    this.stationKind = null;
    if (this.bagsCame) this.toggle('inv', false);
    this.dirty.inv = true;
  }

  renderStation() {
    this.dirty.station = false;
    const kind = this.stationKind;
    if (!kind) return;
    const g = this.g;
    if (kind === 'homestead' ? !nearCroft(g) : !g.nearStation(kind as any, 4.5)) {
      this.shutStation();
      return;
    }
    if (kind === 'homestead') return bindHomestead(this.stationShell(homesteadTitle(g), homesteadHtml(g)), g, () => (this.dirty.station = true));
    if (kind === 'market') return this.renderMarket();
    if (kind === 'vendor') return this.renderVendor();
    if (kind === 'vault') return this.renderVault();
    if (kind === 'contracts') return this.renderContracts();
    if (kind === 'runestone') return this.enchant.render();
    if (kind === 'scorch_factor') return bindFactor(this.stationShell(factorTitle(), factorHtml(this.g)), this.g, () => (this.dirty.station = true));
    if (kind === 'field') return bindField(this.stationShell(fieldTitle(g), fieldHtml(g)), g, () => (this.dirty.station = true));
    if (this.kilnShown()) return this.renderKiln();
    this.renderCrafting(kind as StationId);
  }

  /** Solo has no Kiln of its own: it is the second tab of the Mason's Yard (`Game.nearStation`). The tab last chosen. */
  yardTab: 'yard' | 'kiln' = 'yard';
  yardTabs(): string {
    if (!KILN_OPEN || this.g.chunked || this.stationKind !== 'yard') return '';
    return tabsHtml('yt', (['yard', 'kiln'] as const).map((id) => ({ id, name: STATION_NAMES[id] })), this.yardTab);
  }
  bindYardTabs(el: HTMLElement) {
    el.querySelectorAll<HTMLElement>('[data-yt]').forEach((b) => (b.onclick = () => ((this.yardTab = b.dataset.yt as 'yard' | 'kiln'), this.hideTip(), this.renderStation())));
  }
  kilnShown(): boolean {
    return KILN_OPEN && (this.stationKind === 'kiln' || (this.stationKind === 'yard' && this.yardTab === 'kiln' && !this.g.chunked));
  }

  /** The Kiln's window stands in the shell (it is drawn again in place), and a ware was on its fire when it was drawn. */
  kilnDrawn = false;
  kilnLit = false;
  /** The Kiln's window (ui/kiln.ts), in the station window's shell. */
  renderKiln() {
    const g = this.g;
    const lp = levelProgress(g.p.xp.kilncraft ?? 0);
    const title = headHtml({ crest: '🏺', title: STATION_NAMES[this.stationKind as StationId], sub: `${SKILL_BY_ID.kilncraft.name} ${g.level('kilncraft')}`, pct: lp.pct, way: g.level('kilncraft') < MAX_LEVEL ? wayHtml(lp.cur, lp.need, g.level('kilncraft') + 1) : undefined });
    const body = this.yardTabs() + kilnHtml(g);
    let el: HTMLElement;
    if (this.kilnDrawn) {
      el = $('#station');
      const focus = document.activeElement as HTMLButtonElement | null;
      const held = !!focus && el.contains(focus);
      patchHtml(el, signs(this.shellHtml(title, body)));
      // the button in hand is gone or resting (the fire was lit, it rang, it was drawn): on to the next thing to press
      if (held && (!focus.isConnected || focus.disabled)) (el.querySelector<HTMLElement>('.kiln button:not(:disabled):not([data-kclear])') ?? el.querySelector<HTMLElement>('.kiln'))?.focus({ preventScroll: true });
      this.layStation(el, 'kiln');
    } else el = this.stationShell(title, body);
    this.kilnDrawn = true;
    // a fire just lit is what to look at: the button that lit it stands far below the mouth
    const lit = !!g.p.kiln?.w;
    const area = lit && !this.kilnLit ? el.querySelector('.body') : null;
    if (area) area.scrollTop = 0;
    this.kilnLit = lit;
    bindKiln(el, g, () => (this.dirty.station = true));
    this.bindYardTabs(el);
  }

  /** The open station, when it is one of the stockade's out in the fen (outpost.ts): its windows go by its own names. */
  outpostStation(): Station | null {
    const st = this.g.openStation;
    return st?.site === 'outpost' ? st : null;
  }

  /** What stands in the station window: its header, and `body` under the lines every station can have. */
  shellHtml(title: string, body: string): string {
    // (the yard's own line is about its stone, not about the Kiln on its second tab)
    return `${barHtml(title)}<div class="body">${this.introSubHtml(this.kilnShown() ? 'kiln' : this.stationKind)}${body}</div>`;
  }

  /** The town's windows lie on their own sheets (cut/sheets/index.ts); a crafting station lays its own with its plate. */
  layStation(el: HTMLElement, kind: string) {
    const sheet = kind === 'vault' ? vault : TOWN[kind];
    if (!sheet || CREST[kind as StationId]) return;
    el.classList.add(kind === 'kiln' ? 'craft' : 'town');
    dress(el, sheet, kind === 'vault' ? this.g.p.stashTabs : 0);
  }
  stationShell(title: string, body: string) {
    this.kilnDrawn = false;
    const el = $('#station'), kind = this.kilnShown() ? 'kiln' : (this.stationKind ?? '');
    if (el.dataset.kind && el.dataset.kind !== kind) {
      // (another station: its own sheet and classes, or the plain sheet when it has none)
      el.classList.remove('craft', 'soot', 'town');
      dress(el, null);
    }
    el.dataset.kind = kind;
    this.slateDrawn = '';
    this.keepScroll(el, `${this.stationKind}:${this.stationKind === 'market' ? this.mk.tab : this.stationKind === 'contracts' ? this.boardTab : this.stationKind === 'yard' && KILN_OPEN ? this.yardTab : ''}`, () => {
      el.innerHTML = signs(this.shellHtml(title, body));
    });
    this.layStation(el, kind);
    ($('[data-close]', el) as HTMLElement).onclick = () => this.openStation(null);
    return el;
  }

  /** Under a station window's title: its first-open line (empty after its first opening), and what can be read there. */
  introSubHtml(kind: string | null): string {
    const read = (kind && this.reads?.doorHtml(kind)) || '';
    const d = kind && this.introSub === kind ? INTRO[kind] : null;
    if (kind === 'homestead' && shownCroft(this.g).owner) return ''; // (another player's croft: nothing to claim there)
    const post = kind === 'market' && currentGoal(this.g.p.goalsDone)?.id === 'post';
    if (post) return `<div class="intro-sub">Click any good in the list: who sells it, who buys it, and for how much.</div>${read}`;
    return (d ? `<div class="intro-sub">${escapeHtml(d.sub)}</div>` : '') + read;
  }

  scrollKey = '';
  /** How far the lists of the station that was shut last were scrolled. */
  leftAt: number[] = [];
  /** Re-render a station window without losing how far its lists were scrolled (while the same view stays up). */
  keepScroll(el: HTMLElement, key: string, render: () => void) {
    const shut = !el.firstChild;
    const prev = key === this.scrollKey ? SCROLLS.map((s, i) => (shut ? this.leftAt[i] : el.querySelector(s)?.scrollTop) ?? 0) : [];
    this.scrollKey = key;
    keepFocus(el, render);
    prev.forEach((top, i) => {
      const area = top > 0 ? el.querySelector(SCROLLS[i]) : null;
      if (area) area.scrollTop = top;
    });
  }

  // ------------------------------------------------------------------ modals
  /** `onClose` runs once however the dialog goes: its own buttons, Esc, or `closeAll`. */
  dismissModal() {
    const stack = document.querySelectorAll<HTMLElement & { onClose?: () => void }>('.modal-back');
    const top = stack[stack.length - 1];
    if (!top?.onClose) return false;
    top.onClose();
    return true;
  }

  modal(html: string, bind?: (el: HTMLElement, close: () => void) => void, onClose?: () => void, menu: MenuId = 'dialog') {
    const opener = document.activeElement;
    const back = modalBack(signs(html), menu) as HTMLDivElement & { onClose?: () => void };
    document.body.appendChild(back);
    const panel = back.querySelector<HTMLElement>('.modal')!;
    panel.tabIndex = -1;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      const restore = back.contains(document.activeElement) || document.activeElement === document.body;
      back.remove();
      if (restore && opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
      onClose?.();
    };
    back.onClose = close;
    back.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.defaultPrevented || e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!e.repeat) close();
      }
      if (e.key !== 'Tab') return;
      // Recompute the ends after a choice changes the available controls.
      const controls = Array.from(panel.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],[tabindex]'))
        .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length);
      const first = controls[0], last = controls[controls.length - 1];
      if (!first || e.target === panel || e.target === (e.shiftKey ? first : last)) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    });
    // Start on the panel so Enter cannot confirm an irreversible action.
    panel.focus({ preventScroll: true });
    bind?.(panel, close);
    const x = panel.querySelector<HTMLElement>('.k-head [data-close]');
    if (x) x.onclick ??= close;
    const title = panel.querySelector('h1,h2')?.textContent?.trim();
    if (title && !panel.hasAttribute('aria-labelledby') && !panel.hasAttribute('aria-label')) panel.setAttribute('aria-label', title);
    return close;
  }

  /** Entering the Hollow Stair with a checkpoint unlocked or a sigil in the bags: pick where to begin, and how. */
  delveChoice(depths: number[]) {
    const g = this.g;
    if (g.delve || document.querySelector('.delve-choice')) return;
    const sigils = ownedSigils(g);
    let pick = '';
    const advice = delveAdvice(g);
    // (the deepest unlocked is where most go on; one not ready for the first floor is offered the first)
    let depth = advice ? depths[0] : depths[depths.length - 1];
    const card = (d: number) => `<label class="dv-depth"><input type="radio" name="ddepth" value="${d}" ${d === depth ? 'checked' : ''}><b>Depth <span class="k-big">${d}</span></b><span data-biome="${d}">${escapeHtml(biomeLabel(biomeFor(d)))}</span></label>`;
    const sig = (id: string, label: string, color: string, tip: string) =>
      `<label class="pl-pick" title="${escapeHtml(tip)}"><input type="radio" name="dsig" value="${id}" ${id === '' ? 'checked' : ''}><span style="color:${color}">${label}</span></label>`;
    const sigilHtml = sigils.length
      ? `${sectHtml('Sigils')}<p>Break a sigil at the threshold? It is spent, and the whole descent bends into its biome.</p>
        ${sig('', 'No sigil — the Stair as it is', 'var(--soft)', '')}
        ${sigils.map((x) => sig(x.id, `${goodIcon(x.id)} ${escapeHtml(MAT[x.id].name)} ×${x.qty} — ${escapeHtml(SIGIL[x.id].biome.name)} · ${escapeHtml(DELVE_MODS[SIGIL[x.id].mod].name)}`, MAT[x.id].color, MAT[x.id].desc)).join('')}`
      : '';
    // Dungeon 5.0: ask adventurers along (friends and guildmates from anywhere, others nearby)
    const going = invitedAllies(g);
    // (R2-live: the adventurers of a realm's page are not asked along)
    const cands = g.sim.mirrored ? [] : inviteCandidates(g);
    const who = (a: AgentState, state: string) =>
      `<b>${escapeHtml(a.name)}</b><span class="pl-ver">Lv ${g.sim.combatLevel(a)} · ${escapeHtml(opinionLabel(affinity(a, 'player')))}</span><span class="spacer"></span>${state}`;
    const coming = (a: AgentState) => `<div class="dv-ally">${who(a, '<b class="good">Coming</b>')}</div>`;
    const ask = (a: AgentState) => `<button type="button" class="dv-ally" data-invite="${a.id}"><i class="dv-plus"></i>${who(a, '<span class="dv-ask">Invite</span>')}</button>`;
    const allyHtml =
      going.length || cands.length
        ? `${sectHtml('Companions')}<p>Invite up to ${ALLY_MAX} to fight at your side. They take a ${Math.round(ALLY_CUT * 100)}% cut of the gold you pick up.</p>
        <div data-allies>${going.map(coming).join('')}${cands.map(ask).join('')}</div>`
        : '';
    this.modal(
      `${winHead({ title: DELVE_NAME, cls: 'delve-choice' })}
      ${advice ? `<p class="delve-advice">${signIcon('⚠')} ${escapeHtml(advice)}</p>` : ''}
      ${depths.length > 1 ? '<p>Where do you begin? Checkpoints are unlocked every five depths.</p>' : ''}
      <div class="dv-depths">${depths.map(card).join('')}</div>
      ${sigilHtml}
      ${allyHtml}
      <div class="row pl-foot dv-foot"><span class="spacer"></span><button data-no>Not now</button><button data-go ${advice ? '' : 'class="primary"'}>Descend to depth ${depth}</button></div>`,
      (m, close) => {
        const go = $('[data-go]', m) as HTMLElement;
        go.onclick = () => {
          close();
          act(g, 'beginDelve', depth, pick || undefined);
        };
        ($('[data-no]', m) as HTMLElement).onclick = close;
        m.querySelectorAll<HTMLElement>('[data-invite]').forEach((b) => {
          const a = g.sim.byId(b.dataset.invite!);
          if (!a) return;
          b.onclick = () => {
            const ans = act(g, 'inviteAlly', a.id, 1);
            const row = document.createElement('div');
            row.className = 'dv-ally';
            row.innerHTML = who(a, ans.ok ? '<b class="good">Coming</b>' : `<b class="warn">${ans.why === 'full' ? 'Party full' : 'Declined'}</b>`);
            // (the keyboard goes on from the next one to ask)
            const next = b.nextElementSibling ?? b.previousElementSibling;
            b.replaceWith(row);
            (next instanceof HTMLButtonElement ? next : go).focus({ preventScroll: true });
          };
        });
        m.querySelectorAll<HTMLInputElement>('input[name="ddepth"]').forEach(
          (r) =>
            (r.onchange = () => {
              depth = +r.value;
              go.textContent = `Descend to depth ${depth}`;
            }),
        );
        m.querySelectorAll<HTMLInputElement>('input[name="dsig"]').forEach(
          (r) =>
            (r.onchange = () => {
              pick = r.value;
              m.querySelectorAll<HTMLElement>('[data-biome]').forEach((el) => {
                const d = +el.dataset.biome!;
                el.textContent = biomeLabel(isSigil(pick) ? sigilBiome(d, pick) : biomeFor(d));
              });
            }),
        );
      },
      undefined,
      'delve',
    );
  }

  help() {
    this.modal(
      `${winHead({ title: 'How to play' })}
      <p class="pl-lead">The world keeps living while you are away. Many other adventurers gather, craft, fight and trade here; prices are set by them, and by you.</p>
      <div class="hk-cols"><div>${sectHtml('Hands')}${helpKeys([['Left click', `move, attack, gather, talk to ${this.g.chunked ? 'people and ' : ''}buildings`], ['W|A|S|D', 'move, as the arrows do'], ['1|2|3|4', 'techniques'], ['Q', 'eat'], ['E', 'drink a draught'], ['Mouse wheel', 'zoom'], ...HELP_DESK])}</div>
      <div>${sectHtml('Windows')}${helpKeys([['B', 'bags'], ['C', 'character'], ['K', 'skills'], ['R', 'realm'], ['J', 'questbook'], ['M', 'map'], ...(this.g.chunked ? [['F', 'where everything is, in town'] as const] : []), ['Enter', 'chat'], ['Esc', 'close']])}</div></div>
      ${this.g.chunked ? '' : '<p><span class="good">◆</span> before a name: that adventurer is in a group. Click them to open their card and ask to join; any card lets you invite that adventurer to your party.</p>'}
      <p>Bags full? Store your hoard in the town Vault. Your progress is saved automatically ${this.g.chunked ? 'by the realm\'s server' : 'in this browser'}.</p>
      <div class="row pl-foot"><span class="spacer"></span><button class="primary" data-ok>Got it</button></div>`,
      (m, close) => (($('[data-ok]', m) as HTMLElement).onclick = close),
      undefined,
      'help',
    );
  }

  settings() {
    const g = this.g;
    const vol = Math.round((g.s.settings.volume ?? 0.6) * 100);
    this.modal(
      `${winHead({ title: 'Settings' })}
      <div class="set-cols"><div>${sectHtml('Sound')}
      ${setRow('sound', 'Sound', g.s.settings.sound !== false)}
      <label class="set-row"><span>Volume</span><input type="range" id="vol" min="0" max="100" value="${vol}" style="--v:${vol}%"></label>
      ${setRow('ambience', 'Ambient sounds of the land', g.s.settings.ambience !== false)}
      ${setRow('music', 'Music', g.s.settings.music !== false)}
      </div><div>${sectHtml('On screen')}
      ${setRow('shownames', "Show other adventurers' names", g.s.settings.showNames)}
      ${setRow('goalmark', 'Point the way to the current goal', g.s.settings.goalMarker !== false)}
      ${setRow('classic2d', 'Classic 2D graphics', !!g.s.settings.classic2d, 'reloads the game')}
      <label class="set-row"><span>Interface size</span><select id="uiscale">${UI_SCALES.map((s) => `<option value="${s}" ${(g.s.settings.uiScale ?? 0) === s ? 'selected' : ''}>${uiScaleLabel(s, window.innerWidth, window.innerHeight)}</option>`).join('')}</select></label>
      </div></div>
      ${sectHtml('Your progress')}
      <p>It saves by itself every 20 seconds. A backup code keeps it safe, or moves it to another browser.</p>
      <div class="row"><button id="exp">Copy backup code</button><button id="imp">Restore from code…</button><span class="spacer"></span><button id="wipe" class="danger">Delete character…</button></div>
      <div class="row pl-foot"><span class="pl-ver">Version ${__APP_VERSION__}</span><button id="news">What's new</button><button id="report">Report or feedback…</button><span class="spacer"></span><button class="primary" data-ok>Done</button></div>`,
      (m, close) => {
        ($('[data-ok]', m) as HTMLElement).onclick = close;
        ($('#shownames', m) as HTMLInputElement).onchange = (e) => (g.s.settings.showNames = (e.target as HTMLInputElement).checked);
        ($('#goalmark', m) as HTMLInputElement).onchange = (e) => (g.s.settings.goalMarker = (e.target as HTMLInputElement).checked);
        ($('#sound', m) as HTMLInputElement).onchange = (e) => (g.s.settings.sound = (e.target as HTMLInputElement).checked);
        ($('#ambience', m) as HTMLInputElement).onchange = (e) => (g.s.settings.ambience = (e.target as HTMLInputElement).checked);
        ($('#music', m) as HTMLInputElement).onchange = (e) => (g.s.settings.music = (e.target as HTMLInputElement).checked);
        ($('#classic2d', m) as HTMLInputElement).onchange = (e) => {
          g.s.settings.classic2d = (e.target as HTMLInputElement).checked;
          location.reload(); // the page saves on unload
        };
        ($('#uiscale', m) as HTMLSelectElement).onchange = (e) => {
          g.s.settings.uiScale = +(e.target as HTMLSelectElement).value || undefined;
          applyUiScale(this.root, g.s.settings.uiScale);
        };
        ($('#vol', m) as HTMLInputElement).oninput = (e) => {
          const el = e.target as HTMLInputElement;
          g.s.settings.volume = +el.value / 100;
          el.style.setProperty('--v', `${el.value}%`);
        };
        ($('#exp', m) as HTMLElement).onclick = () => this.emit('export');
        ($('#imp', m) as HTMLElement).onclick = () => (close(), this.emit('import'));
        ($('#wipe', m) as HTMLElement).onclick = () => (close(), this.emit('wipe'));
        ($('#report', m) as HTMLElement).onclick = () => (close(), reportModal((h, b) => this.modal(h, b, undefined, 'report'), g, __APP_VERSION__));
        ($('#news', m) as HTMLElement).onclick = () => (close(), this.whatsNew());
      },
      undefined,
      'settings',
    );
  }

  /** The latest teaser notes, again (Settings). */
  whatsNew() {
    newsPanel((h, b, c) => this.modal(h, b, c, 'news'), { title: "What's new", sub: 'lately in the realm', lines: latestNews(__APP_VERSION__), version: __APP_VERSION__, button: 'Close' });
  }

  handlers: Record<string, () => void> = {};
  onAction(ev: string, fn: () => void) {
    this.handlers[ev] = fn;
  }
  emit(ev: string) {
    this.handlers[ev]?.();
  }
}

declare global {
  const __APP_VERSION__: string;
}
