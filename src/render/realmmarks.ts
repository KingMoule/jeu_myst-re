// Realm 2.0, the R1 gate walk (dev overlay of `?realm=big`): the far marks (game/farmarks.ts: elites and signposts
// within ~40 tiles) and the goal pin (game/realm/guide.ts). On screen, a signpost wears its plate (its place, then the
// hubs each way with their bands); an elite already wears its name tag. Off screen, a mark is a chip at the edge
// toward it (every regional elite; the nearest rolled elite only, they are many; two signposts at most). The pin: a gold arrow round the player along the road, a chip naming the hub and the tiles left by road,
// and a marker over the hub once it is in view. 2D overlay only (names and text stay flat in both views).
import { cutPlate } from './cutplate';
import { dart } from './dart';
import type { FarMark } from '../game/farmarks';
import { avoidRects, edgePoint, type Rect } from '../game/goalmarker';
import type { GuidePin } from '../game/worldlike';

export interface MarkView {
  ctx: CanvasRenderingContext2D;
  cw: number;
  ch: number;
  t: number;
  px: number;
  py: number;
  toScreen: (x: number, y: number, h?: number) => [number, number];
  hud: () => Rect[];
}

/** Off-screen chips drawn at most. */
const MAX_CHIPS = 4;
/** The inks of the marks over the world: the menus' own gold and black (ui/kit/kit.css). */
export const GOLD = '#f2c23e';
export const INK = '#15120e';

/** The letters of the marks: the game's own (ui/cut). */
const LINE = "'Cut Line', sans-serif";
/** A slip of the black block under some words, and under it a sliver of the ink of what it speaks of. */
export function plate(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, edge: string) {
  x = Math.round(x);
  y = Math.round(y);
  ctx.fillStyle = edge;
  cutPlate(ctx, x, y + 3, w, h);
  ctx.fill();
  ctx.fillStyle = INK;
  cutPlate(ctx, x, y, w, h);
  ctx.fill();
}

/** A signpost's plate over it: its place, then one line per way. */
function signPlate(v: MarkView, m: FarMark, a: number) {
  const { ctx } = v;
  const [sx, sy] = v.toScreen(m.x, m.y, 1.9);
  const lines = m.sub ? m.sub.split('   ') : [];
  ctx.font = `700 14px ${LINE}`;
  let w = ctx.measureText(m.label).width;
  ctx.font = `13px ${LINE}`;
  for (const l of lines) w = Math.max(w, ctx.measureText(l).width);
  const h = 19 + lines.length * 15;
  ctx.globalAlpha = a;
  plate(ctx, sx - w / 2 - 7, sy - h, w + 14, h, '#c9cbbd');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 14px ${LINE}`;
  ctx.fillStyle = m.color;
  ctx.fillText(m.label, sx, sy - h + 10);
  ctx.font = `13px ${LINE}`;
  ctx.fillStyle = '#c9cbbd';
  lines.forEach((l, i) => ctx.fillText(l, sx, sy - h + 26 + i * 15));
  ctx.globalAlpha = 1;
}

/** A chip at the screen's edge toward a mark (null when the edge spot is taken). */
function edgeChip(v: MarkView, x: number, y: number, label: string, color: string, glyph: 'diamond' | 'post', taken: Rect[]): boolean {
  const { ctx, cw, ch } = v;
  const pad = cw < 600 ? 26 : 40;
  const d = Math.hypot(x - v.px, y - v.py) || 1;
  const [ax, ay] = v.toScreen(v.px, v.py);
  const [bx, by] = v.toScreen(v.px + ((x - v.px) / d) * 3, v.py + ((y - v.py) / d) * 3);
  const e0 = edgePoint(ax, ay, bx - ax, by - ay, cw, ch, pad);
  if (!e0) return false;
  // under a HUD panel: slid back toward the player a little, or not shown (never a chip in the middle of the view)
  const e = avoidRects(ax, ay, e0[0], e0[1], v.hud(), 14);
  if (Math.hypot(e[0] - e0[0], e[1] - e0[1]) > Math.min(cw, ch) * 0.12) return false;
  ctx.font = `13px ${LINE}`;
  const tw = ctx.measureText(label).width;
  const w = tw + 26;
  const h = 21;
  let rx = Math.min(cw - w - 4, Math.max(4, e[0] - w / 2));
  let ry = Math.min(ch - h - 4, Math.max(4, e[1] - h / 2));
  // slide along the edge past chips already drawn
  for (let k = 0; k < 6 && taken.some((r) => rx < r.x + r.w && rx + w > r.x && ry < r.y + r.h && ry + h > r.y); k++) ry += ry > ch / 2 ? -h - 3 : h + 3;
  taken.push({ x: rx, y: ry, w, h });
  plate(ctx, rx, ry, w, h, color);
  const gx = rx + 10;
  const gy = ry + h / 2;
  ctx.fillStyle = color;
  ctx.beginPath();
  if (glyph === 'diamond') {
    ctx.moveTo(gx, gy - 5);
    ctx.lineTo(gx + 4, gy);
    ctx.lineTo(gx, gy + 5);
    ctx.lineTo(gx - 4, gy);
  } else {
    ctx.rect(gx - 1, gy - 5, 2, 10);
    ctx.rect(gx - 4, gy - 4, 8, 3);
  }
  ctx.closePath();
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#eef0e2';
  ctx.fillText(label, rx + 19, gy + 0.5);
  return true;
}

const onScreen = (v: MarkView, sx: number, sy: number, m = 30) => sx > m && sx < v.cw - m && sy > m && sy < v.ch - m;

/** The far marks: plates over signposts in view, chips at the edge for what is out of view. */
export function drawFarMarks(v: MarkView, marks: readonly FarMark[]) {
  const { ctx } = v;
  ctx.save();
  const taken: Rect[] = [];
  let chips = 0;
  // a regional elite always shows; rolled elites are many (one spawn in 25): only the nearest; two signposts at most
  let rolled = 0;
  let signs = 0;
  for (const m of marks) {
    const [sx, sy] = v.toScreen(m.x, m.y);
    if (onScreen(v, sx, sy)) {
      // fades in over the last tiles of sight
      if (m.kind === 'sign') signPlate(v, m, Math.min(1, (44 - m.d) / 8));
      continue;
    }
    if (chips >= MAX_CHIPS) continue;
    // (a phone: no rolled elites, short names; the chip stays at its edge)
    const narrow = v.cw < 600;
    if (m.kind === 'sign' ? signs >= (narrow ? 1 : 2) : !m.regional && rolled >= (narrow ? 0 : 1)) continue;
    const name = narrow && m.label.length > 16 ? `${m.label.slice(0, 15)}…` : m.label;
    const label = `${name} · ${Math.round(m.d)}m`;
    if (!edgeChip(v, m.x, m.y, label, m.color, m.kind === 'elite' ? 'diamond' : 'post', taken)) continue;
    chips++;
    if (m.kind === 'sign') signs++;
    else if (!m.regional) rolled++;
  }
  ctx.restore();
}

/** The goal pin: an arrow round the player along the road, the hub's chip, a marker over the hub in view. Returns the chip's rectangle: the services' names step out from under it. */
export function drawGoalPin(v: MarkView, pin: GuidePin): { x: number; y: number; w: number; h: number } {
  const { ctx, cw, t } = v;
  ctx.save();
  const label = pin.arrived ? `${pin.name} · you are here` : `${pin.name} · Lv ${pin.band[0]}${pin.band[1] > pin.band[0] ? `-${pin.band[1]}` : ''} · ${pin.dist} tiles by road`;
  // the chip, top centre (under the HUD panels there)
  ctx.font = `700 14px ${LINE}`;
  const tw = ctx.measureText(label).width;
  const w = tw + 30;
  const h = 22;
  // top centre, below any HUD panel there; on a narrow screen where that falls low, bottom centre above the bars
  const x = cw / 2 - w / 2;
  const hud = v.hud();
  const hits = (y: number) => hud.find((r) => x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y);
  let y = 8;
  for (let k = 0, r = hits(y); r && k < 8; k++, r = hits(y)) y = r.y + r.h + 6;
  if (y > v.ch * 0.25) {
    let b = v.ch - h - 8;
    for (let k = 0, r = hits(b); r && k < 8; k++, r = hits(b)) b = r.y - h - 6;
    if (b > v.ch * 0.6) y = b;
  }
  plate(ctx, x, y, w, h, GOLD);
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  // a pin glyph
  ctx.arc(x + 12, y + 9, 4, Math.PI, 0);
  ctx.lineTo(x + 12, y + 17);
  ctx.closePath();
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#eef0e2';
  ctx.fillText(label, x + 21, y + h / 2 + 0.5);
  if (!pin.arrived) {
    // the arrow round the player, toward the road ahead
    const [ax, ay] = v.toScreen(v.px, v.py, 0.6);
    const d = Math.hypot(pin.aimX - v.px, pin.aimY - v.py) || 1;
    const [bx, by] = v.toScreen(v.px + ((pin.aimX - v.px) / d) * 3, v.py + ((pin.aimY - v.py) / d) * 3, 0.6);
    const ang = Math.atan2(by - ay, bx - ax);
    const r = 46 + Math.sin(t * 3) * 3;
    ctx.translate(ax + Math.cos(ang) * r, ay + Math.sin(ang) * r);
    ctx.rotate(ang);
    dart(ctx, 14);
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  // the hub in view: a bobbing pin over its middle
  const [hx, hy] = v.toScreen(pin.x, pin.y, 3.2 + Math.sin(t * 2.4) * 0.15);
  if (onScreen(v, hx, hy, 10) && !pin.arrived) {
    ctx.beginPath();
    ctx.arc(hx, hy - 12, 8, Math.PI * 0.85, Math.PI * 2.15);
    ctx.lineTo(hx, hy);
    ctx.closePath();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.fill();
  }
  ctx.restore();
  return { x, y, w, h };
}
