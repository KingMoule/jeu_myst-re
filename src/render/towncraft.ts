import type { Station } from '../game/world';
import type { Look, Rect } from './three/buildings3d';
import { shade } from './sprites';

// Seven cuts in the same brass plate. Read from the eaves, clear of the roof label.
// Each row encodes seven pixels, high bit at left. No font or external artwork.
export const CUTS: Readonly<Record<string, readonly number[]>> = {
  market:    [0b0001000, 0b0111110, 0b0101010, 0b1011101, 0b1110111, 0b0001000, 0b0011100],
  forge:     [0b0000010, 0b0000100, 0b0000000, 0b1111111, 0b0111110, 0b0011000, 0b0111100],
  // (a pot with its steam: a flame alone read as the Forge's)
  hearth:    [0b0010100, 0b0001010, 0b0000000, 0b1111111, 0b0111110, 0b0111110, 0b0011100],
  workbench: [0b0011000, 0b0111100, 0b1101110, 0b0010111, 0b0100010, 0b1000000, 0b0000000],
  vendor:    [0b0011100, 0b0100010, 0b1111111, 0b1000001, 0b1010101, 0b0100010, 0b0111110],
  vault:     [0b0011100, 0b0100010, 0b0100010, 0b1111111, 0b1110111, 0b1110111, 0b0111110],
  alembic:   [0b0011100, 0b0010100, 0b0010100, 0b0100010, 0b1011101, 0b1111111, 0b0111110],
};

export function townMark(st: Station) {
  return !st.site && st.w >= 3 && st.h >= 2 && Object.hasOwn(CUTS, st.id) ? CUTS[st.id] : undefined;
}

type Paint = (x: number, y: number, w: number, h: number, color: string) => void;

// A weathered eight-point marquetry in the road, baked into the terrain once.
// Leave the centre quiet under feet. Broken borders and low contrast keep this
// distinct from a live targeting circle. Retain some of the existing grain.
export function paintCrossing(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  const alpha = ctx.globalAlpha;
  ctx.globalAlpha = alpha * 0.74;
  for (let y = -36; y < 36; y++) {
    for (let x = -36; x < 36; x++) {
      const a = Math.abs(x + 0.5), b = Math.abs(y + 0.5);
      const long = Math.max(a, b), short = Math.min(a, b);
      const edge = Math.max(long, (long + short) * 0.7);
      if (edge > 32) continue;
      const seam = (y + 36) % 6 === 0 || (x + 36 + (Math.floor(y / 6) & 1) * 5) % 10 === 0;
      const grain = (x * x + y * 5 + x * y * 7) & 15;
      let color = seam ? '#816044' : grain < 3 ? '#bb9666' : '#b38a5d';
      if (edge >= 27) {
        const joint = short < 1 || long - short < 1 || Math.abs(short - long * 0.41) < 0.65;
        color = joint || edge > 31 || edge < 28 ? '#725639' : edge < 29 ? '#dab67a' : '#91734e';
      } else if (edge > 7) {
        const left = (x < 0) !== (y < 0) !== (a < b);
        if (long + 3.6 * short < 26) color = left ? '#d4ae70' : '#805735';
        else if (long + 2 * (long - short) < 17) color = left ? '#765e46' : '#cca06a';
      }
      if (grain === 2 && edge < 30) continue;
      ctx.fillStyle = color;
      ctx.fillRect(cx + x, cy + y, 1, 1);
    }
  }
  ctx.globalAlpha = alpha;
}

// Back to front. Baked once into the classic terrain and the solid roof batch.
export function paintMark(rows: readonly number[], rect: Paint) {
  rect(1, 1, 9, 10, '#301f1c');
  rect(0, 1, 11, 9, '#301f1c');
  rect(1, 0, 9, 10, '#bd7734');
  rect(0, 1, 11, 8, '#bd7734');
  rect(1, 0, 9, 1, '#ffe4a0');
  rect(0, 1, 1, 8, '#ecc476');
  rect(1, 1, 9, 8, '#282331');
  rect(2, 9, 7, 1, '#69462e');
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < 7;) {
      if (!(rows[y] & (64 >> x))) { x++; continue; }
      const start = x++;
      while (x < 7 && (rows[y] & (64 >> x))) x++;
      rect(2 + start, 2 + y, x - start, 1, y < 4 ? '#fff0ad' : '#efae4b');
    }
  }
}

// Paint in facade pixels. Both views use the same wall band. The classic roof
// is cropped away for 3D, where the badge and bargeboards follow the slope.
export function paintShop(ctx: CanvasRenderingContext2D, st: Station, look: Look, ox: number, oy: number,
  roof: number, windows: Rect[], mark: readonly number[]) {
  const w = st.w * 16, h = st.h * 16, mid = w / 2;
  const rect: Paint = (x, y, a, b, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(ox + x, oy + y, a, b);
  };
  const stone = st.id === 'forge' || st.id === 'vault';
  const ink = stone ? '#292732' : '#3a231d';
  const beam = stone ? '#595462' : '#73452d';
  const sun = stone ? '#a59e99' : '#bd8951';
  const foot = h - 3;
  // Deep lintel shade, cross braces and a broken plinth with a cut stone step.
  rect(0, roof + 1, w, 2, shade(look.wall, -0.4));
  rect(0, foot, w, 3, ink);
  for (let x = 1; x < w; x += 7) {
    rect(x, foot, Math.min(6, w - x), 2, x % 3 ? '#827260' : '#73645a');
    rect(x, foot, Math.min(5, w - x), 1, '#a9977f');
  }
  for (const side of [-1, 1]) {
    const post = side < 0 ? 0 : w - 3;
    rect(post, roof, 3, h - roof, ink);
    rect(post + 1, roof, 1, h - roof - 2, beam);
    rect(post, roof + 2, 3, 1, sun);
    const span = Math.min(10, mid - 14);
    for (let i = 0; i < span; i++) {
      const x = mid + side * (7 + i);
      rect(x, roof + 1 + i, 1, 3, beam);
      rect(x, roof + 1 + i, 1, 1, ink);
    }
    if (w >= 64) {
      const stud = mid + side * (8 + span);
      rect(stud, roof + 1, 2, h - roof - 4, beam);
      rect(stud, roof + 2, 1, h - roof - 5, ink);
    }
  }
  for (const pane of windows) {
    const { x, y, w: width, h: height } = pane;
    rect(x - 1, y - 1, width + 2, height + 2, ink);
    rect(x - 2, y + height, width + 4, 1, sun);
    for (const dx of [0, 4]) {
      rect(x + dx, y, 2, height, '#a45c30');
      rect(x + dx, y + 1, 2, height - 1, '#ffcf76');
      rect(x + dx, y + 1, 1, 2, '#fff2bc');
    }
    rect(x + 2, y + 1, 1, height - 1, beam);
    if (height === 5) rect(x, y + 2, width, 1, beam);
  }
  const door = Math.max(roof + 3, h - 12);
  rect(mid - 6, door - 1, 12, h - door + 1, ink);
  rect(mid - 5, door - 2, 10, 1, sun);
  for (let x = -4; x < 5; x += 3) rect(mid + x, door, 2, h - door - 1, beam);
  rect(mid - 6, h - 1, 12, 1, '#b09a79');
  rect(mid + 2, h - 6, 2, 1, '#ffcf68');
  if (door - roof >= 6) {
    rect(mid - 4, door - 5, 8, 3, ink);
    for (let x = -3; x <= 3; x += 2) rect(mid + x, door - 4, 1, 2, look.trim);
  }
  // Leave the compact fronts quiet. On the wider ones the lower wall can
  // carry a second clue, even if the roof is off-screen.
  if (st.id === 'hearth' && h >= 48) {
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 4 - row; i++) {
        const x = 5 + i * 4 + row * 2, y = foot - 3 - row * 3;
        rect(x, y, 4, 3, ink);
        rect(x, y, 3, 2, sun);
        rect(x + 1, y + 1, 1, 1, beam);
      }
    }
  } else if (st.id === 'workbench' && w >= 64) {
    for (let i = 0; i < 4; i++) {
      const x = w - 21 + i * 4, height = 5 + i % 3;
      rect(x, foot - height, 4, height, ink);
      rect(x, foot - height, 3, height - 1, i % 2 ? sun : '#d5aa67');
    }
    rect(w - 22, foot - 3, 18, 2, beam);
  }
  // Stagger shingle joints without any random draws.
  for (let y = 1; y < roof - 2; y += 4) {
    const edge = Math.floor((roof - y) / 4);
    for (let x = edge + (y % 8 === 1 ? 1 : 3); x < w - edge; x += 5) {
      rect(x, y, 1, Math.min(3, roof - 2 - y), shade(look.roof, -0.29));
      rect(x + 1, y + 1, 2, 1, shade(look.roof, x % 3 ? 0.08 : 0.16));
    }
  }
  for (let y = 0; y < roof; y++) {
    const edge = Math.floor((roof - y) / 4) - 2;
    for (const x of [edge, w - edge - 2]) {
      rect(x, y, 2, 1, ink);
      rect(x, y, 1, 1, sun);
    }
  }
  rect(-2, roof - 1, w + 4, 2, ink);
  rect(-2, roof - 1, w + 4, 1, sun);
  paintMark(mark, (x, y, a, b, color) => rect(mid - 5 + x, roof - 13 + y, a, b, color));
}

// Use the same eased dusk signal in either projection. Offset the warm-up by
// address, never by render order. A second low harmonic breaks the unison.
export function shopLight(x: number, y: number, dusk: number, seconds: number) {
  const phase = (x * 17 + y * 31) & 15;
  const t = Math.min(1, Math.max(0, (dusk - phase * 0.027) / 0.58));
  const flame = 0.925 + 0.045 * Math.sin(2.3 * seconds + phase) + 0.025 * Math.sin(3.7 * seconds - y);
  return t * t * (3 - 2 * t) * flame;
}

// A pinprick of reflected light and two beating wings. The orbit varies in
// radius and elevation. A folded wing disappears behind the body on a turn.
export function lampMoth(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number,
  phase: number, time: number, night: number) {
  const fade = Math.min(1, Math.max(0, (night - 0.45) / 0.45));
  if (!fade || scale < 20) return;
  const t = time * 1.85 + phase;
  const angle = t + 0.52 * Math.sin(t * 1.3);
  const u = Math.cos(angle);
  const dx = u * (0.35 + 0.12 * Math.sin(t * 0.66));
  const dy = 0.15 * Math.sin(angle) + 0.12 * Math.sin(t * 2.1) - 0.12;
  const px = Math.round(x + dx * scale), py = Math.round(y + dy * scale);
  const size = Math.max(1, Math.round(scale / 32));
  const flap = Math.sin(t * 13);
  const alpha = ctx.globalAlpha;
  ctx.globalAlpha = alpha * fade * (0.62 + 0.2 * Math.sin(angle));
  ctx.fillStyle = '#ffe8ad';
  ctx.fillRect(px, py, size, 2 * size);
  ctx.fillStyle = '#f8dda0';
  if (flap > -0.55) {
    const lift = flap > 0.45 ? -size : 0;
    if (u < 0.8) ctx.fillRect(px - size, py + lift, size, size);
    if (u > -0.8) ctx.fillRect(px + size, py + lift, size, size);
  }
  ctx.globalAlpha = alpha;
}
