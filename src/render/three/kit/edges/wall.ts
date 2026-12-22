import type { EdgeBuilder } from '../kit';
import { VS } from '../../consts';

type V3 = [number, number, number];
/**
 * The town wall: chest-high and a half, of two kinds of stone, never level, mended with whatever was at hand (ruling
 * A2: no battlements, no towers). It follows its points at any angle; both faces are built, for the camera sees the
 * outside of its southern stretches and the inside of its northern ones.
 */
export const wall: EdgeBuilder = (k, line, rnd) => {
  const { low, lowC, stone } = k.spec.look, half = 0.26, step = 2.4;
  // the line cut into lengths of about 2.4 tiles, each corner kept
  const pts: { x: number; z: number; h: number }[] = [];
  const height = () => 1.12 + (rnd(9) - 4) * 0.035 - (rnd(9) === 0 ? 0.24 : 0);
  line.forEach(([x, z], i) => {
    if (i) {
      const [ax, az] = line[i - 1], n = Math.max(1, Math.round(Math.hypot(x - ax, z - az) / step));
      for (let j = 1; j < n; j++) pts.push({ x: ax + ((x - ax) * j) / n, z: az + ((z - az) * j) / n, h: height() });
    }
    pts.push({ x, z, h: height() });
  });
  if (pts.length < 2) return;
  // each point's own sideways direction: halfway between its two lengths, so that corners close
  const side = pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(pts.length - 1, i + 1)];
    const u = Math.hypot(b.x - a.x, b.z - a.z) || 1, v = Math.hypot(c.x - b.x, c.z - b.z) || 1;
    let nx = -((b.z - a.z) / u + (c.z - b.z) / v), nz = (b.x - a.x) / u + (c.x - b.x) / v;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l; nz /= l;
    const dir = i ? [-(b.z - a.z) / u, (b.x - a.x) / u] : [-(c.z - b.z) / v, (c.x - b.x) / v], m = Math.min(1.6, 1 / Math.max(0.5, nx * dir[0] + nz * dir[1]));
    return [nx * m, nz * m];
  });
  const P = (i: number, y: number, o: number): V3 => [pts[i].x + side[i][0] * o, y * VS, pts[i].z + side[i][1] * o];
  let u = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z), h = Math.max(a.h, b.h);
    // the two faces lean in a little; the coping stones stand out over them
    k.stuff(low, [P(i, 0, half + 0.05), P(i + 1, 0, half + 0.05), P(i + 1, b.h, half), P(i, a.h, half)], u, u + l, 0, h, lowC, 0.72, 1);
    k.stuff(low, [P(i + 1, 0, -half - 0.05), P(i, 0, -half - 0.05), P(i, a.h, -half), P(i + 1, b.h, -half)], u + l, u, 0, h, lowC, 0.72, 1);
    const c = half + 0.06, t = 0.11;
    // its coping: old slabs, no two lengths of one tone, and gone in places
    const bare = rnd(4) === 0, tone = 0.72 + rnd(4) * 0.09;
    if (bare) k.stuff(low, [P(i, a.h - 0.02, half), P(i + 1, b.h - 0.02, half), P(i + 1, b.h - 0.02, -half), P(i, a.h - 0.02, -half)], u, u + l, 0, 0.5, lowC, 0.62, 0.62);
    else {
    k.stuff('rubble', [P(i, a.h + t, c), P(i + 1, b.h + t, c), P(i + 1, b.h + t, -c), P(i, a.h + t, -c)], u, u + l, 0, 0.62, stone, tone, tone);
    k.solid([P(i, a.h - 0.02, c), P(i + 1, b.h - 0.02, c), P(i + 1, b.h + t, c), P(i, a.h + t, c)], stone, tone * 0.75);
    k.solid([P(i + 1, b.h - 0.02, -c), P(i, a.h - 0.02, -c), P(i, a.h + t, -c), P(i + 1, b.h + t, -c)], stone, tone * 0.75);
    }
    // mended places, on both faces: newer stone, or boards nailed over a hole
    const kind = rnd(5), Q = (f: number, y: number, o: number): V3 => { const p = P(i, y, o), q = P(i + 1, y, o); return [p[0] + (q[0] - p[0]) * f, p[1], p[2] + (q[2] - p[2]) * f]; };
    if (kind < 2 && l > 1.6) for (const s of [1, -1]) {
      const f0 = 0.2 + rnd(3) * 0.1, f1 = f0 + 1.15 / l, y0 = kind ? 0.28 : 0, y1 = kind ? 0.95 : 0.8, o = s * (half + 0.065), v = s > 0 ? [Q(f0, y0, o), Q(f1, y0, o), Q(f1, y1, o), Q(f0, y1, o)] : [Q(f1, y0, o), Q(f0, y0, o), Q(f0, y1, o), Q(f1, y1, o)];
      if (kind) k.face('boards', v);
      else k.stuff('rubble', v, 0, 1.15, 0, 0.8, '#c6b9a4', 0.85, 1);
    }
    u += l;
  }
  // its two ends, at the gates
  for (const [i, s] of [[0, 1], [pts.length - 1, -1]] as const) { const e = [P(i, 0, half + 0.05), P(i, 0, -half - 0.05), P(i, pts[i].h + 0.1, -half), P(i, pts[i].h + 0.1, half)]; k.stuff(low, s > 0 ? [e[1], e[0], e[3], e[2]] : e, 0, 0.6, 0, pts[i].h, lowC, 0.75, 1); }
};
