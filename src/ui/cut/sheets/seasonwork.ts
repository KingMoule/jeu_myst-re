/**
 * The season's work, cut in its three stages (laid inside the Yard's window by ui/seasonwork.ts, in the season's ink): a stage
 * that stands is ink, one that waits for the crew has a chalk edge, the rest is bare block. 132 x 108, the ground at 100.
 */
import { fan, gouge, hand, path, type Pt } from '../knife';
import { INK, KEY, p } from '../sheets';

type Stages = [string, string, string];
const box = (x: number, y: number, w: number, h: number, lean = 0): string => path([[x, y], [x + w, y - 1], [x + w + lean, y + h], [x + lean, y + h]]);
const each = (xs: readonly number[], f: (x: number, i: number) => string): string => xs.map(f).join('');

/** By work: its three stages, and the strokes cut out of each. */
const WORKS: Record<string, () => [Stages, Stages]> = {
  tw_green_arch: () => {
    const lash = (x: number, y: number) => gouge(x, y + 5, x + 17, y, 4, 0.5);
    let crown = '';
    for (let i = 0; i < 13; i++) {
      const a = Math.PI * (1 + i / 12), k = 15 + (i % 3) * 5, [x, y] = [66 + Math.cos(a) * 45, 52 + Math.sin(a) * 38];
      crown += gouge(x, y, x + Math.cos(a - 0.35) * k, y + Math.sin(a - 0.35) * k, 12, 0.45);
    }
    return [
      [path([[14, 100], [18, 50], [33, 49], [33, 100]]) + path([[99, 100], [99, 49], [114, 50], [118, 100]]), path([[18, 52], [22, 34], [36, 18], [54, 9], [78, 9], [96, 18], [110, 34], [114, 52], [99, 50], [95, 38], [85, 29], [74, 24], [58, 24], [47, 29], [37, 38], [33, 50]]), crown],
      [lash(16, 62) + lash(15, 84) + lash(99, 62) + lash(100, 84), gouge(28, 46, 50, 18, 3) + gouge(104, 46, 82, 18, 3) + gouge(56, 16, 78, 17, 3, 0.5), ''],
    ];
  },
  tw_cinder_stack: () => {
    const brick = (xs: readonly number[], y: number) => each(xs, (x) => gouge(x, y, x + 1, y + 11, 4, 0.4));
    return [
      [path([[24, 100], [31, 66], [101, 65], [108, 100]]), path([[38, 62], [43, 32], [89, 31], [94, 61]]), path([[36, 28], [34, 15], [44, 14], [45, 4], [53, 4], [54, 12], [78, 12], [79, 4], [87, 4], [88, 14], [98, 15], [96, 28]])],
      [brick([44, 62, 80], 70) + brick([36, 54, 72, 90], 85), brick([56, 74], 35) + brick([50, 66, 82], 48), path([[52, 27], [57, 17], [75, 17], [80, 27]])],
    ];
  },
  tw_slip_hull: () => [
    [path([[4, 62], [14, 62], [34, 86], [98, 86], [116, 58], [127, 56], [106, 97], [28, 98]]) + each([30, 46, 62, 78, 94], (x) => box(x, 54, 7, 36)), path([[1, 52], [130, 45], [124, 61], [116, 74], [18, 77], [6, 63]]), box(62, 2, 7, 48) + path([[71, 5], [112, 15], [71, 27]])],
    [gouge(34, 92, 96, 92, 3, 0.5), gouge(8, 60, 122, 55, 3, 0.5) + gouge(18, 69, 114, 66, 3, 0.5), gouge(74, 15, 96, 15, 4)],
  ],
  tw_long_tent: () => [
    [box(20, 24, 7, 76) + box(62, 8, 8, 92) + box(105, 24, 7, 76) + box(41, 40, 6, 60) + box(85, 40, 6, 60), path([[1, 76], [22, 36], [62, 19], [70, 19], [110, 36], [131, 76], [116, 70], [100, 77], [83, 70], [66, 77], [49, 70], [32, 77], [16, 70]]), each([33, 55, 77, 99], (x, i) => path([[x - 6, 87 + (i % 2) * 3], [x, 79], [x + 6, 87 + (i % 2) * 3], [x, 97]])) + path([[70, 1], [92, 7], [70, 13]])],
    ['', gouge(62, 26, 34, 66, 4) + gouge(70, 26, 98, 66, 4) + gouge(66, 28, 66, 66, 4) + gouge(26, 44, 12, 66, 3) + gouge(106, 44, 120, 66, 3), ''],
  ],
};

export function seasonWorkSvg(id: string, raised: number, ready: number): string {
  const [shapes, cuts] = (WORKS[id] ?? WORKS.tw_green_arch)(), r = hand(311);
  const ground: Pt[] = [[2, 100], [130, 99], [126, 104], [5, 105]];
  const stage = (d: string, i: number) => {
    const stands = i < raised, waits = !stands && i < ready;
    return `<path d="${d}" fill="${KEY}" stroke="${waits ? 'var(--chalk)' : KEY}" stroke-width="${waits ? 6 : 5}" stroke-linejoin="bevel"/>${p(d, stands ? INK : waits ? KEY : 'var(--btn)')}${p(cuts[i], stands || !waits ? KEY : 'var(--chalk)')}`;
  };
  return `<svg class="sw-work" viewBox="-2 -4 136 112" aria-hidden="true">${p(path(ground), INK)}${p(fan([20, 104], [112, 104], [26, 110], [118, 110], 5, 4, r), INK)}${shapes.map(stage).join('')}</svg>`;
}
