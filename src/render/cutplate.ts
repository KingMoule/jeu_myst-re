// The ground under small words in the world (a name at the screen's edge, a bubble, a signpost): the menus' own black
// scrap, a flat shape whose four sides are cut a little crooked. No outline and no round corner (docs/design/menus-cut.md).

/** The black of the menus, thin enough to feel what stands behind. */
export const PLATE_INK = 'rgba(21,18,14,0.84)';

/** The path of a scrap that holds the box whole: its corners stand up to 3 px out of it, never inside. Its width sets the cut, so a label keeps its shape while it moves. */
export function cutPlate(ctx: Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'closePath'>, x: number, y: number, w: number, h: number) {
  const n = Math.round(w);
  const a = n % 3, b = (n >> 1) % 3, c = (n >> 2) % 4, d = (n >> 3) % 3;
  ctx.beginPath();
  ctx.moveTo(x - a, y - b);
  ctx.lineTo(x + w + c, y - (2 - b));
  ctx.lineTo(x + w + d, y + h + a * 0.5);
  ctx.lineTo(x - (3 - c), y + h + (2 - a) * 0.5);
  ctx.closePath();
}
