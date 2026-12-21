import { ALL_LORES, SHELF_SKILLS } from '../data/lore';
import { loreCount, loreSkill } from '../game/lore';
import type { PlayerState } from '../game/state';

// Pins stay on the roll as it turns. The comb sounds the pitch at that beat,
// so moving a pin changes the harmony as well as the rhythm.
export interface Air {
  name: string;
  inscription: string;
  rolls: string[];
  start: number[];
  comb: number[][];
}

export const AIRS: Air[] = [
  {
    name: 'The first fare',
    inscription: '“My first fare was a wren. She paid in straw. By spring there was a nest under the seat.”',
    rolls: ['10001010', '10100100', '11010001'],
    start: [1, 0, 0],
    comb: [[-12, -12, -7, -7, -9, -9, -7, -12], [3, 5, 7, 5, 3, 2, 5, 3], [12, 15, 17, 19, 15, 14, 10, 12]],
  },
  {
    name: 'The empty bench',
    inscription: '“Come the flood, we took twelve across at a time. I kept one place dry. Folks thought I was waiting for a sweetheart.”',
    rolls: ['10010100', '00100100', '11110010'],
    start: [2, 7, 0],
    comb: [[-12, -9, -7, -5, -7, -9, -7, -12], [3, 5, 7, 10, 7, 3, 5, 7], [19, 17, 15, 12, 10, 15, 12, 14]],
  },
  {
    name: 'The last crossing',
    inscription: '“On the last trip she came down to my hand. Three little ones behind her. All four took the bench.”',
    rolls: ['10010110', '01100001', '01111001'],
    start: [5, 2, 4],
    comb: [[-12, -7, -9, -12, -5, -9, -7, -12], [3, 7, 5, 3, 7, 5, 2, 7], [12, 15, 17, 19, 17, 15, 14, 12]],
  },
];

export const BEATS = 8;
export const turn = (offset: number, step: number) => (offset + step + BEATS) % BEATS;
export const pinned = (roll: string, beat: number, offset: number) => roll[turn(beat, -offset)] === '1';

export function columns(air: Air, offsets: number[]) {
  return Array.from({ length: BEATS }, (_, i) =>
    air.rolls.reduce((n, roll, row) => n + Number(pinned(roll, i, offsets[row])), 0));
}

export function hint(offsets: number[]): string {
  const i = offsets.findIndex(x => x !== 0);
  if (i < 0) return 'All three rolls are in tune.';
  const x = offsets[i];
  const n = Math.min(x, BEATS - x);
  return `Turn the ${['top', 'middle', 'bottom'][i]} roll ${x <= BEATS / 2 ? 'left' : 'right'} ${n} ${n === 1 ? 'step' : 'steps'}.`;
}

export function score(air: Air, offsets: number[]): number[][] {
  return columns(air, offsets).map((_, i) =>
    air.rolls.flatMap((roll, row) => pinned(roll, i, offsets[row]) ? [air.comb[row][i]] : []));
}

export const HOME_SCALE = [7, 10, 12, 15, 17, 19];

// One answer from each trade, in shelf order. Even an empty book has an ending.
// A trade's most harvested kind chooses its pitch. Ties keep the earliest kind.
export function homeward(player: PlayerState) {
  const notes = SHELF_SKILLS.map((skill, i) => {
    const kinds = ALL_LORES.filter(l => loreSkill(l) === skill);
    const counts = kinds.map(l => loreCount(player, l.node));
    const most = Math.max(...counts);
    const best = counts.indexOf(most);
    return {
      source: most > 0 ? kinds[best].name : '',
      pitch: HOME_SCALE[(i + (most > 0 ? best + 1 : 0)) % HOME_SCALE.length],
    };
  });
  return {
    sources: notes.map(n => n.source).filter(Boolean),
    beats: [[-12, 12], ...notes.map((n, i) => i === 3 ? [-5, n.pitch] : [n.pitch]), [-12, 7, 12]],
  };
}

// Only a device-local replay bookmark. No character data, authority or rewards.
const KEY = 'hollowmarch.ferrybox.v1';
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export function remembered(store: Store | null): number {
  try {
    const n = Number(store?.getItem(KEY));
    if (Number.isInteger(n) && n >= 0 && n < 1 << AIRS.length) return n;
  } catch { /* private browsing */ }
  return 0;
}

export function remember(store: Store | null, mask: number): boolean {
  if (!store) return false;
  try {
    store.setItem(KEY, String(remembered(store) | mask));
    return true;
  } catch {
    return false;
  }
}
