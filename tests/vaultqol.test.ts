import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { STASH_NAME_MAX, sanitizeTabName } from '../src/game/state';
import { countMat } from '../src/game/inventory';
import { RECIPES } from '../src/data/recipes';

const rcp = RECIPES.find((r) => r.level <= 1 && r.inputs.length === 1 && r.inputs[0].qty >= 2 && r.outMat)!;

function atStation() {
  const g = new Game(newGame('T'));
  const st = g.world.station(rcp.station)!;
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 0.5;
  g.stats.craftSave = 0;
  g.p.inv = g.p.inv.map(() => null);
  return g;
}

describe('vault QoL', () => {
  it('crafting counts include the vault while in town', () => {
    const g = atStation();
    const inp = rcp.inputs[0];
    g.p.inv[0] = { kind: 'mat', id: inp.id, qty: 1 };
    g.p.stash[0] = { kind: 'mat', id: inp.id, qty: inp.qty * 3 };
    expect(g.vaultInReach()).toBe(true);
    expect(g.craftHave(inp.id)).toBe(1 + inp.qty * 3);
    expect(g.maxCraftable(rcp)).toBe(Math.floor((1 + inp.qty * 3) / inp.qty));
    expect(g.hasInputs(rcp)).toBe(true);
    // out of town: only the bags count
    g.p.x = 1;
    g.p.y = 1;
    expect(g.vaultInReach()).toBe(false);
    expect(g.craftHave(inp.id)).toBe(1);
    expect(g.hasInputs(rcp)).toBe(false);
  });

  it('a craft consumes the bags first, then the vault', () => {
    const g = atStation();
    const inp = rcp.inputs[0];
    g.p.inv[0] = { kind: 'mat', id: inp.id, qty: 1 };
    g.p.stash[0] = { kind: 'mat', id: inp.id, qty: 10 };
    (g as any).finishCraft(rcp);
    expect(countMat(g.p.inv, inp.id)).toBe(0);
    expect(countMat(g.p.stash, inp.id)).toBe(10 - (inp.qty - 1));
    expect(countMat(g.p.inv, rcp.outMat!.id)).toBe(rcp.outMat!.qty);
  });

  it('refuses when bags + vault are short, and takes nothing', () => {
    const g = atStation();
    const inp = rcp.inputs[0];
    g.p.inv[0] = { kind: 'mat', id: inp.id, qty: 1 };
    g.p.stash[0] = { kind: 'mat', id: inp.id, qty: inp.qty - 2 };
    expect(g.hasInputs(rcp)).toBe(false);
    expect(g.takeCraftMat(inp.id, inp.qty)).toBe(false);
    expect(countMat(g.p.inv, inp.id)).toBe(1);
    g.craftStart(rcp.id, 1);
    expect(g.action?.type).not.toBe('craft');
  });

  it('chamber names are sanitized and survive save/load', () => {
    const g = new Game(newGame('T'));
    expect(g.renameStashTab(0, '  <b>Ores &  "Bars"</b> and much more text ')).toBe(true);
    const n = g.p.stashNames![0];
    expect(n.length).toBeLessThanOrEqual(STASH_NAME_MAX);
    expect(n).not.toMatch(/[<>&"]/);
    expect(n.startsWith('bOres')).toBe(true);
    expect(g.renameStashTab(3, 'nope')).toBe(false); // locked chamber
    const back = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(back.player.stashNames![0]).toBe(n);
    // clearing the only name removes the optional field
    g.renameStashTab(0, '   ');
    expect(g.p.stashNames).toBeUndefined();
  });

  it('migrate cleans hostile or malformed names', () => {
    const s: any = JSON.parse(JSON.stringify(newGame('T')));
    s.player.stashNames = ['<script>x</script>', 42, 'extra'];
    const m = migrate(s);
    expect(m.player.stashNames).toEqual(['scriptx/script']);
    const s2: any = JSON.parse(JSON.stringify(newGame('T')));
    s2.player.stashNames = 'bad';
    expect(migrate(s2).player.stashNames).toBeUndefined();
    expect(sanitizeTabName('a\u0000b\nc')).toBe('abc');
    expect(sanitizeTabName(7)).toBe('');
  });
});
