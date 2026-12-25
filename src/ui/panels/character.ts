// The character sheet (docs/design/look2-ui.md, ticket A5): first what is shown (`statCards`: plain data, tested), then its
// html from the kit's pieces, then what its buttons do. Its css (character.css) is layout only.
import './character.css';
import { act } from '../../game/ops';
import { escapeHtml, fmtDuration, fmtGold, fmtNum } from '../../core/util';
import { BASE, EVASION_CAP, SLOT_NAMES, type Item, type Slot } from '../../data/items';
import { SKILL_BY_ID } from '../../data/skills';
import { ATTUNE_TIER_LEVELS, ATTUNE_TREES, GATHER_TIER_LEVELS, GATHER_TREES, attunePicks, attunePoints, attuneResetCost, gatherGroupLevel, gatherPicks, gatherPoints, gatherResetCost, type AttuneNode, type GatherGroup } from '../../game/attune';
import { shownTitle } from '../../game/quests';
import type { Game } from '../../game/game';
import { bindCells, gearCell, gearIcon, keepFocus, plainCell, sectHtml, tagHtml, winHead } from '../kit/kit';
import { $, endAbove } from './shared';
import type { UI } from '../ui';
import { attuneIcon, signs } from '../kit/signs';
import { dress } from '../cut/sheets';
import { character } from '../cut/sheets/character';

/** How many usual letters wide a name is in the cut face, where M and W stand half as wide again and an I is a stick. */
export const nameLen = (name: string): number => [...name.toUpperCase()].reduce((n, c) => n + (c === 'M' || c === 'W' ? 1.5 : c === 'I' || c === '1' ? 0.7 : 1), 0);

// ---- what is shown
export interface StatCard {
  title: string;
  /** The one number that leads the card: what it is, how much. */
  big?: [string, string];
  rows: [string, string][];
}
/** The numbers of the sheet: how hard, how tough, and the rest (that card is left out when nothing gives any of it). */
export function statCards(g: Game): StatCard[] {
  const st = g.stats;
  const plus = (v: number, unit: string) => '+' + Math.round(v * 10) / 10 + unit;
  const opt = (list: readonly [string, number, string][]) => list.filter(([, v]) => v).map(([k, v, u]): [string, string] => [k, plus(v, u)]);
  const cards: StatCard[] = [
    {
      title: 'Strike',
      big: ['Damage / second', (st.dmg / st.atkInterval).toFixed(1)],
      rows: [
        ['Combat level', String(g.level('combat'))],
        ['Damage per hit', st.dmg.toFixed(1)],
        ['Attack interval', st.atkInterval.toFixed(2) + 's'],
        ['Weapon', st.weapon],
        ['Range', String(st.range)],
        ['Critical chance', st.crit.toFixed(1) + '%'],
        ['Critical damage', '+' + st.critDmg.toFixed(0) + '%'],
      ],
    },
    {
      title: 'Guard',
      rows: [['Max health', String(st.maxHp)], ['Armor', String(Math.round(st.armor))], ...opt([['Evasion', Math.min(EVASION_CAP, st.evasion ?? 0), '%'], ['Life per hit', st.lifeOnHit, ''], ['Health / sec', st.regen, '']])],
    },
    {
      title: 'Craft and road',
      rows: opt([
        ['Movement speed', st.moveSpeed, '%'],
        ['Gold found', st.goldFind, '%'],
        ['Item rarity', st.magicFind, '%'],
        ['Experience', st.xpGain, '%'],
        ['Gathering speed', st.gatherSpeed, '%'],
        ['Double harvest', st.gatherYield, '%'],
        ['Save materials', st.craftSave, '%'],
      ]),
    },
  ];
  return cards.filter((c) => c.rows.length);
}

/** The worn pieces, from the head down (character.css lays each where the figure wears it). */
const ORDER: readonly Slot[] = ['head', 'amulet', 'ring', 'weapon', 'chest', 'offhand', 'hands', 'legs', 'feet'];
/** An empty slot shows the shape of what goes there: the first base of that slot. */
const SHAPE = Object.fromEntries(ORDER.map((s) => [s, Object.values(BASE).find((b) => b.slot === s)!.id])) as Record<Slot, string>;

/** What the sheet remembers of its view. */
const view = { deeds: false };
const HEADS = '.title, .sect';

// ---- its html
const rarityClass = (it: Item) => `r${it.rarity}${it.uniqueId ? ' uq' : it.setId ? ' st' : ''}`;

function wornHtml(ui: UI, s: Slot): string {
  const g = ui.g;
  const it = g.p.equip[s];
  if (!it) {
    return `<div class="ch-slot" data-at="${s}">${plainCell(`<span class="ch-shape">${gearIcon(SHAPE[s])}</span>`, SLOT_NAMES[s], { state: 'empty' })}<span class="ch-nm fs-xs dim">${SLOT_NAMES[s]}</span></div>`;
  }
  const tip = ui.regTip(() => ui.itemTip(it, '<div class="dim">Click: unequip</div>'));
  // worn gear reads at a glance: its name (in its rarity's colour) under the icon; empty slots keep the slot's name
  return `<div class="ch-slot" data-at="${s}">${gearCell(it, { tip, press: true, data: { s } })}<span class="ch-nm fs-xs ${rarityClass(it)}">${escapeHtml(it.name)}</span></div>`;
}

const cardHtml = (c: StatCard): string =>
  `${c.big ? `<div class="ch-big"><b>${c.big[1]}</b><span>${c.big[0]}</span></div>` : ''}<div class="card ch-card"><div class="title">${c.title}</div>${c.rows.map(([k, v]) => `<div class="ch-stat"><span>${k}</span><span>${v}</span></div>`).join('')}</div>`;

/** Rows of a tier tree (shared by combat and gathering attunements): each tier a line of two choices. */
export function treeRows(ui: UI, tiers: [AttuneNode, AttuneNode][], levels: number[], pts: number, picks: string[], attr: (n: AttuneNode) => string): string {
  return tiers
    .map((pair, t) => {
      const open = pts > t && picks.length === t;
      const nodes = pair
        .map((n) => {
          const chosen = picks[t] === n.id;
          const tip = ui.regTip(() => `<div class="nm">${attuneIcon(n)} ${n.name}</div><div>${n.desc}</div>${chosen ? '<div class="dim">Chosen</div>' : open ? `<div class="dim">Click to attune</div>` : ''}`);
          return `<button class="small${chosen ? ' on' : ''}" aria-pressed="${chosen}" data-tip="${tip}" ${open ? attr(n) : 'disabled'}>${attuneIcon(n)} ${n.name}</button>`;
        })
        .join('');
      return `<div class="ch-tier">${pts > t ? `<span class="dim fs-xs">T${t + 1}</span>` : `<span>${tagHtml(`Lv ${levels[t]}`, 'lock')}</span>`}${nodes}</div>`;
    })
    .join('');
}

/** Gathering attunement trees (one per craft group). */
export function gatherAttuneHtml(ui: UI): string {
  const g = ui.g;
  return (Object.keys(GATHER_TREES) as GatherGroup[])
    .map((grp) => {
      const tree = GATHER_TREES[grp];
      const lvl = gatherGroupLevel(g.p.xp, grp);
      const pts = gatherPoints(lvl);
      const picks = gatherPicks(g.p, grp);
      const cost = gatherResetCost(lvl);
      const reset = picks.length ? `<button class="small" data-gattune-reset="${grp}" ${g.p.gold < cost ? 'disabled' : ''}>Re-attune (${fmtGold(cost)})</button>` : '';
      const skills = tree.skills.map((s) => SKILL_BY_ID[s].name).join(', ');
      return `<div class="ch-tree fs-sm"><b class="good">${tree.name}</b><span class="dim fs-xs">${skills}</span><span class="spacer"></span><span class="dim">${picks.length}/${pts} points</span></div>
        ${treeRows(ui, tree.tiers, GATHER_TIER_LEVELS, pts, picks, (n) => `data-gattune="${grp}:${n.id}"`)}
        <div class="row">${reset}</div>`;
    })
    .join('');
}

/** Attunement tree for the wielded weapon family. */
export function attuneHtml(ui: UI): string {
  const g = ui.g;
  const fam = g.stats.weapon;
  const tree = ATTUNE_TREES[fam];
  const lvl = g.level('combat');
  const pts = attunePoints(lvl);
  const picks = attunePicks(g.p, fam);
  const rows = treeRows(ui, tree.tiers, ATTUNE_TIER_LEVELS, pts, picks, (n) => `data-attune="${n.id}"`);
  const cost = attuneResetCost(lvl);
  const reset = picks.length ? `<button class="small" data-attune-reset ${g.p.gold < cost ? 'disabled' : ''}>Re-attune (${fmtGold(cost)})</button>` : '';
  return `${sectHtml(`Attunement: ${tree.name} <span class="k-n">${picks.length}/${pts} points</span>`)}
    <div class="dim fs-xs">Your ${fam} answers to a path. Points come with combat levels (${ATTUNE_TIER_LEVELS.join(', ')}); each weapon kind keeps its own choices.</div>
    ${rows}
    <div class="row">${reset}</div>
    <hr>
    <div class="dim fs-xs">Gathering attunements: points come with your best level in each group (${GATHER_TIER_LEVELS.join(', ')}).</div>
    ${gatherAttuneHtml(ui)}`;
}

function deedsHtml(g: Game): string {
  const s = g.p.stats;
  const rows: [string, string | number][] = [
    ['Monsters slain', fmtNum(s.kills)],
    ['Deaths', s.deaths],
    ['Resources gathered', fmtNum(s.gathered)],
    ['Items crafted', fmtNum(s.crafted)],
    ['Rifts sealed', s.rifts],
    ['Deepest descent', g.p.deepest ? `depth ${g.p.deepest}` : '—'],
    ['Stair checkpoint', g.p.checkpoint ? `depth ${g.p.checkpoint}` : '—'],
    ['Gold earned', fmtGold(s.goldEarned)],
    ['Time played', fmtDuration(s.playSeconds)],
  ];
  return `<details class="ch-deeds"${view.deeds ? ' open' : ''}><summary class="title" data-deeds>Deeds</summary><div class="statlist">${rows.map(([k, v]) => `<span class="dim">${k}</span><span>${v}</span>`).join('')}</div></details>`;
}

export function renderChar(ui: UI) {
  ui.dirty.char = false;
  const g = ui.g;
  const el = $('#char');
  const ttl = shownTitle(g.s);
  const head = winHead({ crest: '🛡', title: escapeHtml(g.p.name), sub: ttl ? `<span class="gold">✦ ${escapeHtml(ttl)}</span>` : undefined });
  const top = el.querySelector('.ch-side')?.scrollTop ?? 0;
  // (a long name is set smaller: character.css)
  el.style.setProperty('--len', String(Math.max(4, nameLen(g.p.name))));
  keepFocus(el, () => {
    el.innerHTML = signs(`<div class="ch-worn">${ORDER.map((s) => wornHtml(ui, s)).join('')}</div>${head}
      <div class="ch-side cut-scroll"><div class="ch-cards">${statCards(g).map(cardHtml).join('')}${deedsHtml(g)}</div>
      <div class="ch-paths">${attuneHtml(ui)}</div></div>`);
    bind(ui, el);
  });
  dress(el, character);
  endAbove($('.ch-side', el), HEADS);
  $('.ch-side', el).scrollTop = top;
}

// ---- what its buttons do
function bind(ui: UI, el: HTMLElement) {
  const g = ui.g;
  const fam = g.stats.weapon;
  ($('[data-close]', el) as HTMLElement).onclick = () => ui.toggle('char', false);
  bindCells($('.ch-worn', el));
  el.querySelectorAll<HTMLElement>('[data-s]').forEach((c) => (c.onclick = () => (g.unequip(c.dataset.s as Slot), ui.hideTip())));
  el.querySelectorAll<HTMLElement>('[data-attune]').forEach(
    (b) =>
      (b.onclick = () => {
        if (act(g, 'pickAttunement', fam, b.dataset.attune!) === 'ok') g.toast('Attunement chosen.', 'var(--violet)');
        ui.hideTip();
        ui.renderChar();
      }),
  );
  const rb = el.querySelector<HTMLElement>('[data-attune-reset]');
  if (rb)
    rb.onclick = () => {
      if (!act(g, 'resetAttunements', fam)) g.toast('Not enough gold.', 'var(--bad)');
      else g.toast('Attunements cleared.', 'var(--violet)');
      ui.renderChar();
    };
  el.querySelectorAll<HTMLElement>('[data-gattune]').forEach(
    (b) =>
      (b.onclick = () => {
        const [grp, id] = b.dataset.gattune!.split(':');
        if (act(g, 'pickGatherAttunement', grp as GatherGroup, id) === 'ok') g.toast('Attunement chosen.', 'var(--good)');
        ui.hideTip();
        ui.renderChar();
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-gattune-reset]').forEach(
    (b) =>
      (b.onclick = () => {
        if (!act(g, 'resetGatherAttunements', b.dataset.gattuneReset as GatherGroup)) g.toast('Not enough gold.', 'var(--bad)');
        else g.toast('Attunements cleared.', 'var(--good)');
        ui.renderChar();
      }),
  );
  const deeds = el.querySelector<HTMLDetailsElement>('.ch-deeds')!;
  deeds.ontoggle = () => ((view.deeds = deeds.open), endAbove($('.ch-side', el), HEADS));
  // (Enter opens the chat and Space strikes unless the fold keeps them; Escape still closes)
  $('summary', deeds).onkeydown = (e) => { if (e.key !== 'Escape') e.stopPropagation(); };
}
