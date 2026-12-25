// The arrow of every "that way" mark: the goal's at the screen's edge, the road's round the player, the small map's ping.
// Twice as long as it is wide, on a narrow tail: a shorter one is near a triangle of equal sides, whose three corners all
// look like the tip.

/** Tip, tail, notch, tail, for a tip 1 from the middle, pointing along +x. */
export const DART: readonly (readonly [number, number])[] = [[1, 0], [-0.72, -0.42], [-0.42, 0], [-0.72, 0.42]];

/** Its path at the origin, the tip `r` px out along +x (the caller turns, fills and strokes). */
export function dart(ctx: Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'closePath'>, r: number) {
  ctx.beginPath();
  for (let i = 0; i < DART.length; i++) ctx[i ? 'lineTo' : 'moveTo'](DART[i][0] * r, DART[i][1] * r);
  ctx.closePath();
}
