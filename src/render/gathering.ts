import type { Game } from '../game/game';
import { GATHER_KINDS, currentGathering } from '../game/gatherings';

/** A warm ring on the ground (and the host's sign) where a patron gathering is held. Drawn under the entities. */
export function drawGatheringGround(g: Game, ctx: CanvasRenderingContext2D, toScreen: (x: number, y: number) => [number, number], s: number) {
  if (g.delve) return;
  const G = currentGathering(g.s);
  if (!G) return;
  const k = GATHER_KINDS[G.patron];
  if (!k) return;
  const open = g.now >= G.at;
  const [sx, sy] = toScreen(G.x + 0.5, G.y + 0.5);
  const pulse = 0.5 + 0.5 * Math.sin(g.now * 2.2);
  ctx.save();
  ctx.globalAlpha = open ? 0.22 + 0.1 * pulse : 0.12;
  ctx.fillStyle = k.color;
  ctx.beginPath();
  ctx.ellipse(sx, sy, 2.6 * s, 1.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.8;
  ctx.strokeStyle = k.color;
  ctx.lineWidth = 2;
  ctx.setLineDash(open ? [] : [5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.font = `${Math.round(s * 0.8)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(k.icon, sx, sy - s * 1.6);
  ctx.restore();
}
