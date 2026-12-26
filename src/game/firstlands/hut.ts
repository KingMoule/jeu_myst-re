// The Toll-Keeper's Hut (docs/design/first-lands.md §2): a gold puts your mark under OUT; HUT.kills of what hunts there and
// no death since, and it goes under BACK. `places.n.fl_hut`: 0 no mark, 1 + the kills since OUT, or STRUCK by a death.
// `places.d.fl_hut`: the day BACK last paid. The realm's own counts are `g.s.places.toll`, over what was chalked before.
import { HUT } from '../../data/firstlands';
import { dayPhase, timeOfDay } from '../../render/daylight';
import type { Actor } from '../actor';
import type { Game, Monster } from '../game';
import type { LandActRow, LandHandler } from '../firstlands';
import { ensurePlaces } from '../places';
import { actCounts, msUntilPart } from '../quests';
import { carried, doneToday, give, goods, landNum, markFound, markToday, setLandNum } from './common';

const ID = 'fl_hut';
/** The quest's step that lights the window, and the id it runs under. */
const QUEST = 'q_one_gold_down';
const TAPER_STEP = 5;
const TAPER = 'gift_taper';
/** A mark with a line through it: past any count of kills. */
export const STRUCK = HUT.kills + 5;

export type Mark = { at: 'none' } | { at: 'struck' } | { at: 'out'; kills: number };
/** Where the player's mark stands. */
export function hutMark(g: Game): Mark {
  const n = landNum(g, ID);
  if (n <= 0) return { at: 'none' };
  return n >= STRUCK ? { at: 'struck' } : { at: 'out', kills: Math.min(HUT.kills, n - 1) };
}
/** What the board says, everyone's: the old marks, and those of this realm. */
export function hutBoard(g: Game): { out: number; back: number } {
  const toll = g.s.places?.toll;
  return { out: HUT.chalked.out + (toll?.out ?? 0), back: HUT.chalked.back + (toll?.back ?? 0) };
}
const count = (g: Game, side: 'out' | 'back') => void (ensurePlaces(g.s).toll ??= { out: 0, back: 0 })[side]++;

/** A kill the player was paid for (game.ts `killMonster`): one more of what hunts there, if their mark is out. */
export function hutKill(g: Game, m: Monster): void {
  const n = mineNow(g);
  if (n < 1 || n > HUT.kills || g.delve || !HUT.hunters.includes(m.def.id)) return;
  setLandNum(g, ID, n + 1);
  if (n === HUT.kills) g.toast(`${HUT.kills} down since your mark went OUT. It can go under BACK, at the hut.`, '#e8d8a8');
}
/** The player died (game.ts `playerDie`): a mark that was out is struck through. What a quest counted stays counted. */
export function hutFell(g: Game): void {
  const n = mineNow(g);
  if (n < 1 || n >= STRUCK) return;
  setLandNum(g, ID, STRUCK);
  g.system("At the Toll-Keeper's Hut there is a line through your mark. Another gold puts a new one under OUT.", '#e8d8a8');
}
const mineNow = (g: Game): number => landNum(g, ID);

/** Below this Combat level the walk to the hut is warned of, this many tiles short of it: what hunts there hunts at the very
 * board, and the ground before it is quiet. Said again only after so many seconds. */
export const HUT_WARN = { below: 10, tiles: 24, again: 600 };
const warned = new WeakMap<Actor, number>();
/** The acting player is `d` tiles from the hut, above ground (places.ts `seePlaces`, four times a second). */
export function hutWarn(g: Game, d: number): void {
  if (d > HUT_WARN.tiles || g.p.hp <= 0 || g.level('combat') >= HUT_WARN.below) return;
  const at = warned.get(g.actor);
  if (at !== undefined && g.now >= at && g.now - at < HUT_WARN.again) return;
  warned.set(g.actor, g.now);
  g.toast(`Hard ground ahead: Lv ${HUT.levels.join('-')}, and you are Lv ${g.level('combat')}.`, '#ffb070');
  g.system("Ahead is the Toll-Keeper's Hut, and the wolves come right up to its board. Eat first, or turn back and come stronger.", '#ffb070');
}

/** (what a quest asks for is never held back by the day) */
const asked = (g: Game, extra: string) => actCounts(g, 'use', ID, extra);
/** Where the quest stands: at TAPER_STEP the window is empty. Past it, and ever after for whoever has done it, a light stands there. */
const windowStep = (g: Game): number => g.p.quests?.a[QUEST]?.s ?? -1;
export const hutLit = (g: Game): boolean => windowStep(g) > TAPER_STEP || !!g.p.quests?.d.includes(QUEST);

export const hut: LandHandler = {
  line(g, def) {
    const { out, back } = hutBoard(g);
    const mark = hutMark(g);
    const own = mark.at === 'struck' ? 'There is a line through your mark. ' : mark.at === 'out' ? `Your mark is OUT: ${mark.kills} of ${HUT.kills} down. ` : '';
    return { text: `${out} went OUT, ${back} came BACK. ${own}${def.hint}`, spent: mark.at === 'none' && doneToday(g, ID) };
  },
  acts(g) {
    const mark = hutMark(g);
    const paid = doneToday(g, ID);
    const out: LandActRow = { act: 'out', label: 'Go under OUT', cost: `${HUT.toll} gold`, gain: `Your mark under OUT. Then ${HUT.kills} wolves, bandits or snagroots, and no dying` };
    // (a new day, a mark struck through, or a quest that waits on either side of the board)
    if (mark.at === 'out' && !asked(g, 'out')) out.why = 'Your mark is under OUT already.';
    else if (mark.at === 'none' && paid && !asked(g, 'out') && !asked(g, 'back')) out.why = 'You went out and came back today. The board can wait for tomorrow.';
    else if (g.p.gold < HUT.toll) out.why = `The toll is ${HUT.toll} gold, and you have none on you.`;
    const back: LandActRow = { act: 'back', label: 'Go under BACK', cost: '', gain: paid ? 'Your mark under BACK' : goods(HUT.gives.id, HUT.gives.qty) };
    if (mark.at === 'none') back.why = 'Your mark is not under OUT.';
    else if (mark.at === 'struck') back.why = 'There is a line through your mark. Only a new one can come back.';
    else if (mark.kills < HUT.kills) back.why = `${mark.kills} of ${HUT.kills} down since your mark went OUT. Wolves, bandits and snagroots count.`;
    const rows = [out, back];
    // (set aside, the quest keeps its step but burns nothing and counts nothing)
    if (windowStep(g) === TAPER_STEP && !g.p.quests?.a[QUEST]?.x) {
      const light: LandActRow = { act: 'taper', label: 'Light the window', cost: goods(TAPER, 1), gain: 'A light the wardens can see' };
      if (timeOfDay(dayPhase(g.wallClock())).part !== 'Night') light.why = `By daylight nobody would see it. Night is in ${Math.max(1, Math.ceil(msUntilPart(g.wallClock(), ['Night']) / 60_000))} min.`;
      else if (carried(g, TAPER) < 1) light.why = 'The window has a dish and no taper. You carry no Tallow Taper.';
      rows.unshift(light);
    }
    return rows;
  },
  run(g, _def, act, site) {
    const first = markFound(g, ID);
    if (act === 'out') {
      g.p.gold -= HUT.toll;
      g.ledger('out', 'toll', HUT.toll);
      g.emit('gold');
      if (hutMark(g).at !== 'out') (setLandNum(g, ID, 1), count(g, 'out'));
      g.toast('Your gold drops, and nothing is heard to catch it. Your mark is under OUT.', '#e8d8a8');
      if (first) g.system(`The Toll-Keeper's Hut: no roof, no keeper, and a board with two columns. Past here the ground is Lv ${HUT.levels.join('-')}, and harder the farther you go. Bring food.`, '#e8d8a8');
    } else if (act === 'back') {
      setLandNum(g, ID, 0);
      count(g, 'back');
      if (doneToday(g, ID)) g.toast('Your mark is under BACK.', '#e8d8a8');
      else {
        markToday(g, ID);
        give(g, HUT.gives.id, HUT.gives.qty);
        g.toast(`Your mark is under BACK. ${goods(HUT.gives.id, HUT.gives.qty)} stood on the sill for you.`, '#e8d8a8');
      }
    } else g.toast('The flame leans once, and stands up straight.', '#e8d8a8');
    g.addFx('heal', site.x + 0.5, site.y + 0.5);
    g.emit('sfx', 'pickup');
    return act;
  },
};
