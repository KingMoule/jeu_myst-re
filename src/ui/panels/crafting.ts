// The window of a crafting station: Forge, Hearth, Workbench, Alembic, Trophy Lodge, Tannery, Mason's Yard. It is the
// interface kit's worked example (docs/design/look2-ui.md): first what is shown (`craftRows`, `craftChoices`: plain data,
// tested), then its html from the kit's pieces, then what its buttons do. Its css (crafting.css) is layout only.
import './crafting.css';
import { act } from '../../game/ops';
import { escapeHtml, fmtDuration, fmtNum } from '../../core/util';
import { BASE, BUFF_LABELS, MAT, type Item, type Slot } from '../../data/items';
import { itemColor } from '../../game/sets';
import { PLAYER_RECIPES, STATION_NAMES, craftedIlvl, type Recipe, type StationId } from '../../data/recipes';
import { QUEST, taughtLine } from '../../data/quests';
import { MAX_LEVEL, SKILL_BY_ID, levelProgress } from '../../data/skills';
import { recipeMakes } from '../text';
import { noteCraft } from '../deeds';
import { lodgeIntroHtml, recarveHtml, talismanRowHtml, talismanTipHtml, virtueText, type HeldTalisman } from '../lodge';
import { bindWorks, worksHtml } from '../works';
import { bindSeasonWork, seasonWorkHtml } from '../seasonwork';
import { KILN_OPEN } from '../../data/kilnopen';
import { leatherRowHtml, leatherTipHtml, packRowHtml, packTipHtml, tanneryIntroHtml } from '../tannery';
import { leatherOf, packOf } from '../../game/leatherwork';
import { talismanOf } from '../../game/talismanry';
import { bagSize, countMat } from '../../game/inventory';
import { patternPiece, patternRange } from '../../game/bookgear';
import { PATRON_BY_ID, REP_TIERS, SECRET_TIER } from '../../game/contracts';
import type { Game } from '../../game/game';
import { MARKET_GROUPS } from '../marketgroups';
import { emptyHtml, filterHtml, found, gearIcon, goodCell, goodIcon, headHtml, needsHtml, plainCell, rowHtml, rowStep, runBar, sectHtml, tagHtml, wayHtml, type Choice } from '../kit/kit';
import { recipeState } from '../kit/links';
import { $ } from './shared';
import type { UI } from '../ui';
import { signs } from '../kit/signs';
import { dress } from '../cut/sheets';
import { forge } from '../cut/sheets/forge';
import { TOWN } from '../cut/sheets/index';

// ---- what is shown
export interface CraftRow {
  r: Recipe;
  /** What it makes, in words. */
  name: string;
  /** The group it stands under. */
  kind: string;
  state: 'open' | 'locked' | 'secret';
  /** How many can be made now. */
  max: number;
}
const WORN: Partial<Record<Slot, string>> = { weapon: 'Arms', offhand: 'Arms', ring: 'Talismans', amulet: 'Talismans' };
/** A recipe's group: gear by where it goes, goods as on the Trading Post's list. */
export const craftKind = (r: Recipe): string =>
  r.outBags ? 'Packs' : r.outGear ? WORN[BASE[r.outGear.base].slot] ?? 'Armour' : MARKET_GROUPS.find(([, ids]) => ids.includes(r.outMat!.id))?.[0] ?? 'Other goods';

/** The station's rows for this player, group by group, each from its lowest level up. */
export function craftRows(g: Game, st: StationId): CraftRow[] {
  const rows: CraftRow[] = [];
  for (const r of PLAYER_RECIPES) {
    if (r.station !== st) continue;
    const state = recipeState(g, r);
    const pack = packOf(r.id);
    // a pack you already wear, or one too big for now, is not worth a row
    if (state === 'hidden' || (pack && bagSize(g.p.inv) >= pack.bags)) continue;
    rows.push({ r, name: talismanOf(r.id)?.name ?? (patternPiece(r.id) ? r.name : recipeMakes(r)), kind: craftKind(r), state, max: state === 'open' ? g.maxCraftable(r) : 0 });
  }
  const order = [...new Set(rows.slice().sort((a, b) => a.r.level - b.r.level).map((x) => x.kind))];
  return rows.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.r.level - b.r.level);
}
/** The choices over the list: everything, what can be made now, then each group (when there are two or more). */
export function craftChoices(rows: readonly CraftRow[]): Choice[] {
  const kinds = [...new Set(rows.map((x) => x.kind))];
  return [{ id: '', name: 'All', n: rows.length }, { id: 'ready', name: 'Ready', n: rows.filter((x) => x.max > 0).length }, ...(kinds.length > 1 ? kinds.map((k) => ({ id: k, name: k })) : [])];
}
export const craftShown = (rows: readonly CraftRow[], pick: string, typed: string): CraftRow[] =>
  rows.filter((x) => (!pick || (pick === 'ready' ? x.max > 0 : x.kind === pick)) && found(`${x.name} ${x.r.inputs.map((i) => MAT[i.id].name).join(' ')}`, typed));

/** The choices show from this many rows, the search box from that many. */
const CHOICES_AT = 8;
const FIND_AT = 24;
export const CREST: Partial<Record<StationId, string>> = { forge: '🔨', hearth: '🍳', workbench: '🏹', alembic: '⚗', lodge: '🧿', tannery: '🧵', yard: '🧱' };

/** What the list shows now, for the station it was chosen at. */
let view: { st?: StationId; pick: string; find: string } = { pick: '', find: '' };

// ---- its html
const anvilTips = new Map<string, string | number>();
/** What is held in the Vault of a material, for its slip ("" when all of it is in the bags). */
const inVault = (g: Game, id: string): string => { const n = g.craftHave(id) - countMat(g.p.inv, id); return n > 0 ? `<div>${fmtNum(n)} of them in your Vault</div>` : ''; };
/** What more is known of a piece than its name: a talisman's virtue, a leather's grain, a pack's slots. */
function asideHtml(g: Game, r: Recipe, lvl: number, short = false): string {
  const [pack, lea, tal, pat] = [packOf(r.id), leatherOf(r.id), talismanOf(r.id), patternPiece(r.id)];
  return tal ? talismanRowHtml(tal, lvl, short) : lea ? leatherRowHtml(lea, lvl, short) : pack ? packRowHtml(pack, bagSize(g.p.inv)) : pat ? `<div class="fs-xs grain">≋ ${short ? '' : `${BASE[pat.base].name} · grain `}${virtueText(pat.stat, ...patternRange(pat, Math.max(lvl, pat.level)))}</div>` : '';
}
function craftRowHtml(ui: UI, x: CraftRow): string {
  const g = ui.g;
  const { r, name, max } = x;
  const lvl = g.level(r.skill);
  const out = r.outMat ? MAT[r.outMat.id] : null;
  const [pack, lea, tal] = [packOf(r.id), leatherOf(r.id), talismanOf(r.id)];
  const patron = r.patron ? PATRON_BY_ID[r.patron]?.name ?? '' : '';
  const secret = r.quest ? ` ${tagHtml(x.state === 'secret' ? `✦ ${escapeHtml(QUEST[r.quest].title)}` : '✦ taught', 'gold', taughtLine(r.quest))}` : r.patron ? ` ${tagHtml(x.state === 'secret' ? `✦ needs ${REP_TIERS[SECRET_TIER].name} with ${escapeHtml(patron)}` : '✦ patron secret', 'gold', `A trade secret of ${patron}`)}` : '';
  const tip = ui.regTip(() =>
    tal ? talismanTipHtml(tal, lvl)
    : lea ? leatherTipHtml(lea, lvl)
    : pack ? packTipHtml(pack, bagSize(g.p.inv))
    : out ? ui.matTip(out.id)
    : `<div class="nm">${name}</div><div class="dim">Crafted gear: item level ${craftedIlvl(r.outGear!.tier, lvl)} at your skill.<br>Higher skill = better chance of rarer quality.</div>`,
  );
  anvilTips.set(r.id, tip);
  const needs = needsHtml(r.inputs.map((i) => ({ id: i.id, need: i.qty, have: g.craftHave(i.id), tip: ui.regTip(() => ui.matTip(i.id, inVault(g, i.id))) })));
  const extra = asideHtml(g, r, lvl, true); // (its kind and xp are on the plate)
  // (what cannot be made says why, in words: no buttons that cannot be pressed)
  const short = r.inputs.find((i) => g.craftHave(i.id) < i.qty);
  const btn = (n: number, words: string) => `<button data-c="${r.id}" data-n="${n}"${max < n ? ' disabled' : ''}>${words}</button>`;
  const acts = max < 1 ? '' : pack ? btn(1, 'Sew') : `${btn(1, '1')}${btn(5, '5')}${btn(max, `All ${max}`)}`;
  const why = max > 0 ? '' : x.state === 'locked' ? `${SKILL_BY_ID[r.skill].name} ${r.level}` : short ? `Need ${short.qty - g.craftHave(short.id)} ${MAT[short.id].name}` : '';
  return rowHtml({
    pic: out ? goodCell(out.id) : plainCell(pack ? '🎒' : gearIcon(r.outGear!.base, r.outGear!.tier, r.name), name, { lvl: r.outGear?.tier }),
    name: `${(r.patron || r.quest) && out ? `${r.name} → ` : ''}${name}${out && r.outMat!.qty > 1 ? ` <span class="k-n">×${r.outMat!.qty}</span>` : ''}${secret}${x.state === 'open' && !tal ? ` <span class="k-n">${r.xp} xp</span>` : ''}${extra ? `<span class="k-aside">${extra}</span>` : ''}`,
    small: needs,
    fig: `<small>make</small>${fmtNum(max)}`, // (how many can be made: what the station is opened for)
    why: escapeHtml(why),
    acts,
    stop: max < 1 ? `${name}, cannot be made: ${why || (r.quest ? QUEST[r.quest].title : `needs ${REP_TIERS[SECRET_TIER].name} with ${patron}`)}` : undefined,
    // (the plate says it, and its picture has the slip: none over the buttons)
    data: { recipe: r.id, ...(max < 1 && { short: 1 }) },
    state: `${x.state === 'open' ? '' : 'locked'}${g.action?.type === 'craft' && g.action.recipe === r ? ' cr-now' : ''}`.trim(),
  });
}

/** The craft the window was last drawn with, and how far it had come when last looked at. */
let drawn: { st?: StationId; recipe?: Recipe; left?: number; at: number } = { at: 0 };
const craftNow = (g: Game) => (g.action?.type === 'craft' ? g.action : null);
/**
 * The craft is no longer the one `st`'s window shows: begun, ended, one item further, or started over. On a realm's page
 * the order leaves with the click and the craft comes with a later message, often after the click's own redraw.
 */
export function craftMoved(g: Game, st: StationId): boolean {
  if (drawn.st !== st) return false;
  const a = craftNow(g);
  const at = a?.timer ?? 0;
  const moved = a?.recipe !== drawn.recipe || a?.left !== drawn.left || at < drawn.at;
  drawn.at = at;
  return moved;
}

function busyHtml(g: Game): string {
  const a = craftNow(g);
  if (!a) return '';
  const { recipe: r } = a;
  // (the seconds one takes, as game.ts counts them)
  const need = r.time * Math.max(0.5, 1 - (g.level(r.skill) - r.level) * 0.01);
  const pic = r.outMat ? goodIcon(r.outMat.id) : r.outGear ? gearIcon(r.outGear.base, r.outGear.tier, r.name) : '🎒';
  return `<div class="cr-busy card"><span class="cr-pic">${pic}</span><div class="k-main"><div><span class="gold">Crafting ${escapeHtml(recipeMakes(r))}</span> <span class="k-n">${a.left} left</span></div>${runBar(a.timer, need)}</div><button id="stopc">Stop</button></div>`;
}

/** Talismans the player wears or carries (the Lodge's re-carving bench). */
function heldTalismans(ui: UI): HeldTalisman[] {
  const p = ui.g.p;
  const out: HeldTalisman[] = [];
  for (const slot of ['ring', 'amulet'] as const) if (p.equip[slot]?.virtue) out.push({ where: slot, item: p.equip[slot]! });
  p.inv.forEach((e, i) => {
    if (e?.kind === 'item' && e.item.virtue) out.push({ where: i, item: e.item });
  });
  return out;
}

/** What a good is for, in one line: what it does when eaten or drunk, else its own words. */
function goodFor(id: string): string {
  const m = MAT[id];
  const does = [m.heal ? `Heals ${m.heal} health` : '', m.buff ? `${BUFF_LABELS[m.buff.stat].replace('{v}', String(m.buff.value))} for ${fmtDuration(m.buff.dur)}` : '', m.edge ? `+${m.edge.value}% damage for ${fmtDuration(m.edge.dur)}` : ''].filter(Boolean);
  return does.length ? `${does.join('. ')}.` : m.desc;
}

/** The station's plate: the piece in hand (on the anvil, in the pan, on the bench). What is being made; else the row last pointed at; else the first that can be made. */
let onAnvil = '', struck: number | undefined, last = '';
/** The pieces already in the bags, and the one that came off the anvil last: its name stands on the plate until the next. */
let held: Set<string> | null = null, made: Item | null = null;
function newlyMade(g: Game): boolean {
  const items = g.p.inv.flatMap((q) => (q?.kind === 'item' ? [q.item] : []));
  const fresh = held && struck !== undefined ? items.filter((it) => !held!.has(it.uid) && it.crafter === g.p.name).pop() : undefined;
  held = new Set(items.map((it) => it.uid));
  if (fresh) made = fresh;
  return !!fresh;
}
function plateHtml(g: Game, rows: readonly CraftRow[], id?: string): string {
  const a = craftNow(g), fresh = newlyMade(g);
  onAnvil = id || (a?.recipe?.id ?? onAnvil); // (what was struck last stays on it when it is done)
  const x = rows.find((q) => q.r === a?.recipe) ?? rows.find((q) => q.r.id === onAnvil) ?? rows.find((q) => q.max > 0) ?? rows[0];
  if (!x) return '';
  const { r, name } = x;
  const mine = made && made.base === r.outGear?.base && made.tier === r.outGear.tier ? made : null; // (another piece laid on the anvil: its own name)
  // (struck: another piece is laid on it, or one more is done)
  const strike = (id && last !== r.id) || (a && a.left !== struck);
  [struck, last] = [a?.left, r.id];
  const pic = r.outMat ? goodIcon(r.outMat.id) : r.outGear ? gearIcon(r.outGear.base, r.outGear.tier, r.name) : '🎒';
  const word = r.outGear ? 'Higher skill, better chance of a rarer piece.' : r.outMat ? goodFor(r.outMat.id) : '';
  const what = `Level ${r.level} · ${r.xp} xp${r.outGear ? ` · item level ${craftedIlvl(r.outGear.tier, g.level(r.skill))}` : ''}`;
  const needs = r.inputs.map((i) => { const have = g.craftHave(i.id), far = have - countMat(g.p.inv, i.id); return `<div class="fg-need ${have >= i.qty ? 'ok' : 'no'}">${goodIcon(i.id)}<b>${fmtNum(have)}/${i.qty}</b><span>${escapeHtml(MAT[i.id].name)}${far > 0 ? ` <small>${fmtNum(far)} in vault</small>` : ''}</span></div>`; }).join('');
  const aside = asideHtml(g, r, g.level(r.skill));
  const out = mine ? `${fresh ? '<i class="fg-flood"></i>' : ''}<div class="fg-made${mine.rarity >= 3 ? ' fg-great' : ''}" style="--mc:${itemColor(mine)}"><small>Made</small>${escapeHtml(mine.name)}</div>` : '';
  return `<div class="fg-pic${strike ? ' fg-strike' : ''}" data-tip="${anvilTips.get(r.id) ?? ''}">${pic}</div>${out}${a ? busyHtml(g) : `${mine ? '' : `<div class="fg-name">${escapeHtml(name)}</div>`}<div class="fg-line">${what}</div>`}<div class="fg-needs">${needs}</div>${aside && !a ? `<div class="fg-word">${aside}</div>` : ''}${word && !a ? `<div class="fg-word">${word}</div>` : ''}`;
}
/** Sets the plate beside the list (it does not scroll with it) and lets a row pointed at lay its piece on the anvil. */
function plate(g: Game, el: HTMLElement, st: StationId, rows: readonly CraftRow[]): void {
  const at = $('.fg-plate', el), list = $('.cr-list', el);
  if (!at || !list) return;
  el.append(at);
  el.classList.add('craft');
  dress(el, TOWN[st] ?? forge);
  const mark = () => el.querySelectorAll<HTMLElement>('.recipe').forEach((q) => q.classList.toggle('k-on', q.dataset.recipe === last));
  const point = (e: Event) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.recipe')?.dataset.recipe;
    if (!id || id === last || craftNow(g)) return;
    at.innerHTML = signs(plateHtml(g, rows, id));
    mark();
  };
  mark();
  // (a real move: `pointerover` also comes when the list is drawn under a mouse at rest)
  list.addEventListener('pointermove', point);
  list.addEventListener('focusin', point);
  keys(list);
}
/**
 * The keyboard in the list. Each row that can be made has its buttons for Tab; up and down go from a recipe to the next, so
 * its hundred is not a hundred presses. What cannot be made is one stop, the whole row, and all of those are one for Tab.
 */
function keys(list: HTMLElement): void {
  const short = [...list.querySelectorAll<HTMLElement>('.recipe[data-short]')];
  const stop = (at?: HTMLElement) => short.forEach((q) => (q.tabIndex = q === at ? 0 : -1));
  stop(short[0]);
  let wish = 0;
  list.addEventListener('focusin', (e) => { if (short.includes(e.target as HTMLElement)) stop(e.target as HTMLElement); });
  // (a click on one does not give it the keys: Enter after it still opens the chat)
  list.addEventListener('mousedown', (e) => {
    if (!(e.target as HTMLElement).closest('[data-short]')) return;
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
  });
  list.addEventListener('keydown', (e) => {
    const from = e.target as HTMLElement;
    const rows = [...list.querySelectorAll<HTMLElement>('.recipe')].map((q) => (q.dataset.short ? [q] : [...q.querySelectorAll<HTMLElement>('[data-c]:not(:disabled)')])).filter((q) => q.length);
    const mine = rows.findIndex((q) => q.includes(from));
    if (mine < 0) return;
    const to = rowStep(e.key, rows.map((q) => q.length), mine, rows[mine].indexOf(from), wish);
    // (Enter on a button presses it; on a row that cannot be made it does nothing, nor does the page strike or open the chat)
    if (!to && !(from.dataset.short && (e.key === 'Enter' || e.key === ' '))) return;
    e.preventDefault();
    e.stopPropagation(); // (the page's own arrows walk)
    if (!to) return;
    wish = to[2];
    rows[to[0]][to[1]].focus();
  });
}

export function renderCrafting(ui: UI, st: StationId) {
  const g = ui.g;
  const skill = PLAYER_RECIPES.find((r) => r.station === st)!.skill;
  const lvl = g.level(skill);
  const rows = craftRows(g, st);
  const choices = craftChoices(rows);
  // (the choice is this station's; one that no longer stands, or that hides the row a card asked to see, falls back to all)
  if (view.st !== st) view = { st, pick: '', find: '' };
  if (ui.asked?.kind === st && !ui.asked.seen) (view.pick = ''), (view.find = '');
  if (!choices.some((c) => c.id === view.pick)) view.pick = '';
  const shown = craftShown(rows, view.pick, view.find);
  const groups = [...new Set(shown.map((x) => x.kind))]
    .map((k) => shown.filter((x) => x.kind === k))
    .map((list) => (choices.length > 2 ? sectHtml(list[0].kind, list.length) : '') + list.map((x) => craftRowHtml(ui, x)).join(''));
  const find = rows.length >= FIND_AT ? { attr: 'cfind', value: view.find, label: 'Find…' } : undefined;
  const lp = levelProgress(g.p.xp[skill]);
  const had = globalThis.document?.activeElement;
  const keyed = had?.matches(':focus-visible') ? had.closest<HTMLElement>('.cr-list .recipe')?.dataset.recipe : undefined;
  const el = ui.stationShell(
    headHtml({ crest: CREST[st], title: ui.outpostStation()?.name ?? STATION_NAMES[st], sub: `${SKILL_BY_ID[skill].name} ${lvl}`, pct: lp.pct, way: lvl < MAX_LEVEL ? wayHtml(lp.cur, lp.need, lvl + 1) : undefined }),
    `${KILN_OPEN ? ui.yardTabs() : ''}${st === 'lodge' ? lodgeIntroHtml(lvl) : st === 'tannery' ? tanneryIntroHtml(lvl, bagSize(g.p.inv)) : ''}${st === 'yard' ? seasonWorkHtml(g) : ''}<div class="fg-plate">${plateHtml(g, shown.length ? shown : rows)}</div>
    ${rows.length >= CHOICES_AT ? filterHtml('ck', choices, view.pick, find) : ''}
    <div class="cr-list">${groups.join('') || emptyHtml(CREST[st] ?? '🔍', view.find ? 'Nothing by that name.' : 'Nothing can be made from what you carry.', '<button data-ck="">Show all</button>')}</div>
    ${st === 'lodge' ? recarveHtml(heldTalismans(ui), lvl, g.p.gold, (id) => g.craftHave(id)) : ''}${st === 'yard' ? worksHtml(g) : ''}
    <p class="dim fs-xs">Missing materials? Gather them yourself, or buy them from other adventurers at the Trading Post. Materials in your Vault are used too while you are in town.</p>`,
  );

  plate(g, el, st, shown.length ? shown : rows);
  // (the last one that could be made was made, or its goods came in: the keys stay on the recipe)
  if (keyed) $(`.cr-list [data-recipe="${keyed}"][data-short], .cr-list [data-recipe="${keyed}"] [data-c]`, el)?.focus({ preventScroll: true });
  const now = craftNow(g);
  drawn = { st, recipe: now?.recipe, left: now?.left, at: now?.timer ?? 0 };

  // ---- what its buttons do
  const again = () => (ui.dirty.station = true);
  el.querySelectorAll<HTMLElement>('[data-c]').forEach((b) => (b.onclick = () => (noteCraft(g, b.dataset.c!), g.craftStart(b.dataset.c!, +b.dataset.n!), again())));
  el.querySelectorAll<HTMLElement>('[data-ck]').forEach((b) => (b.onclick = () => ((view.pick = b.dataset.ck!), (view.find = ''), ui.hideTip(), ui.renderStation())));
  el.querySelectorAll<HTMLInputElement>('[data-cfind]').forEach((box) => {
    box.oninput = () => ((view.find = box.value), ui.renderStation());
    // (the page's own keys walk and open the chat; Escape still closes)
    box.onkeydown = (e) => { if (e.key !== 'Escape') e.stopPropagation(); };
  });
  if (st === 'yard') bindWorks(el, (id, n, fit) => (act(g, fit ? 'deliverFittings' : 'deliverBlocks', id, n), again())), bindSeasonWork(el, g, again);
  if (KILN_OPEN) ui.bindYardTabs(el);
  el.querySelectorAll<HTMLElement>('[data-rc]').forEach((b) => {
    const w = b.dataset.rc!;
    b.onclick = () => (g.recarveTalisman(w === 'ring' || w === 'amulet' ? w : +w, b.dataset.rt!), again());
  });
  const stop = $('#stopc', el);
  if (stop) stop.onclick = () => (g.stopAction(), again());
}
