/**
 * Frame-cost probe: a small overlay with FPS and where each frame's time goes (simulation steps, world render, UI),
 * plus 3D draw calls and entity counts. Off by default; `?perf` in the URL or F8 toggles it. Numbers are smoothed.
 * `window.__perf` always holds the same figures, for tests and headless screenshots.
 */
import type { Game } from '../game/game';
import type { Renderer } from '../render/renderer';

export interface PerfStats {
  fps: number;
  frame: number;
  update: number;
  steps: number;
  render: number;
  ui: number;
  worst: number;
}

export function newPerf(): PerfStats {
  return { fps: 60, frame: 16.7, update: 0, steps: 0, render: 0, ui: 0, worst: 0 };
}

const ease = (a: number, b: number, k = 0.08) => a + (b - a) * k;

/** Fold one frame into the smoothed stats (all times in ms). */
export function recordFrame(p: PerfStats, frameMs: number, updateMs: number, steps: number, renderMs: number, uiMs: number) {
  p.frame = ease(p.frame, frameMs);
  p.fps = 1000 / Math.max(1, p.frame);
  p.update = ease(p.update, updateMs);
  p.steps = ease(p.steps, steps);
  p.render = ease(p.render, renderMs);
  p.ui = ease(p.ui, uiMs);
  // the worst recent frame, decaying slowly so spikes stay visible for a moment
  p.worst = Math.max(frameMs, p.worst * 0.985);
}

export function mountPerf(g: Game, renderer: Renderer, perf: PerfStats) {
  const el = document.createElement('div');
  el.id = 'perf';
  el.style.cssText =
    'position:fixed;left:8px;top:84px;z-index:60;padding:6px 8px;background:color-mix(in srgb, var(--well) 78%, transparent);' +
    'border:1px solid color-mix(in srgb, var(--gold) 35%, transparent);color:var(--text);font:var(--fs-xs)/1.35 var(--font-code);' +
    'pointer-events:none;white-space:pre;display:none';
  document.body.appendChild(el);
  let on = /[?&]perf\b/.test(location.search);
  const show = () => (el.style.display = on ? 'block' : 'none');
  show();
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F8') {
      on = !on;
      show();
      e.preventDefault();
    }
  });
  let last = 0;
  const tick = (now: number) => {
    requestAnimationFrame(tick);
    if (!on || now - last < 250) return;
    last = now;
    const t = renderer.three?.stats();
    const online = g.sim.onlineCount();
    const col = (ms: number, budget: number) => (ms > budget ? 'var(--red)' : ms > budget * 0.6 ? 'var(--gilt)' : 'var(--good)');
    const row = (k: string, ms: number, budget: number, extra = '') =>
      `<span style="color:${col(ms, budget)}">${k.padEnd(7)}${ms.toFixed(2).padStart(6)} ms</span>${extra}`;
    el.innerHTML = [
      `<b style="color:var(--gold)">${perf.fps.toFixed(0)} fps</b>  worst ${perf.worst.toFixed(0)} ms`,
      row('update', perf.update, 4, `  ×${perf.steps.toFixed(1)}`),
      row('render', perf.render, 8),
      row('ui', perf.ui, 3),
      t ? `draws ${t.calls}  tris ${(t.triangles / 1000).toFixed(0)}k  q${t.quality}` : '2D view',
      `adv ${online}/${g.s.agents.length}  mobs ${g.monsters.length}`,
    ].join('\n');
  };
  requestAnimationFrame(tick);
}
