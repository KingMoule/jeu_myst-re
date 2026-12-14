import type { Game } from '../game/game';
import { CAMP_COLOR, campHeld, campKind, campLabel } from '../game/camps';
import { bannerSprite, brazierSprite } from './props';

type Drawable = { y: number; f: () => void };

/**
 * Monster camps in view: the camp's banner and a fire while it is held; a cold, bare pole once cleared.
 * A badge names the camp when the player is close.
 */
export function campDrawables(
  g: Game,
  inView: (x: number, y: number) => boolean,
  draw: (spr: HTMLCanvasElement, x: number, y: number) => void,
  badge: (text: string, x: number, y: number, color: string) => void,
  t: number,
): Drawable[] {
  if (g.delve) return [];
  const out: Drawable[] = [];
  for (const c of g.world.camps ?? []) {
    if (!inView(c.x, c.y)) continue;
    const k = campKind(c);
    const held = campHeld(g, c.i);
    out.push({
      y: c.y + 0.9,
      f: () => {
        draw(bannerSprite(held ? Math.floor(t * 2.5 + c.x) : 0, false, held ? k.cloth : '#5a5048', held ? k.trim : '#8a8070'), c.x + 0.5, c.y + 1);
        if (held && Math.hypot(g.p.x - c.x, g.p.y - c.y) < 12) badge(campLabel(g, c), c.x + 0.5, c.y - 2.2, CAMP_COLOR);
      },
    });
    out.push({ y: c.y + 1.4, f: () => draw(brazierSprite(held ? Math.floor(t * 6 + c.y) & 1 : 0, held ? '255,150,60' : '90,80,70'), c.x + 1.5, c.y + 1.5) });
  }
  return out;
}
