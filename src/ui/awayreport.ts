// The welcome-back report's lines on what ended while the player was away: their hunting contest, the season's festival.
// Read from the save before and after the catch-up: it changes nothing and stores nothing. (The rest of the report: main.ts.)
import type { Game } from '../game/game';
import { CONTEST_OFF } from '../data/bonds';
import { MAT } from '../data/items';
import { FEST_GOAL, FEST_MIN, FEST_TONICS, seasonDef } from '../game/seasons';
import { refOf } from '../game/actor';

/** What was running when the player left (taken before the catch-up). */
export interface AwayMark {
  /** The rival of a contest under way. */
  rival?: string;
  /** Season index of the last festival already closed (-1: none). */
  fest: number;
}

export interface AwayLine {
  text: string;
  good?: boolean;
}

export function awayMark(g: Game): AwayMark {
  const c = g.s.rivalry?.cur;
  const f = g.s.season?.fest;
  return { rival: c?.start !== undefined ? c.name : undefined, fest: f?.done ? f.idx : -1 };
}

export function awayLines(g: Game, before: AwayMark): AwayLine[] {
  const out: AwayLine[] = [];
  if (before.rival && g.s.rivalry?.cur?.start === undefined) out.push({ text: CONTEST_OFF(before.rival) });
  const f = g.s.season?.fest;
  if (f?.done && f.idx !== before.fest) {
    const def = seasonDef(f.idx);
    const mine = f.by[refOf(g)] ?? 0;
    const thanked = !!f.ok && mine >= FEST_MIN;
    const end = f.ok ? 'met its goal' : 'fell short of its goal';
    const you = thanked ? ` Your ${Math.round(mine)} points earned you a ${def.fest.keepsake} and ${FEST_TONICS} ${MAT[def.tonic].name}s.` : '';
    out.push({ text: `${def.icon} ${def.fest.name} ${end} (${Math.round(f.pts)}/${FEST_GOAL}).${you}`, good: thanked });
  }
  return out;
}
