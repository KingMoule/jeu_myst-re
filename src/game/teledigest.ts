/**
 * Reading play data (telemetry.ts) for balancing: a decoded report (from a player's issue, `scripts/report.ts`, or a
 * simulated realm, `scripts/balance.ts`) as a plain-text digest. Pure: no DOM, no Node; developer-only.
 */
import { MAT } from '../data/items';
import { SKILLS } from '../data/skills';

type Tally = Record<string, number>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Report = any;

const h = (sec: number) => (sec / 3600).toFixed(sec < 36000 ? 2 : 1) + ' h';
const n0 = (x: number) => Math.round(x).toLocaleString('en-US');
const pctOf = (x: number, tot: number) => (tot > 0 ? ((100 * x) / tot).toFixed(1) + '%' : '-');
const top = (t: Tally | undefined, k = 15) => Object.entries(t ?? {}).sort((a, b) => b[1] - a[1]).slice(0, k);
const sum = (t: Tally | undefined) => Object.values(t ?? {}).reduce((a, b) => a + b, 0);

function table(head: string[], rows: (string | number)[][]): string {
  const cells = [head, ...rows.map((r) => r.map(String))];
  const w = head.map((_, i) => Math.max(...cells.map((r) => (r[i] ?? '').length)));
  return cells.map((r) => r.map((c, i) => (i ? c.padStart(w[i]) : c.padEnd(w[i]))).join('  ')).join('\n');
}

/** Rows of a `columns()` block back as objects. */
function rowsOf(c: { k: string[]; rows: unknown[][] } | unknown[] | undefined): Record<string, unknown>[] {
  if (!c) return [];
  if (Array.isArray(c)) return c as Record<string, unknown>[];
  return c.rows.map((r) => Object.fromEntries(c.k.map((k, i) => [k, r[i]])));
}

/** Seconds spent where a skill earns its xp: gathering at its nodes, fighting for combat, crafting for the rest. */
function skillTime(time: Tally, skill: string): number {
  if (skill === 'combat') return (time.fight ?? 0) + (time.delve ?? 0);
  if (time['gather:' + skill]) return time['gather:' + skill];
  if (skill === 'trapping') return time.snare ?? 0;
  return time.craft ?? 0;
}

export function digest(r: Report): string {
  const out: string[] = [];
  const T = r.tele ?? {};
  const P = T.p ?? {};
  const B = T.b ?? {};
  const pl = r.player ?? {};
  const played = pl.count?.playSeconds ?? 0;
  out.push(`# Report v${r.v} · ${new Date(r.at).toISOString().slice(0, 16)} · ${r.kind ?? ''} · ${r.view ?? ''} ${r.screen ?? ''}`);
  out.push(`Player ${pl.name}: played ${h(played)}, ${T.sessions ?? '?'} sessions, away ${h(T.away ?? 0)} (recording since ${T.since ? new Date(T.since).toISOString().slice(0, 10) : '?'}); zone ${pl.zone}; gold ${n0(pl.gold ?? 0)}`);
  out.push('Levels: ' + Object.entries(pl.lv ?? {}).map(([k, v]) => `${k} ${v}`).join(', '));
  if (pl.stats) out.push(`Stats: hp ${n0(pl.stats.maxHp)} dmg ${pl.stats.dmg?.toFixed?.(1)} armor ${n0(pl.stats.armor)} atk/s ${(1 / pl.stats.atkInterval).toFixed(2)} crit ${pl.stats.crit}% x${pl.stats.critDmg} weapon ${pl.stats.weapon} mf ${pl.stats.magicFind} gf ${pl.stats.goldFind} xp ${pl.stats.xpGain} ev ${pl.stats.evasion ?? 0}`);
  if (pl.gear?.length) out.push('Gear:\n' + table(['slot', 'base', 'rar', 'ilvl', 'unique/set', 'affixes', 'dur'], pl.gear));

  const time: Tally = P.time ?? {};
  const tt = sum(time);
  out.push(`\n## Player time (${h(tt)} recorded)\n` + table(['activity', 'time', 'share'], top(time, 20).map(([k, v]) => [k, h(v), pctOf(v, tt)])));
  out.push('\nBy zone: ' + top(P.zone, 10).map(([k, v]) => `${k} ${pctOf(v, tt)}`).join(', '));

  out.push(
    '\n## XP by skill (per hour of the matching activity)\n' +
      table(
        ['skill', 'xp', 'time', 'xp/h'],
        SKILLS.filter((s) => P.xp?.[s.id]).map((s) => {
          const st = skillTime(time, s.id);
          return [s.id, n0(P.xp[s.id]), h(st), st > 60 ? n0((P.xp[s.id] * 3600) / st) : '-'];
        }),
      ),
  );
  const gIn = sum(P.gold);
  out.push(`\n## Gold received (${n0(gIn)}, ${tt > 60 ? n0((gIn * 3600) / tt) : '-'} per hour played)\n` + table(['reason', 'gold', 'share'], top(P.gold, 15).map(([k, v]) => [k, n0(v), pctOf(v, gIn)])));

  const kills = top(P.kills, 25);
  out.push(
    `\n## Kills (${n0(sum(P.kills))}; * elite, ! boss)\n` +
      table(
        ['monster', 'kills', 'lvl diff', 'sec to kill', 'dmg dealt'],
        kills.map(([k, v]) => [k, v, ((P.killLv?.[k] ?? 0) / v).toFixed(1), ((P.killSec?.[k] ?? 0) / v).toFixed(1), n0(P.dmgOut?.[k.replace(/[*!]/g, '')] ?? 0)]),
      ),
  );
  const dBy = sum(P.dmgBy);
  out.push(
    `\n## Damage by source (crit rate ${pctOf(P.crits ?? 0, P.hits ?? 0)} of ${n0(P.hits ?? 0)} hits)\n` +
      table(['source', 'dmg', 'share', 'uses', 'dmg/use'], top(P.dmgBy, 15).map(([k, v]) => [k, n0(v), pctOf(v, dBy), P.uses?.[k] ?? '', P.uses?.[k] ? n0(v / P.uses[k]) : ''])),
  );
  out.push('\nUses: ' + top(P.uses, 20).map(([k, v]) => `${k} ${v}`).join(', '));
  out.push(`\n## Deaths (${sum(P.deaths)}) and damage taken (${n0(sum(P.dmgIn))})\n` + table(['source', 'deaths', 'dmg taken'], [...new Set([...Object.keys(P.deaths ?? {}), ...top(P.dmgIn, 12).map(([k]) => k)])].map((k) => [k, P.deaths?.[k] ?? 0, n0(P.dmgIn?.[k] ?? 0)])));
  out.push('\nLoot by rarity (0 common…): ' + (P.loot ?? []).join(' / '));
  out.push('Crafts: ' + top(P.crafts, 15).map(([k, v]) => `${k} ${v}`).join(', '));
  out.push('Gathers: ' + top(P.gathers, 15).map(([k, v]) => `${k} ${v}`).join(', '));

  const snaps = rowsOf(P.snaps);
  if (snaps.length) {
    const step = Math.max(1, Math.ceil(snaps.length / 16));
    out.push(
      '\n## Progress (by time played)\n' +
        table(
          ['played', 'combat', 'total lv', 'gold', 'hp', 'dmg', 'armor', 'ilvl', 'rarity', 'kills', 'deaths'],
          snaps.filter((_, i) => i % step === 0 || i === snaps.length - 1).map((s) => {
            const lv = s.lv as number[];
            return [h(s.t as number), lv[0], lv.reduce((a, b) => a + b, 0), n0(s.gold as number), s.hp as number, s.dmg as number, s.armor as number, s.ilvl as number, s.rar as number, s.kills as number, s.deaths as number];
          }),
        ),
    );
  }

  const bt = sum(B.time);
  out.push(`\n## Adventurers: time by task (${h(bt)} adventurer-time sampled)\n` + table(['task', 'share'], top(B.time, 12).map(([k, v]) => [k, pctOf(v, bt)])));
  const bxp = sum(B.xp);
  out.push('\nAdventurer xp by skill: ' + top(B.xp, 14).map(([k, v]) => `${k} ${pctOf(v, bxp)}`).join(', '));
  out.push(`Adventurer kills (${n0(sum(B.kills))}): ` + top(B.kills, 15).map(([k, v]) => `${k} ${v}`).join(', '));
  out.push(`Adventurer deaths (${n0(sum(B.deaths))}): ` + top(B.deaths, 15).map(([k, v]) => `${k} ${v}`).join(', '));
  out.push(`Adventurer crafts (${n0(sum(B.crafts))}): ` + top(B.crafts, 15).map(([k, v]) => `${k} ${v}`).join(', '));
  const rs = rowsOf(B.snaps);
  if (rs.length) {
    const step = Math.max(1, Math.ceil(rs.length / 12));
    out.push(
      '\nRealm over time:\n' +
        table(
          ['world h', 'agents', 'online', 'combat med', 'combat p90', 'total lv med', 'gold med', 'gold p90', 'gold sum', 'ledger in', 'ledger out'],
          rs.filter((_, i) => i % step === 0 || i === rs.length - 1).map((s) => [(Number(s.t) / 3600).toFixed(1), s.agents, s.online, s.cMed, s.c90, s.tMed, n0(Number(s.gMed)), n0(Number(s.g90)), n0(Number(s.gSum)), n0(Number(s.inSum)), n0(Number(s.outSum))] as (string | number)[]),
        ),
    );
  }

  const R = r.realm ?? {};
  const lin = sum(R.ledgerIn);
  const lout = sum(R.ledgerOut);
  out.push(`\n## Economy ledger: in ${n0(lin)} / out ${n0(lout)} (taxes ${n0(R.taxes ?? 0)})`);
  out.push('Faucets: ' + top(R.ledgerIn, 12).map(([k, v]) => `${k} ${pctOf(v, lin)}`).join(', '));
  out.push('Sinks: ' + top(R.ledgerOut, 12).map(([k, v]) => `${k} ${pctOf(v, lout)}`).join(', '));
  const mk = (R.market ?? []) as [string, number, number, number][];
  if (mk.length) {
    out.push(
      '\nMost traded goods (price vs base; ! far from base):\n' +
        table(
          ['good', 'qty', 'avg', 'base', 'ratio'],
          mk.slice(0, 40).map(([id, q, p, b]) => {
            const k = b ? p / b : 0;
            return [`${MAT[id]?.name ?? id}`, n0(q), p, b, b ? k.toFixed(2) + (k > 2.5 || k < 0.4 ? ' !' : '') : '-'];
          }),
        ),
    );
  }
  if (T.errors?.length) out.push('\n## Errors\n' + T.errors.map((e: { t: number; v: string; m: string; at: string }) => `${new Date(e.t).toISOString().slice(0, 16)} v${e.v} ${e.m}\n    ${e.at}`).join('\n'));
  return out.join('\n');
}
