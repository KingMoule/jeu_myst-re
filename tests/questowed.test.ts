// Q11b: uniques owed (src/game/questrewards.ts `owedUniques`) and the chest that pays them. docs/design/quests3b-build.md §3 and §5.
import { describe, expect, it } from 'vitest';
import { UNIQUE } from '../src/data/uniques';
import { Game } from '../src/game/game';
import { makeUnique } from '../src/game/sets';
import { RNG } from '../src/core/rng';
import { OWED_ODDS, PITY_CAP, PITY_STEP, chaseOdds, owedUniques } from '../src/game/questrewards';
import { ROUND_CHEST, roundDef } from '../src/game/longround';
import type { RoundRow } from '../src/data/questround';
import { hero } from './questkit';

/** A character who has claimed these quests. */
function claimed(...d: string[]): Game {
  const g = hero(60);
  g.p.quests = { v: 1, a: {}, d, j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
  return g;
}
const item = (id: string) => makeUnique(new RNG(3), UNIQUE[id], 50);
const owed = (g: Game) => owedUniques(g).map((u) => u.id);
/** A round with no words (the chest is the same whatever the week). */
const bare: RoundRow = { id: 'x', label: 'x', clue: '', gloss: [], steps: [], journal: '' };
export const ROUND = roundDef({ ...bare, skill: 'smithing' }, bare, 1500);

describe('what is owed', () => {
  it('the uniques of the claimed quests that the player does not have: worn, in the bags, in the vault, in the mailbox', () => {
    const g = claimed('q_bread_bristles', 'q_threefold', 'q_kiln_letters');
    expect(owed(g)).toEqual(['u_mournspike', 'u_whisperwillow', 'u_cobaltbough', 'u_tallow_crown']);
    g.p.equip.weapon = item('u_mournspike');
    g.p.inv[0] = { kind: 'item', item: item('u_whisperwillow') };
    g.p.stash[0] = { kind: 'item', item: item('u_cobaltbough') };
    g.s.market.mailbox.items.push(item('u_tallow_crown'));
    expect(owed(g)).toEqual([]);
    // sold or salvaged later: owed again
    g.p.inv[0] = null;
    expect(owed(g)).toEqual(['u_whisperwillow']);
  });

  it.todo('nothing before a quest with a chase item is claimed: a book with no quest, with q_red_hour (small chest) and with q_ring_company (no chase) give claimedUniques size 0 and owedUniques []; a running or ready quest owes nothing yet');
  it.todo('over every quest of QUESTS claimed at once, exactly the 11 of docs/design/quests3b-text.md §4b, each once, each with a name and a lore line');
  it.todo('a damaged book (`d` with "constructor", an unknown id, a notice id) owes nothing for them and does not throw; `g.p.quests` undefined gives []');
  it.todo('two players of one Game (g.addActor, as tests/s32-rift.test.ts `second`): each is owed by their own claims and their own bags; nothing about it is in the save (reload(g) gives the same list; JSON.stringify(g.s) is the same before and after the call)');
});

describe('a chest that pays what is owed', () => {
  it('odds: its own, plus the shared pity, capped; none with nothing owed', () => {
    expect(chaseOdds(ROUND_CHEST, 0, 3)).toBe(OWED_ODDS);
    expect(chaseOdds(ROUND_CHEST, 2, 1)).toBeCloseTo(OWED_ODDS + 2 * PITY_STEP);
    expect(chaseOdds(ROUND_CHEST, 99, 1)).toBe(PITY_CAP);
    expect(chaseOdds(ROUND_CHEST, 99, 0)).toBe(0);
  });

  it.todo('openChest(g, ROUND) with q_palisade claimed and pity 5, over cycles (claims) until it hits: the item is u_bramblecoat, pity goes back to 0, and the loot line ends ". The realm pays what it owed you."; a miss is one plain piece, pity +1, and its line has neither ending');
  it.todo('with nothing owed: over 200 cycles never a unique with a `quest` or of the 11, always one item, and the pity never moves (start it at 3)');
  it.todo('with several owed, each is paid at some cycle over many (its own rng picks), and never one the player has');
  it.todo('the item level (`chestIlvl(g, ROUND)`) follows the player: Combat 60 with deepest 0 gives FOLLOW_FLOOR; deepest 200 gives 60; Combat 46 with deepest 200 gives FOLLOW_FLOOR; the band\'s 99 is never used');
  it.todo('the chase chests of chapters 1 to 3 keep theirs: rollChest and openChest of q_drowned_asks and q_smoke_first with pity 0 and 3 give the same item name, item level and pity as before (chaseOdds(spec, pity) with no third argument, the ending ". The realm stirs, and settles.")');
});
