// Company on the realm's page (docs/design/realm-parties.md §1, §2.6, §3.4): the frame of who is with you, and the card that sums
// an outing up. Its styles are its own, put in the page as partyui.ts does. Drawn from `bandOf(g)`, again on the game's `band`
// event; null (the switch is off): nothing.
import { escapeHtml, fmtDuration, fmtNum } from '../core/util';
import { plural } from '../data/caravans';
import { MONSTER } from '../data/monsters';
import type { Game } from '../game/game';
import { act } from '../game/ops';
import { bandOf, type BandMirror, type EndCard, type EndMate, type MateRow } from '../game/realm/bandkit';
import type { UI } from './ui';
import { signs } from './kit/signs';

/** Same breakpoint as the phone HUD in style.css: the frame is one chip there until it is opened. */
const PHONE_Q = '(max-width: 700px), (pointer: coarse) and (max-height: 500px)';
/** Health under which a mate's name asks for a look (0-100). */
const LOW = 35;
/** From this far on, the tiles are told whatever they do. */
const FAR = 5;
/** Page time `Part ways` waits for the realm's word before it can be pressed again (ms). */
const PART_WAIT = 5000;

type Run = NonNullable<BandMirror['run']>;

const DOING: Readonly<Record<MateRow['doing'], string>> = {
  coming: 'coming', with: 'with you', fighting: 'fighting', sitting: 'sitting', waiting: 'waiting', resting: 'resting', leaving: 'leaving',
};
/** `opinionLabel`'s words, said of somebody. */
const BOND: Readonly<Record<string, string>> = {
  Devoted: 'is devoted to you', Friendly: 'is your friend', Warm: 'is warm to you', Neutral: 'hardly knows you yet',
  Cool: 'is cool to you', Rival: 'is your rival', Nemesis: 'cannot stand you',
};
/** `nextStep`'s names, after "About 3 more outings". */
const STEP: Readonly<Record<string, string>> = { warm: 'until they warm to you', friend: 'to a friendship', devoted: 'to a devoted friend' };

const count = (n: number, one: string, many = one + 's') => `${fmtNum(n)} ${n === 1 ? one : many}`;
const both = (names: readonly string[]) => names.map(escapeHtml).join(' and ');
/** What it is for: "Hedge Bandits", or the named beast. */
function quarry(key: string, mob: string): string {
  const def = MONSTER[mob];
  return def ? escapeHtml(key === 'tally' ? plural(def.name) : (def.regional?.title ?? def.name)) : '';
}
const hpColor = (hp: number) => (hp > 50 ? '#4fc45a' : hp > 25 ? '#e0b43c' : '#e04848');

/** What the fold button says: open, the frame's title; folded, all of it in one line. */
export function chipHtml(run: Run, folded: boolean): string {
  const who = run.mates.length === 1 ? escapeHtml(run.mates[0].name) : String(run.mates.length);
  const low = folded && run.mates.some((m) => m.hp < LOW) ? '<span class="bnd-low" role="img" aria-label="Low on health" title="Low on health"></span>' : '';
  return `<span class="bnd-t">With you${folded ? ` <b>${who}</b>` : ''}</span>${low}${folded && run.done ? '<b class="bnd-done">Done.</b>' : ''}<span class="caret" aria-hidden="true">${folded ? '▸' : '▾'}</span>`;
}

export function mateHtml(m: MateRow): string {
  const hp = Math.max(0, Math.min(100, Math.round(m.hp)));
  const far = Math.round(m.far);
  const tiles = m.doing === 'coming' || m.doing === 'waiting' || far >= FAR ? `, ${count(far, 'tile')}` : '';
  return `<div class="bnd-m"><div class="bnd-l"><span class="bnd-nm" title="${escapeHtml(m.name)}, level ${m.lv}">${escapeHtml(m.name)}</span><span class="bnd-do">${DOING[m.doing] ?? ''}${tiles}</span></div>
    <div class="bnd-bar" role="img" aria-label="Health ${hp} of 100" title="Health ${hp} of 100"><i style="width:${hp}%;background:${hpColor(hp)}"></i></div></div>`;
}

/** Under the title: the quarry, or that it is done and what happens now. */
export function goalHtml(run: Run): string {
  const what = quarry(run.key, run.mob);
  if (!run.done) return what;
  const stay = run.mates.length === 1 ? `${escapeHtml(run.mates[0].name)} stays` : 'They stay';
  return `<b class="bnd-done">Done.</b> ${stay} a little while.`;
}

function endMateHtml(m: EndMate): string {
  const name = escapeHtml(m.name);
  const step = m.next && m.more > 0 ? STEP[m.next] : undefined;
  return `<div class="bnd-em"><div class="bnd-l"><b>${name}</b><span>${count(m.kills, 'beast')} · ${fmtNum(m.gold)} gold</span></div>
    ${m.fell ? '<div class="dim">Fell, and woke at home.</div>' : ''}
    <div>${BOND[m.bond] ? `${name} ${BOND[m.bond]}.` : ''}${step ? ` <span class="dim">About ${count(m.more, 'more outing', 'more outings')} ${step}.</span>` : ''}</div></div>`;
}

export function endHtml(e: EndCard): string {
  const what = quarry(e.key, e.mob);
  const names = e.mates.map((m) => m.name);
  // (a promise only of those it was written down for)
  const kept = e.mates.filter((m) => m.kept).map((m) => m.name);
  const cell = (n: string, word: string) => `<div><b>${n}</b><span>${word}</span></div>`;
  return `<div class="bnd-h">${names.length ? `An outing with <b>${both(names)}</b>` : 'Your outing'}</div>${what ? `<div class="dim">${what}</div>` : ''}
    <div class="bnd-sum">${cell(fmtNum(e.kills), e.kills === 1 ? 'beast' : 'beasts')}${cell(fmtDuration(e.secs), 'time')}${cell(fmtNum(e.xp), 'xp')}${cell(fmtNum(e.gold), 'gold')}${cell(fmtNum(e.gear), 'gear')}</div>
    ${e.mates.map(endMateHtml).join('')}
    ${kept.length ? `<div class="bnd-rem">${kept.length > 1 && kept.length === names.length ? 'They' : both(kept)} will remember this.</div>` : ''}`;
}

const CSS = `
#bandframe { position: absolute; left: 10px; top: 104px; width: 230px; box-sizing: border-box; padding: var(--sp-2) var(--sp-3) var(--sp-3); font-size: var(--fs-sm); display: none; }
#bandframe.on { display: block; }
#bandframe .bnd-chip { display: flex; align-items: center; gap: var(--sp-3); width: 100%; min-height: 28px; padding: var(--sp-1) var(--sp-2); background: none; border: 0; font-family: Georgia, serif; font-size: var(--fs-md); color: var(--gold); text-align: left; }
#bandframe .bnd-chip:hover { background: rgba(255,255,255,0.05); }
#bandframe .bnd-t { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#bandframe .bnd-t b { color: #fff3d0; }
#bandframe .caret { margin-left: auto; color: var(--dim); font-size: var(--fs-sm); }
#bandframe .bnd-low { flex: none; width: 8px; height: 8px; border-radius: 50%; background: #e04848; box-shadow: 0 0 4px #e04848; }
#bandframe .bnd-done { color: #9fe08a; }
#bandframe.folded { width: auto; max-width: 230px; }
#bandframe.folded .bnd-body { display: none; }
#bandframe .bnd-goal { padding: 0 var(--sp-2) var(--sp-2); color: #d9cba8; line-height: 1.3; }
#bandframe .bnd-m { padding: var(--sp-2); }
.bnd-l { display: flex; align-items: baseline; justify-content: space-between; gap: var(--sp-3); }
#bandframe .bnd-nm { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #fff3d0; }
#bandframe .bnd-do { flex: none; font-size: var(--fs-xs); color: #c6b798; }
#bandframe .bnd-bar { height: 6px; margin-top: var(--sp-1); background: #2a1e14; border: 1px solid #000; border-radius: 2px; overflow: hidden; }
#bandframe .bnd-bar i { display: block; height: 100%; }
#bandframe .bnd-part { width: 100%; min-height: 44px; margin-top: var(--sp-3); }
#bandend { position: absolute; left: 50%; bottom: 104px; transform: translateX(-50%); width: 380px; max-width: calc(100% - 16px); max-height: calc(70 * var(--vh)); overflow-y: auto; box-sizing: border-box; padding: var(--sp-4) var(--sp-5); display: none; font-size: var(--fs-md); line-height: 1.35; z-index: 6; }
#bandend.on { display: block; }
#bandend .bnd-h { font-family: Georgia, serif; font-size: var(--fs-lg); color: var(--gold); overflow-wrap: anywhere; }
#bandend .bnd-sum { display: flex; gap: var(--sp-2); margin: var(--sp-4) 0; padding: var(--sp-3) 0; border: solid var(--border); border-width: 1px 0; text-align: center; }
#bandend .bnd-sum > div { flex: 1 1 auto; }
#bandend .bnd-sum b { display: block; font-size: var(--fs-lg); color: #fff3d0; white-space: nowrap; }
#bandend .bnd-sum span { font-size: var(--fs-xs); color: var(--dim); }
#bandend .bnd-em { margin-top: var(--sp-4); }
#bandend .bnd-em b { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: #fff3d0; }
#bandend .bnd-l span { flex: none; }
#bandend .bnd-rem { margin-top: var(--sp-4); font-weight: bold; color: var(--gold); }
#bandend .bnd-close { width: 100%; min-height: 44px; margin-top: var(--sp-4); font-size: var(--fs-lg); }
@media ${PHONE_Q} {
  #bandframe { left: 8px; width: min(240px, calc(calc(100 * var(--vw)) - 150px)); z-index: 6; }
  #bandframe.folded { max-width: calc(calc(100 * var(--vw)) - 150px); }
  #bandframe .bnd-chip { min-height: 44px; }
  #bandframe.folded { padding-top: 0; padding-bottom: 0; }
  #bandend { left: 8px; right: 8px; width: auto; max-width: none; transform: none; bottom: 76px; }
  /* an open sheet hides them instead of letting their text show through; the card is still there after it */
  #ui:has(> .panel.open) #bandframe, #ui:has(> .panel.open) #bandend { visibility: hidden; }
}`;

/** Called once, on a page of the realm (main.ts). `nextStep`'s names become words here ("to a friendship"). */
export function mountBandUI(g: Game, ui: UI): void {
  const css = document.createElement('style');
  css.textContent = CSS;
  document.head.appendChild(css);
  // inside #ui (scaled with the interface size), before the panels so that an open one covers them
  const root = document.getElementById('ui') ?? document.body;
  const before = root.querySelector('#inv');
  const phone = window.matchMedia?.(PHONE_Q);
  const add = (id: string, role: string, label: string, html: string) => {
    const el = document.createElement('div');
    el.id = id;
    el.className = 'frame';
    el.setAttribute('role', role);
    el.setAttribute('aria-label', label);
    el.innerHTML = signs(html);
    root.insertBefore(el, before);
    return el;
  };
  const shown = new Map<HTMLElement, string>();
  /** Only what changed is written: a button keeps its focus, and a press is not lost to a redraw. */
  const put = (el: HTMLElement, html: string) => {
    if (shown.get(el) !== html) (shown.set(el, html), (el.innerHTML = signs(html)));
  };

  // ---------------------------------------------------------------- who is with you
  const frame = add('bandframe', 'group', 'With you', `<button class="bnd-chip" data-chip></button>
    <div class="bnd-body"><div class="bnd-goal" data-goal></div><div data-rows></div><button class="bnd-part" data-part>Part ways</button></div>`);
  const [chip, goal, rows, part] = ['chip', 'goal', 'rows', 'part'].map((k) => frame.querySelector(`[data-${k}]`) as HTMLButtonElement);
  let out = false;
  let folded = false;
  let asked: ReturnType<typeof setTimeout> | undefined;
  const mayPart = () => {
    clearTimeout(asked);
    asked = undefined;
    part.disabled = false;
  };
  chip.onclick = () => {
    folded = !folded;
    draw();
  };
  part.onclick = () => {
    if (asked !== undefined) return;
    part.disabled = true;
    // (they part a moment later, in the next word of the realm; refused, it can be pressed again)
    asked = setTimeout(mayPart, PART_WAIT);
    act(g, 'bandPart');
  };
  const place = () => {
    // under the player's frame (desktop) or the menu's buttons (phone), and under a party's
    let top = 0;
    for (const id of [phone?.matches ? 'menubar' : 'pframe', 'partyframe']) {
      const a = document.getElementById(id);
      if (a?.offsetHeight) top = Math.max(top, a.offsetTop + a.offsetHeight + 8);
    }
    if (top) frame.style.top = `${top}px`;
  };

  // ---------------------------------------------------------------- what came of it
  const card = add('bandend', 'dialog', 'Your outing', '<div data-sum></div><button class="primary bnd-close" data-close>Close</button>');
  const sum = card.querySelector('[data-sum]') as HTMLElement;
  let open: number | null = null;
  /** The last one closed: the realm tells it until it has heard so. */
  let closed: number | null = null;
  const close = () => {
    if (open === null) return false;
    const id = (closed = open);
    draw();
    act(g, 'bandSeen', id);
    return true;
  };
  (card.querySelector('[data-close]') as HTMLElement).onclick = close;
  // (Escape)
  ui.bandEnd = { close };

  const draw = () => {
    const m = bandOf(g);
    const run = m?.run?.mates.length ? m.run : null;
    // a new outing: on a phone it starts as the chip
    if (run && !out) folded = !!phone?.matches;
    if (!run && out) mayPart();
    out = !!run;
    frame.classList.toggle('on', out);
    if (run) {
      frame.classList.toggle('folded', folded);
      chip.setAttribute('aria-expanded', String(!folded));
      put(chip, chipHtml(run, folded));
      put(goal, goalHtml(run));
      put(rows, run.mates.map(mateHtml).join(''));
      place();
    }
    const end = m?.end && m.end.id !== closed ? m.end : null;
    open = end ? end.id : null;
    card.classList.toggle('on', !!end);
    if (end) put(sum, endHtml(end));
  };
  g.on('band', draw);
  phone?.addEventListener?.('change', () => {
    folded = phone.matches;
    draw();
  });
  draw();
}
