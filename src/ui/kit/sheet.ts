/**
 * Every piece of the interface kit in every state, on one sheet: `npm run shot -- --views kit`. Loaded by that script
 * only (the game never imports it, so it is in no build). A new piece or state of the kit gets its line here.
 */
import { MAT, type Item } from '../../data/items';
import { emptyCell, emptyHtml, filterHtml, gearCell, gearTipHead, goodCell, needsHtml, plainCell, rowHtml, runBar, sectHtml, tabsHtml, tagHtml, tipHtml, winHead, wayHtml } from './kit';

const gear = (base: string, rarity: number, more: Partial<Item> = {}): Item => ({ id: 0, base, name: 'Cruel Copper Sword of the Bear', ilvl: 8 + rarity * 9, tier: 2, rarity, affixes: [], dmg: 9, armor: 0, hp: 0, ...more }) as unknown as Item;
const press = { press: true };

export function sheetHtml(): string {
  const cells = [
    ...[0, 1, 2, 3, 4, 5].map((r) => gearCell(gear('sword', r), press)),
    gearCell(gear('ring', 4, { uniqueId: 'x' }), press),
    gearCell(gear('helm', 3, { setId: 'x' }), press),
    goodCell('ore_copper', 12, { ...press, tip: 'x' }),
    goodCell('log_oak', 1284, { ...press, tip: 'x' }),
    goodCell('food_trout', 3, { ...press, tip: 'x', state: 'sel' }),
    goodCell('hide', 40, { ...press, tip: 'x', state: 'off' }),
    goodCell('essence', 7, { ...press, tip: 'x', state: 'hint' }),
    plainCell('🎒', 'A pack', press),
    emptyCell(),
    emptyCell(),
  ].join('');
  const needs = needsHtml([{ id: 'bar_copper', need: 2, have: 12 }, { id: 'hide', need: 4, have: 1 }]);
  const acts = '<button>1</button> <button>5</button> <button class="primary">Deliver</button>';
  const rows =
    rowHtml({ pic: goodCell('bar_copper'), name: 'A good, ready', small: needs, fig: 54, acts }) +
    rowHtml({ pic: plainCell('🗡', 'x', { lvl: 2 }), name: `Out of reach ${tagHtml('✦ patron secret', 'gold')}`, small: needs, why: 'Smithing 18', state: 'locked' }) +
    rowHtml({ pic: goodCell('bar_copper'), name: 'The chosen one', small: needs, fig: 7, acts, state: 'k-on' }) +
    rowHtml({ pic: '📜', name: 'What a goal points at, an icon on its plate', small: '<div class="dim fs-xs">Small print in the dim colour.</div>', right: tagHtml('new'), acts: '<button disabled>At rest</button>', state: 'nd-reserved' });
  const tip = tipHtml({ ...gearTipHead(gear('sword', 3), 'Weapon · sword · iLvl 35'), parts: ['<div class="base">9 Damage · 0.9s</div><div class="aff">+4 Armor</div>', '<div class="good"><b>▲ Upgrade: +12 power</b></div>', '<div class="dim">Requires Combat 12</div>'], keys: '<div class="dim">Click: equip · Right-click: options</div>' });
  const good = tipHtml({ cell: goodCell('ore_iron'), name: MAT.ore_iron.name, color: MAT.ore_iron.color, sub: 'Tier 2 material', parts: [MAT.ore_iron.desc, '<div class="dim">From: Grey Wolf</div><div><span class="k-lead">Used for:</span> Iron Bar</div>'] });
  const col = 'style="position:relative;display:block;left:auto;right:auto;top:auto;bottom:auto;transform:none;width:auto;max-height:none;margin:9px"';
  return `<div class="panel frame open" ${col}>${winHead({ crest: '🔨', title: 'A window', sub: 'Smithing 12 · 40%', pct: 0.4 })}
      ${tabsHtml('tab', [{ id: 'a', name: 'Open tab' }, { id: 'b', name: 'Another', n: 12 }, { id: 'c', name: 'Resting', off: true }], 'a')}
      ${filterHtml('x', [{ id: '', name: 'All', n: 42 }, { id: 'a', name: 'Ready', n: 3 }, { id: 'b', name: 'Arms' }, { id: 'c', name: 'Armour' }], 'a', { attr: 'y', value: '', label: 'Find…' })}
      ${sectHtml('Rows', 3)}${rows}${sectHtml('Cells')}<div class="grid">${cells}</div>
      ${sectHtml('Bars')}<div class="bar"><i style="width:62%"></i><span>62 / 100</span></div><div style="height:6px"></div>${runBar(2, 4)}<div style="height:6px"></div>${wayHtml(39100, 46600, 45)}</div>
    <div class="panel frame open" ${col}>${winHead({ title: 'Another, plainer' })}
      <div class="row" style="flex-wrap:wrap"><button>Plain</button><button class="primary">Main</button><button class="danger">Destroy</button><button class="on">On</button><button class="small">Small</button><button disabled>At rest</button><button class="primary" disabled>Main at rest</button></div>
      <div class="row" style="margin-top:8px"><input value="Words" style="width:110px"><select><option>A choice</option></select><label><input type="checkbox" checked> Tick</label></div>
      <div class="card" style="margin-top:8px"><b>A card</b><div class="dim fs-xs">A group in a box.</div></div>
      ${emptyHtml('📬', 'Nothing here yet.', '<button>Show all</button>')}</div>
    <div class="ks-tips"><div id="tip" class="frame" ${col.replace('width:auto', 'width:270px')}>${tip}</div><div id="tip" class="frame" ${col.replace('width:auto', 'width:270px')}>${good}</div></div>`;
}

export function showSheet(): void {
  const el = document.createElement('div');
  el.id = 'kitsheet';
  el.style.cssText = 'position:absolute;inset:0;z-index:99;overflow:auto;padding:12px;background:#3c4a2c;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,390px),1fr));align-items:start;gap:10px;pointer-events:auto';
  el.innerHTML = sheetHtml();
  document.getElementById('ui')!.appendChild(el);
}
