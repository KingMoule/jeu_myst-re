import type { Game } from '../game/game';
import { telegraphs } from '../game/worldboss';

function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/**
 * Ground telegraphs of the world boss's area attacks: a filling circle that warns where the blow lands,
 * then a short impact flash. Drawn under the entities.
 */
export function drawWorldBossGround(g: Game, ctx: CanvasRenderingContext2D, toScreen: (x: number, y: number) => [number, number], s: number) {
  if (g.delve) return;
  const now = g.now;
  for (const t of telegraphs(g)) {
    const [sx, sy] = toScreen(t.x, t.y);
    const rx = t.r * s;
    const ry = t.r * s * 0.55;
    ctx.save();
    if (t.hit) {
      const k = Math.min(1, (now - t.at) / 0.5);
      ctx.fillStyle = rgba(t.color, 0.45 * (1 - k));
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx * (1 + k * 0.15), ry * (1 + k * 0.15), 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const k = Math.max(0, Math.min(1, (now - t.start) / (t.at - t.start)));
      const pulse = 0.5 + 0.5 * Math.sin(now * 14);
      ctx.fillStyle = rgba(t.color, 0.12 + 0.08 * pulse);
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(t.color, 0.3);
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx * k, ry * k, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(t.color, 0.85);
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}
