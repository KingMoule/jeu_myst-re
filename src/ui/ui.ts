import { REFUSAL, act } from '../game/ops';
import { ProfilePanel, TASK_LABEL } from './profile';
import { latestNews, newsPanel, newsStore } from './news';
import { UI_SCALES, applyUiScale, uiScale, uiScaleLabel } from './uiscale';
import { bindEcon, chronicleHtml, econHtml } from './realmEcon';
import { EnchantPanel } from './enchant';
import { updateWorldBossHud, worldBossRealmHtml } from './worldboss';
import { bannerAttrs, mountBannerHints, syncBannerHints } from './bannerhints';
import { bindCaravanBoard, caravanBoardHtml, caravanBoardOpen, updateCaravanHud } from './caravan';
import { bindSeason, seasonRealmHtml, updateSeasonHud } from './seasons';
import { updateDayHud } from './dayhud';
import { dayPhase } from '../render/daylight';
import { escapeHtml, fmtDuration, fmtGold, fmtNum } from '../core/util';
import { AFFIXES, BASE, BUFF_LABELS, EVASION_CAP, MAT, RARITY_COLORS, SLOTS, SLOT_NAMES, type Item, type Slot } from '../data/items';
import { ZONES } from '../data/monsters';
import { bindFactor, factorHtml, factorTitle } from './factor';
import { PLAYER_RECIPES, RECIPE, STATION_NAMES, craftedIlvl, type StationId } from '../data/recipes';
import { SKILLS, SKILL_BY_ID, levelProgress } from '../data/skills';
import { XpRate, hudSkill, savedPin, skillPctLabel, skillXpLine, togglePin, xpRateLine } from './skillrow';
import { plural, recipeMakes, urgentSummary } from './text';
import { snareTipHtml } from './trapping';
import { loreHalvesHtml, loreTabHtml, type LoreHalf, type LoreView } from './lore';
import { beastTabHtml, favourLine, sourcesLine, wireBeastKeys } from './beastlore';
import { beastLands, beastPage, favouring, sourcesOf } from '../game/beastlore';
import { townWire } from '../game/townkit';
import { FerryBox } from './ferrydialog';
import { Fingerpost } from './fingerpost';
import type { ResidentCard } from './townsfolk';
import type { TownCard } from './towncard';
import type { WaysideCard } from './waysidecard';
import type { BoardTab, Slates } from './slates';
import { noteCraft, noteStore } from './deeds';
import type { SeatId } from '../data/townsfolk';
import { COLLECTOR_NAME, COLLECTOR_SHARE, CURIO_IDS, LORE_BY_CURIO, LORE_COLOR, isCurio } from '../data/lore';
import { collectorPrice, curioSkill, nearCollector, shelfBlock } from '../game/lore';
import { virtueText, lodgeIntroHtml, recarveHtml, talismanRowHtml, talismanTipHtml, type HeldTalisman } from './lodge';
import { bindWorks, worksHtml } from './works';
import { bindKiln, kilnHtml } from './kiln';
import { patchHtml } from './patch';
import { matIcon } from './maticon';
import { WARE } from '../data/kiln';
import { sfx } from '../audio/sfx';
import { KILN_OPEN } from '../data/kilnopen';
import { aimOf, aimsAt, blueWater } from '../game/aims';
import { leatherRowHtml, leatherTipHtml, packRowHtml, packTipHtml, tanneryIntroHtml } from './tannery';
import { leatherOf, packOf } from '../game/leatherwork';
import { talismanOf } from '../game/talismanry';
import { compareGear, deltaParts, pickCompareTarget } from './tooltipcompare';
import { MENU_CALM, placeMenu, placeTip } from './tipplace';
import { isTouchDevice, touchWords } from './touch';
import { watchIconLabels } from './a11y';
import { type ChatMsg, type Game } from '../game/game';
import { FOLK_INTRO, INTRO, IntroQueue, introNear, introSeen, keepIntros, loadIntros, markIntro, settleKnownIntros, takePanelIntro, unmarkCard } from '../game/intros';
import { KEY_HINT, hintNow, hintWords, settleHints } from '../game/keyhints';
import { windingUp } from '../game/behaviors';
import { telegraphs } from '../game/worldboss';
import { placeHint, placeSpot, placesHtml } from './chatplaces';
import { playerLineHtml } from './playerline';
import { currentGoal, goalCount } from '../game/goalmarker';
import { goalTally } from '../game/goals';
import { bagSize, countMat, freeSlots } from '../game/inventory';
import { itemPower, itemValue, vendorPrice } from '../game/loot';
import { durability, isBroken, maxDurability, playerRepairCost, playerRepairables } from '../game/repair';
import { LISTING_TAX, MARKET_TAX, avgPrice, bestAsk, bestBid, lastPrice } from '../game/market';
import { STASH_NAME_MAX, STASH_TAB_SIZE, totalLevel } from '../game/state';
import { itemColor, itemRarityName, setLore, setTip, uniqueTip } from '../game/sets';
import { GATHER_KINDS, GATHER_PLAYER_CAP, GATHER_REACH, SPONSOR_FEE, SPONSOR_TIER, currentGathering, playerGiftRep, playerGiftRoom, playerGiftThanks, sponsorBlock, sponsorName, sponsorWait } from '../game/gatherings';
import { TITLE_PERKS, perkText, playerXp, GRAND_PATRON, PATRONS, PATRON_BY_ID, REP_GEAR, REP_TIERS, SECRET_TIER, TITLE_TIER, bestGearCandidate, contractRep, isJewel, matchingListings, playerTitle, rivalCost, contractTitle, gearTitle, grandEndsAt, patronFavourite, patronSecret, patronTier, playerGearReward, playerKnowsRecipe, playerReward, repOf, repTier, type GearContract } from '../game/contracts';
import { affinity, opinionLabel } from '../game/bonds';
import type { AgentState } from '../game/state';
import { ALLY_CUT, ALLY_MAX, inviteCandidates, invitedAllies } from '../game/delveallies';
import { DELVE_MODS, DELVE_NAME, SIGIL, biomeFor, biomeLabel, isSigil, ownedSigils, sigilBiome } from '../game/dungeon';
import type { Renderer } from '../render/renderer';
import type { Station } from '../game/world';
import { bindGuilds, guildTagHtml, guildsTabHtml } from './guildui';
import { MARKET_GROUPS } from './marketgroups';
import { rowListed, shutHere } from '../game/bookfolk';
import { patternPiece, patternRange } from '../game/bookgear';
import { collectorsAsk } from '../game/trophies';
import { LURE_ZONE } from '../data/itembook';
import { mountMenuSheet, phoneLayout, setBadge } from './menusheet';
import { chatIsIdle, chatLineWeight, engageChat, newChatIdle, noteChatLine, tickChatIdle, unreadBadge } from './chatidle';
import { mountHotbar } from './hotbar';
import { bindField, fieldHtml, fieldTitle } from './field';
import { bindCampBarter } from './campbarter';
import { bindNeedsBoard, needsBoardHtml } from './needsboard';
import { bindHomestead, homesteadHtml, homesteadTitle } from './homestead';
import { nearCroft, storeRoom } from '../game/homestead';
import { shownCroft } from '../game/croftvisit';
import { ATTUNE_TIER_LEVELS, ATTUNE_TREES, GATHER_TIER_LEVELS, GATHER_TREES, attunePicks, attunePoints, attuneResetCost, gatherGroupLevel, gatherPicks, gatherPoints, gatherResetCost, type AttuneNode, type GatherGroup } from '../game/attune';
import { reportModal } from './report';
import { Questbook, bookBadge, hudQuest, hudQuestHtml } from './questbook';
import { bookOpen, shownTitle } from '../game/quests';
import { moonLine } from '../game/ruins';
import { folkWhere } from '../net/folkview';

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
// Keep the old button out of renderSkills' closure scope. Otherwise each
// replacement's handlers can retain the previous generation of controls.
function skillFocusSelector(panel: HTMLElement): string | undefined {
  const active = document.activeElement;
  if (!active || !panel.contains(active)) return;
  for (const attr of ['data-pin', 'data-sk', 'data-close', 'data-lore-view', 'data-lore-half', 'data-beast', 'data-beast-mark', 'data-ferry']) {
    const value = active.getAttribute(attr);
    if (value !== null) return `[${attr}="${CSS.escape(value)}"]`;
  }
}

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

const cellX = (it: Item) => (it.uniqueId ? ' uq' : it.setId ? ' st' : '');

const STAT_LABEL: Record<string, string> = Object.fromEntries(AFFIXES.map((a) => [a.stat, a.name]));

export function affixText(stat: string, v: number) {
  return (STAT_LABEL[stat] ?? stat).replace('{v}', String(v));
}

/** Key hints in tooltips and panels: on touch screens "Click" reads "Tap" and "Right-click" reads "Long-press". */
const keyHints = (html: string) => touchWords(html);

/** Where each kind of skill is trained, as a short scannable list under the skills panel. */
const SKILL_HOWTO: readonly [string, string][] = [
  ['Gathering', 'click trees, ore veins and fishing spots.'],
  ['Trapping', 'click a warren mound in the wilds.'],
  ['Crafting', 'visit the Forge, Hearth and Workbench in town.'],
  ['Talismanry', 'carve monster trophies into rings and amulets at the Trophy Lodge outside the west gate.'],
  ['Leatherwork', 'cure hides and stitch them at the Tannery outside the north wall.'],
  ['Stonewright', "cut stone at the crags, dress it at the Mason's Yard east of town, and lay blocks on the realm's works."],
];

export class UI {
  root: HTMLElement;
  private chatFilter: 'all' | 'trade' | 'loot' = 'all';
  private dirty = { inv: true, char: true, skills: true, goals: true, realm: true, station: true };
  /** First-visit intro cards (game/intros.ts): waiting their turn behind goal changes and toasts, on the UI's clock. */
  private introQ = new IntroQueue();
  private introClock = 0;
  private introScan = 0;
  private introShown: string | null = null;
  /** The station whose window shows its first-open line right now. */
  private introSub: string | null = null;
  private hudTimer = 0;
  private panelTimer = 0;
  private stationKind: Station['id'] | null = null;
  private mk = { tab: 'commodities' as 'commodities' | 'gear' | 'mine' | 'caravan', mat: 'log_pine', slot: 'all' as Slot | 'all', buyQ: 1, sellQ: 1, buyP: 0, sellP: 0 };
  private realmTab: 'online' | 'top' | 'guilds' | 'economy' | 'chronicle' = 'online';
  /** The skills panel's tab: the skills, or the lore of the gathering nodes (Gathering 2). */
  private skillsTab: 'skills' | 'lore' = 'skills';
  private loreView: LoreView = 'all';
  private loreHalf: LoreHalf = 'harvests';
  private ferry = new FerryBox();
  /** A drawn town's list of its services (fingerpost.ts). */
  fingerpost!: Fingerpost;
  /** A resident's card (townsfolk.ts); none until somebody is met, so never in the solo game or a town without them. */
  resident: ResidentCard | null = null;
  /** The town's reading cards (towncard.ts): a realm's page only (main.ts loads them). */
  reads: TownCard | null = null;
  /** The waysiders' and the first lands' cards (waysidecard.ts), loaded the same way. */
  wayside: WaysideCard | null = null;
  /** The row a card asked to see in a station's window; `seen`: it has been marked there once. */
  private asked: { kind: Station['id']; sel: string; seen?: boolean } | null = null;
  /** The town board's slates (slates.ts): none until that board is first open. */
  private slates: Slates | null = null;
  /** The board's tab, and the one a resident's foot button asked it to open on. */
  private boardTab: BoardTab = 'notices';
  private boardAsked: BoardTab = 'notices';
  /** What a slate's tab has in the window: it is written again only when that changes. */
  private slateDrawn = '';
  private vaultTab = 0;
  private patronsOpen = false;
  private lastSkill = 'combat';
  /** A skill pinned to the health frame from the skills panel (saved in the settings); null follows the last skill trained. */
  private get pinnedSkill(): string | null {
    return savedPin(this.g.s.settings.hudSkill);
  }
  /** The skill the health frame's XP bar shows. */
  private get hudSkillId(): string {
    return hudSkill(this.pinnedSkill, this.lastSkill);
  }
  /** Recent XP per hour for the tooltips (skillrow.ts). */
  private xpRate = new XpRate();
  chatFocused = false;
  /** The chat box's idle (light) state, chatidle.ts. */
  private chatIdle = newChatIdle();
  profile: ProfilePanel;
  enchant!: EnchantPanel;
  /** The phone menu sheet (menusheet.ts): folds the side menu into one Menu button on phones. */
  private menu!: ReturnType<typeof mountMenuSheet>;
  /** The Questbook (questbook.ts): its panel, the HUD quest line's flash, the riddle cards and quest toasts. */
  book!: Questbook;

  constructor(
    public g: Game,
    public r: Renderer,
  ) {
    this.root = $('#ui');
    applyUiScale(this.root, this.g.s.settings.uiScale);
    window.addEventListener('resize', () => applyUiScale(this.root, this.g.s.settings.uiScale));
    this.root.innerHTML = this.layout();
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
        modal: (h, b, c) => this.modal(h, b, c),
        goalsDirty: () => (this.dirty.goals = true),
        beforeOpen: () => $('#realm').classList.remove('open'),
      },
      $('#quests'),
      () => phoneLayout(),
    );
    g.on('chat', (m: ChatMsg) => this.appendChat(m));
    // (what a resident answers is said on their card while it is open, never over it)
    g.on('toast', (t: string, c: string, from?: string, of?: string) => {
      if (!from || !(this.resident?.hears(t, from, of) || this.wayside?.hears(t, from, of))) this.toast(t, c);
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
      if (!document.querySelector('.campbarter')) this.modal('', (m, close) => bindCampBarter(m, g, site, close));
    });
    for (const m of g.chat) this.appendChat(m);
    engageChat(this.chatIdle); // history lines from before this visit are not unread
    // first-visit intros: an older save's familiar stations are settled at once; nothing shows in the first moments
    if (g.remoteOp) loadIntros(g.s, newsStore());
    settleKnownIntros(g);
    settleHints(g);
    this.introQ.hold(0, 5);
  }

  private layout() {
    return `
    <div id="pframe" class="frame">
      <div class="row"><span class="name title" id="pf-name"></span><span class="spacer"></span><span id="pf-lvl" class="dim"></span></div>
      <div class="bar hp" style="margin-top:5px"><i id="pf-hpc" class="chip"></i><i id="pf-hp"></i><span id="pf-hpt"></span></div>
      <div class="bar xp" data-tip="hud:xp"><i id="pf-xp"></i></div>
      <div class="row" style="margin-top:5px"><span class="gold" id="pf-gold"></span><span class="spacer"></span><span class="dim fs-xs" id="pf-xpt" data-tip="hud:xp"></span></div>
    </div>
    <div id="rift" class="frame" ${bannerAttrs('rift')} style="display:none"></div>
    <div id="wboss" class="frame" ${bannerAttrs('wboss')} style="display:none"></div>
    <div id="cvhud" class="frame" ${bannerAttrs('cvhud')} style="display:none"></div>
    <div id="menubar">
      <button id="btn-menu" title="Menu" aria-label="Menu" aria-expanded="false" aria-controls="menusheet">☰<span class="lb">Menu</span></button>
      <div id="menusheet" role="group" aria-label="Menu">
      <button data-open="inv" title="Bags (B)" aria-label="Bags">🎒<span class="k">B</span><span class="lb">Bags</span></button>
      <button data-open="char" title="Character (C)" aria-label="Character">🛡<span class="k">C</span><span class="lb">Hero</span></button>
      <button data-open="skills" title="Skills (K)" aria-label="Skills">📜<span class="k">K</span><span class="lb">Skills</span></button>
      <button data-open="realm" title="Realm (R)" aria-label="Realm">🌍<span class="k">R</span><span class="lb">Realm</span></button>
      <button data-open="quests" title="Questbook (J)" aria-label="Questbook" style="display:none">📖<span class="k">J</span><span class="lb">Quests</span></button>
      <button id="btn-settings" title="Settings" aria-label="Settings">⚙<span class="lb">Settings</span></button>
      <button id="btn-help" title="Help (H)" aria-label="Help">❔<span class="k">H</span><span class="lb">Help</span></button>
      <button id="btn-report" title="Report a bug or give feedback" aria-label="Report a bug or give feedback">🐞<span class="lb">Report</span></button>
      </div>
    </div>
    <div id="hudright">
      <div id="mapbox" class="frame"><canvas id="minimap" width="184" height="184" title="Open map (M)" role="button" aria-label="Open map"></canvas><canvas id="daysky" width="44" height="44"></canvas><div class="zone title" id="zone"></div><div class="dim fs-xs" id="online" style="text-align:center"></div><div id="season" class="fs-xs" style="text-align:center;cursor:help"></div></div>
      <div id="goals" class="frame"></div>
    </div>
    <div id="actionbar"></div>${KILN_OPEN ? '<div id="aimbar"></div>' : ''}
    <div id="hotbar" class="frame"></div>
    <div id="chat" class="frame">
      <div class="tabs"><button data-cf="all" class="on">All</button><button data-cf="trade">Trade</button><button data-cf="loot">Loot</button></div>
      <div class="log" id="chatlog"></div>
      <input id="chatin" maxlength="160" placeholder="Press Enter to chat" />
    </div>
    <div id="inv" class="panel frame"></div>
    <div id="char" class="panel frame"></div>
    <div id="skills" class="panel frame"></div>
    <div id="realm" class="panel frame"></div>
    <div id="quests" class="panel frame" role="dialog" aria-label="Questbook"></div>
    <div id="station" class="panel frame"></div>
    <div id="toasts" role="status" aria-live="polite" aria-relevant="additions"></div>
    <div id="tip" class="frame"></div>
    <div id="ctx" class="frame"></div>
    <div id="bigmap" role="dialog" aria-label="World map"><canvas id="bigmapc" width="800" height="800"></canvas><div class="bm-close">Tap anywhere to close</div></div>
    `;
  }

  private bind() {
    this.root.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((b) => (b.onclick = () => this.toggle(b.dataset.open!)));
    this.root.querySelectorAll<HTMLButtonElement>('[data-cf]').forEach(
      (b) =>
        (b.onclick = () => {
          this.chatFilter = b.dataset.cf as any;
          this.root.querySelectorAll('[data-cf]').forEach((x) => x.classList.toggle('on', x === b));
          this.rebuildChat();
        }),
    );
    const input = $<HTMLInputElement>('#chatin');
    input.onfocus = () => (this.learnt('chat'), (this.chatFocused = true), (this.chatIdle.focus = true), engageChat(this.chatIdle), this.syncChatIdle());
    input.onblur = () => ((this.chatFocused = false), (this.chatIdle.focus = false));
    const chat = $('#chat');
    chat.addEventListener('pointerenter', () => ((this.chatIdle.hover = true), engageChat(this.chatIdle), this.syncChatIdle()));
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
    $('#btn-report').onclick = () => reportModal((h, b) => this.modal(h, b), this.g, __APP_VERSION__);
    this.menu = mountMenuSheet($('#menubar'));
    document.addEventListener('click', () => this.hideCtx());
    // tooltips (delegated)
    this.root.addEventListener('mousemove', (e) => {
      const el = (e.target as HTMLElement).closest('[data-tip]') as HTMLElement | null;
      // holding Shift pins the open tooltip (full comparison): leaving the item keeps it, another item replaces it
      if (!el) return this.tipShift && this.tipShown ? undefined : this.hideTip();
      this.showTip(el.dataset.tip!, e.clientX, e.clientY);
    });
    this.root.addEventListener('mouseleave', () => !this.tipShift && this.hideTip());
    wireBeastKeys($('#skills'), (id, x, y) => this.showTip(id, x, y), () => this.hideTip());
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
  private bagsCame = false;

  toggle(id: string, force?: boolean) {
    if (force === undefined && (id === 'inv' || id === 'skills')) this.learnt(id === 'inv' ? 'bags' : 'skills'); // (by their own hand)
    if (id === 'inv') this.bagsCame = false;
    if (id === 'quests') return void (this.book.toggle(force), this.hideTip());
    const el = $('#' + id);
    if (id === 'realm' && (force ?? !el.classList.contains('open'))) this.book.toggle(false);
    const open = force ?? !el.classList.contains('open');
    if (id === 'char' && open) $('#skills').classList.remove('open');
    if (id === 'skills' && open) $('#char').classList.remove('open');
    el.classList.toggle('open', open);
    if (open) el.classList.toggle('scrolled', el.scrollTop > 0);
    (this.dirty as any)[id] = true;
    this.hideTip();
    this.hideCtx(); // a stale right-click menu would keep tooltips suppressed
  }

  /** Beside a resident: their card, its module loaded the first time. */
  private async meet(seat: SeatId) {
    const { ResidentCard } = await import('./townsfolk');
    this.reads?.close();
    this.wayside?.close();
    (this.resident ??= new ResidentCard(this, this.g)).open(seat);
    // (who has met one needs no word about them)
    markIntro(this.g.s, 'card', FOLK_INTRO.id);
    this.introQ.drop(FOLK_INTRO.id);
    if (this.introShown === FOLK_INTRO.id) (this.introQ.dismiss(), this.introTick(0));
  }

  /** Closes the bags where they would lie under a card (`el`, just opened): always on a phone, on a low window else. */
  clearOf(el: HTMLElement) {
    const bags = $('#inv');
    if (!bags.classList.contains('open')) return;
    const [a, b] = [el.getBoundingClientRect(), bags.getBoundingClientRect()];
    if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) this.toggle('inv', false);
  }

  /** A card in the column on the left, under the player's frame, the party's and the company's: clear of the map and of the one spoken to (phones: the sheet). */
  underFrame(el: HTMLElement) {
    let top = 0;
    if (!phoneLayout())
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
      if (!l) return this.toast(REFUSAL.gone, '#ff8080');
      [kind, sel] = ['market', `[data-buyl="${l.id}"]`];
      this.mk.tab = 'gear';
      this.mk.slot = BASE[l.item.base].slot;
    } else {
      const r = RECIPE[String(id)];
      if (!r) return;
      [kind, sel] = [r.station, `[data-c="${r.id}"]`];
    }
    // (the town's own, not an outpost's: the nearest of its kind to the player, who stands in town)
    const far = (st: Station) => Math.hypot(st.x - this.g.p.x, st.y - this.g.p.y);
    const st = this.g.world.stations.filter((s) => s.id === kind).sort((a, b) => far(a) - far(b))[0];
    if (!st) return;
    this.asked = null;
    this.goToStation(st);
    // (set after: setting off closes whatever window is open)
    this.asked = { kind, sel };
    this.markAsked();
  }

  private markAsked() {
    const a = this.asked;
    if (!a || this.stationKind !== a.kind) return;
    const row = $('#station').querySelector(a.sel)?.closest<HTMLElement>('.recipe, tr');
    if (!row) return;
    row.classList.add(row.tagName === 'TR' ? 'me' : 'nd-reserved');
    if (!a.seen) row.scrollIntoView({ block: 'nearest' });
    a.seen = true;
  }

  closeAll(): boolean {
    // Escape folds the phone menu sheet before anything else
    if (this.menu.close()) return true;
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
    for (const id of ['inv', 'char', 'skills', 'realm', 'station']) {
      const el = $('#' + id);
      if (el.classList.contains('open')) {
        any = true;
        el.classList.remove('open');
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
   * A chunked realm's world map (realmmap.ts, R1.8), set by main.ts when the realm loads: M, the minimap and the phone's
   * map button open it instead of the solo map (which stays as it is everywhere else).
   */
  realmMap: { toggle(): void; close(): boolean; tick(): void } | null = null;

  /** The card that sums an outing up (bandui.ts sets it, on a page of the realm). `close`: true if it was open. */
  bandEnd: { close(): boolean } | null = null;

  toggleMap() {
    this.learnt('map');
    if (this.realmMap) return this.realmMap.toggle();
    const el = $('#bigmap');
    el.classList.toggle('open');
    if (el.classList.contains('open')) this.r.drawMinimap($<HTMLCanvasElement>('#bigmapc'), true);
  }

  toast(text: string, color = '#ffd47a', ms = 3000) {
    const box = $('#toasts');
    const d = document.createElement('div');
    d.className = 'toast';
    d.style.color = color;
    d.style.animationDuration = ms + 'ms';
    d.textContent = text;
    box.appendChild(d);
    while (box.children.length > 4) box.firstChild!.remove();
    setTimeout(() => d.remove(), ms);
  }

  // ------------------------------------------------------------------ tooltips
  private hudTips = new Map<string, () => string>();
  private tipCache = new Map<string, () => string>();
  private tipId = 0;
  /** Shift held: tooltips show the full comparison and stay pinned. */
  private tipShift = false;
  private tipShown: { id: string; x: number; y: number } | null = null;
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
    tip.innerHTML = fn();
    tip.style.display = 'block';
    // (positions inside #ui are in its own, zoomed units: window pixels divided by the interface size)
    const z = uiScale();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const at = placeTip(x / z, y / z, w, h, window.innerWidth / z, window.innerHeight / z);
    tip.style.left = at.left + 'px';
    tip.style.top = at.top + 'px';
  }
  /** A place named in chat: its zone, and the way from you once it is on your map. */
  private placeTip(key: string): string {
    const h = placeHint(this.g, key);
    if (!h) return '';
    return `<div class="nm gold">📍 ${escapeHtml(h.name)}</div>${h.lines.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}${h.ping ? `<div class="dim fs-xs" style="margin-top:3px">${keyHints('Click: show it on the minimap')}</div>` : ''}`;
  }
  hideTip() {
    this.tipShown = null;
    $('#tip').style.display = 'none';
  }

  itemTip(it: Item, extra = ''): string {
    const b = BASE[it.base];
    const pick = pickCompareTarget(it, [this.g.p.equip[b.slot]]);
    const req = this.g.equipReq(it);
    const pw = itemPower(it);
    const rc = itemColor(it);
    return `<div class="nm" style="color:${rc}">${escapeHtml(it.name)}</div>
      <div class="tip-sub"><span class="tip-rar" style="color:${rc};border-color:${rc}">${itemRarityName(it)}</span> ${SLOT_NAMES[b.slot]}${b.weapon ? ' · ' + b.weapon : ''} · iLvl ${it.ilvl}</div><hr>
      ${it.dmg ? `<div class="base">${it.dmg} Damage${b.speed ? ` · ${b.speed}s` : ''}${b.range && b.range > 2 ? ` · range ${b.range}` : ''}</div>` : ''}
      ${it.armor ? `<div class="base">${it.armor} Armor</div>` : ''}
      ${it.hp ? `<div class="base">+${it.hp} Max Health</div>` : ''}
      ${it.affixes.map((a) => `<div class="aff">${affixText(a.stat, a.value)}${a.stat === it.virtue ? ' <span class="virtue">✦ virtue</span>' : a.stat === it.grain ? ' <span class="grain">≋ grain</span>' : ''}</div>`).join('')}
      ${isBroken(it) ? '<div class="bad">Broken — gives no stats until repaired</div>' : ''}
      ${this.specialTip(it)}
      <hr><div class="${this.g.level('combat') >= req ? 'dim' : 'bad'}">Requires Combat ${req}</div>
      <div class="${isBroken(it) ? 'bad' : durability(it) / maxDurability(it) < 0.25 ? 'bad' : 'dim'}">Durability ${Math.ceil(durability(it))}/${maxDurability(it)}</div>
      <div class="dim">Power ${pw} · Est. value ${fmtGold(itemValue(it))}</div>
      ${it.crafter ? `<div class="dim">Crafted by ${escapeHtml(it.crafter)}</div>` : ''}
      ${pick.isEquipped ? '<div class="dim">Equipped</div>' : this.compareTip(it, pick.target, pick.why)}${extra ? `<div class="tip-keys">${keyHints(extra)}</div>` : ''}`;
  }

  /**
   * "vs equipped" block: one-line verdict, then the per-stat gains (green +) and losses (red −) in an aligned
   * value | stat grid. Compact by default; holding Shift (or any touch screen) shows every change and the power swap.
   */
  private compareTip(it: Item, eq: Item | undefined, why = ''): string {
    const c = compareGear(it, eq);
    const cls = c.verdict === 'upgrade' ? 'good' : c.verdict === 'downgrade' ? 'bad' : 'dim';
    const mark = c.verdict === 'upgrade' ? '▲' : c.verdict === 'downgrade' ? '▼' : '◆';
    const who = eq ? `<span style="color:${itemColor(eq)}">${escapeHtml(eq.name)}</span>` : `<span class="dim">nothing equipped</span>`;
    const touch = isTouchDevice();
    const full = this.tipShift || touch;
    const max = full ? Infinity : 4;
    const rows = c.deltas
      .slice(0, max)
      .map((d) => {
        const p = deltaParts(d.stat, d.delta);
        const c = d.delta > 0 ? 'good' : 'bad';
        return `<span class="${c}">${d.delta > 0 ? '▲' : '▼'}</span><span class="cv ${c}">${p.value}</span><span class="cl">${escapeHtml(p.label)}</span>`;
      })
      .join('');
    const hidden = c.deltas.length - Math.min(c.deltas.length, max);
    const pw = full && eq ? `<div class="dim">Power ${Math.round(itemPower(eq))} → ${Math.round(itemPower(it))}</div>` : '';
    const hint = touch ? '' : full ? '<div class="tip-hint">Shift held · tooltip pinned</div>' : `<div class="tip-hint">${hidden ? `…${hidden} more · ` : ''}Hold Shift: full comparison</div>`;
    const tag = why ? ` <span class="dim">(${why})</span>` : '';
    return `<div class="tip-cmp${full ? ' full' : ''}"><div class="dim">vs ${who}${tag}</div><div class="${cls}"><b>${mark} ${escapeHtml(c.summary)}</b></div>${rows ? `<div class="tip-deltas">${rows}</div>` : ''}${pw}${hint}</div>`;
  }

  /** Unique power + lore, or set pieces and bonuses. */
  private specialTip(it: Item): string {
    const u = uniqueTip(it);
    if (u) return `<div class="good" style="color:#f5d76e">✦ ${escapeHtml(u.power)}</div><div class="dim" style="font-style:italic">${escapeHtml(u.lore)}</div>`;
    const owned = [...this.g.p.inv, ...this.g.p.stash].flatMap((e) => (e && e.kind === 'item' ? [e.item] : []));
    const st = setTip(it, this.g.p.equip, owned);
    if (!st) return '';
    const mark = { equipped: ['✔', '#a6f04a'], owned: ['◇', '#d8d8d8'], missing: ['·', '#777'] } as const;
    return `<hr><div style="color:#a6f04a">${escapeHtml(st.name)}</div>
      ${st.pieces.map((p) => `<div style="color:${mark[p.state][1]}">${mark[p.state][0]} ${escapeHtml(p.name)}${p.state === 'owned' ? ' <span class="dim">(in bags/vault)</span>' : ''}</div>`).join('')}
      ${st.bonuses.map((b) => `<div style="color:${b.active ? '#a6f04a' : '#777'}">(${b.n}) ${b.lines.map(escapeHtml).join(', ')}</div>`).join('')}
      <div class="dim" style="font-style:italic">${escapeHtml(setLore(it))}</div>`;
  }

  matTip(id: string, extra = ''): string {
    const m = MAT[id];
    const mk = this.g.s.market;
    const heal = (m.heal ? `<div class="good">Heals ${m.heal} health</div>` : '') + (m.buff ? `<div class="good">${BUFF_LABELS[m.buff.stat].replace('{v}', String(m.buff.value))} for ${fmtDuration(m.buff.dur)}</div>` : '') + (m.edge ? `<div class="good">Edge: +${m.edge.value}% Damage for ${fmtDuration(m.edge.dur)} (+${m.edge.value * 2}% against elites and bosses)</div>` : '');
    const lore = LORE_BY_CURIO[id];
    const curio = lore
      ? `<div class="fs-xs" style="color:${LORE_COLOR};margin-top:4px">A curio from ${lore.from}. Set it on the curio shelf under your croft's trophy wall, or sell it to the collector at General Goods (${collectorPrice(id)}g).</div>`
      : '';
    return `<div class="nm" style="color:${m.color}">${matIcon(m.id)} ${m.name}</div><div class="dim">${lore ? `Curio · ${SKILL_BY_ID[curioSkill(id) ?? 'logging'].name}` : `Tier ${m.tier} material`}</div><hr>
      <div>${m.desc}</div>${heal}${curio}${sourcesLine(sourcesOf(this.g.p, id))}<hr>
      <div class="dim">Market: ~${fmtGold(Math.round(avgPrice(mk, id, this.g.now) * 10) / 10)} · Vendor: ${this.g.matVendorPrice(id)}g</div>${keyHints(extra)}`;
  }

  // ------------------------------------------------------------------ context menu
  ctxMenu(x: number, y: number, items: [string, () => void][]) {
    const el = $('#ctx');
    const since = performance.now();
    el.innerHTML = '';
    for (const [label, fn] of items) {
      const d = document.createElement('div');
      d.textContent = label;
      d.onclick = (e) => {
        e.stopPropagation();
        if (performance.now() - since < MENU_CALM) return; // (the second of a double-click, never meant for a line of it)
        this.hideCtx();
        fn();
      };
      el.appendChild(d);
    }
    this.hideTip();
    el.style.display = 'block';
    const z = uiScale();
    const at = placeMenu(x / z, y / z, el.offsetWidth, el.offsetHeight, window.innerWidth / z, window.innerHeight / z);
    el.style.left = at.left + 'px';
    el.style.top = at.top + 'px';
  }
  hideCtx() {
    $('#ctx').style.display = 'none';
  }

  // ------------------------------------------------------------------ chat
  private chatLine(m: ChatMsg): string {
    const mins = Math.floor((this.g.now % 86400) / 60);
    const ts = `<span class="t">${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}</span>`;
    if (m.plr) return playerLineHtml(m, this.g.p.name, ts);
    const txt = placesHtml(m.text).replace(/\[([^\]]+)\]/g, `<b style="color:${m.color ?? '#fff'}">[$1]</b>`);
    if (m.kind === 'system' || m.kind === 'event' || m.kind === 'loot') return `<div class="sys" style="${m.color ? `color:${m.color};font-style:normal` : ''}">${ts}${txt}</div>`;
    if (m.kind === 'whisper') return `<div class="wh">${ts}${m.out ? `To <span class="n" data-name="${escapeHtml(m.from)}">[${escapeHtml(m.from)}]</span>` : `<span class="n" data-name="${escapeHtml(m.from)}">[${escapeHtml(m.from)}]</span> whispers`}: ${txt}</div>`;
    if (m.kind === 'me') return `<div>${ts}<span class="me">[${escapeHtml(m.from)}]</span>: ${txt}</div>`;
    if (m.kind === 'guild') return `<div class="guild" style="color:${m.color ?? '#9fe07a'}">${ts}[Guild] <span class="n" data-name="${escapeHtml(m.from)}">[${escapeHtml(m.from)}]</span>: ${txt}</div>`;
    if (m.kind === 'party') return `<div class="party" style="color:${m.color ?? '#8fe3c8'}">${ts}[Party] ${guildTagHtml(this.g, m.from)}<span class="n" data-name="${escapeHtml(m.from)}">[${escapeHtml(m.from)}]</span>: ${txt}</div>`;
    return `<div class="${m.kind === 'trade' ? 'trade' : ''}">${ts}${guildTagHtml(this.g, m.from)}<span class="n" data-name="${escapeHtml(m.from)}">[${escapeHtml(m.from)}]</span>: ${txt}</div>`;
  }
  private passes(m: ChatMsg) {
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
    log.insertAdjacentHTML('beforeend', this.chatLine(m));
    while (log.children.length > 150) log.firstChild!.remove();
    if (atBottom) log.scrollTop = log.scrollHeight;
  }
  /** Show the chat box's idle (light) state and the folded Chat button's unread count; touches the DOM on change. */
  private syncChatIdle() {
    const chat = $('#chat');
    const idle = chatIsIdle(this.chatIdle);
    if (chat.classList.contains('idle') !== idle) {
      chat.classList.toggle('idle', idle);
      const log = $('#chatlog');
      log.scrollTop = log.scrollHeight;
    }
    setBadge(chat.querySelector('.chat-fold'), unreadBadge(this.chatIdle));
  }
  private rebuildChat() {
    const log = $('#chatlog');
    log.innerHTML = this.g.chat.filter((m) => this.passes(m)).map((m) => this.chatLine(m)).join('');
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
      // (a server's page runs no Game.update, which leads the road's arrow elsewhere)
      if (this.g.remoteOp) this.g.world.guide?.update(this.g.p.x, this.g.p.y, this.g.now);
      this.fingerpost.update();
      if (this.dirty.inv && $('#inv').classList.contains('open')) this.renderInv();
      if (this.dirty.char && $('#char').classList.contains('open')) this.renderChar();
      if (this.dirty.skills && $('#skills').classList.contains('open')) this.renderSkills();
      if (this.dirty.goals) this.renderGoals();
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

  private realmTimer = 0;
  private hudHp = 1;
  private zoneHtml = '';
  private hudXp = 0;
  private hudXpKey = '';
  /** Set by an XP gain: the HUD's XP bar glints once on its next refresh. */
  private xpGain = false;
  private fieldTimer = 0;
  private mapTimer = 0;
  /** Hover text of the HUD's XP bar: the skill being trained and exactly how far its next level is. */
  private xpTip(): string {
    const id = this.hudSkillId as keyof typeof SKILL_BY_ID;
    const sk = SKILL_BY_ID[id];
    const lp = levelProgress(this.g.p.xp[id]);
    const fmt = (n: number) => Math.floor(n).toLocaleString('en-US');
    const next = `<div>${skillXpLine(lp, fmt)}</div>`;
    const rate = xpRateLine(this.xpRate.perHour(id, this.g.now), lp.need - lp.cur, fmt);
    return `<div class="nm gold">${sk.icon} ${sk.name} ${lp.level}</div>${next}${rate ? `<div class="dim">${rate}</div>` : ''}<div class="dim">${this.pinnedSkill ? 'Pinned from the skills panel (tap its row again to unpin).' : 'Shows the last skill you trained.'} Total level ${totalLevel(this.g.p.xp)}.</div>`;
  }

  private updateHud() {
    const g = this.g;
    const p = g.p;
    hudText('#pf-name', p.name);
    const name = $('#pf-name');
    if (name.title !== p.name) name.title = p.name;
    hudText('#pf-lvl', `Combat ${g.level('combat')}`);
    const hpPct = Math.max(0, p.hp / g.stats.maxHp);
    $('#pf-hp').style.width = hpPct * 100 + '%';
    // the chip trails behind a hit, then drains; heals and level-ups snap without sliding backwards
    const chip = $('#pf-hpc');
    chip.classList.toggle('snap', hpPct >= this.hudHp);
    chip.style.width = hpPct * 100 + '%';
    this.hudHp = hpPct;
    hudText('#pf-hpt', `${Math.ceil(Math.max(0, p.hp))} / ${g.stats.maxHp}`);
    const hs = this.hudSkillId;
    const lp = levelProgress(p.xp[hs as keyof typeof p.xp]);
    const xpEl = $('#pf-xp');
    const xpKey = hs + ':' + lp.level;
    xpEl.classList.toggle('snap', xpKey !== this.hudXpKey || lp.pct < this.hudXp);
    xpEl.style.width = lp.pct * 100 + '%';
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
    hudText('#pf-xpt', `${sk.icon} ${sk.name} ${lp.level} · ${lp.need ? `${Math.floor(lp.pct * 100)}%` : 'max'}`);
    hudText('#pf-gold', '💰 ' + fmtGold(Math.floor(p.gold)));
    const z = ZONES[g.world.zoneAt(p.x, p.y)];
    // (a chunked realm, R1.5: the hub or land and its district's band)
    const band = g.world.placeName ? g.world.bandAt(p.x, p.y) : null;
    const zone = g.delve ? g.zoneName() : band ? `${g.zoneName()} <span class="dim fs-xs">(${band[0]}-${band[1]})</span>` : `${z.name}${z.id ? ` <span class="dim fs-xs">(${z.minLevel}-${z.maxLevel})</span>` : ''}`;
    if (this.zoneHtml !== zone) {
      $('#zone').innerHTML = zone;
      this.zoneHtml = zone;
    }
    const on = g.sim.onlineCount();
    hudText('#online', `${on + 1} adventurers online`);
    updateSeasonHud(g, $('#season'));
    // menu badges: full bags; on phones they roll up to the Menu button
    setBadge($('#menubar [data-open="inv"]'), freeSlots(p.inv) ? null : '!');
    // the Questbook's entry shows once the book is open; "!" for its welcome page and new offers
    const qb = $('#menubar [data-open="quests"]');
    const qOpen = bookOpen(g);
    if ((qb.style.display === 'none') === qOpen) qb.style.display = qOpen ? '' : 'none';
    setBadge(qb, bookBadge(g));
    this.menu.sync();
    this.mapTimer -= 0.1;
    if (this.mapTimer <= 0 || this.r.pinging) {
      this.mapTimer = 0.25;
      this.r.drawMinimap($<HTMLCanvasElement>('#minimap'));
      updateDayHud($<HTMLCanvasElement>('#daysky'), g.delve ? null : this.r.dayOverride ?? dayPhase(g.wallClock()), moonLine(g.wallClock()));
      if ($('#bigmap').classList.contains('open')) this.r.drawMinimap($<HTMLCanvasElement>('#bigmapc'), true);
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
      rb.innerHTML = `<div class="title" style="color:#ff8fe8">Rift: ${escapeHtml(R.bossName)} <span class="dim">Lv ${R.level}</span></div>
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
    else if (a?.type === 'attack') at = `Fighting ${a.monster.name} (Lv ${a.monster.level})`;
    hudText('#actionbar', at);
    if (KILN_OPEN) this.aimBar();
    this.realmTimer -= 0.1;
    if (this.realmTimer <= 0 && $('#realm').classList.contains('open')) {
      this.realmTimer = 2;
      this.renderRealm();
    }
  }

  private aimHtml = '';
  /** What a gatherer is after: the chips are written again only when what they say changes. */
  private aimBar() {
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

  private renderHotbar: () => void;

  // ------------------------------------------------------------------ goals
  /**
   * First-visit intros: every half second, the nearest new station within reach joins the queue (once the first
   * goals are behind the player, so the opening path speaks alone); the queue shows one card at a time in the goal
   * card's own slot, never while a toast is up or right after a goal changed. A key or gesture that would help now
   * (game/keyhints.ts) waits behind the place one stands by, and never shows under an open window.
   */
  private introTick(dt: number) {
    this.introClock += dt;
    this.introScan -= dt;
    const busy = $('#toasts').children.length > 0;
    if (this.introScan <= 0) {
      this.introScan = 0.5;
      const done = this.g.p.goalsDone.length;
      const d = done >= 2 ? introNear(this.g) : null;
      // (the third goal sends one into the town: its people are told of on the way in)
      const place = d && (done >= 3 || d === FOLK_INTRO) ? d.id : null;
      const hint = this.hintScan();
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

  private hintHp = 0;
  private hurtAt = -Infinity;
  private zoom0 = 0;
  /** What the player has been doing since the last look, and the key or gesture that would help them now (null: none). */
  private hintScan() {
    const g = this.g;
    if (g.p.hp < this.hintHp - 0.5) this.hurtAt = this.introClock;
    this.hintHp = g.p.hp;
    if (g.path.length || g.keys.x || g.keys.y) this.learnt('walk');
    if (this.r.zoom !== (this.zoom0 ||= this.r.zoom)) this.learnt('zoom');
    if (this.chatFocused || document.querySelector('.modal-back, #ui .panel.open, #bigmap.open, #realmmap.open, #menubar.open')) return null;
    const near = (x: number, y: number) => Math.hypot(x - g.p.x, y - g.p.y) < 14;
    const marked = telegraphs(g).length > 0 || g.monsters.some((m) => !m.dead && near(m.x, m.y) && windingUp(g.now, m));
    return hintNow(g, { open: this.introClock, sinceHurt: this.introClock - this.hurtAt, marked });
  }

  /** The player just did what the key hint `id` teaches: it is not told any more, and leaves at once if it is up. */
  learnt(id: string) {
    const key = `key:${id}`;
    if (this.introShown === key) (this.introQ.dismiss(), this.introTick(0));
    if (introSeen(this.g.s, 'card', key)) return;
    markIntro(this.g.s, 'card', key);
    this.introQ.drop(key);
  }

  private goalsHtml = '';
  private renderGoals() {
    this.dirty.goals = false;
    const g = this.g;
    const next = currentGoal(g.p.goalsDone);
    const el = $('#goals');
    const key = this.introShown ? KEY_HINT[this.introShown] : null;
    const intro = this.introShown ? INTRO[this.introShown] ?? key : null;
    el.classList.toggle('intro', !!intro);
    if (intro) {
      el.style.display = 'block';
      this.goalsHtml = '';
      el.innerHTML = `<div class="g-title">${intro.icon} ${escapeHtml(intro.name)} <span class="intro-new">${intro.tag ?? 'New place'}</span></div><div>${key ? escapeHtml(hintWords(key, matchMedia('(pointer: coarse)').matches, phoneLayout())) : keyHints(escapeHtml(intro.card))}</div><div class="dim fs-xs" style="margin-top:3px">${keyHints('Click to dismiss')}</div>`;
      el.onclick = () => (this.introQ.dismiss(), this.introTick(0));
      return;
    }
    // the guided goal keeps the slot; a pinned quest is a second line under it, or takes the slot once the path is done
    const hq = hudQuest(g);
    const keyHint = isTouchDevice() ? '' : ' (J)';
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
      ? `<div class="g-title">🎯 ${next.title}${tally ? ` <span class="g-n">${tally}</span>` : ''}</div><div>${keyHints(next.hint)}</div><div class="dim" style="margin-top:3px">Reward: ${next.reward}g · ${count.done}/${count.of} done</div>${quest}`
      : quest;
    if (html !== this.goalsHtml) {
      el.innerHTML = html;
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

  // ------------------------------------------------------------------ inventory
  renderInv() {
    this.dirty.inv = false;
    const g = this.g;
    const el = $('#inv');
    const cells = g.p.inv
      .map((e, i) => {
        if (!e) return `<div class="cell" data-i="${i}"></div>`;
        if (e.kind === 'mat') {
          const tip = this.regTip(() => this.matTip(e.id, `<div class="dim" style="margin-top:4px">${MAT[e.id].buff ? 'Click: drink · ' : MAT[e.id].edge ? 'Click: hone your weapon · ' : MAT[e.id].mend ? 'Click: mend your worn gear · ' : LURE_ZONE[e.id] ? 'Click: use · ' : MAT[e.id].heal ? (e.id.startsWith('pot_') ? 'Click: drink · ' : 'Click: eat · ') : ''}Right-click: options</div>`));
          return `<div class="cell" draggable="true" data-i="${i}" data-tip="${tip}">${matIcon(e.id)}<span class="q">${fmtNum(e.qty)}</span><span class="tier">${MAT[e.id].tier}</span></div>`;
        }
        const tip = this.regTip(() => this.itemTip(e.item, `<div class="dim" style="margin-top:4px">Click: equip · Right-click: options</div>`));
        return `<div class="cell r${e.item.rarity}${cellX(e.item)}" draggable="true" data-i="${i}" data-tip="${tip}">${BASE[e.item.base].icon}<span class="tier">${e.item.ilvl}</span></div>`;
      });
    const size = bagSize(g.p.inv);
    const pouch = cells.length > size ? `<div class="dim fs-xs" style="grid-column:1/-1;margin-top:6px">Pouch</div>${cells.slice(size).join('')}` : '';
    el.innerHTML = `<h2 class="title">Bags <span class="sub">${g.freeSlots()} free</span><button class="x" data-close>✕</button></h2>
      <div class="grid" id="bgrid">${cells.slice(0, size).join('')}${pouch}</div>
      <div class="row" style="margin-top:8px"><span class="gold">💰 ${fmtGold(Math.floor(g.p.gold))}</span><span class="spacer"></span><button id="sortinv">Sort</button></div>`;
    ($('[data-close]', el) as HTMLElement).onclick = () => this.toggle('inv', false);
    ($('#sortinv', el) as HTMLElement).onclick = () => {
      act(g, 'sortBags');
      this.dirty.inv = true;
    };
    const bg = $('#bgrid', el) as HTMLElement;
    bg.ondragover = (ev) => this.stationKind === 'vault' && ev.dataTransfer?.types.includes('text/hm-vault') && ev.preventDefault();
    bg.ondrop = (ev) => {
      const s = ev.dataTransfer?.getData('text/hm-vault');
      if (!s || this.stationKind !== 'vault') return;
      ev.preventDefault();
      g.stashWithdraw(+s);
    };
    el.querySelectorAll<HTMLElement>('.cell[data-i]').forEach((c) => {
      const i = +c.dataset.i!;
      c.ondragstart = (ev) => {
        if (this.stationKind !== 'vault' || !g.p.inv[i]) return ev.preventDefault();
        this.hideTip();
        ev.dataTransfer?.setData('text/hm-bag', String(i));
      };
      c.onclick = (ev) => {
        const e = g.p.inv[i];
        if (!e) return;
        if (ev.shiftKey && this.stationKind === 'vendor') return g.sellToVendor(i);
        // at a counter a click asks what to do with it (sell it, first of all); a log used to do nothing, and food was eaten
        if (this.stationKind === 'vendor' || this.stationKind === 'market') return c.oncontextmenu!(ev);
        if (this.stationKind === 'vault') return (noteStore(g, i), g.stashDeposit(i), this.hideTip());
        if (this.stationKind === 'homestead' && e.kind === 'mat' && isCurio(e.id) && !shelfBlock(g, e.id)) return (act(g, 'setOnShelf', e.id), this.hideTip());
        if (this.stationKind === 'homestead' && e.kind === 'mat' && storeRoom(g, e.id) > 0) return (act(g, 'storeMat', e.id), this.hideTip());
        if (this.stationKind === 'runestone' && e.kind === 'item') return (this.enchant.select(i), this.hideTip());
        if (e.kind === 'item') g.equip(i);
        else if (MAT[e.id].heal || MAT[e.id].buff || MAT[e.id].edge || MAT[e.id].mend || LURE_ZONE[e.id]) g.useConsumable(i);
        this.hideTip();
      };
      c.oncontextmenu = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        this.hideTip();
        const e = g.p.inv[i];
        if (!e) return;
        const opts: [string, () => void][] = [];
        if (e.kind === 'item') opts.push(['Equip', () => g.equip(i)]);
        if (e.kind === 'mat' && MAT[e.id].heal) opts.push(['Eat', () => g.eat(i)]);
        if (e.kind === 'mat' && MAT[e.id].buff) opts.push([MAT[e.id].verb ?? 'Drink', () => g.drink(i)]);
        if (e.kind === 'mat' && MAT[e.id].edge) opts.push(['Hone weapon', () => g.useConsumable(i)]);
        if (e.kind === 'mat' && LURE_ZONE[e.id]) opts.push(['Use', () => g.useConsumable(i)]);
        if (e.kind === 'mat' && MAT[e.id].mend) opts.push(['Mend gear', () => g.useConsumable(i)]);
        if (g.nearStation('vault', 4.5)) opts.push(['Store in Vault', () => (noteStore(g, i), g.stashDeposit(i))]);
        if (e.kind === 'mat' && isCurio(e.id) && nearCroft(g) && !shelfBlock(g, e.id)) opts.push(['Set on the curio shelf', () => act(g, 'setOnShelf', e.id)]);
        if (e.kind === 'mat' && nearCroft(g) && storeRoom(g, e.id) > 0) opts.push(['Store in storehouse', () => act(g, 'storeMat', e.id)]);
        if (e.kind === 'mat' && isCurio(e.id) && nearCollector(g)) opts.push([`Sell to the collector (${collectorPrice(e.id)}g)`, () => act(g, 'sellToCollector', e.id, 1)]);
        if (g.nearStation('vendor', 3.5)) {
          if (e.kind === 'item') opts.push([`Sell to vendor (${vendorPrice(e.item)}g)`, () => g.sellToVendor(i)]);
          else {
            opts.push([`Sell stack to vendor (${g.matVendorPrice(e.id) * e.qty}g)`, () => g.sellToVendor(i)]);
            opts.push([`Sell all to vendor`, () => g.sellToVendor(i, true)]);
          }
        }
        if (g.nearStation('market', 4)) {
          if (e.kind === 'item') opts.push(['List on Trading Post…', () => this.listDialog(i)]);
          else
            opts.push([
              'Sell on Trading Post…',
              () => {
                this.mk.tab = 'commodities';
                this.pickGood(e.id);
                this.dirty.station = true;
              },
            ]);
        }
        opts.push(['Destroy', () => this.confirmDestroy(i)]);
        // (a click made with the keyboard has no place of its own: the item's)
        const at = c.getBoundingClientRect();
        this.ctxMenu(ev.clientX || at.left + at.width / 2, ev.clientY || at.top + at.height / 2, opts);
      };
    });
  }

  private confirmDestroy(i: number) {
    const e = this.g.p.inv[i];
    if (!e) return;
    const name = e.kind === 'item' ? e.item.name : `${e.qty}x ${MAT[e.id].name}`;
    this.modal(`<h2 class="title">Destroy?</h2><p>Permanently destroy <b>${escapeHtml(name)}</b>?</p><div class="row"><span class="spacer"></span><button data-no>Cancel</button><button class="danger" data-yes>Destroy</button></div>`, (m, close) => {
      ($('[data-no]', m) as HTMLElement).onclick = close;
      ($('[data-yes]', m) as HTMLElement).onclick = () => {
        act(this.g, 'destroySlot', i);
        close();
      };
    });
  }

  private listDialog(i: number) {
    const e = this.g.p.inv[i];
    if (!e || e.kind !== 'item') return;
    const it = e.item;
    const similar = this.g.s.market.listings.filter((l) => l.item.base === it.base && l.item.rarity === it.rarity && Math.abs(l.item.ilvl - it.ilvl) <= 5).map((l) => l.price);
    const sug = similar.length ? Math.round(similar.sort((a, b) => a - b)[Math.floor(similar.length / 2)]) : itemValue(it);
    this.modal(
      `<h2 class="title">List on the Trading Post</h2><p style="color:${itemColor(it)}">${escapeHtml(it.name)}</p>
      <p class="dim">Similar listings: ${similar.length ? `${similar.length}, median ${fmtGold(sug)}` : 'none'} · Estimated value ${fmtGold(itemValue(it))}<br>A ${Math.round(LISTING_TAX * 100)}% fee is taken when it sells.</p>
      <div class="row">Price <input type="number" id="lp" value="${sug}" min="1" style="width:120px"><span class="spacer"></span><button data-no>Cancel</button><button class="primary" data-yes>List</button></div>`,
      (m, close) => {
        ($('[data-no]', m) as HTMLElement).onclick = close;
        ($('[data-yes]', m) as HTMLElement).onclick = () => {
          const raw = +($('#lp', m) as HTMLInputElement).value;
          if (!Number.isFinite(raw) || raw <= 0) return this.toast('Enter a valid price', '#ff8080');
          const price = Math.max(1, Math.round(raw));
          if (this.g.p.inv[i] !== e) return close();
          act(this.g, 'listGear', i, price);
          this.toast(`Listed for ${fmtGold(price)}`);
          close();
        };
      },
    );
  }

  // ------------------------------------------------------------------ character
  renderChar() {
    this.dirty.char = false;
    const g = this.g;
    const st = g.stats;
    const el = $('#char');
    const order: Slot[] = ['head', 'amulet', 'ring', 'weapon', 'chest', 'offhand', 'hands', 'legs', 'feet'];
    const cells = order
      .map((s) => {
        const it = g.p.equip[s];
        if (!it) {
          // monster lore: an empty slot tells which beasts are known to favour a piece for it
          const favour = favourLine(favouring(g.p, s));
          const hint = favour ? ` data-tip="${this.regTip(() => `<div class="nm">${SLOT_NAMES[s]}</div>${favour}`)}"` : '';
          return `<div class="cell empty"${hint}><span class="lbl">${SLOT_NAMES[s]}</span></div>`;
        }
        const tip = this.regTip(() => this.itemTip(it, `${favourLine(favouring(g.p, s))}<div class="dim" style="margin-top:4px">Click: unequip</div>`));
        // worn gear reads at a glance: its name (in its rarity's colour) under the icon; empty slots keep the slot's name
        return `<div class="cell r${it.rarity}${cellX(it)}" data-s="${s}" data-tip="${tip}"><span class="ic">${BASE[it.base].icon}</span><span class="nm" style="color:${itemColor(it)}">${escapeHtml(it.name)}</span></div>`;
      })
      .join('');
    const rows: [string, string][] = [
      ['Combat level', String(g.level('combat'))],
      ['Max health', String(st.maxHp)],
      ['Damage per hit', st.dmg.toFixed(1)],
      ['Attack interval', st.atkInterval.toFixed(2) + 's'],
      ['Damage / second', (st.dmg / st.atkInterval).toFixed(1)],
      ['Weapon', `${st.weapon} (range ${st.range})`],
      ['Armor', String(Math.round(st.armor))],
      ['Critical chance', st.crit.toFixed(1) + '%'],
      ['Critical damage', '+' + st.critDmg.toFixed(0) + '%'],
    ];
    const opt: [string, number, string][] = [
      ['Life per hit', st.lifeOnHit, ''],
      ['Health / sec', st.regen, ''],
      ['Movement speed', st.moveSpeed, '%'],
      ['Gold found', st.goldFind, '%'],
      ['Item rarity', st.magicFind, '%'],
      ['Experience', st.xpGain, '%'],
      ['Gathering speed', st.gatherSpeed, '%'],
      ['Double harvest', st.gatherYield, '%'],
      ['Save materials', st.craftSave, '%'],
      ['Evasion', Math.min(EVASION_CAP, st.evasion ?? 0), '%'],
    ];
    for (const [k, v, u] of opt) if (v) rows.push([k, '+' + (Math.round(v * 10) / 10) + u]);
    const s = g.p.stats;
    const ttl = shownTitle(g.s);
    el.innerHTML = `<h2 class="title">${escapeHtml(g.p.name)}${ttl ? ` <span class="sub" style="color:#ffcf6a">✦ ${escapeHtml(ttl)}</span>` : ''}<button class="x" data-close>✕</button></h2>
      <div class="equip">${cells}</div>
      <div class="statlist">${rows.map(([k, v]) => `<span class="dim">${k}</span><span>${v}</span>`).join('')}</div>
      ${this.attuneHtml()}
      <hr>
      <div class="statlist">
        <span class="dim">Monsters slain</span><span>${fmtNum(s.kills)}</span>
        <span class="dim">Deaths</span><span>${s.deaths}</span>
        <span class="dim">Resources gathered</span><span>${fmtNum(s.gathered)}</span>
        <span class="dim">Items crafted</span><span>${fmtNum(s.crafted)}</span>
        <span class="dim">Rifts sealed</span><span>${s.rifts}</span>
        <span class="dim">Deepest descent</span><span>${g.p.deepest ? `depth ${g.p.deepest}` : '—'}</span>
        <span class="dim">Stair checkpoint</span><span>${g.p.checkpoint ? `depth ${g.p.checkpoint}` : '—'}</span>
        <span class="dim">Gold earned</span><span>${fmtGold(s.goldEarned)}</span>
        <span class="dim">Time played</span><span>${fmtDuration(s.playSeconds)}</span>
      </div>`;
    ($('[data-close]', el) as HTMLElement).onclick = () => this.toggle('char', false);
    el.querySelectorAll<HTMLElement>('[data-s]').forEach((c) => (c.onclick = () => (g.unequip(c.dataset.s as Slot), this.hideTip())));
    el.querySelectorAll<HTMLElement>('[data-attune]').forEach(
      (b) =>
        (b.onclick = () => {
          if (act(g, 'pickAttunement', st.weapon, b.dataset.attune!) === 'ok') g.toast('Attunement chosen.', '#c9a0ff');
          this.hideTip();
          this.renderChar();
        }),
    );
    const rb = el.querySelector<HTMLElement>('[data-attune-reset]');
    if (rb)
      rb.onclick = () => {
        if (!act(g, 'resetAttunements', st.weapon)) g.toast('Not enough gold.', '#ff8080');
        else g.toast('Attunements cleared.', '#c9a0ff');
        this.renderChar();
      };
    el.querySelectorAll<HTMLElement>('[data-gattune]').forEach(
      (b) =>
        (b.onclick = () => {
          const [grp, id] = b.dataset.gattune!.split(':');
          if (act(g, 'pickGatherAttunement', grp as GatherGroup, id) === 'ok') g.toast('Attunement chosen.', '#9fe0a0');
          this.hideTip();
          this.renderChar();
        }),
    );
    el.querySelectorAll<HTMLElement>('[data-gattune-reset]').forEach(
      (b) =>
        (b.onclick = () => {
          if (!act(g, 'resetGatherAttunements', b.dataset.gattuneReset as GatherGroup)) g.toast('Not enough gold.', '#ff8080');
          else g.toast('Attunements cleared.', '#9fe0a0');
          this.renderChar();
        }),
    );
  }

  /** Rows of a tier tree (shared by combat and gathering attunements). */
  private treeRows(tiers: [AttuneNode, AttuneNode][], levels: number[], pts: number, picks: string[], color: string, attr: (n: AttuneNode) => string): string {
    return tiers
      .map((pair, t) => {
        const open = pts > t && picks.length === t;
        const nodes = pair
          .map((n) => {
            const chosen = picks[t] === n.id;
            const tip = this.regTip(() => `<div class="nm" style="color:${color}">${n.icon} ${n.name}</div><div>${n.desc}</div>${chosen ? '<div class="dim">Chosen</div>' : open ? `<div class="dim">${keyHints('Click to attune')}</div>` : ''}`);
            const style = chosen ? `border-color:${color};color:${color}` : picks[t] ? 'opacity:0.45' : '';
            return `<button class="small" style="flex:1;${style}" data-tip="${tip}" ${open ? attr(n) : 'disabled'}>${n.icon} ${n.name}</button>`;
          })
          .join('');
        return `<div class="row" style="gap:4px;margin:3px 0"><span class="dim fs-xs" style="width:34px">${pts > t ? 'T' + (t + 1) : 'Lv' + levels[t]}</span>${nodes}</div>`;
      })
      .join('');
  }

  /** Gathering attunement trees (one per craft group). */
  private gatherAttuneHtml(): string {
    const g = this.g;
    return (Object.keys(GATHER_TREES) as GatherGroup[])
      .map((grp) => {
        const tree = GATHER_TREES[grp];
        const lvl = gatherGroupLevel(g.p.xp, grp);
        const pts = gatherPoints(lvl);
        const picks = gatherPicks(g.p, grp);
        const cost = gatherResetCost(lvl);
        const reset = picks.length ? `<button class="small" data-gattune-reset="${grp}" ${g.p.gold < cost ? 'disabled' : ''}>Re-attune (${fmtGold(cost)})</button>` : '';
        const skills = tree.skills.map((s) => SKILL_BY_ID[s].name).join(', ');
        return `<div class="row fs-sm" style="margin-top:4px"><b style="color:#9fe0a0">${tree.name}</b><span class="dim fs-xs" style="margin-left:6px">${skills}</span><span class="spacer"></span><span class="dim">${picks.length}/${pts} points</span></div>
          ${this.treeRows(tree.tiers, GATHER_TIER_LEVELS, pts, picks, '#9fe0a0', (n) => `data-gattune="${grp}:${n.id}"`)}
          <div class="row">${reset}</div>`;
      })
      .join('');
  }

  /** Attunement tree for the wielded weapon family. */
  private attuneHtml(): string {
    const g = this.g;
    const fam = g.stats.weapon;
    const tree = ATTUNE_TREES[fam];
    const lvl = g.level('combat');
    const pts = attunePoints(lvl);
    const picks = attunePicks(g.p, fam);
    const rows = this.treeRows(tree.tiers, ATTUNE_TIER_LEVELS, pts, picks, '#c9a0ff', (n) => `data-attune="${n.id}"`);
    const cost = attuneResetCost(lvl);
    const reset = picks.length ? `<button class="small" data-attune-reset ${g.p.gold < cost ? 'disabled' : ''}>Re-attune (${fmtGold(cost)})</button>` : '';
    return `<hr>
      <div class="row fs-sm"><b style="color:#c9a0ff">Attunement: ${tree.name}</b><span class="spacer"></span><span class="dim">${picks.length}/${pts} points</span></div>
      <div class="dim fs-xs">Your ${fam} answers to a path. Points come with combat levels (${ATTUNE_TIER_LEVELS.join(', ')}); each weapon kind keeps its own choices.</div>
      ${rows}
      <div class="row">${reset}</div>
      <hr>
      <div class="dim fs-xs">Gathering attunements: points come with your best level in each group (${GATHER_TIER_LEVELS.join(', ')}).</div>
      ${this.gatherAttuneHtml()}`;
  }

  // ------------------------------------------------------------------ skills
  /** Monster lore: "Mark on map", the nearest ground of a kind, pinned as the wardens' tally pins its own. */
  private markBeast(kind: string) {
    const g = this.g;
    const hunt = townWire(g).hunts?.[kind]?.[0];
    const page = beastPage(g, kind);
    const { guide } = g.world;
    if (!hunt || !page || !guide?.setGround) return;
    const [, x, y, lo, hi] = hunt;
    guide.setGround({ x, y, name: page.name, band: [lo, hi] });
    guide.update(g.p.x, g.p.y, g.now);
    this.toast('Pinned. Follow the gold arrow.');
  }

  renderSkills() {
    this.dirty.skills = false;
    const g = this.g;
    const el = $('#skills');
    const rows = this.skillsTab === 'lore' ? '' : SKILLS.map((s) => {
      const lp = levelProgress(g.p.xp[s.id]);
      const on = s.id === this.hudSkillId;
      const pin = s.id === this.pinnedSkill;
      const tip = this.regTip(() => {
        const lq = levelProgress(g.p.xp[s.id]);
        const rate = xpRateLine(this.xpRate.perHour(s.id, g.now), lq.need - lq.cur, fmtNum);
        return `<div class="nm gold">${s.icon} ${s.name} ${lq.level}</div><div>${s.desc}</div><hr><div>${skillXpLine(lq, fmtNum)}</div>${rate ? `<div class="good">${rate}</div>` : ''}<div class="dim">Total: ${fmtNum(g.p.xp[s.id])} xp</div><div class="dim">${pin ? 'Pinned to your health frame. Click or tap to unpin.' : on ? 'Shown on your health frame (the last skill you trained). Click or tap to pin it there.' : 'Click or tap to pin it to your health frame.'}</div>${s.id === 'trapping' ? snareTipHtml(g) : ''}`;
      });
      const pct = skillPctLabel(lp);
      return `<button type="button" aria-pressed="${pin}" class="skill${on ? ' on' : ''}${pin ? ' pin' : ''}" data-pin="${s.id}" data-tip="${tip}"><span class="ic">${s.icon}</span><span style="flex:1"><span class="row"><span>${s.name}</span><span class="spacer"></span>${pin ? '<span class="sk-pin" aria-label="Pinned">📌</span>' : ''}${pct ? `<span class="sk-pct">${pct}</span>` : ''}<b>${lp.level}</b></span><span class="bar" style="height:7px"><i style="width:${lp.pct * 100}%"></i></span></span></button>`;
    }).join('');
    const tabs = `<div class="tabs2"><button data-sk="skills" class="${this.skillsTab === 'skills' ? 'on' : ''}">Skills</button><button data-sk="lore" class="${this.skillsTab === 'lore' ? 'on' : ''}">📜 Lore</button></div>`;
    const body =
      this.skillsTab === 'lore'
        ? loreHalvesHtml(this.loreHalf) +
          (this.loreHalf === 'beasts'
            ? beastTabHtml(beastLands(g), (kind) => beastPage(g, kind), (fn) => this.regTip(fn), this.loreView)
            : '<button data-ferry>♫ The ferryman’s box <span>Open ›</span></button>' + loreTabHtml(g, (fn) => this.regTip(fn), this.loreView))
        : `${rows}
      <ul class="sk-how fs-xs">${SKILL_HOWTO.map(([k, v]) => `<li><b>${k}</b> ${keyHints(v)}</li>`).join('')}</ul>`;
    // Live XP updates replace the markup. Restore only the control that already had focus.
    const focus = skillFocusSelector(el);
    const top = el.scrollTop;
    el.innerHTML = `<h2 class="title">Skills <span class="sub">Total level ${totalLevel(g.p.xp)}</span><button class="x" data-close>✕</button></h2>${tabs}${body}`;
    el.scrollTop = top;
    ($('[data-close]', el) as HTMLElement).onclick = () => this.toggle('skills', false);
    el.querySelectorAll<HTMLElement>('[data-sk]').forEach((b) => (b.onclick = () => ((this.skillsTab = b.dataset.sk as 'skills' | 'lore'), this.hideTip(), this.renderSkills())));
    el.querySelectorAll<HTMLElement>('[data-lore-half]').forEach((b) => (b.onclick = () => ((this.loreHalf = b.dataset.loreHalf as LoreHalf), this.hideTip(), this.renderSkills())));
    el.querySelectorAll<HTMLElement>('[data-beast-mark]').forEach((b) => (b.onclick = () => this.markBeast(b.dataset.beastMark!)));
    el.querySelectorAll<HTMLButtonElement>('[data-lore-view]').forEach(b => {
      b.onclick = () => {
        this.loreView = b.dataset.loreView as LoreView;
        this.hideTip();
        this.renderSkills();
      };
    });
    if (focus) el.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
    const box = el.querySelector<HTMLButtonElement>('[data-ferry]');
    if (box) box.onclick = () => { this.hideTip(); this.ferry.open(this, g); };
    el.querySelectorAll<HTMLElement>('[data-pin]').forEach(
      (row) =>
        (row.onclick = () => {
          g.s.settings.hudSkill = togglePin(this.pinnedSkill, row.dataset.pin!) ?? undefined;
          const sk = SKILL_BY_ID[row.dataset.pin as keyof typeof SKILL_BY_ID];
          this.toast(this.pinnedSkill ? `📌 ${sk.name} pinned to your health frame` : `${sk.name} unpinned: the frame follows your last skill`, undefined, 1800);
          this.hideTip();
          this.renderSkills();
          this.updateHud();
        }),
    );
  }

  // ------------------------------------------------------------------ realm
  renderRealm() {
    const g = this.g;
    const el = $('#realm');
    const agents = g.s.agents;
    const label: Record<string, string> = { grinder: 'Fighter', hunter: 'Hunter', gatherer: 'Gatherer', crafter: 'Artisan', merchant: 'Merchant', casual: 'Wanderer' };
    let body = '';
    if (this.realmTab === 'online') {
      const on = agents.filter((a) => a.online).sort((a, b) => g.sim.combatLevel(b) - g.sim.combatLevel(a));
      body = `${seasonRealmHtml(g)}${worldBossRealmHtml(g)}<table><tr><th>Name</th><th>Combat</th><th>Total</th><th class="nx">Style</th><th>Doing</th><th>Where</th></tr>
        <tr class="me"><td>${escapeHtml(g.p.name)}</td><td>${g.level('combat')}</td><td>${totalLevel(g.p.xp)}</td><td class="nx">—</td><td>—</td><td>${ZONES[g.world.zoneAt(g.p.x, g.p.y)].name}</td></tr>
        ${on.map((a) => `<tr><td>${guildTagHtml(g, a.name, a.id)}<span class="alink" data-agent="${a.id}">${escapeHtml(a.name)}</span>${!g.sim.mirrored && g.sim.parties.colorOf(a.id) ? ` <span class="alink" data-agent="${a.id}" title="Group: tap to ask to join" style="color:${g.sim.parties.colorOf(a.id)};text-decoration:none">◆</span>` : ''}</td><td>${g.sim.combatLevel(a)}</td><td>${totalLevel(a.xp)}</td><td class="dim nx">${label[a.personality]}</td><td>${a.task.ref === 'worldboss' ? 'World boss' : a.task.ref === 'gathering' ? 'At a gathering' : TASK_LABEL[a.task.kind] ?? ''}</td><td class="dim">${g.sim.mirrored ? escapeHtml(folkWhere(g, a.id)) : ZONES[g.world.zoneAt(a.x, a.y)].name}</td></tr>`).join('')}</table>`;
    } else if (this.realmTab === 'top') {
      const all = [
        ...agents.map((a) => ({ id: a.id, name: a.name, cl: g.sim.combatLevel(a), tl: totalLevel(a.xp), gold: a.gold, kills: a.kills, deep: a.deepest ?? 0, me: false, online: a.online })),
        { id: '', name: g.p.name, cl: g.level('combat'), tl: totalLevel(g.p.xp), gold: g.p.gold, kills: g.p.stats.kills, deep: g.p.deepest ?? 0, me: true, online: true },
      ];
      const board = (title: string, key: 'tl' | 'cl' | 'gold' | 'kills' | 'deep', fmt: (v: number) => string) => {
        const sorted = [...all].sort((a, b) => b[key] - a[key]);
        const rank = sorted.findIndex((x) => x.me) + 1;
        return `<div><div class="title sect">${title}</div><table>${sorted
          .slice(0, 10)
          .map((x, i) => `<tr class="${x.me ? 'me' : ''}"><td class="dim">${i + 1}</td><td>${x.id ? `<span class="alink" data-agent="${x.id}">${escapeHtml(x.name)}</span>` : escapeHtml(x.name)}${x.online ? '' : ' <span class="dim">·</span>'}</td><td style="text-align:right">${fmt(x[key])}</td></tr>`)
          .join('')}${rank > 10 ? `<tr class="me"><td>${rank}</td><td>${escapeHtml(g.p.name)}</td><td style="text-align:right">${fmt((all.find((x) => x.me) as any)[key])}</td></tr>` : ''}</table></div>`;
      };
      body = `<div class="boards">${board('Total level', 'tl', String)}${board('Combat', 'cl', String)}${board('Wealth', 'gold', (v) => fmtGold(v))}${board('Slayers', 'kills', fmtNum)}${board('Deepest delve', 'deep', (v) => (v ? String(v) : '—'))}</div>`;
    } else if (this.realmTab === 'guilds') {
      body = guildsTabHtml(g);
    } else if (this.realmTab === 'chronicle') {
      body = chronicleHtml(g);
    } else {
      const L = g.s.ledger;
      const totalGold = agents.reduce((s, a) => s + a.gold, 0) + g.p.gold;
      const rows = Object.entries(L.goldIn).map(([k, v]) => `<tr><td>${k}</td><td class="good" style="text-align:right">+${fmtGold(v)}</td></tr>`).join('') + Object.entries(L.goldOut).map(([k, v]) => `<tr><td>${k}</td><td class="bad" style="text-align:right">−${fmtGold(v)}</td></tr>`).join('') + `<tr><td>market fees</td><td class="bad" style="text-align:right">−${fmtGold(g.s.market.taxCollected)}</td></tr>`;
      body = econHtml(g, `<p class="dim">Gold held by all adventurers: ${fmtGold(totalGold)}</p><table>${rows}</table>`);
    }
    el.innerHTML = `<h2 class="title">The Realm of Hollowmarch<button class="x" data-close>✕</button></h2>
      <div class="tabs2"><button data-rt="online" class="${this.realmTab === 'online' ? 'on' : ''}">Online (${g.sim.onlineCount() + 1})</button><button data-rt="top" class="${this.realmTab === 'top' ? 'on' : ''}">Leaderboards</button><button data-rt="guilds" class="${this.realmTab === 'guilds' ? 'on' : ''}">Guilds</button><button data-rt="economy" class="${this.realmTab === 'economy' ? 'on' : ''}">Economy</button><button data-rt="chronicle" class="${this.realmTab === 'chronicle' ? 'on' : ''}">Chronicle</button></div>${body}`;
    if (this.realmTab === 'economy') bindEcon(el, g, () => this.renderRealm());
    if (this.realmTab === 'online') bindSeason(el, g, () => this.renderRealm());
    if (this.realmTab === 'guilds') bindGuilds(el, g, () => this.renderRealm(), (f) => (this.chatFocused = f));
    ($('[data-close]', el) as HTMLElement).onclick = () => this.toggle('realm', false);
    el.querySelectorAll<HTMLElement>('[data-rt]').forEach((b) => (b.onclick = () => ((this.realmTab = b.dataset.rt as any), this.renderRealm())));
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
    this.kilnDrawn = this.kilnLit = false;
    // (a resident's "Make it" at the yard is on its own tab, not the Kiln's)
    if (this.asked?.kind === 'yard') this.yardTab = 'yard';
    // its first opening: a plain-word line under the title, and no card for it any more (the window says it now)
    this.introSub = takePanelIntro(this.g.s, st.id) ? st.id : null;
    this.introQ.drop(st.id);
    if (this.introShown === st.id) (this.introQ.dismiss(), this.introTick(0));
    el.classList.add('open');
    const came = this.bagsCame || !$('#inv').classList.contains('open');
    this.toggle('inv', true);
    this.bagsCame = came;
    this.dirty.station = true;
    this.renderStation();
    this.markAsked();
  }

  private shutStation() {
    $('#station').classList.remove('open');
    this.stationKind = null;
    if (this.bagsCame) this.toggle('inv', false);
  }

  private renderStation() {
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
  private yardTab: 'yard' | 'kiln' = 'yard';
  private yardTabs(): string {
    if (!KILN_OPEN || this.g.chunked || this.stationKind !== 'yard') return '';
    const tab = (id: 'yard' | 'kiln') => `<button data-yt="${id}" class="${this.yardTab === id ? 'on' : ''}">${STATION_NAMES[id]}</button>`;
    return `<div class="tabs2">${tab('yard')}${tab('kiln')}</div>`;
  }
  private bindYardTabs(el: HTMLElement) {
    el.querySelectorAll<HTMLElement>('[data-yt]').forEach((b) => (b.onclick = () => ((this.yardTab = b.dataset.yt as 'yard' | 'kiln'), this.hideTip(), this.renderStation())));
  }
  private kilnShown(): boolean {
    return KILN_OPEN && (this.stationKind === 'kiln' || (this.stationKind === 'yard' && this.yardTab === 'kiln' && !this.g.chunked));
  }

  /** The Kiln's window stands in the shell (it is drawn again in place), and a ware was on its fire when it was drawn. */
  private kilnDrawn = false;
  private kilnLit = false;
  /** The Kiln's window (ui/kiln.ts), in the station window's shell. */
  private renderKiln() {
    const g = this.g;
    const lp = levelProgress(g.p.xp.kilncraft ?? 0);
    const title = `${STATION_NAMES[this.stationKind as StationId]} <span class="sub">${SKILL_BY_ID.kilncraft.name} ${g.level('kilncraft')} · ${Math.floor(lp.pct * 100)}%</span>`;
    const body = this.yardTabs() + kilnHtml(g);
    let el: HTMLElement;
    if (this.kilnDrawn) {
      el = $('#station');
      const focus = document.activeElement as HTMLButtonElement | null;
      const held = !!focus && el.contains(focus);
      patchHtml(el, this.shellHtml(title, body));
      // the button in hand is gone or resting (the fire was lit, it rang, it was drawn): on to the next thing to press
      if (held && (!focus.isConnected || focus.disabled)) (el.querySelector<HTMLElement>('.kiln button:not(:disabled):not([data-kclear])') ?? el.querySelector<HTMLElement>('.kiln'))?.focus({ preventScroll: true });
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
  private outpostStation(): Station | null {
    const st = this.g.openStation;
    return st?.site === 'outpost' ? st : null;
  }

  /** What stands in the station window: its header, and `body` under the lines every station can have. */
  private shellHtml(title: string, body: string): string {
    // (the yard's own line is about its stone, not about the Kiln on its second tab)
    return `<h2 class="title">${title}<button class="x" data-close>✕</button></h2><div class="body">${this.introSubHtml(this.kilnShown() ? 'kiln' : this.stationKind)}${body}</div>`;
  }

  private stationShell(title: string, body: string) {
    this.kilnDrawn = false;
    const el = $('#station');
    el.dataset.kind = this.stationKind ?? '';
    this.slateDrawn = '';
    this.keepScroll(el, `${this.stationKind}:${this.stationKind === 'market' ? this.mk.tab : this.stationKind === 'contracts' ? this.boardTab : this.stationKind === 'yard' && KILN_OPEN ? this.yardTab : ''}`, () => {
      el.innerHTML = this.shellHtml(title, body);
    });
    ($('[data-close]', el) as HTMLElement).onclick = () => this.openStation(null);
    return el;
  }

  /** Under a station window's title: its first-open line (empty after its first opening), and what can be read there. */
  introSubHtml(kind: string | null): string {
    const read = (kind && this.reads?.doorHtml(kind)) || '';
    const d = kind && this.introSub === kind ? INTRO[kind] : null;
    if (kind === 'homestead' && shownCroft(this.g).owner) return ''; // (another player's croft: nothing to claim there)
    const post = kind === 'market' && currentGoal(this.g.p.goalsDone)?.id === 'post';
    if (post) return `<div class="intro-sub">🎯 ${keyHints('Click any good in the list: who sells it, who buys it, and for how much.')}</div>${read}`;
    return (d ? `<div class="intro-sub">${d.icon} ${keyHints(escapeHtml(d.sub))}</div>` : '') + read;
  }

  private scrollKey = '';
  /** Re-render a station window without losing how far its lists were scrolled (while the same view stays up). */
  keepScroll(el: HTMLElement, key: string, render: () => void) {
    const areas = ['.body', '.mk .list'];
    const prev = key === this.scrollKey ? areas.map((s) => el.querySelector(s)?.scrollTop ?? 0) : [];
    this.scrollKey = key;
    render();
    prev.forEach((top, i) => {
      const area = top > 0 ? el.querySelector(areas[i]) : null;
      if (area) area.scrollTop = top;
    });
  }

  /** Talismans the player wears or carries (the Lodge's re-carving bench). */
  private heldTalismans(): HeldTalisman[] {
    const p = this.g.p;
    const out: HeldTalisman[] = [];
    for (const slot of ['ring', 'amulet'] as const) if (p.equip[slot]?.virtue) out.push({ where: slot, item: p.equip[slot]! });
    p.inv.forEach((e, i) => {
      if (e?.kind === 'item' && e.item.virtue) out.push({ where: i, item: e.item });
    });
    return out;
  }

  private renderCrafting(st: StationId) {
    const g = this.g;
    const list = PLAYER_RECIPES.filter((r) => r.station === st && rowListed(r, g.chunked));
    const skill = list[0].skill;
    const lvl = g.level(skill);
    const busy = g.action?.type === 'craft' ? g.action : null;
    const rows = list
      .map((r) => {
        const secret = !playerKnowsRecipe(g.s, r);
        // a patron's trade secret is only listed once that patron knows your name
        if (secret && repTier(repOf(g.s, r.patron!)) < 1) return '';
        const locked = lvl < r.level || secret;
        if (locked && r.level > lvl + 15) return '';
        const max = g.maxCraftable(r);
        const out = r.outMat ? MAT[r.outMat.id] : null;
        const pack = packOf(r.id);
        const lea = leatherOf(r.id);
        const pat = patternPiece(r.id);
        // a pack you already wear, or one too big for now, is not worth a row
        if (pack && bagSize(g.p.inv) >= pack.bags) return '';
        const icon = out ? out.icon : pack ? '🎒' : BASE[r.outGear!.base].icon;
        const pname = r.patron ? PATRONS.find((p) => p.id === r.patron)?.name ?? '' : '';
        const tal = talismanOf(r.id);
        const name = (r.patron && out ? `${r.name} → ${r.outMat!.qty} ${out.name}` : out ? out.name + (r.outMat!.qty > 1 ? ` <span class="dim">×${r.outMat!.qty}</span>` : '') : tal || pat ? r.name : r.name.replace(/(\w+)$/, (w) => BASE[w]?.name ?? w)) + (r.patron ? ` <span class="fs-xs" style="color:#ffcf6a" title="A trade secret of ${escapeHtml(pname)}">✦ ${secret ? `needs ${REP_TIERS[SECRET_TIER].name} with ${escapeHtml(pname)}` : 'patron secret'}</span>` : '');
        const inputs = r.inputs
          .map((i) => {
            const have = g.craftHave(i.id);
            const vault = have - countMat(g.p.inv, i.id);
            return `<span class="${have >= i.qty ? '' : 'bad'}">${i.qty}× ${MAT[i.id].name} <span class="dim">(${have}${vault > 0 ? ` · ${vault} in vault` : ''})</span></span>`;
          })
          .join(', ');
        const tip = tal ? this.regTip(() => talismanTipHtml(tal, lvl)) : lea ? this.regTip(() => leatherTipHtml(lea, lvl)) : pack ? this.regTip(() => packTipHtml(pack, bagSize(g.p.inv))) : r.outGear ? this.regTip(() => `<div class="nm">${name}</div><div class="dim">Crafted gear: item level ${craftedIlvl(r.outGear!.tier, lvl)} at your skill.<br>Higher skill = better chance of rarer quality.</div>`) : out ? this.regTip(() => this.matTip(out.id)) : '';
        return `<div class="recipe ${locked ? 'locked' : ''}" data-tip="${tip}"><span class="ic">${icon}</span><div style="flex:1"><div>${name} ${busy?.recipe === r ? '<span class="gold">— crafting…</span>' : ''}</div><div class="fs-xs">${inputs}</div>${tal ? talismanRowHtml(tal, lvl) : lea ? leatherRowHtml(lea, lvl) : pack ? packRowHtml(pack, bagSize(g.p.inv)) : pat ? `<div class="fs-xs grain">≋ ${BASE[pat.base].name} · grain ${virtueText(pat.stat, ...patternRange(pat, Math.max(lvl, pat.level)))}</div>` : ''}</div>
          <span class="dim rc-req">${lvl < r.level ? `Lv ${r.level}` : secret ? 'Secret' : `${r.xp} xp`}</span>
          ${pack ? `<button data-c="${r.id}" data-n="1" ${locked || max < 1 ? 'disabled' : ''}>Sew</button></div>` : `<button data-c="${r.id}" data-n="1" ${locked || max < 1 ? 'disabled' : ''}>1</button><button data-c="${r.id}" data-n="5" ${locked || max < 5 ? 'disabled' : ''}>5</button><button data-c="${r.id}" data-n="${max}" ${locked || max < 1 ? 'disabled' : ''}>All (${max})</button></div>`}`;
      })
      .join('');
    const lp = levelProgress(g.p.xp[skill]);
    const el = this.stationShell(
      `${this.outpostStation()?.name ?? STATION_NAMES[st]} <span class="sub">${SKILL_BY_ID[skill].name} ${lvl} · ${Math.floor(lp.pct * 100)}%</span>`,
      `${KILN_OPEN ? this.yardTabs() : ''}${st === 'lodge' ? lodgeIntroHtml(lvl) : st === 'tannery' ? tanneryIntroHtml(lvl, bagSize(g.p.inv)) : ''}${busy ? `<div class="row" style="margin-bottom:6px"><span class="gold">Crafting ${escapeHtml(recipeMakes(busy.recipe))} (${busy.left} left)</span><span class="spacer"></span><button id="stopc">Stop</button></div>` : ''}${rows}${st === 'lodge' ? recarveHtml(this.heldTalismans(), lvl, g.p.gold, (id) => g.craftHave(id)) : ''}${st === 'yard' ? worksHtml(g) : ''}
      <p class="dim fs-xs">Missing materials? Gather them yourself, or buy them from other adventurers at the Trading Post. Materials in your Vault are used too while you are in town.</p>`,
    );
    el.querySelectorAll<HTMLElement>('[data-c]').forEach((b) => (b.onclick = () => (noteCraft(g, b.dataset.c!), g.craftStart(b.dataset.c!, +b.dataset.n!), (this.dirty.station = true))));
    if (st === 'yard') bindWorks(el, (id, n, fit) => (act(g, fit ? 'deliverFittings' : 'deliverBlocks', id, n), (this.dirty.station = true)));
    if (KILN_OPEN) this.bindYardTabs(el);
    el.querySelectorAll<HTMLElement>('[data-rc]').forEach((b) => {
      const w = b.dataset.rc!;
      b.onclick = () => (g.recarveTalisman(w === 'ring' || w === 'amulet' ? w : +w, b.dataset.rt!), (this.dirty.station = true));
    });
    const stop = $('#stopc', el);
    if (stop) stop.onclick = () => (g.stopAction(), (this.dirty.station = true));
  }

  private renderVendor() {
    const g = this.g;
    const stock = g.vendorStock()
      .map((s) => `<div class="recipe"><span class="ic">${matIcon(s.id)}</span><div style="flex:1">${MAT[s.id].name} <span class="dim">${MAT[s.id].heal ? `(heals ${MAT[s.id].heal})` : `(${MAT[s.id].desc})`}</span></div><span class="gold">${s.price}g</span><button data-b="${s.id}" data-n="1">Buy 1</button><button data-b="${s.id}" data-n="10">Buy 10</button></div>`)
      .join('');
    const rItems = playerRepairables(g);
    const rcost = playerRepairCost(g, rItems);
    const sutler = this.outpostStation();
    const el = this.stationShell(
      sutler?.name ?? 'General Goods',
      `<p class="dim">${sutler ? '"Out here I buy what you can\'t carry home. Don\'t expect town prices."' : '"I\'ll buy anything you drag in here. Not for much, mind."'} — ${keyHints('Click an item in your bags to sell it.')}</p>${stock}
       <div class="row" style="margin-top:10px"><button id="selljunk">Sell all Common gear</button><span class="dim fs-xs">Rarer gear usually sells for far more at the Trading Post.</span></div>${sutler ? '' : this.collectorHtml()}
       <div class="row" style="margin-top:10px"><button id="repairall"${rcost > 0 && g.p.gold >= rcost ? '' : ' disabled'}>Repair all${rcost > 0 ? ` (${fmtGold(rcost)})` : ''}</button><span class="dim fs-xs">${rcost > 0 ? `${rItems.length} worn item${rItems.length > 1 ? 's' : ''}. Broken gear gives no stats.` : 'Your gear is in good shape.'}</span></div>`,
    );
    const rb = $('#repairall', el) as HTMLElement | null;
    if (rb) rb.onclick = () => act(g, 'playerRepairAll');
    el.querySelectorAll<HTMLElement>('[data-b]').forEach((b) => (b.onclick = () => g.buyFromVendor(b.dataset.b!, +b.dataset.n!)));
    el.querySelectorAll<HTMLElement>('[data-coll]').forEach((b) => (b.onclick = () => act(g, 'sellToCollector', b.dataset.coll!, b.dataset.n ? +b.dataset.n : Infinity)));
    ($('#selljunk', el) as HTMLElement).onclick = () => act(g, 'sellCommonGear');
  }

  /** Gathering 2: the curio collector at the town's General Goods, buying the curios in the bags (lore.ts). */
  private collectorHtml(): string {
    const g = this.g;
    const have = CURIO_IDS.filter((id) => countMat(g.p.inv, id) > 0);
    const rows = have
      .map((id) => {
        const n = countMat(g.p.inv, id);
        const tip = this.regTip(() => this.matTip(id));
        return `<div class="recipe" data-tip="${tip}"><span class="ic">${matIcon(id)}</span><div style="flex:1">${MAT[id].name} <span class="dim">× ${n}</span></div><span class="gold">${collectorPrice(id)}g</span><button data-coll="${id}" data-n="1">Sell 1</button>${n > 1 ? `<button data-coll="${id}">Sell all</button>` : ''}</div>`;
      })
      .join('');
    return `<div style="margin:12px 0 4px;color:${LORE_COLOR}">🔍 ${COLLECTOR_NAME}, collector of oddments</div>
      <p class="dim fs-xs" style="margin:0 0 4px">"Curios from the wilds: beetles in amber, coins grown into rock, anything the water gave back. I pay better than the counter does." (${Math.round(COLLECTOR_SHARE * 100)}% of a curio's worth; the Trading Post may pay more, or nothing.)</p>
      ${rows || '<p class="dim fs-xs">You carry no curios. They turn up now and then while gathering.</p>'}`;
  }

  private renderVault() {
    const g = this.g;
    const p = g.p;
    if (this.vaultTab >= p.stashTabs) this.vaultTab = 0;
    const start = this.vaultTab * STASH_TAB_SIZE;
    const used = p.stash.filter(Boolean).length;
    const cells = p.stash
      .slice(start, start + STASH_TAB_SIZE)
      .map((e, k) => {
        const i = start + k;
        if (!e) return `<div class="cell"></div>`;
        if (e.kind === 'mat') {
          const tip = this.regTip(() => this.matTip(e.id, `<div class="dim" style="margin-top:4px">Click: take to bags</div>`));
          return `<div class="cell" draggable="true" data-s="${i}" data-tip="${tip}">${matIcon(e.id)}<span class="q">${fmtNum(e.qty)}</span><span class="tier">${MAT[e.id].tier}</span></div>`;
        }
        const tip = this.regTip(() => this.itemTip(e.item, `<div class="dim" style="margin-top:4px">Click: take to bags</div>`));
        return `<div class="cell r${e.item.rarity}${cellX(e.item)}" draggable="true" data-s="${i}" data-tip="${tip}">${BASE[e.item.base].icon}<span class="tier">${e.item.ilvl}</span></div>`;
      })
      .join('');
    // phones have no hover titles nor double-click: long-press renames (the touch layer turns it into a contextmenu)
    const renameHint = isTouchDevice() ? 'Long-press to rename' : 'Double-click or right-click to rename';
    const tabs = Array.from({ length: p.stashTabs }, (_, t) => `<button data-vt="${t}" class="${t === this.vaultTab ? 'on' : ''}" title="${renameHint}">${escapeHtml(p.stashNames?.[t] || (['I', 'II', 'III', 'IV', 'V'][t] ?? String(t + 1)))}</button>`).join('');
    const cost = g.stashTabCost();
    const buy = cost !== null ? `<span class="spacer"></span><button id="vbuy" ${p.gold < cost ? 'disabled' : ''}>Open chamber ${['I', 'II', 'III', 'IV', 'V'][p.stashTabs]} — ${fmtGold(cost)}</button>` : '';
    const el = this.stationShell(
      `Vault <span class="sub">${used} / ${p.stash.length} slots used</span>`,
      `<p class="dim">"What's stored here stays here. Even when you don't." — ${keyHints('Click or drag items between your bags and the Vault.')} Town crafting stations draw on these shelves.</p>
       <div class="tabs2">${tabs}${buy}</div>
       <div class="grid" id="vgrid">${cells}</div>
       <div class="row vault-acts"><button id="vmats">Store all materials</button><button id="vsort">Sort</button><button id="vren">Rename chamber</button><span class="dim fs-xs">Food stays in your bags.</span></div>`,
    );
    const rename = (t: number) => {
      const name = window.prompt(`Name this chamber (max ${STASH_NAME_MAX} characters, empty = default):`, p.stashNames?.[t] ?? '');
      if (name !== null && g.renameStashTab(t, name)) this.dirty.station = true;
    };
    el.querySelectorAll<HTMLElement>('[data-vt]').forEach((b) => {
      b.onclick = () => ((this.vaultTab = +b.dataset.vt!), this.renderVault());
      b.ondblclick = () => rename(+b.dataset.vt!);
      b.oncontextmenu = (ev) => (ev.preventDefault(), rename(+b.dataset.vt!));
    });
    ($('#vren', el) as HTMLElement).onclick = () => rename(this.vaultTab);
    el.querySelectorAll<HTMLElement>('.cell[data-s]').forEach((c) => {
      c.onclick = () => (g.stashWithdraw(+c.dataset.s!), this.hideTip());
      c.ondragstart = (ev) => (this.hideTip(), ev.dataTransfer?.setData('text/hm-vault', c.dataset.s!));
    });
    const vg = $('#vgrid', el) as HTMLElement;
    vg.ondragover = (ev) => ev.dataTransfer?.types.includes('text/hm-bag') && ev.preventDefault();
    vg.ondrop = (ev) => {
      const i = ev.dataTransfer?.getData('text/hm-bag');
      if (!i) return;
      ev.preventDefault();
      noteStore(g, +i);
      g.stashDeposit(+i);
    };
    ($('#vmats', el) as HTMLElement).onclick = () => (noteStore(g), g.stashDepositMats());
    ($('#vsort', el) as HTMLElement).onclick = () => g.stashSort();
    const vb = $('#vbuy', el);
    if (vb) vb.onclick = () => g.buyStashTab() && ((this.vaultTab = p.stashTabs - 1), (this.dirty.station = true));
  }

  private grandHtml(): string {
    const g = this.g;
    const gc = g.s.contracts.grand;
    // (R2-live: the Moot does not sit on a realm's page)
    if (!gc || g.sim.mirrored) return '';
    const left = Math.max(0, grandEndsAt(gc) - g.now);
    const lines = gc.lines
      .map((l) => {
        const have = countMat(g.p.inv, l.mat);
        const full = l.got >= l.qty;
        const tip = this.regTip(() => this.matTip(l.mat));
        return `<div class="row fs-sm" data-tip="${tip}" style="gap:6px;margin:2px 0"><span>${matIcon(l.mat)}</span><span style="flex:1">${escapeHtml(MAT[l.mat].name)} <span class="${full ? 'good' : 'dim'}">${fmtNum(l.got)} / ${fmtNum(l.qty)}</span> <span class="dim fs-xs">(in bags: ${fmtNum(have)})</span></span>
          ${gc.done || full ? '' : `<button data-gd="${l.mat}" ${have > 0 ? 'class="primary"' : 'disabled'}>Deliver</button>`}</div>`;
      })
      .join('');
    const reward = `${fmtGold(gc.gold)} + ${gc.reward.map((r) => `${r.qty} ${MAT[r.mat].icon} ${escapeHtml(MAT[r.mat].name)}`).join(', ')} + standing with every patron`;
    return `<div class="card" style="border-color:#c9a24a66;background:#c9a24a14;margin-top:var(--sp-3)">
      <div class="row" style="justify-content:space-between"><b style="color:#ffd47a">Grand Contract of ${escapeHtml(GRAND_PATRON)}</b><span class="dim fs-xs">${gc.done ? 'Completed — a new order next week, in' : 'Closes in'} ${fmtDuration(left)}</span></div>
      <div class="dim fs-xs" style="margin:2px 0 4px">A standing weekly order. Deliver piece by piece; the reward is paid when every line is full.</div>
      ${lines}
      <div class="fs-xs" style="margin-top:4px">Reward: <span class="gold">${reward}</span></div></div>`;
  }

  /** The patron gathering announced or under way, with gift buttons. */
  private gatheringHtml(): string {
    const g = this.g;
    // (R2-live: no gatherings, and none to sponsor, on a realm's page)
    if (g.sim.mirrored) return '';
    const G = currentGathering(g.s);
    const C = g.s.contracts;
    if (!G) {
      const last = C.gatherLog?.[0];
      const next = C.gatherNextAt !== undefined ? Math.max(0, C.gatherNextAt - g.now) : 0;
      const lk = last ? GATHER_KINDS[last.patron] : null;
      const info = !last && !next ? '' : `<div class="dim fs-xs" style="margin:4px 0 4px">${lk && last ? `Last gathering: ${lk.icon} the ${escapeHtml(lk.name)} (${plural(last.guests, 'guest')}${last.top ? `, ${escapeHtml(last.top)} toasted` : ''}${last.sponsor ? `, sponsored by ${escapeHtml(last.sponsor)}` : ''}). ` : ''}${next ? `The next patron gathering is due in about ${fmtDuration(next)}.` : ''}</div>`;
      return info + this.sponsorHtml();
    }
    const k = GATHER_KINDS[G.patron];
    const P = PATRON_BY_ID[G.patron];
    const open = g.now >= G.at;
    const near = !g.delve && Math.hypot(g.p.x - G.x - 0.5, g.p.y - G.y - 0.5) <= GATHER_REACH;
    const room = playerGiftRoom(G);
    const here = G.came.includes('player');
    const lines = k.wants
      .map((m) => {
        const have = countMat(g.p.inv, m);
        const q = Math.min(have, room);
        const tip = this.regTip(() => this.matTip(m));
        const prev = q > 0 ? `+${playerGiftRep(g.s, G, m, q)} standing, +${fmtGold(playerGiftThanks(g.s, G, m, q))}` : '';
        return `<div class="row fs-sm" data-tip="${tip}" style="gap:6px;margin:2px 0"><span>${matIcon(m)}</span><span style="flex:1">${escapeHtml(MAT[m].name)}${m === k.special ? ' <span class="fs-xs" style="color:#ffd47a">prized</span>' : ''} <span class="dim fs-xs">(in bags: ${fmtNum(have)})</span> <span class="good fs-xs">${prev}</span></span>
          <button data-gg="${m}" ${open && near && q > 0 ? '' : 'disabled'}>Give${q > 0 ? ` ${q}` : ''}</button></div>`;
      })
      .join('');
    const when = open ? `Ends in ${fmtDuration(Math.max(0, G.ends - g.now))}` : `Begins in ${fmtDuration(Math.max(0, G.at - g.now))}`;
    return `<div class="card" style="border-color:${k.color}66;background:${k.color}14;margin-top:var(--sp-3)">
      <div class="row" style="justify-content:space-between"><b style="color:${k.color}">${k.icon} The ${escapeHtml(k.name)} — hosted by ${escapeHtml(P.name)}${G.sponsor ? `<span class="dim fs-xs" style="font-weight:normal"> · sponsored by ${escapeHtml(G.sponsor === 'player' ? 'you' : sponsorName(g, G) ?? 'an adventurer')}</span>` : ''}</b><span class="dim fs-xs">${when}</span></div>
      <div class="dim fs-xs" style="margin:2px 0 4px">${escapeHtml(k.purpose)} Guests gather beside this board. Coming earns a little standing; gifts earn more and a small thank-you (up to ${GATHER_PLAYER_CAP} gifts each). The most generous guest is toasted at the end.</div>
      <div class="fs-xs" style="margin-bottom:2px">${G.came.length} guest${G.came.length === 1 ? '' : 's'} so far${here ? ` · <span class="good">you are here</span>` : ''}${G.by.player ? ` · you gave ${G.by.player}` : ''}${open && !near ? ' · <span class="bad">come closer to give</span>' : ''}</div>
      ${lines}</div>`;
  }

  /** Sponsor a gathering: one button per patron the player stands well enough with. */
  private sponsorHtml(): string {
    const g = this.g;
    const able = PATRONS.filter((p) => repTier(repOf(g.s, p.id)) >= SPONSOR_TIER && GATHER_KINDS[p.id]);
    if (!able.length) return `<div class="dim fs-xs" style="margin:0 0 8px">Reach ${REP_TIERS[SPONSOR_TIER].name} standing with a patron to sponsor one of their gatherings.</div>`;
    const wait = sponsorWait(g.s);
    const btns = able
      .map((p) => {
        const k = GATHER_KINDS[p.id];
        const why = sponsorBlock(g, p.id);
        return `<button data-gsp="${p.id}" ${why ? `disabled title="${escapeHtml(why)}"` : ''} class="small" style="margin:2px 4px 2px 0">${k.icon} ${escapeHtml(k.name)}</button>`;
      })
      .join('');
    return `<div style="margin:2px 0 8px"><div class="dim fs-xs">Sponsor a gathering: pay <span class="gold">${fmtGold(SPONSOR_FEE)}</span> and the host calls it within minutes. Sponsors earn standing, and guests remember who paid.${wait > 0 ? ` <span class="bad">Again in ${fmtDuration(wait)}.</span>` : ''}</div>${btns}</div>`;
  }

  private gearOrdersHtml(): string {
    const g = this.g;
    const list = (g.s.contracts.gear ?? []).slice().sort((a, b) => a.expiresAt - b.expiresAt);
    if (!list.length) return '';
    const rows = list
      .map((gc) => {
        const cand = bestGearCandidate(g, gc);
        const pt = REP_TIERS[patronTier(g.s, gc.patron)];
        const tip = cand ? this.regTip(() => this.itemTip(cand.item, `<div class="dim" style="margin-top:4px">This is what you would hand in (the least valuable match in your bags).</div>`)) : '';
        const left = Math.max(0, gc.expiresAt - g.now);
        return `<div class="recipe" ${tip ? `data-tip="${tip}"` : ''}><span class="ic">${BASE[gc.base].icon}</span><div style="flex:1"><div><span style="color:${RARITY_COLORS[gc.minRarity]}">${escapeHtml(gearTitle(gc))}</span> <span class="dim fs-xs">for ${escapeHtml(gc.patron)}</span> <span class="fs-xs" style="color:${pt.color}">${pt.name}</span></div>
          <div class="fs-xs">${cand ? `<span class="good">Will hand in: <span style="color:${RARITY_COLORS[cand.item.rarity]}">${escapeHtml(cand.item.name)}</span></span>` : `<span class="bad">Nothing suitable in your bags</span>${this.marketHint(gc)}`} · <span class="dim">expires in ${fmtDuration(left)}</span>${this.rivalHtml(gc.patron, REP_GEAR)}</div></div>
          <div style="text-align:right;width:110px"><div class="gold">${fmtGold(playerGearReward(g.s, gc))}</div><div class="dim fs-xs">+${fmtNum(playerXp(g.s, gc.patron, gc.xp))} ${SKILL_BY_ID[gc.skill].name} xp</div></div>
          <button data-gco="${gc.id}" ${cand ? '' : 'disabled'}>Hand in</button></div>`;
      })
      .join('');
    return `<div class="title sect">Gear orders</div><div class="dim fs-xs" style="margin-bottom:4px">Patrons want equipment, crafted or found. Hand in a piece from your bags; it earns more standing than a delivery of goods. Rings and amulets cannot be forged: find them, or buy one on the market.</div>${rows}`;
  }

  /** " · Pell −3" when a delivery for this patron would cool their rival. */
  private rivalHtml(patron: string, pts: number): string {
    const rc = rivalCost(this.g.s, patron, pts);
    return rc && rc.pts > 0 ? ` · <span style="color:#b8a0c8" title="Their rival cools a little; you never drop below a rank you have reached.">${escapeHtml(rc.name)} −${rc.pts}</span>` : '';
  }

  /** For jewellery orders: how many matching pieces are for sale. */
  private marketHint(gc: GearContract): string {
    if (!isJewel(gc.base)) return '';
    const ls = matchingListings(this.g.s, gc).filter((l) => l.seller !== 'player');
    if (!ls.length) return '';
    const cheapest = Math.min(...ls.map((l) => l.price));
    return ` <span class="dim">(${ls.length} on the market, from ${fmtGold(cheapest)})</span>`;
  }

  private patronsHtml(): string {
    const g = this.g;
    const rows = PATRONS.map((p) => {
      const pts = repOf(g.s, p.id);
      const t = repTier(pts);
      const T = REP_TIERS[t];
      const next = REP_TIERS[t + 1];
      const prog = next ? `${fmtNum(pts)} / ${fmtNum(next.at)}` : `${fmtNum(pts)}`;
      const sec = patronSecret(p.id);
      const fav = patronFavourite(g.s, p.id);
      const worn = g.s.contracts.title === p.id && t >= TITLE_TIER;
      // (R2-live: the host's perk is about gatherings, which a realm's page does not have)
      const perk = TITLE_PERKS[p.id] && !(g.sim.mirrored && TITLE_PERKS[p.id] === 'host') ? perkText(p.id) : '';
      const ptip = perk
        ? this.regTip(() => `<div class="nm" style="color:#ffcf6a">${escapeHtml(p.title)}</div><div>Title perk: ${escapeHtml(perk)}.</div><div class="dim">${t >= TITLE_TIER ? 'Yours: it applies whether or not you wear the title.' : `Earned at ${REP_TIERS[TITLE_TIER].name} with ${escapeHtml(p.name)}.`}</div>`)
        : '';
      const extra = [
        `Rival: ${escapeHtml(PATRON_BY_ID[p.rival]?.name ?? '?')}`,
        t >= TITLE_TIER
          ? `<span style="color:#ffcf6a">✦ Title: ${escapeHtml(p.title)}</span> <button class="small" data-title="${worn ? '' : p.id}">${worn ? 'Take off' : 'Wear'}</button>`
          : `🔒 Title: ${escapeHtml(p.title)} (${REP_TIERS[TITLE_TIER].name})`,
        perk ? `<span data-tip="${ptip}" style="${t >= TITLE_TIER ? 'color:#ffcf6a' : ''};border-bottom:1px dotted">${t >= TITLE_TIER ? '✦' : '🔒'} Perk</span>` : '',
        sec ? `${t >= SECRET_TIER ? '✦' : '🔒'} Secret: ${escapeHtml(sec.name)}${t >= SECRET_TIER ? '' : ` (${REP_TIERS[SECRET_TIER].name})`}` : '',
        fav ? `Favourite: ${escapeHtml(fav.a.name)} <span style="color:${REP_TIERS[fav.tier].color}">(${REP_TIERS[fav.tier].name})</span>` : '',
      ].filter(Boolean).join(' · ');
      return `<div class="row fs-xs" style="gap:6px"><span style="flex:1">${escapeHtml(p.name)}</span><span style="color:${T.color};width:70px">${T.name}</span><span class="dim" style="width:70px;text-align:right">${prog}</span><span class="dim" style="width:40px;text-align:right">${T.bonus ? `+${Math.round(T.bonus * 100)}%` : ''}</span></div>${extra ? `<div class="dim fs-xs" style="margin:0 0 3px 8px">${extra}</div>` : ''}`;
    }).join('');
    const ttl = playerTitle(g.s);
    const lost = g.s.contracts.rivalLost ?? 0;
    return `<details id="cpat" style="margin-top:10px" ${this.patronsOpen ? 'open' : ''}><summary class="dim" style="cursor:pointer">Patron standing${ttl ? ` · <span style="color:#ffcf6a">✦ ${escapeHtml(ttl)}</span>` : ''}</summary>
      <div class="dim fs-xs" style="margin:4px 0">Deliveries earn a patron's regard. Regard raises their rewards to you, trusted patrons send personal commissions for finer goods and share a trade secret, and those who hold you ${REP_TIERS[TITLE_TIER].name} grant a title you may wear. Every patron has a rival who cools a little when you work for the other — never below a rank you have already reached. Other adventurers court them too.${lost ? ` Standing lost to rivalries so far: ${fmtNum(lost)}.` : ''}</div>${rows}</details>`;
  }

  /** The slates' module, the first time the town's board is open (like the card, it brings the residents' words). */
  private async loadSlates() {
    const { Slates } = await import('./slates');
    this.slates ??= new Slates(this.g);
    this.dirty.station = true;
  }

  private bindBoardTabs(el: HTMLElement) {
    el.querySelectorAll<HTMLElement>('[data-bt]').forEach((b) => (b.onclick = () => ((this.boardTab = b.dataset.bt as BoardTab), (this.slateDrawn = ''), this.hideTip(), this.renderContracts())));
  }

  /** Kit's or the wardens' slate in the board's window. */
  private renderSlate(slates: Slates, sub: string, tabs: string) {
    const tab = this.boardTab as Exclude<BoardTab, 'notices'>;
    const body = tabs + slates.html(tab);
    const win = $('#station');
    if (this.slateDrawn && (slates.held || body === this.slateDrawn)) {
      // (the slate stays as it is, so no row moves and no open list shuts: only the title's count runs on)
      const count = $('.sub', win);
      if (count) count.innerHTML = sub;
      return;
    }
    const el = this.stationShell(`Contract Board <span class="sub">${sub}</span>`, body);
    this.slateDrawn = body;
    this.bindBoardTabs(el);
    slates.bind(el, tab, () => ((this.slateDrawn = ''), this.renderContracts()));
  }

  private renderContracts() {
    const g = this.g;
    // (only the town with residents has slates beside the notices: its board is the one Kit answers at)
    const theirs = g.nearSeat('courier', 4.5);
    if (theirs && !this.slates) void this.loadSlates();
    const slates = theirs ? this.slates : null;
    const C = g.s.contracts;
    const urg = urgentSummary(C.open, g.now);
    const sub = `${C.byPlayer} delivered by you · ${C.fulfilled} in all${urg ? ` · <span class="warn">${urg}</span>` : ''}`;
    // (slates.ts draws the tabs, so none before it is here)
    const tabs = slates?.tabsHtml(this.boardTab) ?? '';
    if (slates && this.boardTab !== 'notices') return this.renderSlate(slates, sub, tabs);
    const rows = C.open
      .slice()
      .sort((a, b) => a.expiresAt - b.expiresAt)
      .map((c) => {
        const have = countMat(g.p.inv, c.mat);
        const ok = have >= c.qty;
        const left = Math.max(0, c.expiresAt - g.now);
        const tip = this.regTip(() => this.matTip(c.mat));
        const pt = REP_TIERS[patronTier(g.s, c.patron)];
        const gold = playerReward(g.s, c);
        const tag = c.forYou
          ? ` <span class="fs-xs" style="color:#ffcf6a;border:1px solid #ffcf6a55;border-radius:3px;padding:0 3px">Commission</span>`
          : c.from
            ? ` <span class="fs-xs" title="${escapeHtml(`To ${c.why ?? 'help'}`)}" style="color:#e8a86a;border:1px solid #e8a86a55;border-radius:3px;padding:0 3px">Urgent</span>`
            : '';
        return `<div class="recipe" data-tip="${tip}"><span class="ic">${matIcon(c.mat)}</span><div style="flex:1"><div>${escapeHtml(contractTitle(c))}${tag} <span class="dim fs-xs">for ${escapeHtml(c.patron)}</span> <span class="fs-xs" style="color:${pt.color}">${pt.name}</span></div>
          <div class="fs-xs"><span class="${ok ? 'good' : 'bad'}">In bags: ${fmtNum(have)} / ${c.qty}</span> · ${left < 300 ? `<span class="warn">expires in ${fmtDuration(left)}</span>` : `<span class="dim">expires in ${fmtDuration(left)}</span>`}${c.why ? ` · <span style="color:#e8a86a">${c.from ? 'to ' : ''}${escapeHtml(c.why)}</span>` : ''}${this.rivalHtml(c.patron, contractRep(c))}</div></div>
          <div style="text-align:right;width:110px"><div class="gold">${fmtGold(gold)}</div><div class="dim fs-xs">+${fmtNum(playerXp(g.s, c.patron, c.xp))} ${SKILL_BY_ID[c.skill].name} xp</div></div>
          <button data-ct="${c.id}" ${ok ? 'class="primary"' : 'disabled'}>Deliver</button></div>`;
      })
      .join('');
    const el = this.stationShell(
      `Contract Board <span class="sub">${sub}</span>`,
      `${tabs}<p class="dim">Contracts pinned by the townsfolk, sealed in red wax. Bring what they ask before the contract comes down — and before someone else does.</p>
       ${this.gatheringHtml()}
       ${this.grandHtml()}
       ${rows || '<p class="dim">The board is bare. New contracts go up every few minutes.</p>'}
       ${this.gearOrdersHtml()}
       ${needsBoardHtml(g)}
       ${this.patronsHtml()}`,
    );
    if (slates) this.bindBoardTabs(el);
    const det = el.querySelector<HTMLDetailsElement>('#cpat');
    if (det) det.ontoggle = () => (this.patronsOpen = det.open);
    bindNeedsBoard(el, g, () => {
      this.hideTip();
      this.dirty.station = true;
    });
    el.querySelectorAll<HTMLElement>('[data-title]').forEach(
      (b) =>
        (b.onclick = () => {
          act(g, 'setPlayerTitle', b.dataset.title!);
          this.dirty.station = true;
        }),
    );
    el.querySelectorAll<HTMLElement>('[data-gsp]').forEach(
      (b) =>
        (b.onclick = () => {
          const r = act(g, 'sponsorGathering', b.dataset.gsp!);
          if (!r.ok) g.toast(r.msg, '#ff8080');
          this.hideTip();
          this.dirty.station = true;
        }),
    );
    el.querySelectorAll<HTMLElement>('[data-gg]').forEach(
      (b) =>
        (b.onclick = () => {
          const r = act(g, 'playerGive', b.dataset.gg!);
          if (!r.ok) g.toast(r.msg, '#ff8080');
          this.hideTip();
          this.dirty.station = true;
        }),
    );
    el.querySelectorAll<HTMLElement>('[data-gd]').forEach(
      (b) =>
        (b.onclick = () => {
          const r = act(g, 'grandDeliver', b.dataset.gd!);
          if (r === 'missing') g.toast('You carry none of that.', '#ff8080');
          else if (r === 'none') g.toast('That part of the order is closed.', '#cccccc');
          this.hideTip();
          this.dirty.station = true;
        }),
    );
    el.querySelectorAll<HTMLElement>('[data-gco]').forEach(
      (b) =>
        (b.onclick = () => {
          const r = act(g, 'playerGearHandIn', +b.dataset.gco!);
          if (r === 'missing') g.toast('Nothing in your bags meets that order.', '#ff8080');
          else if (r === 'gone') g.toast('That order has already been filled.', '#cccccc');
          this.hideTip();
          this.dirty.station = true;
        }),
    );
    el.querySelectorAll<HTMLElement>('[data-ct]').forEach(
      (b) =>
        (b.onclick = () => {
          const r = act(g, 'playerHandIn', +b.dataset.ct!);
          if (r === 'missing') g.toast('You do not carry enough.', '#ff8080');
          else if (r === 'gone') g.toast('That contract has already come down.', '#cccccc');
          this.hideTip();
          this.dirty.station = true;
        }),
    );
  }

  // ------------------------------------------------------------------ market
  private renderMarket() {
    const g = this.g;
    const m = g.s.market;
    const mk = this.mk;
    const mb = m.mailbox;
    const mailCount = mb.items.length + Object.keys(mb.mats).length + (mb.gold > 0 ? 1 : 0);
    const myOrders = m.orders.filter((o) => o.owner === 'player');
    const myListings = m.listings.filter((l) => l.seller === 'player');
    const tabs = `<div class="tabs2"><button data-mt="commodities" class="${mk.tab === 'commodities' ? 'on' : ''}">Materials</button><button data-mt="gear" class="${mk.tab === 'gear' ? 'on' : ''}">Equipment (${m.listings.length})</button><button data-mt="mine" class="${mk.tab === 'mine' ? 'on' : ''}">My orders (${myOrders.length + myListings.length})</button>${caravanBoardOpen(g) ? `<button data-mt="caravan" class="${mk.tab === 'caravan' ? 'on' : ''}">Caravan</button>` : ''}${mailCount ? `<span class="spacer"></span><button class="primary" id="claim">📬 Collect mailbox (${mailCount})</button>` : ''}</div>`;
    let body = '';
    // Sabeth's collectors (trophies.ts): one trophy a day, sold from the bags
    const ask = mk.tab === 'commodities' && !this.outpostStation() ? collectorsAsk(g) : null;
    if (mk.tab === 'commodities') body = `${ask ? `<div class="row" style="margin-bottom:6px"><span>${matIcon(ask.id)} "${escapeHtml(ask.line)}"</span><span class="spacer"></span><button data-trophy="${ask.id}"${countMat(g.p.inv, ask.id) ? '' : ' disabled title="Not in your bags"'}>Sell one (${fmtGold(ask.pay)})</button></div>` : ''}${this.marketCommodities()}`;
    else if (mk.tab === 'gear') body = this.marketGear();
    else if (mk.tab === 'caravan') body = caravanBoardHtml(g);
    else {
      body = `<div class="title sect">Buy & sell orders</div><table><tr><th>Side</th><th>Material</th><th>Qty left</th><th>Price</th><th></th></tr>${
        myOrders.map((o) => `<tr><td class="${o.side === 'buy' ? 'good' : 'bad'}">${o.side.toUpperCase()}</td><td>${matIcon(o.mat)} ${MAT[o.mat].name}</td><td>${o.qty}</td><td>${o.price}g</td><td><button data-cancel="${o.id}">Cancel</button></td></tr>`).join('') || '<tr><td colspan="5" class="dim">No open orders.</td></tr>'
      }</table><div class="title sect">Equipment listings</div><table><tr><th>Item</th><th>Price</th><th>Listed</th><th></th></tr>${
        myListings.map((l) => `<tr><td style="color:${itemColor(l.item)}" data-tip="${this.regTip(() => this.itemTip(l.item))}">${BASE[l.item.base].icon} ${escapeHtml(l.item.name)}</td><td>${fmtGold(l.price)}</td><td class="dim">${fmtDuration(g.now - l.created)} ago</td><td><button data-delist="${l.id}">Remove</button></td></tr>`).join('') || `<tr><td colspan="4" class="dim">${keyHints('Nothing listed. Right-click gear in your bags to list it.')}</td></tr>`
      }</table>`;
    }
    const factor = this.outpostStation();
    const el = this.stationShell(`${factor ? escapeHtml(factor.name) : 'Trading Post'} <span class="sub">${factor ? "the town's order book, by cart · " : ''}${Math.round(MARKET_TAX * 100)}% fee on material sales · ${Math.round(LISTING_TAX * 100)}% on gear</span>`, tabs + body);
    el.querySelectorAll<HTMLElement>('[data-mt]').forEach((b) => (b.onclick = () => ((mk.tab = b.dataset.mt as any), this.renderMarket())));
    const claim = $('#claim', el);
    if (claim) claim.onclick = () => this.claimMailbox();
    el.querySelectorAll<HTMLElement>('[data-trophy]').forEach((b) => (b.onclick = () => (act(g, 'sellTrophy', b.dataset.trophy!), this.renderMarket())));
    el.querySelectorAll<HTMLElement>('[data-cancel]').forEach((b) => (b.onclick = () => (act(g, 'cancelMyOrder', +b.dataset.cancel!), this.renderMarket())));
    el.querySelectorAll<HTMLElement>('[data-delist]').forEach((b) => (b.onclick = () => (act(g, 'delistMine', +b.dataset.delist!), this.renderMarket())));
    el.querySelectorAll<HTMLElement>('[data-mat]').forEach((b) => (b.onclick = () => {
      this.pickGood(b.dataset.mat!);
      this.renderMarket();
      // (a phone has the good's book under the list, out of sight: it comes up)
      if (phoneLayout()) $('.mk .detail', el)?.scrollIntoView({ block: 'start' });
    }));
    el.querySelectorAll<HTMLElement>('[data-slot]').forEach((b) => (b.onclick = () => ((mk.slot = b.dataset.slot as any), this.renderMarket())));
    el.querySelectorAll<HTMLElement>('[data-buyl]').forEach(
      (b) =>
        (b.onclick = () => {
          const l = m.listings.find((x) => x.id === +b.dataset.buyl!);
          if (!l) return;
          if (g.p.gold < l.price) return this.toast('Not enough gold', '#ff8080');
          if (g.freeSlots() < 1) return this.toast('Your bags are full!', '#ff8080');
          act(g, 'buyGearListing', l.id);
          this.toast(`Bought ${l.item.name}`, itemColor(l.item));
          this.hideTip();
          this.renderMarket();
        }),
    );
    if (mk.tab === 'commodities') this.bindTrade(el);
    if (mk.tab === 'caravan') bindCaravanBoard(el, g, () => (this.hideTip(), this.renderMarket()));
  }

  /** A good picked in the Trading Post's list: its book and price show, and the first look counts for the goal there. */
  private pickGood(mat: string) {
    Object.assign(this.mk, { mat, buyP: 0, sellP: 0 });
    if (!this.g.p.stats.priced && !this.g.p.goalsDone.includes('post')) act(this.g, 'lookPrice', mat);
  }

  private claimMailbox() {
    act(this.g, 'claimMailbox');
    this.renderMarket();
  }

  private sparkData(mat: string): number[] {
    const h = this.g.s.market.history[mat] ?? [];
    return h.slice(-80).map((t) => t.p);
  }

  private marketCommodities(): string {
    const g = this.g;
    const m = g.s.market;
    const mk = this.mk;
    const list = MARKET_GROUPS
      .map(
        ([title, ids]) =>
          `<tr><th colspan="4">${title}</th></tr>` +
          ids
            .filter((id) => !shutHere(g.chunked).has(id)) // (the item book's goods of the other game's beasts)
            .map((id) => {
              const now = avgPrice(m, id, g.now, 1800);
              const old = avgPrice(m, id, g.now - 3600, 3600);
              const ch = old ? ((now - old) / old) * 100 : 0;
              const have = countMat(g.p.inv, id);
              return `<tr class="click ${mk.mat === id ? 'me' : ''}" data-mat="${id}"><td>${matIcon(id)} ${MAT[id].name}${have ? ` <span class="dim">(${have})</span>` : ''}</td><td style="text-align:right">${lastPrice(m, id).toFixed(1)}g</td><td style="text-align:right" class="${ch > 1 ? 'good' : ch < -1 ? 'bad' : 'dim'}">${ch > 0 ? '+' : ''}${ch.toFixed(0)}%</td></tr>`;
            })
            .join(''),
      )
      .join('');
    const id = mk.mat;
    const asks = m.orders.filter((o) => o.mat === id && o.side === 'sell').sort((a, b) => a.price - b.price);
    const bids = m.orders.filter((o) => o.mat === id && o.side === 'buy').sort((a, b) => b.price - a.price);
    const agg = (os: typeof asks) => {
      const map = new Map<number, number>();
      for (const o of os) map.set(o.price, (map.get(o.price) ?? 0) + o.qty);
      return [...map.entries()].slice(0, 7);
    };
    const ba = bestAsk(m, id);
    const bb = bestBid(m, id);
    if (!mk.buyP) mk.buyP = ba ? ba.price : Math.round(avgPrice(m, id, g.now) * 10) / 10;
    if (!mk.sellP) mk.sellP = bb ? bb.price : Math.round(avgPrice(m, id, g.now) * 10) / 10;
    const have = countMat(g.p.inv, id);
    const vol = (m.history[id] ?? []).filter((t) => t.t > g.now - 3600).reduce((s, t) => s + t.q, 0);
    const detail = `<div class="row"><span style="font-size:22px">${matIcon(id)}</span><div><div class="title fs-lg" data-tip="${this.regTip(() => this.matTip(id))}">${MAT[id].name}</div><div class="dim fs-xs">Avg (1h) ${avgPrice(m, id, g.now).toFixed(1)}g · traded last hour: ${vol} · you have ${have}</div></div></div>
      <canvas class="chart" id="chart" width="420" height="120"></canvas>
      <div class="book"><div><div class="bad">Sellers (asks)</div><table>${agg(asks).map(([p, q]) => `<tr><td>${p}g</td><td style="text-align:right">${q}</td></tr>`).join('') || '<tr><td class="dim">none</td></tr>'}</table></div>
      <div><div class="good">Buyers (bids)</div><table>${agg(bids).map(([p, q]) => `<tr><td>${p}g</td><td style="text-align:right">${q}</td></tr>`).join('') || '<tr><td class="dim">none</td></tr>'}</table></div></div>
      <div style="margin-top:10px" class="row"><b class="good" style="width:40px">Buy</b> qty <input id="bq" type="number" min="1" value="${mk.buyQ}" style="width:70px"> at <input id="bp" type="number" min="0.1" step="0.1" value="${mk.buyP}" style="width:80px">g <span class="dim" id="bcost"></span><span class="spacer"></span><button class="primary" id="dobuy">Place buy</button></div>
      <div style="margin-top:6px" class="row"><b class="bad" style="width:40px">Sell</b> qty <input id="sq" type="number" min="1" value="${Math.min(mk.sellQ, Math.max(1, have))}" style="width:70px"> at <input id="sp" type="number" min="0.1" step="0.1" value="${mk.sellP}" style="width:80px">g <button id="sall" ${have ? '' : 'disabled'}>max</button><span class="spacer"></span><button class="primary" id="dosell" ${have ? '' : 'disabled'}>Place sell</button></div>
      <p class="dim fs-xs">Orders that match fill instantly at the best available price. The rest waits on the book until another adventurer accepts it. Unfilled buy orders keep your gold reserved.</p>`;
    return `<div class="mk"><div class="list"><table>${list}</table></div><div class="detail">${detail}</div></div>`;
  }

  private bindTrade(el: HTMLElement) {
    const g = this.g;
    const mk = this.mk;
    const id = mk.mat;
    const chart = $<HTMLCanvasElement>('#chart', el);
    if (chart) this.drawChart(chart, this.sparkData(id));
    const bq = $<HTMLInputElement>('#bq', el);
    const bp = $<HTMLInputElement>('#bp', el);
    const sq = $<HTMLInputElement>('#sq', el);
    const sp = $<HTMLInputElement>('#sp', el);
    // NaN guard: empty / garbage / non-positive inputs keep the last valid value instead of poisoning the order
    const num = (v: string, min: number, prev: number, int = false) => {
      const n = int ? Math.floor(+v) : +v;
      return Number.isFinite(n) && n > 0 ? Math.max(min, n) : prev;
    };
    const valid = (raw: string, int = false) => {
      const n = int ? Math.floor(+raw) : +raw;
      return Number.isFinite(n) && n > 0;
    };
    const upd = () => {
      mk.buyQ = num(bq.value, 1, mk.buyQ || 1, true);
      mk.buyP = num(bp.value, 0.1, mk.buyP || 0.1);
      mk.sellQ = num(sq.value, 1, mk.sellQ || 1, true);
      mk.sellP = num(sp.value, 0.1, mk.sellP || 0.1);
      $('#bcost', el).textContent = `= ${fmtGold(Math.ceil(mk.buyQ * mk.buyP))}`;
    };
    [bq, bp, sq, sp].forEach((i) => {
      i.oninput = upd;
      i.onkeydown = (e) => {
        e.stopPropagation();
      };
    });
    upd();
    ($('#sall', el) as HTMLElement).onclick = () => ((sq.value = String(countMat(g.p.inv, id))), upd());
    ($('#dobuy', el) as HTMLElement).onclick = () => {
      upd();
      if (!valid(bq.value, true) || !valid(bp.value)) return this.toast('Enter a valid quantity and price', '#ff8080');
      const cost = mk.buyQ * mk.buyP;
      if (g.p.gold < cost) return this.toast('Not enough gold', '#ff8080');
      const f = act(g, 'marketBuy', id, mk.buyP, mk.buyQ);
      this.toast(f === mk.buyQ ? `Bought ${f} ${MAT[id].name}` : f ? `Bought ${f}, ${mk.buyQ - f} on order` : `Buy order placed`, '#7dff9a');
      this.renderMarket();
    };
    ($('#dosell', el) as HTMLElement).onclick = () => {
      upd();
      if (!valid(sq.value, true) || !valid(sp.value)) return this.toast('Enter a valid quantity and price', '#ff8080');
      const q = Math.min(mk.sellQ, countMat(g.p.inv, id));
      if (q <= 0) return;
      const f = act(g, 'marketSell', id, mk.sellP, q)?.[0] ?? 0;
      this.toast(f === q ? `Sold ${f} ${MAT[id].name}` : f ? `Sold ${f}, ${q - f} listed` : `Sell order placed`, '#ffd700');
      this.renderMarket();
    };
  }

  private drawChart(c: HTMLCanvasElement, data: number[]) {
    const ctx = c.getContext('2d')!;
    const W = c.width;
    const H = c.height;
    ctx.clearRect(0, 0, W, H);
    if (data.length < 2) {
      ctx.fillStyle = '#6a604c';
      ctx.font = '12px sans-serif';
      ctx.fillText('Not enough trades yet', 10, H / 2);
      return;
    }
    const mn = Math.min(...data) * 0.95;
    const mx = Math.max(...data) * 1.05;
    const y = (v: number) => H - 8 - ((v - mn) / (mx - mn || 1)) * (H - 16);
    ctx.strokeStyle = 'rgba(107,83,50,0.4)';
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(0, (H / 4) * i);
      ctx.lineTo(W, (H / 4) * i);
      ctx.stroke();
    }
    ctx.strokeStyle = '#ffd75a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    data.forEach((v, i) => {
      const x = (i / (data.length - 1)) * (W - 40);
      if (i) ctx.lineTo(x, y(v));
      else ctx.moveTo(x, y(v));
    });
    ctx.stroke();
    ctx.fillStyle = '#9a8c74';
    ctx.font = '10px sans-serif';
    ctx.fillText(mx.toFixed(1), W - 36, 12);
    ctx.fillText(mn.toFixed(1), W - 36, H - 4);
  }

  private marketGear(): string {
    const g = this.g;
    const m = g.s.market;
    const mk = this.mk;
    const cl = g.level('combat');
    const filters = `<div class="row" style="flex-wrap:wrap;margin-bottom:6px"><button data-slot="all" class="${mk.slot === 'all' ? 'on' : ''}">All</button>${SLOTS.map((s) => `<button data-slot="${s}" class="${mk.slot === s ? 'on' : ''}">${SLOT_NAMES[s]}</button>`).join('')}</div>`;
    const list = m.listings.filter((l) => mk.slot === 'all' || BASE[l.item.base].slot === mk.slot).sort((a, b) => a.item.ilvl - b.item.ilvl || a.price - b.price);
    const rows = list
      .slice(0, 150)
      .map((l) => {
        const req = g.equipReq(l.item);
        const tip = this.regTip(() => this.itemTip(l.item, `<div class="dim">Seller: ${escapeHtml(l.sellerName)}</div>${l.seller === 'player' ? '' : '<div class="dim">Buy: purchase to your bags</div>'}`));
        return `<tr data-tip="${tip}"><td style="color:${itemColor(l.item)}">${BASE[l.item.base].icon} ${escapeHtml(l.item.name)}${isBroken(l.item) ? ' <span class="bad">(broken)</span>' : ''}</td><td class="${req > cl ? 'bad' : 'dim'}">${req}</td><td>${itemPower(l.item)}</td><td class="dim nx">${escapeHtml(l.sellerName)}</td><td class="gold" style="text-align:right">${fmtGold(l.price)}</td><td>${l.seller === 'player' ? '<span class="dim">yours</span>' : `<button data-buyl="${l.id}" ${g.p.gold < l.price ? 'disabled' : ''}>Buy</button>`}</td></tr>`;
      })
      .join('');
    return `${filters}<table><tr><th>Item</th><th>Req</th><th>Power</th><th class="nx">Seller</th><th style="text-align:right">Price</th><th></th></tr>${rows || '<tr><td colspan="6" class="dim">Nothing for sale.</td></tr>'}</table>`;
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

  modal(html: string, bind?: (el: HTMLElement, close: () => void) => void, onClose?: () => void) {
    const opener = document.activeElement;
    const back = document.createElement('div') as HTMLDivElement & { onClose?: () => void };
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal frame">${html}</div>`;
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
    const btn = (d: number) => `<button data-depth="${d}" ${d > 1 ? 'class="primary"' : ''}>Depth ${d}<br><span class="dim fs-xs" data-biome="${d}">${escapeHtml(biomeLabel(biomeFor(d)))}</span></button>`;
    const sig = (id: string, label: string, color: string, tip: string) =>
      `<label class="row" style="gap:6px;align-items:flex-start;margin:3px 0" title="${escapeHtml(tip)}"><input type="radio" name="dsig" value="${id}" ${id === '' ? 'checked' : ''}><span style="color:${color}">${label}</span></label>`;
    const sigilHtml = sigils.length
      ? `<p class="dim" style="margin-bottom:4px">Break a sigil at the threshold? It is spent, and the whole descent bends into its biome.</p>
        ${sig('', 'No sigil — the Stair as it is', '#cccccc', '')}
        ${sigils.map((x) => sig(x.id, `${MAT[x.id].icon} ${escapeHtml(MAT[x.id].name)} ×${x.qty} — ${escapeHtml(SIGIL[x.id].biome.name)} · ${escapeHtml(DELVE_MODS[SIGIL[x.id].mod].name)}`, MAT[x.id].color, MAT[x.id].desc)).join('')}`
      : '';
    // Dungeon 5.0: ask adventurers along (friends and guildmates from anywhere, others nearby)
    const going = invitedAllies(g);
    // (R2-live: the adventurers of a realm's page are not asked along)
    const cands = g.sim.mirrored ? [] : inviteCandidates(g);
    const who = (a: AgentState, state: string) =>
      `<div class="row" style="gap:6px;margin:2px 0" data-ally="${a.id}"><span style="color:#9fd8ff">${escapeHtml(a.name)}</span><span class="dim fs-xs">Lv ${g.sim.combatLevel(a)} · ${escapeHtml(opinionLabel(affinity(a, 'player')))}</span><span class="spacer"></span>${state}</div>`;
    const allyHtml =
      going.length || cands.length
        ? `<p class="dim" style="margin:8px 0 4px">Companions (up to ${ALLY_MAX}) — they fight at your side and take a ${Math.round(ALLY_CUT * 100)}% cut of the gold you pick up.</p>
        <div data-allies>${going.map((a) => who(a, '<span style="color:#7dffb0">Coming</span>')).join('')}${cands.map((a) => who(a, '<button data-invite>Invite</button>')).join('')}</div>`
        : '';
    this.modal(
      `<h2 class="title delve-choice">Descend into ${DELVE_NAME}</h2>
      ${depths.length > 1 ? '<p class="dim">Where do you begin? Checkpoints are unlocked every five depths.</p>' : ''}
      ${sigilHtml}
      ${allyHtml}
      <div class="row" style="gap:8px;margin-top:8px">${depths.map(btn).join('')}<span class="spacer"></span><button data-no>Not now</button></div>`,
      (m, close) => {
        ($('[data-no]', m) as HTMLElement).onclick = close;
        m.querySelectorAll<HTMLElement>('[data-ally]').forEach((row) => {
          const b = row.querySelector<HTMLButtonElement>('[data-invite]');
          const a = g.sim.byId(row.dataset.ally!);
          if (!b || !a) return;
          b.onclick = () => {
            const ans = act(g, 'inviteAlly', a.id, 1);
            const span = document.createElement('span');
            span.style.color = ans.ok ? '#7dffb0' : '#ff9f6f';
            span.textContent = ans.ok ? 'Coming' : ans.why === 'full' ? 'Party full' : 'Declined';
            b.replaceWith(span);
          };
        });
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
        m.querySelectorAll<HTMLElement>('[data-depth]').forEach(
          (b) =>
            (b.onclick = () => {
              close();
              act(g, 'beginDelve', +b.dataset.depth!, pick || undefined);
            }),
        );
      },
    );
  }

  help() {
    this.modal(
      `<h1 class="title">How to play</h1>
      <p class="touch-help"><span class="kbd">Tap</span> move, attack, gather, talk to ${this.g.chunked ? 'people and ' : ''}buildings · <span class="kbd">Drag</span> walk · <span class="kbd">Pinch</span> zoom<br>
      <span class="kbd">Long-press</span> an item for its menu · <span class="kbd">Tap</span> any icon to see its details · <span class="kbd">Tap</span> the small map for the big one<br>
       Bar at the bottom: techniques, eat, draught${this.g.chunked ? ' · <span class="kbd">Places</span> in the menu: where everything is, in town' : ''}</p>
      <p class="desk-help"><span class="kbd">Left click</span> move, attack, gather, talk to ${this.g.chunked ? 'people and ' : ''}buildings · <span class="kbd">WASD</span> / arrows move<br>
      <span class="kbd">1</span>–<span class="kbd">4</span> techniques · <span class="kbd">Q</span> eat · <span class="kbd">E</span> draught · <span class="kbd">Mouse wheel</span> zoom<br>
      <span class="kbd">B</span> bags · <span class="kbd">C</span> character · <span class="kbd">K</span> skills · <span class="kbd">R</span> realm · <span class="kbd">J</span> questbook · <span class="kbd">M</span> map · <span class="kbd">Enter</span> chat · <span class="kbd">Esc</span> close${this.g.chunked ? ' · <span class="kbd">F</span> where everything is, in town' : ''}</p>
      ${this.g.chunked ? '' : '<p><span style="color:#7dffb0">◆</span> before a name: that adventurer is in a group. Click or tap them to open their card and ask to join; any card lets you invite that adventurer to your party.</p>'}
      <p class="dim">The realm is shared with many other adventurers. They gather, craft, fight and trade at the Trading Post — prices are set by them, and by you.
      Bags full? Store your hoard in the town Vault.
      The world keeps living while you are away. Your progress is saved automatically ${this.g.chunked ? 'by the realm\'s server' : 'in this browser'}.</p>
      <div class="row"><span class="spacer"></span><button class="primary" data-ok>Got it</button></div>`,
      (m, close) => (($('[data-ok]', m) as HTMLElement).onclick = close),
    );
  }

  settings() {
    const g = this.g;
    this.modal(
      `<h2 class="title">Settings</h2>
      <p><label><input type="checkbox" id="shownames" ${g.s.settings.showNames ? 'checked' : ''}> Show other adventurers' names</label></p>
      <p><label><input type="checkbox" id="sound" ${g.s.settings.sound !== false ? 'checked' : ''}> Sound</label> <input type="range" id="vol" min="0" max="100" value="${Math.round((g.s.settings.volume ?? 0.6) * 100)}" style="vertical-align:middle;width:120px"></p>
      <p><label><input type="checkbox" id="ambience" ${g.s.settings.ambience !== false ? 'checked' : ''}> Ambient sounds of the land</label></p>
      <p><label><input type="checkbox" id="music" ${g.s.settings.music !== false ? 'checked' : ''}> Music</label></p>
      <p><label><input type="checkbox" id="goalmark" ${g.s.settings.goalMarker !== false ? 'checked' : ''}> Point the way to the current goal</label></p>
      <p><label><input type="checkbox" id="classic2d" ${g.s.settings.classic2d ? 'checked' : ''}> Classic 2D graphics</label> <span class="dim">(reloads the game)</span></p>
      <p><label>Interface size <select id="uiscale">${UI_SCALES.map((s) => `<option value="${s}" ${(g.s.settings.uiScale ?? 0) === s ? 'selected' : ''}>${uiScaleLabel(s, window.innerWidth, window.innerHeight)}</option>`).join('')}</select></label></p>
      <p class="dim">Your progress saves automatically every 20 seconds. You can copy a backup code to keep it safe or move to another browser.</p>
      <div class="row"><button id="exp">Copy backup code</button><button id="imp">Restore from code…</button></div>
      <p class="dim" style="margin-top:14px">Game version ${__APP_VERSION__} · <button id="news">What's new</button> <button id="report">Report a bug or give feedback…</button></p>
      <div class="row"><button id="wipe" class="danger">Delete character…</button><span class="spacer"></span><button class="primary" data-ok>Close</button></div>`,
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
        ($('#vol', m) as HTMLInputElement).oninput = (e) => (g.s.settings.volume = +(e.target as HTMLInputElement).value / 100);
        ($('#exp', m) as HTMLElement).onclick = () => this.emit('export');
        ($('#imp', m) as HTMLElement).onclick = () => (close(), this.emit('import'));
        ($('#wipe', m) as HTMLElement).onclick = () => (close(), this.emit('wipe'));
        ($('#report', m) as HTMLElement).onclick = () => (close(), reportModal((h, b) => this.modal(h, b), g, __APP_VERSION__));
        ($('#news', m) as HTMLElement).onclick = () => (close(), this.whatsNew());
      },
    );
  }

  /** The latest teaser notes, again (Settings). */
  whatsNew() {
    newsPanel((h, b, c) => this.modal(h, b, c), { title: "What's new", sub: 'lately in the realm', lines: latestNews(__APP_VERSION__), version: __APP_VERSION__, button: 'Close' });
  }

  private handlers: Record<string, () => void> = {};
  onAction(ev: string, fn: () => void) {
    this.handlers[ev] = fn;
  }
  private emit(ev: string) {
    this.handlers[ev]?.();
  }
}

declare global {
  const __APP_VERSION__: string;
}
