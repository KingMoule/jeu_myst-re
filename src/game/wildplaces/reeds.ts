// The Answering Reeds (docs/design/wild2.md §4.1), the worked example of a wild place: something in the mere calls a few
// notes, and whoever blows them back in order hears a longer call. After the last, it leaves something on the bank. Once a
// realm day; a slip costs nothing but the call, and the next one is another. Heard ('reed') and written, for who has no sound.
// `places.n.wl_reeds`: 0 when no call hangs in the air, else 1 + notes right + 8 x calls answered + 64 x calls heard.
import { REED_CALLS, REED_FINDS, REED_NOTES } from '../../data/wildlands';
import type { LandActRow, LandHandler } from '../firstlands';
import { dayRoll, doneToday, give, goods, landNum, markFound, markToday, setLandNum } from '../firstlands/common';
import type { Game } from '../game';
import { actCounts } from '../quests';

const ID = 'wl_reeds';
const HEARD_MAX = 63;
/** It has sung today (a quest that asks for its song is never held back by the day). */
const quiet = (g: Game) => doneToday(g, ID) && !actCounts(g, 'use', ID, 'sung');

/** What hangs in the air: notes right so far, calls answered, calls heard. Null: nothing. */
export function reedCall(g: Game): { right: number; round: number; heard: number } | null {
  const n = landNum(g, ID) - 1;
  return n < 0 ? null : { right: n & 7, round: Math.min((n >> 3) & 7, REED_CALLS.length - 1), heard: n >> 6 };
}
const keep = (g: Game, right: number, round: number, heard: number) => setLandNum(g, ID, 1 + right + 8 * round + 64 * Math.min(heard, HEARD_MAX));
/** The notes of a call: the player's own, the day's own, and never the last one over again. */
export const reedNotes = (g: Game, round: number, heard: number): number[] =>
  Array.from({ length: REED_CALLS[round] }, (_, k) => dayRoll(g, `${ID}:${heard}:${round}:${k}`, REED_NOTES.length));

/** It calls: told once, and not written down anywhere. `after`: the note just blown, heard before it. */
function call(g: Game, round: number, heard: number, after = ''): void {
  keep(g, 0, round, heard);
  const notes = reedNotes(g, round, heard);
  g.emit('sfx', 'reed', `${after}${after && '-'}${notes.join('')}`);
  g.toast(`Out on the water: ${notes.map((n) => REED_NOTES[n]).join(', ')}.`, '#9fc6d6');
}

export const reeds: LandHandler = {
  line(g, def) {
    if (quiet(g)) return { text: def.spent!, spent: true };
    const c = reedCall(g);
    if (!c) return { text: def.hint, spent: false };
    return { text: `Call ${c.round + 1} of ${REED_CALLS.length}: ${c.right} of ${REED_CALLS[c.round]} notes answered`, spent: false };
  },
  acts(g) {
    const over = quiet(g) ? 'It has sung enough for today.' : undefined;
    const c = reedCall(g);
    const rows: LandActRow[] = [{ act: 'listen', label: 'Listen', cost: '', gain: c ? 'Another call, from its first note' : `A call of ${REED_CALLS[0]} notes. Keep it in your head`, ...(over && { why: over }) }];
    REED_NOTES.forEach((note) => rows.push({ act: note, label: `Blow ${note}`, cost: '', gain: `The ${note} reed`, ...((over || !c) && { why: over ?? 'Listen first. Nothing has called yet.' }) }));
    return rows;
  },
  run(g, _def, act, site) {
    const first = markFound(g, ID);
    if (first) g.system('The Answering Reeds: three reeds cut to three lengths, and re-cut every spring. Nobody in Sallowmere will say by whom, or what for.', '#e8d8a8');
    const c = reedCall(g);
    if (act === 'listen') {
      call(g, c?.round ?? 0, (c?.heard ?? -1) + 1);
      return false;
    }
    const { right, round, heard } = c!;
    const blown = String(REED_NOTES.findIndex((n) => n === act));
    if (REED_NOTES[reedNotes(g, round, heard)[right]] !== act) {
      setLandNum(g, ID, 0);
      g.emit('sfx', 'reed', blown);
      g.toast('A splash, a long way off. That was not it. Listen again.', '#cccccc');
      return false;
    }
    g.addFx('heal', site.x + 0.5, site.y + 0.5);
    if (right + 1 === REED_CALLS[round] && round + 1 < REED_CALLS.length) {
      call(g, round + 1, heard + 1, blown);
      return false;
    }
    g.emit('sfx', 'reed', blown);
    if (right + 1 < REED_CALLS[round]) {
      keep(g, right + 1, round, heard);
      return false;
    }
    setLandNum(g, ID, 0);
    markToday(g, ID);
    const roll = dayRoll(g, ID, 100);
    const find = REED_FINDS.find((f) => roll < f.upTo)!;
    give(g, find.id, find.qty);
    g.toast(`Silence, then a wet slap on the bank: ${goods(find.id, find.qty)}.`, '#9fc6d6');
    const near = g.remoteOp ? undefined : g.sim.chatter.onlooker(g.p.x, g.p.y);
    if (near) g.sim.chatter.saw('wild.sung', near, undefined, { p: g.p.name }, 4, 120);
    return 'sung';
  },
};
