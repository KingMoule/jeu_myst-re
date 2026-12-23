import { TRAP_TIER } from '../data/trapping';
import type { Game } from '../game/game';
import { snareCatches } from '../game/trapping';
import { catchMul } from '../game/works';
import { raidedWarren } from '../game/raids';
import { RAID_COLOR } from '../data/trapping';
import { snareSprite, warrenSprite } from './sprites';

type Drawable = { y: number; f: () => void };

/** Warrens in view, with the player's snares (and a visible catch once something is in them). */
export function warrenDrawables(
  g: Game,
  inView: (x: number, y: number) => boolean,
  draw: (spr: HTMLCanvasElement, x: number, y: number) => void,
  badge: (text: string, x: number, y: number, color: string) => void,
): Drawable[] {
  if (g.delve) return [];
  const out: Drawable[] = [];
  const now = Date.now();
  const mine = new Map((g.p.snares ?? []).map((s) => [s.w, s]));
  const raided = raidedWarren(g);
  for (const w of g.world.warrens) {
    if (!inView(w.x, w.y)) continue;
    const t = TRAP_TIER[w.tier];
    if (!t) continue;
    const s = mine.get(w.i);
    const n = s ? snareCatches(s, t, now, catchMul(g, w.x, w.y)) : 0;
    out.push({
      y: w.y + 0.9,
      f: () => {
        draw(warrenSprite(t.mound), w.x + 0.5, w.y + 0.95);
        if (s) {
          draw(snareSprite(t.fur, n > 0), w.x + 0.85, w.y + 0.85);
          if (n > 0) badge(`${n}`, w.x + 0.95, w.y + 0.3, '#ffe6a8');
        }
        if (raided === w.i) badge('Raid!', w.x + 0.5, w.y - 0.35, RAID_COLOR);
      },
    });
  }
  return out;
}
