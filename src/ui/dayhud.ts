import { timeOfDay } from '../render/daylight';

/** Sky colour of the little dial: a clear blue day, warm dawn and dusk, a deep moonlit night. */
const SKY: Record<string, [string, string]> = {
  Dawn: ['#7a6aa8', '#f0a878'],
  Day: ['#5a9ee8', '#a8d4ff'],
  Dusk: ['#5a4a8a', '#f08a5a'],
  Night: ['#141c3a', '#2c3a6a'],
};

let lastKey = '';

/**
 * The sun/moon hint on the minimap's corner: a tiny round sky where the sun (or the moon) crosses an arc as the day
 * goes on. Hidden below ground, where there is no sky. Redraws only when what it shows changes. Its hover text names
 * the day part, the next one, and the moon.
 */
export function updateDayHud(el: HTMLCanvasElement, phase: number | null, moon?: string) {
  if (phase === null) {
    el.style.display = 'none';
    return;
  }
  el.style.display = '';
  const d = timeOfDay(phase);
  const N = el.width;
  const ax = Math.round(d.arc * 40);
  const key = `${d.part}|${d.sun}|${ax}|${N}`;
  const mins = Math.max(1, Math.round(d.msLeft / 60_000));
  // the moon's line too (ruins.ts moonLine: "Full moon in 3 nights"): riddles may ask for it
  el.title = `${d.part}: ${d.next.toLowerCase()} in ~${mins}m${moon ? `\n${moon}` : ''}`;
  if (key === lastKey) return;
  lastKey = key;
  const ctx = el.getContext('2d')!;
  ctx.clearRect(0, 0, N, N);
  ctx.save();
  ctx.beginPath();
  ctx.arc(N / 2, N / 2, N / 2 - 1, 0, Math.PI * 2);
  ctx.clip();
  const [top, bottom] = SKY[d.part];
  const g = ctx.createLinearGradient(0, 0, 0, N);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, N, N);
  if (!d.sun) {
    // a few stars
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (const [sx, sy] of [[0.25, 0.3], [0.7, 0.22], [0.55, 0.45], [0.18, 0.55], [0.82, 0.5]]) ctx.fillRect(Math.round(sx * N), Math.round(sy * N), 1, 1);
  }
  // the body rides an arc from the left horizon, over the top, to the right one
  const a = Math.PI * (1 - d.arc);
  const bx = N / 2 + Math.cos(a) * N * 0.32;
  const by = N * 0.72 - Math.sin(a) * N * 0.42;
  const r = N * 0.17;
  if (d.sun) {
    const halo = ctx.createRadialGradient(bx, by, 0, bx, by, r * 2.4);
    halo.addColorStop(0, 'rgba(255,236,150,0.8)');
    halo.addColorStop(1, 'rgba(255,236,150,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, N, N);
    ctx.fillStyle = d.part === 'Day' ? '#fff2a8' : '#ffc47a';
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // a crescent: the disc minus an offset bite
    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.beginPath();
    ctx.rect(0, 0, N, N);
    ctx.arc(bx + r * 0.6, by - r * 0.35, r * 0.85, 0, Math.PI * 2);
    ctx.fillStyle = '#e8ecff';
    ctx.fill('evenodd');
    ctx.restore();
  }
  // a dark hill line along the bottom: the horizon
  ctx.fillStyle = 'rgba(20,28,20,0.85)';
  ctx.fillRect(0, Math.round(N * 0.78), N, N);
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.8)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(N / 2, N / 2, N / 2 - 0.5, 0, Math.PI * 2);
  ctx.stroke();
}
