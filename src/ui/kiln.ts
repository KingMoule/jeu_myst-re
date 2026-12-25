/**
 * The Kiln's window (docs/design/skills-next.md §3.1): the shelf of wares, the lines before a fire, the mouth, one button
 * for each kind of log carried, Draw, Clear, the banked batches. No number of heat, anywhere: the fire is told by its word,
 * its cue and its place on the scale of colours. ui.ts opens it (ticket 2.3) in the station window's shell and draws it again each
 * second while it is open, in place (ui/patch.ts): a button stays the same element from one second to the next. Loaded by
 * the page only.
 */
import { KilnCues, burnOf } from '../audio/kilncues';
import { sfx } from '../audio/sfx';
import { BANK_LOG, BANK_PLACES, BANK_SECS, FUELS, KILN_BATCH, KILN_TRUE, SEEDPOT_HEAD, TRUE_HANDS, WARE, WARES, WARE_ROWS, bankSlots, type ColourId, type Ware } from '../data/kiln';
import { MAT } from '../data/items';
import { KILN_RECIPES, RECIPES, STATION_NAMES } from '../data/recipes';
import { matIcon } from './maticon';
import type { Game } from '../game/game';
import { countMat } from '../game/inventory';
import { logsCarried, logsNeeded, logsShort, startHeat } from '../game/kiln';
import { fireAt, wareEdges, type Fire } from '../game/kilnfire';
import { act, refusalOf } from '../game/ops';
import { needsHtml } from './kit/kit';
import './kiln.css';

const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
/** What a flask is called in the line "Too hot for a ...". */
const SHORT: Readonly<Record<string, string>> = { ware_sinker: 'sinker', ware_seedpot: 'seedpot', ware_crock_stone: 'stone crock', ware_flask: 'flask', ware_crock: 'crock', ware_crucible: 'crucible', ware_flask_glazed: 'glazed flask', ware_crucible_blue: 'blue crucible' };

/** The one line under the mouth: the colour's name, then what it means (§3.1, the table of words). */
export function fireLine(f: Pick<Fire, 'word' | 'cue' | 'done' | 'trueFired'> & { burning?: number }, ware: string): string {
  if (f.done) return f.trueFired ? 'It rings. True-fired.' : 'It rings. Plain, and sound.';
  const want: ColourId = WARE[ware].colour;
  switch (f.cue) {
    case 'low':
      // (every log is answered at once, long before the colour turns)
      return `${cap(f.word)}${f.burning ? ', but climbing' : ''}. It wants ${want}.`;
    case 'high':
      return `${cap(f.word)}. Too hot for a ${SHORT[ware] ?? MAT[ware].name.toLowerCase()}: let it fall.`;
    case 'sinking':
    case 'climbing':
      return `${cap(f.word)}, and ${f.cue}.`;
    default:
      return `${cap(f.word)}. Hold it there.`;
  }
}

/** The goods of WARE_ROWS as they are spoken of in "who wants it" (§3.4). */
const SPOKEN: Readonly<Record<string, string>> = {
  herb_dawnpetal: 'petals',
  pot_heal_1: 'tonics',
  crop_hearthroot: 'hearthroot',
  bait_rootmash: 'mashes',
  ore_copper: 'copper ore',
  bar_copper: 'copper bars',
  ore_iron: 'iron ore',
  bar_iron: 'iron bars',
  herb_mirewort: 'mirewort',
  pot_heal_2: 'draughts',
  fish_eel: 'eels',
  fish_bream: 'bream',
  crop_moonbarley: 'barley',
  food_eelcrock: 'slow eels',
  food_breamcrock: 'bream under barley',
};
/** The ware no row takes, and who wants it. */
const ELSEWHERE: Readonly<Record<string, string>> = {
  ware_sinker: 'At the water: on the line for eel and barbel. One catch in ten keeps it.',
  ware_seedpot: `The Tilled Field: a seed sown in one is ${Math.round(SEEDPOT_HEAD * 100)}% grown when it goes in.`,
};
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const PLACE = ['', 'a first', 'a second', 'a third', 'a fourth', 'a fifth', 'a sixth', 'a seventh', 'an eighth'];

/** The two ways to fire, in the game's own numbers, and the level that widens the shelf (nothing once all are had). */
function howHtml(level: number): string {
  const next = BANK_PLACES.find((s) => s.level > level);
  const places: string[] = [];
  for (let n = bankSlots(level) + 1; next && n <= next.places; n++) places.push(PLACE[n]);
  return `<div class="kiln-how dim fs-xs"><p>Tend: hold the colour for ${COUNT[KILN_TRUE]} pieces, not ${COUNT[KILN_BATCH]}. Bank: ${COUNT[KILN_BATCH]} in ${BANK_SECS / 60} minutes, even while you are away; ${COUNT[KILN_TRUE]} once you have fired that ware true ${TRUE_HANDS} times. One or the other at a time.</p>${next ? `<p>Next: level ${next.level}, ${places.join(' and ')} shelf place.</p>` : ''}</div>`;
}

/** Who uses the ware up: the station, what goes in with it, and what comes out where less came without it. */
function wantsLine(ware: string): string {
  if (ELSEWHERE[ware]) return ELSEWHERE[ware];
  return WARE_ROWS.filter((r) => r.ware === ware).map(rowLine).filter(Boolean).join(' ');
}

function rowLine(use: (typeof WARE_ROWS)[number]): string {
  const { ware } = use;
  const plain = RECIPES.find((r) => r.id === use.plain);
  const row = KILN_RECIPES.find((r) => r.id === use.row);
  if (!plain?.outMat || !row?.outMat) return '';
  const inp = row.inputs.find((i) => i.id !== ware)!;
  const came = (plain.outMat.qty * inp.qty) / plain.inputs[0].qty;
  const said = (id: string) => SPOKEN[id] ?? MAT[id].name;
  const goes = row.inputs.filter((i) => i.id !== ware).map((i) => `${COUNT[i.qty]} ${said(i.id)}`);
  return `The ${STATION_NAMES[row.station]}: ${goes.join(', ')} and a ${SHORT[ware]} make ${COUNT[row.outMat.qty]} ${said(row.outMat.id)} where ${COUNT[came]} came.`;
}

/** The mouth: one drawing. `paint` is the fire's colour (kiln.css fades from the last one); null: no fire. */
function mouthHtml(paint: ColourId | null, sinking: boolean, warm: boolean): string {
  return `<svg class="kiln-mouth${warm ? ' warm' : ''}" viewBox="0 0 268 326" preserveAspectRatio="none" aria-hidden="true">
    <path class="${paint ? `kiln-glow p-${paint}` : 'kiln-hole'}" d="M58 294L57 183L77 137L109 112L159 111L191 135L211 181L210 294Z"/>
    ${paint ? '<path class="kiln-wood" d="M84 292L88 279L178 262L186 268L184 276L96 293ZM82 270L88 262L184 280L188 292L176 293Z"/>' : ''}
    ${sinking ? '<path class="kiln-embers" d="M96 214l7 3l-3 7l-7 -3ZM134 188l6 2l-2 6l-6 -2ZM168 220l7 3l-3 7l-7 -3Z"/>' : ''}
  </svg>`;
}

/**
 * The scale of colours: the five paints, the ware's own marked, and where the fire stands among them, with the way it goes
 * (up while a log burns, down after). kiln.css slides the mark from one second to the next.
 */
function scaleHtml(ware: Ware, level: number, fire: Fire): string {
  const pc = (thirds: number) => `${Math.round(thirds / 3)}%`;
  const [lo, hi] = wareEdges(ware, level);
  return `<div class="kiln-scale p-${ware.colour}" aria-hidden="true"><i class="kiln-want" style="left:${pc(lo)};width:${pc(hi - lo)}"></i><i class="kiln-at ${fire.burning ? 'up' : 'down'}" style="left:${pc(fire.heat)}"></i></div>`;
}

/** The ware on the tended fire and its fire at `g.now`, or null. */
function tended(g: Game): { ware: Ware; fire: Fire } | null {
  const k = g.p.kiln;
  const ware = k && WARE[k.w];
  return ware ? { ware, fire: fireAt(k, ware, g.level('kilncraft'), g.now) } : null;
}

/** The ware last pointed at: with no fire to tend, the plate says who wants it. */
let pointed = WARES[0].id;

/** The window's body (class `kiln` on its root), from `g.p.kiln`, `fireAt` at `g.now`, and the bags. */
export function kilnHtml(g: Game): string {
  const k = g.p.kiln;
  const lvl = g.level('kilncraft');
  const have = (id: string) => countMat(g.p.inv, id);
  const on = tended(g);
  const banked = k?.b ?? [];
  const firing = banked.some(([, done]) => done > g.now);

  // (where a fire starts is said until its first log)
  const why = !on || (!k!.f && !on.fire.done) ? startHeat(g).why : [];
  let top = mouthHtml(on ? on.fire.word : null, on?.fire.cue === 'sinking' && !on.fire.done, why.includes('Still warm from your last fire.'));
  if (on) top += `<p class="kiln-word" aria-live="polite">${fireLine(on.fire, on.ware.id)}</p>${on.fire.done ? '' : scaleHtml(on.ware, lvl, on.fire)}`;
  // (the buttons first, then what is said of the fire: a short window cuts words, never a button)
  let acts = '', said = on ? `<p class="kiln-on dim fs-xs">${matIcon(on.ware.id)} ${MAT[on.ware.id].name} in the fire</p>` : '';
  said += why.map((line) => `<p class="kiln-why dim">${line}</p>`).join('');
  if (on && !on.fire.done) {
    if (logsShort(g)) said += '<p class="kiln-short bad">Too few logs left to finish it. The ware will wait in the kiln while you fetch more.</p>';
    else if (!k!.n) said += `<p class="kiln-first">Keep it ${on.ware.colour} until it rings, under a minute: a log when it sinks, none while it climbs.</p>`;
    // (they rest while a log burns, but are never `disabled`: that would drop the keyboard's focus at every throw. The last
    // log of a kind keeps its place until it has burnt, or Clear would slide under the hand that threw it)
    const logs = FUELS.filter((f, i) => have(f.id) > 0 || (on.fire.burning && k!.f === i + 1))
      .map((f) => `<button data-kfeed="${f.id}"${on.fire.burning ? ' aria-disabled="true"' : ''}>${matIcon(f.id)} ${MAT[f.id].name} <span class="dim">×${have(f.id)}</span></button>`)
      .join('');
    if (logs) acts += `<div class="kiln-logs kiln-acts">${logs}</div>`;
    else said += '<p class="kiln-nologs dim">No logs in your bags. Pine, oak or pitchwood will feed it.</p>';
  }
  if (!on) said += `<div class="kn-say"><b>${MAT[pointed].name}</b><p>${wantsLine(pointed)}</p></div>`;
  const draw = on?.fire.done || banked.some(([, done]) => done <= g.now);
  const clear = (!!on && !on.fire.done) || firing;
  if (draw || clear) acts += `<div class="kiln-acts">${draw ? '<button class="primary" data-kdraw>Draw</button>' : ''}${clear ? '<button data-kclear>Clear the kiln</button>' : ''}</div>`;
  top += acts + said;

  const shelf = banked.length
    ? `<h3>Banked</h3>${banked.map(([id, done]) => `<div class="recipe kiln-banked"><span>${matIcon(id)} ${MAT[id].name}</span><span class="spacer"></span><span class="${done <= g.now ? 'gold' : 'dim'}">${done <= g.now ? 'ready' : `${Math.ceil((done - g.now) / 60)} min`}</span></div>`).join('')}`
    : '';

  const cold = startHeat(g).heat;
  const wares = WARES.map((w) => {
    const m = MAT[w.id];
    const locked = lvl < w.level;
    const short = locked || !!on || w.clay.some((c) => have(c.id) < c.qty);
    const wants = wantsLine(w.id);
    // (what cannot be set in the kiln now says why, in words)
    const less = w.clay.find((c) => have(c.id) < c.qty);
    const no = locked ? `Kilncraft ${w.level}` : on ? 'A ware is in the fire' : less ? `Need ${less.qty - have(less.id)} ${MAT[less.id].name}` : '';
    // (short of logs alone, the button answers: it says how many to bring)
    const logs = short || firing ? 0 : logsNeeded(g, w, cold);
    return `<div class="recipe kiln-ware${locked ? ' locked' : ''}${no ? ' kn-no' : ''}" data-ware="${w.id}"><span class="ic" style="color:${m.color}">${matIcon(w.id)}</span>
      <div class="k-main kiln-what"><div>${m.name} <span class="dim">×${KILN_BATCH}</span> <span class="fs-xs ${locked ? 'bad' : 'dim'}">Lv ${w.level}</span> <span class="fs-xs dim">· wants ${w.colour} ${k?.t?.[w.id] ? ` · true ${Math.min(TRUE_HANDS, k.t[w.id])} of ${TRUE_HANDS}` : ''}</span></div>
        ${needsHtml(w.clay.map((c) => ({ id: c.id, need: c.qty, have: have(c.id) })))}
        ${wants ? `<div class="kn-wants">${wants}</div>` : ''}</div>
      ${no ? `<span class="k-why">${no}</span>` : ''}<div class="kiln-acts"><button data-kset="${w.id}" ${short || firing ? 'disabled' : 'class="primary"'}>Tend it${logs ? ` <span class="fs-xs ${logsCarried(g) >= logs ? 'dim' : 'bad'}">${logs}× ${MAT[BANK_LOG].name}</span>` : ''}</button><button data-kbank="${w.id}" ${short || banked.length >= bankSlots(lvl) || have(BANK_LOG) < w.bank ? 'disabled' : ''}>Bank it <span class="fs-xs ${have(BANK_LOG) >= w.bank ? 'dim' : 'bad'}">${w.bank}× ${MAT[BANK_LOG].name}</span></button></div></div>`;
  }).join('');

  // (`lit`: a ware is on the fire; `full`: it has rung, and the bags must be seen to first)
  const state = !on ? 'cold' : on.fire.done && !g.p.inv.includes(null) ? 'full' : 'lit';
  return `<div class="kiln ${state}" tabindex="-1"><div class="kn-fire">${top}</div><div class="kn-shelf">${shelf}${k?.n ? '' : howHtml(lvl)}<h3>Wares</h3>${wares}${k?.n ? howHtml(lvl) : ''}</div></div>`;
}

const cues = new KilnCues();

/**
 * Its buttons: each sends its op (ops.ts) and asks for a redraw. Called after each redraw, so once a second too: that is
 * when `sfx.kilnFire(heat, burn)` is asked for, while the player's fire burns, and what has just happened to it is told
 * (audio/kilncues.ts).
 */
export function bindKiln(el: HTMLElement, g: Game, redraw: () => void): void {
  const press = (sel: string, op: 'kilnSet' | 'kilnBank' | 'kilnFeed' | 'kilnDraw' | 'kilnClear', key?: string) =>
    el.querySelectorAll<HTMLElement>(sel).forEach(
      (b) =>
        (b.onclick = () => {
          const code = key ? act(g, op as 'kilnSet', b.dataset[key]!) : act(g, op as 'kilnDraw');
          if (code !== 'ok') g.toast(refusalOf(g, op, code), 'var(--bad)');
          redraw();
        }),
    );
  press('[data-kset]', 'kilnSet', 'kset');
  press('[data-kbank]', 'kilnBank', 'kbank');
  press('[data-kfeed]', 'kilnFeed', 'kfeed');
  press('[data-kdraw]', 'kilnDraw');
  press('[data-kclear]', 'kilnClear');
  el.querySelectorAll<HTMLElement>('.kiln-ware').forEach((r) => {
    r.onmouseenter = r.onfocus = () => {
      if (pointed === r.dataset.ware) return;
      pointed = r.dataset.ware!;
      redraw();
    };
  });
  const on = tended(g);
  cues.hear(on?.ware.id ?? '', on?.fire ?? null, performance.now() / 1000, (kind, arg) => sfx.play(kind, arg));
  if (on && on.fire.heat > 0) sfx.kilnFire(on.fire.heat, burnOf(on.fire));
}
