import { MAT } from '../data/items';
import { SNARE_CAP, SNARE_MAX, SNARE_UNLOCKS, TRAP_TIERS } from '../data/trapping';
import type { Game } from '../game/game';
import { snareSlots, snareViews } from '../game/trapping';

const mins = (sec: number) => (sec >= 60 ? `${Math.ceil(sec / 60)}m` : `${Math.ceil(sec)}s`);

/** Extra lines for the Trapping skill tooltip: your snares and what each warren tier gives. */
export function snareTipHtml(g: Game, nowMs = Date.now()): string {
  const slots = snareSlots(g.p.xp.trapping ?? 0);
  const views = snareViews(g, nowMs);
  const next = SNARE_UNLOCKS.slice(slots).find(() => true);
  const head = `<hr><div>Snares set: <b>${views.length}</b> / ${slots}${slots < SNARE_MAX && next ? ` <span class="dim">(another at level ${next})</span>` : ''}</div>`;
  const rows = views
    .map((v) => `<div>• ${v.tier.name}${v.s.k ? ` <span class="dim">(${MAT[v.s.k].name}, ${v.s.u} left)</span>` : ''}: <b>${v.catches}</b>/${v.cap} ${MAT[v.tier.good].name}${v.s.b ? ` <span class="dim">· baited ×${v.s.bn}</span>` : ''}${v.full ? ' <span style="color:var(--gilt)">full</span>' : ` <span class="dim">· next ${mins(v.next)}</span>`}</div>`)
    .join('');
  const lvl = g.level('trapping');
  const tiers = TRAP_TIERS.map((t) => `<div class="${lvl >= t.level ? '' : 'dim'}">Lv ${t.level} ${t.name} → ${MAT[t.good].name} (every ${mins(t.every)})</div>`).join('');
  return `${head}${rows || '<div class="dim">No snares set. Click a warren mound in the wilds.</div>'}<hr>${tiers}<div class="dim">Snares keep filling while you are away (up to ${SNARE_CAP} catches). Click an empty snare to lift it.</div><div class="dim">Setting a snare uses the best snare kit in your bags (Workbench) and baits it with the best bait you carry (Hearth). Baited snares turn up rare critters far more often.</div>`;
}
