import './seasonwork.css';
import { escapeHtml } from '../core/util';
import { MAT } from '../data/items';
import { SEASONS } from '../data/seasons';
import { BOON, BOON_AT, crewSize, GILD_MARKS, LINE_FULL, LINE_GOODS, lineOf, READY_AT, RIBBON_MARKS, ROPE_MARKS, ROPES_MAX, SEASON_GOODS } from '../data/seasonwork';
import { andList, goodsWord, LINE_HINT, SEASON_REFUSED, SEASON_WORK_DESC, stageWord } from '../data/seasonworktext';
import type { SkillId } from '../data/skills';
import type { Game } from '../game/game';
import { countMat } from '../game/inventory';
import { act, refusalOf } from '../game/ops';
import { canCall } from '../game/raising';
import { mySeasonWork, seasonWork, spareGoods, type SeasonWorkView } from '../game/seasonwork';
import { atSeasonSite } from '../game/worksite';
import { seasonWorkSvg } from './cut/sheets/seasonwork';
import { goodCell, rowHtml, sectHtml } from './kit/kit';
import { keepTogether } from './text';

/**
 * The season's work in the Yard's window (docs/design/works2.md section 7). From the top: what it is and how far it is,
 * what can be done now ("Give what you can spare", then a crew that waits to be called: both above the fold at 720 px), my marks and ribbons,
 * the four bars with what my bags would add, the boon, the crew and its chest, then one good at a time. Its buttons go through ops.ts `act`: 'giveSeason', 'giveSeasonGood', 'callCrew', 'takeRope'.
 * On a realm it says nothing of the season's turn (3.7): only solo has `SeasonWorkView.left`.
 */

const onRealm = (g: Game) => g.chunked || g.sim.mirrored;
/** How long it still stands, where that may be said: never on a realm, whatever the view holds (3.7). */
const standsFor = (g: Game, v: SeasonWorkView): number | undefined => (onRealm(g) ? undefined : v.left);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const pct = (part: number) => Math.min(100, Math.floor(part * 100 + 1e-6));
const num = (n: number) => Math.floor(n).toLocaleString('en-US');
const goods = (n: number, mat: string) => `${num(n)} ${escapeHtml(goodsWord(n, mat))}`;
/** "40 min", "4 h", "1 d 4 h": it is drawn anew now and then, not each second. */
export function waitWords(s: number): string {
  if (s < 3600) return keepTogether(`${Math.max(1, Math.ceil(s / 60))} min`);
  const h = Math.floor(s / 3600);
  return keepTogether(h < 24 ? `${h} h` : `${Math.floor(h / 24)} d ${h % 24} h`);
}
/** What everyone does with the skill of the season. */
const DOES: Partial<Record<SkillId, string>> = { logging: 'gathers wood', mining: 'mines', fishing: 'fishes', herbalism: 'gathers herbs' };

interface Held {
  mat: string;
  line: number;
  /** In the bags, and how many of those its line has room for. */
  have: number;
  fits: number;
  /** Points each. */
  pts: number;
}
/** What the bags hold that some line has room for, line by line, the plainest first. */
function held(g: Game, v: SeasonWorkView): Held[] {
  return SEASON_GOODS.map((s) => {
    const line = lineOf(v.def, s.id);
    const have = line < 0 ? 0 : countMat(g.p.inv, s.id);
    return { mat: s.id, line, have, fits: have && Math.min(have, Math.floor((LINE_FULL - v.pts[line]) / s.pts + 1e-6)), pts: s.pts };
  })
    .filter((h) => h.fits > 0)
    .sort((a, b) => a.line - b.line || a.pts - b.pts);
}

function stateHtml(v: SeasonWorkView): string {
  const all = pct(v.fill);
  const words = v.raise
    ? 'The crew is at work on it.'
    : v.ready > v.raised
      ? `<b class="gold">${cap(stageWord(v.raised + 1))} is ready to raise.</b> It waits for the crew.`
      : v.raised >= 3
        ? 'Crowned. It stands as the crew left it, whatever becomes of the goods.'
        : !v.raised && v.fill < 0.005
          ? 'Staked out. It wants its first load.'
          : `${cap(stageWord(v.raised + 1))} is ready at ${pct(READY_AT[v.raised])}% of all goods.`;
  const last = v.last ? `<span class="sw-last">Last load: <b>${escapeHtml(v.last)}</b></span>` : '';
  return `<div class="sw-state"><span>${words}</span>${last}</div>
    <div class="sw-whole"><div class="bar"><i style="width:${all}%"></i>${READY_AT.map((at, i) => `<u class="${v.ready > i ? 'on' : ''}" style="left:${at * 100}%"></u>`).join('')}</div><span class="k-n">${all}%</span></div>`;
}

const seasonShort = (id: string) => (SEASONS.find((s) => s.id === id)?.name ?? '').replace(/^The /, '');
const ribbonHtml = (season: string, state: 0 | 1 | 2) => `<span class="sw-ribbon${state === 2 ? ' gilt' : state ? '' : ' none'}" data-season="${season}" aria-hidden="true"></span>`;

function marksHtml(g: Game, v: SeasonWorkView): string {
  const my = mySeasonWork(g);
  const n = Math.floor(my.marks);
  const words =
    my.ribbon === 2
      ? 'Your ribbon is gilded, for good.'
      : my.ribbon === 0 && n < RIBBON_MARKS
        ? `The ribbon at ${RIBBON_MARKS}.`
        : n >= GILD_MARKS
          ? 'The ribbon is yours for good, and gilded once the work is crowned.'
          : `The ribbon is yours for good. Gilded at ${GILD_MARKS}${v.raised >= 3 ? '' : ', once the work is crowned'}.`;
  const kept = SEASONS.filter((s) => my.ribbons[s.id]?.[0] > 0).map((s) => {
    const [earned, gilded] = my.ribbons[s.id];
    return `<span class="sw-kept">${ribbonHtml(s.id, gilded > 0 ? 2 : 1)}${escapeHtml(seasonShort(s.id))} ribbon ×${earned}${gilded ? `, ${gilded} gilded` : ''}</span>`;
  });
  return `<div class="sw-mine">${ribbonHtml(v.def.season, my.ribbon)}<div class="k-main"><div><b class="sw-marks" data-sw-marks="${n}"><i>${num(n)}</i> mark${n === 1 ? '' : 's'}.</b> ${words}</div>
    ${kept.length ? `<div class="sw-ribbons fs-xs">${kept.join('')}</div>` : `<div class="fs-xs dim">Each point you give is a mark of yours.</div>`}</div></div>`;
}

function barsHtml(v: SeasonWorkView, mine: readonly Held[]): string {
  const bars = v.def.lines.map((line, i) => {
    const room = LINE_FULL - v.pts[i];
    const at = room < 1 ? 100 : pct(v.pts[i] / LINE_FULL);
    const add = Math.min(room, mine.reduce((s, h) => s + (h.line === i ? h.fits * h.pts : 0), 0));
    const under = room < 1 ? 'full' : add ? `<span class="k-lead">+${num(add)} in your bags</span>` : LINE_HINT[line];
    return `<div class="sw-line sw-${line}"><div class="sw-lh"><span>${LINE_GOODS[line].name}</span><span class="k-n">${at}%</span></div>
      <div class="bar"><i style="width:${at}%"></i>${add ? `<b style="left:${at}%;width:${Math.min(100 - at, Math.max(1, (add / LINE_FULL) * 100)).toFixed(1)}%"></b>` : ''}</div>
      <div class="fs-xs dim">${under}</div></div>`;
  });
  return `<div class="sw-bars">${bars.join('')}</div>`;
}

/** The boon as it stands, and what the next step of it asks. */
function boonHtml(v: SeasonWorkView): string {
  const who = `Everyone ${DOES[v.def.skill] ?? 'works'}`;
  const i = v.boon ? BOON.findIndex((b) => b === v.boon) + 1 : 0;
  const now = v.boon ? `<b class="good">${who} with +${v.boon}% xp</b> while the crew has goods.` : '';
  const asks = i < 3 ? [v.raised <= i ? `${stageWord(i + 1)} is raised` : '', v.fill < BOON_AT[i] ? `the goods are at ${pct(BOON_AT[i])}%` : ''].filter(Boolean) : [];
  const next = i >= 3 ? '' : `${v.boon ? 'Next, ' : `${who} with `}+${BOON[i]}%${v.boon ? '' : ' xp'} once ${asks.join(' and ') || 'the crew is done'}.`;
  return `<div class="sw-boon">${now ? `<div>${now}</div>` : ''}${next ? `<div class="${now ? 'fs-xs dim' : ''}">${next}</div>` : ''}
    <div class="fs-xs dim">The crew uses up half of the goods every 12 hours. What it has raised stands.</div></div>`;
}

function giveHtml(g: Game, v: SeasonWorkView, mine: readonly Held[], main: boolean): string {
  const spare = spareGoods(g).filter((s) => s.n > 0);
  if (spare.length) {
    const marks = spare.reduce((s, x) => s + x.pts, 0);
    return `<div class="sw-give"><button class="${main ? 'primary' : ''}" data-sw="give">Give what you can spare <span class="sw-plus">+${num(marks)} mark${marks === 1 ? '' : 's'}</span></button>
      <div class="fs-xs">Takes ${andList(spare.map((s) => goods(s.n, s.mat)))}.</div></div>`;
  }
  // (no button that cannot be pressed: what to do instead)
  const words = v.pts.every((p) => LINE_FULL - p < 1)
    ? 'Every line is full. The crew will soon make room.'
    : mine.length
      ? 'Nothing plain to spare. What you made, and the finer goods, go in one at a time, below.'
      : 'You carry nothing it has room for. Bring any of the four: finer goods and made ones count for more.';
  return `<p class="sw-none">${words}</p>`;
}

/** The crew: what brings it, its one button, and the chest. `lit`: that button is the window's main one now; it then stands by the gift, and the chest's words stay below. */
function crewHtml(g: Game, v: SeasonWorkView): { now: string; html: string; lit: boolean } {
  const realm = onRealm(g);
  const button = (op: string, words: string, lit: boolean) => `<button class="${lit ? 'primary' : ''}" data-sw="${op}">${words}</button>`;
  const rest = (words: string) => `<button disabled>${words}</button>`;
  let say = '';
  let press = '';
  let lit = false;
  if (v.raise) {
    say = `The crew is hauling, ${waitWords(v.raise.until - g.now)} more. `;
    if (mySeasonWork(g).down) say += `You hold a rope: +${ROPE_MARKS} marks at the end.`;
    else if (v.raise.ropes.length >= ROPES_MAX) say += SEASON_REFUSED.takeRope.full;
    else if (atSeasonSite(g)) [say, press, lit] = [`${say}There is a rope left for you.`, button('rope', `Take a rope <span class="sw-plus">+${ROPE_MARKS} marks</span>`, true), true];
    else say += `Walk up to it and take a rope: +${ROPE_MARKS} marks.`;
  } else {
    const can = canCall(g);
    const waits = v.ready > v.raised;
    if (can.ok) {
      lit = waits;
      say = realm
        ? `At Dusk the townsfolk raise it, with adventurers who are in town. Put your name down: +${ROPE_MARKS} marks, even if you have left by then.`
        : `Up to ${crewSize(v.chest)} adventurers drop what they do and come. Take a rope with them for +${ROPE_MARKS} marks.`;
      press = button('call', realm ? `Call them for Dusk, ${waitWords(can.wait)}` : 'Call the crew', lit);
    } else if (can.why === 'down') say = `Your name is down for Dusk, in ${waitWords(can.wait)}: +${ROPE_MARKS} marks at the end, even if you have left by then.`;
    else if (can.why === 'rest') [say, press] = [waits ? 'The stage waits for them.' : 'They have hauled not long ago.', rest(`The crew rests, ${waitWords(can.wait)}`)];
    else if (can.why === 'empty') [say, press] = [SEASON_REFUSED.callCrew.empty, rest('Call the crew')];
    else say = can.why === 'range' ? 'Call them from the Yard, or from the work itself.' : 'A crew comes by itself every few hours.';
  }
  const chest = v.chest >= 1 ? `<b class="gold">${num(v.chest)} gold</b> in the chest: a share from the heavy purses of the realm. It pays the crew.` : 'The chest is empty. The heavy purses of the realm fill it, and it pays the crew.';
  const gold = `<div class="fs-xs dim">${chest} You are asked for no gold.</div>`;
  const box = (words: string) => `<div class="sw-crew"><div class="k-main"><div>${say}</div>${words}</div>${press}</div>`;
  return lit ? { lit, now: box(''), html: gold } : { lit, now: '', html: box(gold) };
}

function singlesHtml(mine: readonly Held[]): string {
  if (!mine.length) return '';
  const rows = mine.map((h) => {
    const btn = (n: number, words: string) => `<button data-sw-good="${h.mat}" data-n="${n}" title="Give ${num(n)}: +${num(n * h.pts)} mark${n * h.pts === 1 ? '' : 's'}">${words}</button>`;
    return rowHtml({
      pic: goodCell(h.mat),
      name: escapeHtml(MAT[h.mat].name),
      small: `<div class="fs-xs dim">${h.pts} mark${h.pts === 1 ? '' : 's'} each · you carry ${num(h.have)}</div>`,
      fig: `+${num(h.fits * h.pts)}`,
      acts: `${h.fits > 1 ? btn(1, '1') : ''}${h.fits > 10 ? btn(10, '10') : ''}${btn(h.fits, h.fits < h.have ? `All that fit (${num(h.fits)})` : h.fits > 1 ? `All (${num(h.fits)})` : 'Give it')}`,
    });
  });
  return `${sectHtml('Or one good at a time', mine.length)}<div class="sw-goods">${rows.join('')}</div>`;
}

/**
 * The fold: the work stands over the Yard's crafts, so its head line folds it away. It stays as it was left (kept in this browser), open
 * the first time; something new to be done opens it again, until it is folded with that in sight.
 */
const FOLD_KEY = 'hollowmarch.seasonwork';
let kept: { open: boolean; done: string } | undefined;
/** As it stands while the window is open: decided once, so that it never opens under the hand of somebody who crafts. */
let foldNow: boolean | undefined;
function foldKept(): { open: boolean; done: string } {
  if (kept) return kept;
  try {
    const was = JSON.parse(localStorage.getItem(FOLD_KEY) ?? '{}') as { open?: unknown; done?: unknown } | null;
    kept = { open: was?.open !== false, done: String(was?.done ?? '') };
  } catch {
    kept = { open: true, done: '' };
  }
  return kept;
}
function keepFold(open: boolean, todo: string): void {
  foldNow = open;
  kept = { open, done: open ? foldKept().done : todo };
  try {
    localStorage.setItem(FOLD_KEY, JSON.stringify(kept));
  } catch {
    /* (a browser that keeps nothing: it is remembered until the page is left) */
  }
}
/** What is to be done now, as a name of its own: a rope to take, a stage that waits; '' when nothing is. */
function todoOf(g: Game, v: SeasonWorkView): string {
  if (v.raise) return !mySeasonWork(g).down && v.raise.ropes.length < ROPES_MAX && atSeasonSite(g) ? `${v.idx}:rope:${v.raise.at}` : '';
  return v.ready > v.raised ? `${v.idx}:stage:${v.raised + 1}` : '';
}
function foldOpen(g: Game, v: SeasonWorkView): boolean {
  if (foldNow !== undefined) return foldNow;
  const todo = todoOf(g, v);
  return foldKept().open || (!!todo && todo !== foldKept().done);
}
/** Windows watched for their closing: the next opening decides the fold anew. */
const watched = new WeakSet<HTMLElement>();
function watchClosing(el: HTMLElement): void {
  if (watched.has(el) || typeof MutationObserver === 'undefined') return;
  watched.add(el);
  new MutationObserver(() => {
    if (!el.classList.contains('open') || !el.querySelector('.sw')) foldNow = undefined;
  }).observe(el, { attributes: true, attributeFilter: ['class'], childList: true });
}

/** Its html, or '' when no work stands. */
export function seasonWorkHtml(g: Game): string {
  const v = seasonWork(g);
  if (!v) return '';
  const mine = held(g, v);
  const crew = crewHtml(g, v);
  const tag = v.raised >= 3 ? 'crowned' : `${v.raised} of 3 raised`;
  const left = standsFor(g, v);
  const short = v.raise ? 'The crew is at work' : v.ready > v.raised ? `<b class="gold">${cap(stageWord(v.raised + 1))} is ready to raise</b>` : `${tag}, ${pct(v.fill)}% of all goods`;
  return `<section class="sw" data-season="${v.def.season}" aria-label="The ${v.def.name}"><details${foldOpen(g, v) ? ' open' : ''}>
    <summary role="button" data-sw-fold="1"><span class="title sect">The ${v.def.name}<span class="sw-short">${short}</span></span></summary>
    <div class="sw-head">${seasonWorkSvg(v.def.id, v.raised, v.ready)}<div class="k-main"><div class="sw-what">${SEASON_WORK_DESC[v.def.id] ?? ''} <span class="dim">Everyone's goods go in together, and a crew raises it in three stages.</span> <span class="k-tag${v.raised >= 3 ? ' gold' : ''}">${tag}</span></div>
    ${stateHtml(v)}</div></div>${giveHtml(g, v, mine, !crew.lit)}${crew.now}${marksHtml(g, v)}${barsHtml(v, mine)}${boonHtml(v)}${crew.html}${singlesHtml(mine)}
    ${left === undefined ? '' : `<div class="fs-xs dim">It stands ${waitWords(left)} more, then the next work is staked out. Ribbons are kept.</div>`}</details></section>`;
}

/** The marks as last drawn: more of them since, and "+25" shows beside them for a moment (a realm's answer comes later than the click). */
let seen: { g?: Game; idx: number; marks: number; plus: number; at: number } = { idx: -1, marks: 0, plus: 0, at: 0 };
const PLUS_MS = 2600;
/** What the window looks at by itself while it is open: minutes, the crew's use, somebody else's load. */
const LOOK_MS = 5000;
let look: ReturnType<typeof setInterval> | undefined;

function markGain(el: HTMLElement, g: Game): void {
  const box = el.querySelector<HTMLElement>('[data-sw-marks]');
  if (!box) return;
  const marks = Number(box.dataset.swMarks);
  const idx = seasonWork(g)?.idx ?? -1;
  const now = performance.now();
  if (seen.g !== g || seen.idx !== idx) seen = { g, idx, marks, plus: 0, at: 0 };
  else if (marks > seen.marks) seen = { g, idx, marks, plus: marks - seen.marks, at: now };
  else seen.marks = marks;
  if (!seen.plus || now - seen.at >= PLUS_MS) return;
  const plus = document.createElement('span');
  plus.className = 'sw-gain';
  plus.setAttribute('role', 'status');
  plus.textContent = `+${num(seen.plus)}`;
  plus.style.animationDelay = `${Math.round(seen.at - now)}ms`;
  box.after(plus);
}

/** Its buttons, bound after each render of the window; `again` draws the window anew. */
export function bindSeasonWork(el: HTMLElement, g: Game, again: () => void): void {
  clearInterval(look);
  look = undefined;
  const v = seasonWork(g);
  if (!v) return;
  foldNow = foldOpen(g, v);
  watchClosing(el);
  let drawn = seasonWorkHtml(g);
  el.querySelectorAll<HTMLElement>('[data-sw-fold]').forEach((b) => {
    // (the page folds it by itself, after this: only what it becomes is kept)
    b.onclick = () => (keepFold(!foldNow, todoOf(g, seasonWork(g) ?? v)), (drawn = seasonWorkHtml(g)));
  });
  el.querySelectorAll<HTMLElement>('[data-sw]').forEach((b) => {
    b.onclick = () => {
      if (b.dataset.sw === 'give') act(g, 'giveSeason');
      else {
        const op = b.dataset.sw === 'rope' ? 'takeRope' : 'callCrew';
        const code = act(g, op);
        if (code !== 'ok') g.toast(refusalOf(g, op, code), '#ff8080');
      }
      again();
    };
  });
  el.querySelectorAll<HTMLElement>('[data-sw-good]').forEach((b) => (b.onclick = () => (act(g, 'giveSeasonGood', b.dataset.swGood!, +b.dataset.n!), again())));
  markGain(el, g);
  look = setInterval(() => {
    // (closed, or another station's window by now)
    if (!el.querySelector('.sw') || !el.getClientRects().length) return clearInterval(look);
    if (seasonWorkHtml(g) !== drawn) again();
  }, LOOK_MS);
}
