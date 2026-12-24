import type { KitDef } from '../kit';
import { doorstep } from '../things';

/**
 * A great room under a hipped roof, a gabled porch in the middle of its front, tall windows either side. For the
 * Guild Hall (2 storeys, banners between the windows), the Vault (2, dressed stone, no banner), the Lodge (1, logs).
 * A look with dressed stone all the way up (`up: 'ashlar'`, the Vault's) takes pilasters instead of banners and timber.
 */
export const hall: KitDef = {
  max: 820,
  sizes: [[11, 7], [7, 5], [9, 6]],
  hides: { 1: 1.9, 2: 3 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, logs = L.low === 'log', dressed = L.up === 'ashlar', S = spec.opt?.storeys ?? (logs ? 1 : 2);
    const { up, upC } = L;
    const x0 = 0.05, x1 = W - 0.05, z0 = 0.1, floor = 1.5, front = D - 0.55, porch = D + 0.1;
    const eave = S > 1 ? 2.8 : 1.75, rise = L.pitch * D * 0.36, top = eave + rise, zm = (z0 + front) / 2;
    const cx = W / 2, pw = W >= 9 ? 1.5 : 1.25;
    k.plinth(x0, z0, x1, front, 0.18, L.stone);
    k.walls(x0, z0, x1, front, 0.18, S > 1 ? floor : eave, L.low, L.lowC, 0.74, 'N');
    if (S > 1) k.walls(x0, z0, x1, front, floor, eave, up, upC, 0.92, 'N');
    const hip = Math.min(W * 0.2, rise * 0.75) + rnd(3) * 0.12;
    k.roof(x0, z0, x1, front, eave, rise, L.roof, L.roofC, { hipL: hip, hipR: hip, back: eave - 0.1, over: 0.2, board: L.beam, mend: true });

    // the front either side of the porch: tall windows, and between them banners, or pilasters on dressed stone
    const span = cx - pw - x0, n = Math.max(1, Math.floor(span / 1.05)), tall = S > 1 ? [0.46, floor + 0.14] : [0.46];
    const pilaster = (x: number) => k.box(x - 0.14, 0, front - 0.06, x + 0.14, eave - 0.12, front + 0.13, L.stone);
    for (const from of [x0, cx + pw]) {
      if (S > 1 && !logs && !dressed) k.frame(from, z0, from + span, front, floor, eave, L.beam, ['S']);
      if (S > 1 && dressed) k.solid([k.p(from, floor - 0.06, front + 0.02), k.p(from + span, floor - 0.06, front + 0.02), k.p(from + span, floor + 0.08, front + 0.02), k.p(from, floor + 0.08, front + 0.02)], L.stone);
      for (let i = 0; i < n; i++) for (const y of tall) k.open('winArch', 'S', x0, z0, x1, front, from - x0 + ((i + 0.5) * span) / n, y, (i + (y > 1 ? 1 : 0)) % 3 === 0, y > 1 ? 0.85 : 1);
      for (let i = 1; i < n; i++) {
        const x = from + (i * span) / n;
        if (dressed) pilaster(x);
        if (dressed || logs) continue;
        const hi = eave - 0.22, lo = S > 1 ? 1.05 : 0.6, z = front + 0.05, mid = (hi + lo) / 2 + 0.08;
        const P = (dx: number, y: number, o = 0) => k.p(x + dx, y, z + o);
        k.solid([P(-0.2, lo + 0.18), P(0.2, lo + 0.18), P(0.2, hi), P(-0.2, hi)], L.roofC, 1.25);
        k.solid([P(-0.2, lo), P(0, lo + 0.18), P(-0.2, lo + 0.18)], L.roofC, 1.25);
        k.solid([P(0, lo + 0.18), P(0.2, lo), P(0.2, lo + 0.18)], L.roofC, 1.25);
        k.solid([P(0, mid - 0.17, 0.006), P(0.12, mid, 0.006), P(0, mid + 0.17, 0.006), P(-0.12, mid, 0.006)], '#d59b51');
        k.beam([x - 0.27, hi, z + 0.01], [x + 0.27, hi, z + 0.01], 0.035, L.beam);
      }
    }
    // the corners: dressed stone, or the ends of the logs
    for (const x of [x0 + 0.1, x1 - 0.1]) { if (dressed) pilaster(x); if (logs) k.post(x, front, eave - 0.1, L.beam, 0.12); }
    for (const side of ['E', 'W'] as const) k.open('winArch', side, x0, z0, x1, front, (front - z0) / 2, S > 1 ? floor + 0.14 : 0.46, false, 0.85);

    // the porch: its gable to the street, its ridge running back into the great roof
    const pe = eave - (S > 1 ? 0.2 : 0.1), pr = L.pitch * pw * 0.78, climb = rise / (front - zm);
    const back = Math.max(zm, front - Math.max(0, pe + pr - eave) / climb - 0.15);
    k.walls(cx - pw, front - 0.1, cx + pw, porch, 0, S > 1 ? floor : pe, L.low, L.lowC, 0.74, 'N');
    if (S > 1) k.walls(cx - pw, front - 0.1, cx + pw, porch, floor, pe, up, upC, 0.92, 'N');
    k.at(cx - pw, back, 2 * pw, porch - back, 1, (a, b) => k.roof(0, 0, a, b, pe, pr, L.roof, L.roofC, { hipR: 0.01, over: 0.16, gable: up, gableC: upC, board: L.beam }));
    if (!dressed) {
      for (const y of S > 1 ? [floor, pe] : [pe]) k.beam([cx - pw, y, porch + 0.012], [cx + pw, y, porch + 0.012], 0.06, L.beam);
      for (const x of [cx - pw + 0.06, cx + pw - 0.06]) k.beam([x, 0, porch + 0.014], [x, pe, porch + 0.014], 0.06, L.beam);
    }
    k.open('door2', 'S', cx - pw, 0, cx + pw, porch, pw, 0.02);
    k.step(cx, porch, 0.75);
    if (S > 1) k.open('winArch', 'S', cx - pw, 0, cx + pw, porch, pw, floor + 0.14, true, 0.85);
    k.open(rnd(2) ? 'vent' : 'win', 'S', cx - pw, 0, cx + pw, porch, pw, pe + 0.16, false, 0.8);

    // one lamp at the door (a hall burns fewer windows than an inn, and none at its sides), the service's sign on the other side
    const aside = (0.63 + pw) / 2;
    const G = (dx: number, y: number, o: number) => k.p(cx - aside + dx, y, porch + o);
    k.solid([G(-0.1, 1.02, 0.03), G(0.1, 1.02, 0.03), G(0.1, 1.28, 0.03), G(-0.1, 1.28, 0.03)], '#e8b45a');
    k.solid([G(-0.16, 1.28, 0.035), G(0.16, 1.28, 0.035), G(0, 1.42, 0.035)], '#2c2325');
    const glass = [G(-0.07, 1.05, 0.04), G(0.07, 1.05, 0.04), G(0.07, 1.25, 0.04), G(-0.07, 1.25, 0.04)];
    for (const i of [0, 1, 2, 0, 2, 3]) k.panes.push(...glass[i]);
    k.halo([G(-0.6, 0.55, 0.05), G(0.6, 0.55, 0.05), G(0.6, 1.75, 0.05), G(-0.6, 1.75, 0.05)]);
    k.sign(cx + aside, 1.02, porch, spec.opt?.mark ?? '#efae4b');

    // a turret astride the ridge
    const t = 0.32, head = top + 0.35 + rnd(3) * 0.08;
    k.walls(cx - t, zm - t, cx + t, zm + t, top - 0.35, head, up, upC, 1, 'N');
    k.open('vent', 'S', cx - t, 0, cx + t, zm + t, t, top + 0.02, false, 0.65);
    k.spire(cx - t, zm - t, cx + t, zm + t, head, 0.6 + rnd(3) * 0.12, L.roof, L.roofC, 0.14);
    doorstep(k, W, front, cx, cx + pw + span / (2 * n), spec.opt?.add, rnd);
  },
};
