// Who would come out with the player (docs/design/realm-parties.md §2.8): a row under the tally or a named beast, on the
// wardens' card and on the board's slate. Pure, as the other answers, from what the server said (`bandOf`; null: no row).
// Ticket B1.8, which also calls it from road.ts `wardens` and ui/slates.ts.
import { WHY_WORDS } from '../../data/bandlines';
import type { Game } from '../game';
import { BAND, bandOf, type Key } from '../realm/bandkit';
import { ROWS_MAX, type CardRow } from '../townkit';

/**
 * The company row for `key`, or null: nobody is offered for it, two are with the player, or the outing is done. The first of
 * its offers. id `company:<key>`, icon '👣', text `Mara: heading there anyway` (data/bandlines.ts `WHY_WORDS`), sub `level 19 ·
 * hunter`, act { 'Ask Mara', 'bandAsk', [key, n] }.
 */
export function companyRow(g: Game, key: Key): CardRow | null {
  const band = bandOf(g);
  const run = band?.run;
  if (run && (run.done || run.mates.length >= BAND.each)) return null;
  const who = band?.offers.find((o) => o.key === key);
  if (!who) return null;
  return {
    id: `company:${key}`, icon: '👣', text: `${who.name}: ${WHY_WORDS[who.why]}`, sub: `level ${who.lv} · ${who.pers}`,
    act: { label: `Ask ${who.name}`, op: 'bandAsk', args: [key, who.n] },
  };
}

/**
 * The wardens' three rows (§2.8's table, its first case that applies): the tally's row and the beasts' in the card's own order,
 * with one company row right under the one it is for. The tally and the first beast never give way; the lowest beast does.
 */
export function withCompany(g: Game, tally: CardRow | null, beasts: readonly CardRow[]): CardRow[] {
  const rows = [...(tally ? [tally] : []), ...beasts];
  // (the tally's id and a beast row's are their keys)
  for (const over of [tally, beasts[0]]) {
    const row = over && companyRow(g, over.id as Key);
    if (!row) continue;
    rows.splice(rows.indexOf(over) + 1, 0, row);
    break;
  }
  return rows.slice(0, ROWS_MAX);
}
