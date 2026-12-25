// Company on the realm's page (docs/design/realm-parties.md §1, §2.6, §3.4): the frame of who is with you, and the card that sums
// an outing up. Its styles: panels/mates.css. Drawn from `bandOf(g)`, again on the game's `band`
// event; null (the switch is off): nothing.
import { escapeHtml, fmtDuration, fmtNum } from '../core/util';
import { plural } from '../data/caravans';
import { MONSTER } from '../data/monsters';
import type { Game } from '../game/game';
import { act } from '../game/ops';
import { bandOf, type BandMirror, type EndCard, type EndMate, type MateRow } from '../game/realm/bandkit';
import './panels/mates.css';
import type { UI } from './ui';
import { signs } from './kit/signs';
import { type MenuId, nameMenu } from './kit/menus';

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
const hpColor = (hp: number) => (hp > 50 ? 'var(--green)' : hp > 25 ? 'var(--gold)' : 'var(--red)');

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
  return `<div class="k-mate bnd-m"><div class="bnd-l"><span class="bnd-nm" title="${escapeHtml(m.name)}, level ${m.lv}">${escapeHtml(m.name)}</span><span class="bnd-do">${DOING[m.doing] ?? ''}${tiles}</span></div>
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
  return `<div class="k-title bnd-h">${names.length ? `An outing with <b>${both(names)}</b>` : 'Your outing'}</div>${what ? `<div class="dim">${what}</div>` : ''}
    <div class="bnd-sum">${cell(fmtNum(e.kills), e.kills === 1 ? 'beast' : 'beasts')}${cell(fmtDuration(e.secs), 'time')}${cell(fmtNum(e.xp), 'xp')}${cell(fmtNum(e.gold), 'gold')}${cell(fmtNum(e.gear), 'gear')}</div>
    ${e.mates.map(endMateHtml).join('')}
    ${kept.length ? `<div class="bnd-rem">${kept.length > 1 && kept.length === names.length ? 'They' : both(kept)} will remember this.</div>` : ''}`;
}

/** Called once, on a page of the realm (main.ts). `nextStep`'s names become words here ("to a friendship"). */
export function mountBandUI(g: Game, ui: UI): void {
  // inside #ui (scaled with the interface size), before the panels so that an open one covers them
  const root = document.getElementById('ui') ?? document.body;
  const before = root.querySelector('#inv');
  const add = (id: string, menu: MenuId, role: string, label: string, html: string) => {
    const el = document.createElement('div');
    el.id = id;
    nameMenu(el, menu);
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
  const frame = add('bandframe', 'company', 'group', 'With you', `<button class="bnd-chip" data-chip></button>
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
    // under the player's frame, and under a party's
    let top = 0;
    for (const id of ['pframe', 'partyframe']) {
      const a = document.getElementById(id);
      if (a?.offsetHeight) top = Math.max(top, a.offsetTop + a.offsetHeight + 8);
    }
    if (top) frame.style.top = `${top}px`;
  };

  // ---------------------------------------------------------------- what came of it
  const card = add('bandend', 'outing', 'dialog', 'Your outing', '<div data-sum></div><button class="primary bnd-close" data-close>Close</button>');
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
    if (run && !out) folded = false;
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
  draw();
}
