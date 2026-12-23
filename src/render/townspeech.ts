// What the residents say to nobody in particular (docs/design/town/voice.md §4, banks of kind `b`), over their heads.
// The page makes it alone, from what it already has (the town's news, the book, the hour, who is at the Hearth): nothing
// is sent, nothing saved, and none of it goes to the chat. Time is cut into slots of the realm's clock; a slot has one speaker at most, drawn by a
// hash so that two players side by side hear the same one. The words: src/game/townvoice.ts. At supper, the reading
// (src/game/supper.ts `supperWords`) comes before all that.
import { hash2 } from '../core/rng';
import type { Facts } from '../data/townlines';
import { SEATS, type SeatId } from '../data/townsfolk';
import type { Game } from '../game/game';
import { supperWords } from '../game/supper';
import { newsOf } from '../game/townanswers/common';
import { priceEvents } from '../game/townanswers/trade';
import { NEWS_LIFE, townWire, type CardLine } from '../game/townkit';
import { bubbleFor, newsFacts, priceFacts } from '../game/townvoice';
import { RESIDENT_NAME } from './crowdlod';
import { dayPhase, timeOfDay } from './daylight';
import type { LabelSpace } from './labelspace';
import type { Resident, Residents } from './townsfolk';

/** Seconds of the realm's clock: a slot, how long a line stays up from its start, its fade in and out. */
export const SPEECH_SLOT = 12;
export const SPEECH_SHOWN = 5;
export const SPEECH_FADE = 0.3;
/** Tiles from the player within which a resident is heard. */
export const SPEECH_RANGE = 14;
/** Seconds before the same resident speaks twice in a row; before this page hears the same line, or the same news, again. */
export const SEAT_REST = 60;
export const LINE_REST = 600;
/** Characters a line, lines a bubble. */
export const SPEECH_WIDE = 34;
export const SPEECH_LINES = 3;
/** Adventurers at the Hearth from which Ressa says how many. */
export const SPEECH_CROWD = 6;
/** How many line heights a bubble may move up before it is left out. */
const LIFT_MOST = 4;

// ------------------------------------------------------------------------------------------------ the choice
/** One thing to tell, and who could tell it. */
export interface TownEvent {
  key: string;
  tellers: readonly { seat: SeatId; facts: Facts }[];
  /** Nothing happened, it only is so (a round, a watch, a full room): said when there is nothing else to say. */
  low?: true;
}

/** What a page remembers of what it heard (never saved, never sent). */
export interface SpeechMemory {
  /** Who spoke last, and when (game time). */
  seat: SeatId | null;
  at: number;
  /** By `<seat>/<line id>`, and by event key: when. */
  lines: Map<string, number>;
  told: Map<string, number>;
}
export const speechMemory = (): SpeechMemory => ({ seat: null, at: 0, lines: new Map(), told: new Map() });

/** When this page heard that the week's riddle was answered (the realm's event 'questRealm'), in game time. */
const SOLVED = new WeakMap<Game, number>();
/** Hears it, once a game. */
export function hearRiddle(g: Game): void {
  if (SOLVED.has(g)) return;
  SOLVED.set(g, -Infinity);
  g.on('questRealm', (kind: string) => void (kind === 'solve' && SOLVED.set(g, g.now)));
}

/**
 * The news of the last ten minutes, newest first, then the prices that moved, the most striking first, then what is only
 * so now: the week's riddle just answered by an adventurer (Pell), Linus on his locks (his Dusk, which a gathering takes him from), the wardens' Night, the room at the Hearth.
 */
export function townEvents(g: Game, now: number): TownEvent[] {
  const out: TownEvent[] = [];
  for (const row of newsOf(g, now, () => true)) {
    const told = newsFacts(row);
    if (told) out.push({ key: `news:${row.id}`, tellers: [told] });
  }
  for (const e of priceEvents(g, now)) out.push({ key: `${e.kind}:${e.mat}`, tellers: priceFacts(e) });
  const so = (seat: SeatId, key: string, slots: Record<string, number>) => void out.push({ key, tellers: [{ seat, facts: { [key]: slots } }], low: true });
  if (now - (SOLVED.get(g) ?? -Infinity) < NEWS_LIFE) out.push({ key: 'riddle', tellers: [{ seat: 'registrar', facts: { weekDone: {} } }] });
  const { part } = timeOfDay(dayPhase(g.wallClock()));
  const { gather, heads } = townWire(g);
  if (part === 'Dusk' && !gather) so('vault_clerk', 'locks', {});
  if (part === 'Night') so('gate_wardens', 'night', {});
  if (heads >= SPEECH_CROWD) so('innkeeper', 'crowd', { n: heads });
  return out;
}

/** The same for every page: about one slot in three has nobody. */
export const silentSlot = (slot: number): boolean => hash2(slot, -1, 71) < 1 / 3;
const draw32 = (slot: number, seat: SeatId, salt: number): number => (hash2(slot, SEATS.indexOf(seat), salt) * 0x100000000) >>> 0;

const lately = (when: Map<string, number>, key: string, now: number): boolean => now - (when.get(key) ?? -Infinity) < LINE_REST;
const forget = (when: Map<string, number>, now: number): void => {
  for (const [key, t] of when) if (now - t >= LINE_REST) when.delete(key);
};

/**
 * Who speaks in this slot, and what, or null: a silent slot, or nobody of `near` has something true to say that this
 * page has not just heard. `near`: the seats that could be heard. `read`: what happened, asked only if somebody could
 * tell it. The first of `near` in the slot's own order speaks; `mem` is written.
 */
export function chooseSpeech(slot: number, near: readonly SeatId[], read: () => readonly TownEvent[], mem: SpeechMemory): { seat: SeatId; line: CardLine[] } | null {
  if (!near.length || silentSlot(slot)) return null;
  const now = slot * SPEECH_SLOT;
  forget(mem.lines, now);
  forget(mem.told, now);
  const events = read().filter((e) => !lately(mem.told, e.key, now));
  const order = [...near].sort((a, b) => draw32(slot, a, 72) - draw32(slot, b, 72));
  // what happened first, whoever tells it; what only is so when nobody has any of that to say
  for (const low of [false, true]) {
    const facts: Partial<Record<SeatId, Facts>> = {};
    /** By `<seat>/<trigger>`, the event that made it true. */
    const from = new Map<string, string>();
    for (const e of events) {
      if (!!e.low !== low) continue;
      for (const { seat, facts: f } of e.tellers) {
        const mine = (facts[seat] ??= {});
        for (const trigger in f) if (!mine[trigger]) (mine[trigger] = f[trigger]), from.set(`${seat}/${trigger}`, e.key);
      }
    }
    for (const seat of order) {
      const mine = facts[seat];
      if (!mine || (seat === mem.seat && now - mem.at < SEAT_REST)) continue;
      const said = bubbleFor(seat, mine, draw32(slot, seat, 73));
      if (!said || lately(mem.lines, `${seat}/${said.id}`, now)) continue;
      mem.seat = seat;
      mem.at = now;
      mem.lines.set(`${seat}/${said.id}`, now);
      mem.told.set(from.get(`${seat}/${said.id.split('#')[0]}`)!, now);
      return { seat, line: said.line };
    }
  }
  return null;
}

/**
 * Ressa's part of a slot of the reading: no silent draw, no rest between her own lines; she is noted as the last to
 * speak, so her rest runs from the last of them. The draw is the slot's number: the same for every page, and two tables
 * in a row are never told in the same words.
 */
function readSupper(slot: number, words: Facts, mem: SpeechMemory): { seat: SeatId; line: CardLine[] } | null {
  const said = bubbleFor('innkeeper', words, slot);
  if (!said) return null;
  mem.seat = 'innkeeper';
  mem.at = slot * SPEECH_SLOT;
  return { seat: 'innkeeper', line: said.line };
}

/** A line cut at the spaces into `lines` of `wide` characters at most; what does not fit ends in "…". */
export function wrapSpeech(text: string, wide = SPEECH_WIDE, lines = SPEECH_LINES): string[] {
  const out: string[] = [];
  let line = '';
  for (let word of text.split(' ')) {
    if (line && line.length + 1 + word.length <= wide) line += ` ${word}`;
    else {
      if (line) out.push(line);
      for (; word.length > wide; word = word.slice(wide)) out.push(word.slice(0, wide));
      line = word;
    }
  }
  if (line) out.push(line);
  if (out.length > lines) {
    out.length = lines;
    out[lines - 1] = `${out[lines - 1].slice(0, wide - 1)}…`;
  }
  return out;
}

/** One bubble: whose head it is over (an index of `Residents.list`) and its lines. */
export interface Bubble {
  body: number;
  lines: string[];
  /** Its width in `font`, measured when the font changes; how many line heights it has had to move up. */
  wide: number;
  font: string;
  lift: number;
}

// ------------------------------------------------------------------------------------------------ on the screen
/** The world row the plate's name of a resident stands on. */
export const plateRow = (r: Resident, zoom: number, scale: number): number => r.y - r.top - 0.1 - (14 + zoom) / scale;

/** What the renderer is asked. */
export interface SpeechHost {
  readonly zoom: number;
  readonly scale: number;
  worldToScreen(x: number, y: number, h?: number): [number, number];
}

/** The road chip's shade (realmmarks.ts). */
const BACKING = 'rgba(14,12,20,0.72)';
/** A window, a card or a sheet over the town. */
const COVERS = '#ui > .panel.open, #profile.open, #bigmap.open, #realmmap.open, #menubar.open, .modal-back';
const panelOpen = (): boolean => !!document.querySelector(COVERS);

export class TownSpeech {
  private readonly mem = speechMemory();
  private slot = -1;
  private bubbles: Bubble[] = [];

  constructor(private covered: () => boolean = panelOpen) {}

  /** Is this resident where a line of theirs may show: out, near the player, on the screen, under a name. */
  private hears(g: Game, r: Resident, host: SpeechHost, cw: number, ch: number): boolean {
    if (!r.out || host.zoom < 1.6 || Math.hypot(r.x - g.p.x, r.y - g.p.y) > SPEECH_RANGE) return false;
    const [sx, sy] = host.worldToScreen(r.x, r.y);
    return sx > 0 && sx < cw && sy > 0 && sy < ch;
  }

  /**
   * The bubbles up this frame, or null. The speaker is drawn on the first frame of a slot, and nothing is read or made
   * on the others. The wardens speak as two, each over their own head, so both must be heard.
   */
  step(g: Game, list: readonly Resident[], host: SpeechHost, cw: number, ch: number): readonly Bubble[] | null {
    // (nobody out: the solo game, a delve, a town without residents)
    let out = false;
    for (let i = 0; i < list.length; i++) out ||= list[i].out;
    if (!out) return null;
    hearRiddle(g);
    const slot = Math.floor(g.now / SPEECH_SLOT);
    const late = g.now - slot * SPEECH_SLOT >= SPEECH_SHOWN;
    if (slot !== this.slot) {
      this.slot = slot;
      this.bubbles.length = 0;
      // (the supper's names are read in their own slots, silent ones too)
      const words = late ? null : supperWords(townWire(g).supper, slot * SPEECH_SLOT, SPEECH_SLOT);
      if (!late && (words || !silentSlot(slot)) && !this.covered()) {
        const near = SEATS.filter((seat) => list.every((r) => r.seat !== seat || this.hears(g, r, host, cw, ch)));
        const said = words && near.includes('innkeeper') ? readSupper(slot, words, this.mem) : chooseSpeech(slot, near, () => townEvents(g, g.now), this.mem);
        if (said) {
          let at = list.findIndex((r) => r.seat === said.seat);
          for (const part of said.line) this.bubbles.push({ body: at++, lines: wrapSpeech(`"${part.text}"`), wide: 0, font: '', lift: 0 });
        }
      }
    }
    if (late || !this.bubbles.length || this.covered()) return null;
    for (const b of this.bubbles) if (!this.hears(g, list[b.body], host, cw, ch)) return null;
    return this.bubbles;
  }

  /**
   * Over the residents' plates, after every name has its place (`placed`): a bubble never lies on the player's name or
   * on another plate, it moves up, or is left out. `still`: no fade.
   */
  draw(ctx: CanvasRenderingContext2D, g: Game, residents: Residents, placed: LabelSpace, host: SpeechHost, still: boolean) {
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    const up = this.step(g, residents.list, host, cw, ch);
    if (!up) return;
    const age = g.now - this.slot * SPEECH_SLOT;
    const px = Math.round(8 + host.zoom), font = `${px}px sans-serif`, step = px + 2;
    ctx.save();
    ctx.globalAlpha = still ? 1 : Math.max(0, Math.min(1, age / SPEECH_FADE, (SPEECH_SHOWN - age) / SPEECH_FADE));
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    // (the last first: of two that would meet, the first speaker's goes over the other)
    for (let i = up.length - 1; i >= 0; i--) {
      const b = up[i], r = residents.list[b.body];
      if (b.font !== font) (b.font = font), (b.wide = Math.max(...b.lines.map((l) => ctx.measureText(l).width)));
      const [sx, sy] = host.worldToScreen(r.x, plateRow(r, host.zoom, host.scale));
      // over the name (its line height is the renderer's), and over a quest's scroll
      const foot = sy - Math.round(11 + host.zoom) - 2 - (residents.scrolls.has(r.seat) ? 20 : 0);
      const half = b.wide / 2 + 6, tall = b.lines.length * step + 6;
      const x = Math.round(Math.min(cw - half, Math.max(half, sx)));
      let lift = b.lift;
      while (lift <= LIFT_MOST && !placed.fits(x - half, foot - lift * step - tall, x + half, foot - lift * step)) lift++;
      const bottom = foot - lift * step;
      if (lift > LIFT_MOST || bottom - tall < 0) continue;
      b.lift = lift;
      placed.reserve(x - half, bottom - tall, x + half, bottom);
      // a soft dark ground, as under the road's chip: roofs and stalls are busy behind small text
      ctx.fillStyle = BACKING;
      ctx.beginPath();
      ctx.roundRect(x - half, bottom - tall, 2 * half, tall, 6);
      ctx.fill();
      ctx.fillStyle = RESIDENT_NAME;
      for (let j = 0; j < b.lines.length; j++) {
        const y = Math.round(bottom - 6 - (b.lines.length - 1 - j) * step);
        ctx.strokeText(b.lines[j], x, y);
        ctx.fillText(b.lines[j], x, y);
      }
    }
    ctx.restore();
  }
}
