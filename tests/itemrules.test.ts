// The rules every item keeps, old and new (docs/design/items2.md, "How items are managed"). What fails here names the item
// and what it lacks; `npx vite-node scripts/items.ts --good <id>` shows its links.
import { describe, expect, it } from 'vitest';
import { GEARED, NODE_AIMS } from '../src/data/aims';
import { MATERIALS, MAT, NODE_DEF } from '../src/data/items';
import { MONSTERS, ZONES, monsterStats, type MonsterDef } from '../src/data/monsters';
import { BEAST_TUNING } from '../src/data/beastlore';
import { ELITE_BASE, ELITE_LOOT } from '../src/data/elites';
import { ITEM, beastRows } from '../src/data/itembook';
import { STRONG } from '../src/game/bookdrops';
import { SHELVES } from '../src/data/book/shelves';
import { RECIPES } from '../src/data/recipes';
import { MARKET_GROUPS } from '../src/ui/marketgroups';
import { lookOf } from '../src/render/icons/looks';
import { readLook } from '../src/render/icons/kit';
import { breeders, build, coinCost, counterPrice, realUses } from '../scripts/lib/itemgraph';
import { shelfFaults } from '../scripts/lib/bookrules';

const { links, unread } = build();
const ids = MATERIALS.map((m) => m.id);
const without = (list: readonly string[], known: readonly string[]) => list.filter((id) => !known.includes(id));

/** Old goods that break a rule and are let be. Nothing new joins: mend the item instead. */
const KNOWN = {
  /** Only the notice board and the counter take it. */
  boardOnly: ['gift_pasty'],
  /** Rows worth less than they take. */
  losing: ['brew_rootmend', 'forge_relic_gloam'],
};

describe('every item', () => {
  it('is reached by the audit: no table names goods that nothing reads', () => {
    expect(unread).toEqual([]);
  });
  it('has one id, a tier, a worth, an emoji and a picture the kit can draw if it names one', () => {
    expect(new Set(ids).size).toBe(ids.length);
    expect(MATERIALS.filter((m) => !(Number.isInteger(m.tier) && m.tier >= 0 && m.tier <= 6 && m.baseValue > 0 && m.icon && m.name && m.desc)).map((m) => m.id)).toEqual([]);
    expect(MATERIALS.filter((m) => lookOf(m) && !readLook(lookOf(m)!)).map((m) => m.id)).toEqual([]);
  });
  it('comes from somewhere', () => {
    expect(ids.filter((id) => !links[id].sources.length)).toEqual([]);
  });
  it('is for something beside the counter and the plain board', () => {
    expect(without(ids.filter((id) => !realUses(links[id]).length), KNOWN.boardOnly)).toEqual([]);
  });
  it('stands on the Trading Post\'s list once', () => {
    const listed = MARKET_GROUPS.flatMap(([, g]) => g);
    expect(ids.filter((id) => listed.filter((x) => x === id).length !== 1)).toEqual([]);
  });
  it('names only goods there are in its rows', () => {
    expect(RECIPES.flatMap((r) => [...r.inputs.map((i) => i.id), ...(r.outMat ? [r.outMat.id] : [])]).filter((id) => !MAT[id])).toEqual([]);
  });
});

describe('gold', () => {
  it('for the same work is about the same: an aim is worth half to twice its node\'s plain good a second', () => {
    const rate = (id: string, time: number) => MAT[id].baseValue / time;
    const off = NODE_AIMS.map((a) => [a.id, rate(a.id, a.time) / rate(NODE_DEF[a.node].yields, NODE_DEF[a.node].time)] as const).filter(([id, x]) => !(x >= 0.5 && x <= (GEARED.has(id) ? 3 : 2))); // (one that wears gear out pays for it)
    expect(off).toEqual([]);
  });
  it('comes of no loop: nothing had for coin alone sells over the counter for more', () => {
    const cost = coinCost();
    expect(ids.filter((id) => cost[id] < counterPrice(id))).toEqual([]);
  });
  it('comes of no row that breeds its own goods', () => {
    expect(breeders()).toEqual([]);
  });
  it('is not hidden in the camps: an elite met only there brings at most twice what the land\'s other elites do', () => {
    // (coin, goods and the part; its gear, alike for all, is left out, which is the stricter way. The camp's elite is
    // taken on the kill that does leave its part, the others on their average)
    const brings = (d: MonsterDef, sure: boolean) => {
      const coin = monsterStats(ZONES[d.zone].minLevel + d.levelOffset, d).gold * ELITE_BASE.goldMul;
      // (elites.ts, onEliteDeath: beside the plain kill's rolls, the first good for certain and the others at better odds)
      const goods = d.drops.filter((x) => !x.late).reduce((s, x, i) => {
        const some = (MAT[x.id].baseValue * (x.min + x.max)) / 2;
        return s + x.chance * some + (i === 0 ? MAT[x.id].baseValue * x.max * ELITE_LOOT.matMul : Math.min(1, x.chance * BEAST_TUNING.eliteRow) * some);
      }, 0);
      const part = beastRows(d.id).reduce((s, x) => s + MAT[x.id].baseValue * (sure ? 1 : Math.min(1, x.chance * STRONG.odds)), 0);
      return coin + goods + part;
    };
    const over = MONSTERS.filter((d) => d.campOnly && !d.regional).flatMap((d) => {
      const plain = MONSTERS.filter((x) => x.zone === d.zone && !x.campOnly && !x.regional).map((x) => brings(x, false));
      const times = brings(d, true) / (plain.reduce((s, x) => s + x, 0) / plain.length);
      return times > 2 ? [`${d.id} x${times.toFixed(2)}`] : [];
    });
    expect(over).toEqual([]);
  });
  it('is not lost at the bench: a row makes what it takes, at the least', () => {
    const worth = (r: (typeof RECIPES)[number]) => r.inputs.reduce((s, i) => s + i.qty * MAT[i.id].baseValue, 0);
    const losing = RECIPES.filter((r) => r.outMat && r.outMat.qty * MAT[r.outMat.id].baseValue < worth(r)).map((r) => r.id);
    expect(without(losing, KNOWN.losing)).toEqual([]);
  });
});

describe('the item book', () => {
  it('keeps to the rules on every shelf (scripts/lib/bookrules.ts says which)', () => {
    expect(SHELVES.flatMap(shelfFaults)).toEqual([]);
  });
  it('gives a part or a find two uses at least', () => {
    const raw = ids.filter((id) => ITEM[id]?.from?.some((f) => 'beast' in f || 'find' in f));
    expect(raw.filter((id) => realUses(links[id]).length < 2)).toEqual([]);
  });
  it('gives no thing two names, nor two things one', () => {
    const names = [...MATERIALS.map((m) => m.name)];
    expect(names.filter((n, i) => names.indexOf(n) !== i && MATERIALS.some((m) => ITEM[m.id] && m.name === n))).toEqual([]);
  });
});
