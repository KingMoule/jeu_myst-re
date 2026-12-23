import type { DropRow } from '../src/data/monsters';

/** The beasts' rows before the revision of monster-lore.md §3 (id:chance:min:max), the named beasts' apart (theirs did not change): frozen. */
export const ROWS_BEFORE: Record<string, DropRow[]> = Object.fromEntries(`
  moss_slime essence:0.04:1:1
  boar hide:0.5:1:2
  wolf hide:0.6:1:2
  bandit hide:0.2:1:1
  thicket_whelp hide:0.4:1:1
  bramblekite kite_pinion:0.55:1:2
  mossweaver weaver_silk:0.5:1:2
  snagroot log_pine:0.6:1:2 log_oak:0.15:1:1
  toad hide:0.4:1:2
  lurker essence:0.35:1:2
  husk essence:0.45:1:2
  mud_gulper hide:0.35:1:2 essence:0.15:1:1
  fen_leaper essence:0.35:1:2
  siltcoil coil_skin:0.5:1:1 essence:0.3:1:2
  fen_tender essence:0.4:1:2
  imp cinder:0.3:1:1
  golem cinder:0.5:1:2
  raider cinder:0.25:1:1
  ember_skulk cinder:0.3:1:1
  kindlehound cinder:0.3:1:1
  slagheaver cinder:0.3:1:1
  sootshell soot_scute:0.4:1:1 cinder:0.35:1:2
  cinder_mole cinder:0.35:1:1 hide:0.3:1:1
  wraith frost_shard:0.3:1:1
  troll frost_shard:0.5:1:2
  stalker frost_shard:0.3:1:1 hide:0.5:1:3
  drift_lurker frost_shard:0.3:1:1 hide:0.4:1:2
  snowheaver frost_shard:0.3:1:1 hide:0.4:1:2
  hoarwisp frost_shard:0.35:1:2
  rime_bulwark frost_shard:0.45:1:2
  stonebrow_ram hide:0.6:1:2
  shingle_urchin fish_minnow:0.5:1:2 essence:0.06:1:1
  hollin_stag hide:0.7:1:2 essence:0.08:1:1
  reedback_snapper fish_minnow:0.4:1:2 hide:0.45:1:1
  lampmoth essence:0.4:1:2 weaver_silk:0.45:1:2
  ashrunner cinder:0.45:1:2 hide:0.45:1:2
`.trim().split('\n').map((l) => {
  const [kind, ...rows] = l.trim().split(' ');
  return [kind, rows.map((r) => { const [id, c, a, b] = r.split(':'); return { id, chance: +c, min: +a, max: +b }; })];
}));
