// The croft's window: its parts, each in rows of the interface kit (docs/design/look2-ui.md B2), then what the buttons
// do. A button stands only where it can be pressed: a red chip or a tag says why not. panels/croft.css is layout only.
import './panels/croft.css';
import { act } from '../game/ops';
import { emptyHtml, goodCell, headHtml, needsHtml, rowHtml, sectHtml, tagHtml } from './kit/kit';
import { barterBook } from '../game/campbarter';
import { STALL_SITE } from '../game/croftguests';
import { escapeHtml, fmtDuration } from '../core/util';
import { BOONS, MAT } from '../data/items';
import { CHARM_VISIT, CLAIM_COST, COOP_COST, COOP_LEVEL, CROFT_NAME, DECORS, DECOR_PADS, FEATHER_EGGS, GARDEN_BEDS, HIVE_COST, HIVE_LEVEL, HIVE_WAX, HOMEFIRE, STALL_MAX, SMOKE_RECIPES, STORE_KINDS, STRUCT, STRUCTS, KEEPSAKES, TROPHIES, TROPHY_SLOTS, TROPHY_XP, UPGRADES, type HomeStructId, type UpgradeId, type WallPiece } from '../data/homestead';
import type { Game } from '../game/game';
import {
  buildBlock,
  carterPrice,
  gardenSeeds,
  gardenView,
  coopBlock,
  coopView,
  hiveBlock,
  hiveView,
  STALL_GOODS,
  stallSuggest,
  hangBlock,
  haveForBuild,
  homeLevel,
  homefireBoon,
  homefireIn,
  homefireToday,
  mountedTrophies,
  pieceEarned,
  WALL_PIECE,
  nextLevel,
  rackView,
  storeKinds,
  croftCharm,
  decorBlock,
  decorSpots,
  hasUpgrade,
  upgradeBlock,
} from '../game/homestead';
import { croftOwners, shownCroft, type CroftFace } from '../game/croftvisit';
import { CROP } from '../data/crops';
import { LORE_BY_CURIO, SET_NAMES, SHELF_SKILLS, SHELF_SLOTS } from '../data/lore';
import { SKILL_BY_ID } from '../data/skills';
import { countMat } from '../game/inventory';
import { setBonusLine, setComplete, setCurios, shelfBlock, shelfOf, shelfSlots } from '../game/lore';

/** The croft's window: which part of it is shown (UI only). */
let tab: 'build' | 'garden' | 'smoke' | 'store' | 'trophies' | 'curios' | 'decor' = 'build';
/** Homestead 5: the decoration spot picked in the Decorate tab (UI only). */
let pad = 0;
/** Quests Q5: the earned piece the player is about to hang in the place of another (UI only). */
let swapIn: string | null = null;
/** Phones: how far the line of tabs has slid (the window is drawn anew every second); null: the open one is to be brought into view. */
let slid: number | null = null;

export function homesteadTitle(g: Game): string {
  const { owner } = shownCroft(g);
  const crest = '🏡';
  if (owner) return headHtml({ crest, title: `${escapeHtml(owner)}'s croft` });
  const h = g.s.homestead;
  if (!h) return headHtml({ crest, title: CROFT_NAME, sub: 'unclaimed' });
  return headHtml({ crest, title: CROFT_NAME, sub: `Homestead ${homeLevel(g.s)}/${STRUCTS.reduce((n, s) => n + s.levels.length, 0)} · ${h.visits} visit${h.visits === 1 ? '' : 's'}` });
}

/** What something costs: the gold, then the goods (from the bags and the storehouse together). */
function costHtml(g: Game, gold: number, mats: readonly { id: string; qty: number }[]): string {
  const coin = `<span class="k-chip ${g.p.gold >= gold ? 'ok' : 'no'}"><b>${gold}g</b></span>`;
  return needsHtml(mats.map((m) => ({ id: m.id, need: m.qty, have: haveForBuild(g, m.id) }))).replace('<div class="k-chips">', `<div class="k-chips">${coin}`);
}

/** The button of a row, when it can be pressed. */
const btn = (data: string, label: string, primary = true): string => `<button ${data}${primary ? ' class="primary"' : ''}>${label}</button>`;
const small = (html: string): string => `<div class="fs-xs">${html}</div>`;
const aside = (html: string): string => `<div class="dim fs-xs">${html}</div>`;
const pips = (lv: number, of: number): string => `<span class="cr-pips">${Array.from({ length: of }, (_, i) => `<span class="${i < lv ? 'gold' : 'dim'}">◆</span>`).join('')}</span>`;

function unclaimedHtml(g: Game): string {
  const can = g.p.gold >= CLAIM_COST;
  const list = STRUCTS.map((s) => rowHtml({ pic: s.icon, name: `<b>${s.levels[0].name}</b>`, small: aside(s.blurb) })).join('');
  return `<p class="cr-sign">A square of thistle and bramble inside an old split-rail fence, a short walk from the walls. A weathered stake by the gate reads: <b>for claim, ${CLAIM_COST} gold, apply at the stake</b>.</p>
    <div class="cr-acts">${can ? `<button id="hs-claim" class="primary">Buy the claim (${CLAIM_COST}g)</button>` : `${tagHtml(`Buy the claim (${CLAIM_COST}g)`, 'lock')}<span class="dim fs-xs">You have ${Math.floor(g.p.gold)}g.</span>`}</div>
    <div class="dim fs-xs">Once it is yours, clear it and build, in three stages each, from planks, bars and hides:</div>
    ${list}`;
}

function buildHtml(g: Game): string {
  const h = g.s.homestead!;
  const rows = STRUCTS.map((s) => {
    const lv = h.lv[s.id] ?? 0;
    const cur = lv ? s.levels[lv - 1] : null;
    const nx = nextLevel(g, s.id);
    const now = cur ? small(cur.does) : aside(s.blurb);
    const next = nx ? `<div class="fs-xs cr-next"><span class="dim">Next: <b>${nx.name}</b> — ${nx.does}</span></div>${costHtml(g, nx.gold, nx.mats)}` : '<div class="fs-xs gold">Fully built.</div>';
    return rowHtml({
      pic: s.icon,
      name: `<b>${cur ? cur.name : s.levels[0].name}</b> ${pips(lv, s.levels.length)}${cur ? '' : ` ${tagHtml('staked out')}`}`,
      small: now + next,
      acts: nx && !buildBlock(g, s.id) ? btn(`data-build="${s.id}"`, lv ? 'Upgrade' : 'Build') : '',
    });
  }).join('');
  return `${rows}<p class="dim fs-xs">Materials come from your bags first, then from the storehouse. The homestead's level is the sum of its structures' stages.</p>${upgradesHtml(g)}${hearthHtml(g)}${visitsHtml(g)}`;
}

/** Homestead 5: the croft upgrades, built once each. */
function upgradesHtml(g: Game): string {
  const h = g.s.homestead!;
  const rows = UPGRADES.map((u) => {
    const built = hasUpgrade(h, u.id);
    const why = built ? '' : upgradeBlock(g, u.id);
    const coop = u.needs === 'coop' && !h.coop;
    const low = g.level('cultivation') < u.level;
    const level = `Cultivation ${u.level}`;
    return rowHtml({
      pic: u.icon,
      name: `<b>${u.name}</b>`,
      small: built ? `<div class="fs-xs gold">Built. ${u.does}</div>` : `${aside(`${u.blurb} ${u.does}`)}${costHtml(g, u.gold, u.mats)}${low ? '' : aside(level)}`,
      right: built ? '' : `${coop ? tagHtml('No hen coop', 'lock', why) : ''}${low ? tagHtml(level, 'lock') : ''}`,
      acts: built || why ? '' : btn(`data-upgrade="${u.id}"`, 'Build'),
      state: !built && (coop || low) ? 'locked' : '',
    });
  }).join('');
  return `${sectHtml('🛠 Croft upgrades', UPGRADES.length)}${rows}`;
}

/** Homestead 5: the decoration spots and what can stand on them. */
function decorHtml(g: Game): string {
  const h = g.s.homestead!;
  const spots = decorSpots(h);
  if (pad >= spots.length) pad = 0;
  const charm = croftCharm(h);
  const spotRows = spots
    .map((d, i) => {
      const picked = i === pad;
      const move = picked || !spots[pad] ? '' : `<button data-decmove="${i}" title="Swap with the picked spot">Swap here</button>`;
      return rowHtml({
        pic: d ? d.icon : '⬚',
        name: d ? `<b>${d.name}</b>` : '<span class="dim">Bare ground</span>',
        small: aside(DECOR_PADS[i].name),
        right: picked ? tagHtml('Picked', 'gold') : '',
        acts: picked ? '' : `${move}${btn(`data-decpad="${i}"`, 'Pick')}`,
        state: picked ? 'nd-reserved' : '',
      });
    })
    .join('');
  const here = spots[pad];
  const kinds = DECORS.map((d) => {
    const why = decorBlock(g, d.id, pad);
    const stands = here?.id === d.id;
    return rowHtml({
      pic: d.icon,
      name: `<b>${d.name}</b> <span class="k-n">charm ${d.charm}</span>`,
      small: `${aside(d.blurb)}${costHtml(g, d.gold, d.mats)}`,
      right: stands ? tagHtml('There now', '', why) : '',
      acts: why ? '' : btn(`data-decor="${d.id}"`, here ? 'Replace' : 'Set up'),
    });
  }).join('');
  const admired = h.admired ? ` Passers-by have stopped to admire it ${h.admired} time${h.admired === 1 ? '' : 's'}.` : '';
  return `<p class="dim fs-xs">Charm ${charm}: friends call ${charm ? `about ${Math.round(CHARM_VISIT * charm * 100)}% more often, and passers-by stop at the gate stall more readily` : 'as often as ever'}. Each kind counts once.${admired}</p>
    ${spotRows}
    ${sectHtml(`Set up ${DECOR_PADS[pad].name}`, DECORS.length)}
    ${here ? `<p class="dim fs-xs">The ${here.name} there now would be broken up for kindling.</p>` : ''}
    ${kinds}`;
}

function hearthHtml(g: Game): string {
  const lv = g.s.homestead?.lv.cottage ?? 0;
  if (!lv) return '';
  const id = homefireBoon(homeLevel(g.s))!;
  const b = BOONS[id];
  const nextTier = HOMEFIRE.find((t) => t.from > homeLevel(g.s));
  const done = homefireToday(g);
  return `${sectHtml(`${b.icon} The hearth`)}${rowHtml({
    pic: '🔥',
    name: `${b.name}: <b>+${b.buff.value}% xp</b>`,
    small: `${small(`For ${Math.round(b.buff.dur / 60)} min, once a day. Resting inside the fence heals ${['', 'twice', 'three times', 'four times'][lv]} as fast.`)}${aside(`${done ? `Rested today. The fire is laid again in ${fmtDuration(homefireIn(g))}.` : 'The fire is laid.'}${nextTier ? ` A homestead of level ${nextTier.from} burns warmer.` : ''}`)}`,
    acts: done ? '' : btn('id="hs-rest"', 'Rest'),
  })}`;
}

function visitsHtml(g: Game): string {
  const h = g.s.homestead!;
  if (!h.visits) return '<p class="dim fs-xs">No one has come calling yet. Friends among the adventurers stop by a place with something built on it.</p>';
  const last = h.last ? ` The last to call was <b>${h.last.name}</b>, ${fmtDuration(Math.max(0, g.now - h.last.t))} ago.` : '';
  return `<p class="dim fs-xs">Adventurers have called ${h.visits} time${h.visits === 1 ? '' : 's'}.${last}</p>`;
}

function smokeHtml(g: Game): string {
  const v = rackView(g);
  if (!v) return emptyHtml(STRUCT.smokehouse.icon, 'Build a drying rack first (Build tab).');
  const ready = v.ready.reduce((t, r) => t + r.qty, 0);
  const hanging = v.rec
    ? rowHtml({
        pic: goodCell(v.rec.raw),
        name: `${v.hanging} × ${MAT[v.rec.out].name} smoking`,
        small: aside(`next in ${fmtDuration(Math.ceil(v.nextIn))}, all in ${fmtDuration(Math.ceil(v.nextIn + (v.hanging - 1) * v.secs))}`),
      })
    : '<p class="dim fs-xs">Nothing hangs over the fire.</p>';
  const readyRows = v.ready
    .map((r) => rowHtml({ pic: goodCell(r.id), name: `${r.qty} × ${MAT[r.id].name}`, small: aside(`ready · about ${carterPrice(g, r.id)}g each at the Trading Post`) }))
    .join('');
  const hangs = SMOKE_RECIPES.map((r) => {
    const why = hangBlock(g, r.raw);
    const have = haveForBuild(g, r.raw);
    const locked = v.lv < r.lvl || g.level('cooking') < r.cook;
    return rowHtml({
      pic: goodCell(r.raw),
      name: `${r.per > 1 ? `${r.per} ` : ''}${MAT[r.raw].name} → ${MAT[r.out].name}`,
      small: locked ? '' : aside(`you have ${have}${why && have >= r.per ? ` · ${why}` : ''}`),
      right: locked ? tagHtml(why.replace(/^Needs (a )?|\.$/g, ''), 'lock', why) : '',
      acts: why ? '' : btn(`data-hang="${r.raw}"`, 'Hang all'),
      state: locked ? 'locked' : '',
    });
  }).join('');
  return `<p class="dim fs-xs">The rack holds ${v.size} portions (${v.room} free) and smokes one every ${fmtDuration(v.secs)}, while you are away too. What is smoked waits on the rack.</p>
    ${hanging}${readyRows}
    <div class="cr-acts"><button id="hs-take" ${ready ? '' : 'disabled'}>Take down (${ready})</button><button id="hs-cart" ${ready ? 'class="primary"' : 'disabled'} title="A carter takes it to the Trading Post and lists it at the going price">Send to the Trading Post</button></div>
    ${hangs}
    <p class="dim fs-xs">One kind hangs at a time. Raw catches come from your bags first, then from the storehouse. Taking food down teaches a little Cooking.</p>`;
}

function storeHtml(g: Game): string {
  const h = g.s.homestead!;
  const cap = storeKinds(g);
  if (!cap) return emptyHtml(STRUCT.storehouse.icon, 'Build a timber shed first (Build tab).');
  const ids = Object.keys(h.store).sort((a, b) => MAT[a].name.localeCompare(MAT[b].name));
  const rows = ids
    .map((id) => rowHtml({ pic: goodCell(id), name: MAT[id].name, right: `<span class="k-n">× ${h.store[id]}</span>`, acts: `<button data-take="${id}" data-n="10">Take 10</button>${btn(`data-take="${id}"`, 'Take all')}` }))
    .join('');
  const more = STORE_KINDS.findIndex((k) => k > cap);
  return `<div class="cr-acts"><span class="dim fs-xs">${ids.length}/${cap} kinds${more > 0 ? ` (${STORE_KINDS[more]} at the next stage)` : ''} · no stack limit to speak of</span><button id="hs-storeall">Store all goods</button></div>
    ${rows || emptyHtml(STRUCT.storehouse.icon, 'Empty. Click a material in your bags to store it here.')}
    <p class="dim fs-xs">Kept apart from the Vault. Building and the smokehouse draw on it directly.</p>`;
}

function trophyHtml(g: Game): string {
  const lv = g.s.homestead?.lv.trophywall ?? 0;
  if (!lv) return emptyHtml(STRUCT.trophywall.icon, 'Raise a trophy post first (Build tab).');
  const mounted = new Set(mountedTrophies(g.s).map((t) => t.id));
  const slots = TROPHY_SLOTS[lv];
  // Quests Q5: a piece waiting for a hook picks the one it takes (UI only); a stale pick is dropped
  if (swapIn && (mounted.has(swapIn) || !pieceEarned(g.s, swapIn))) swapIn = null;
  const row = (t: WallPiece, keepsake: boolean) => {
    const earned = pieceEarned(g.s, t.id);
    if (keepsake && !earned) return '';
    const on = mounted.has(t.id);
    const state = on ? '<span class="gold">on the wall</span>' : earned ? '<span class="dim">no room on the wall</span>' : `<span class="dim">${t.how}</span>`;
    const act = on && swapIn ? btn(`data-wallout="${t.id}"`, `Take down for the ${WALL_PIECE[swapIn].name}`) : !on && earned ? (swapIn === t.id ? '<button data-wallpick="">Keep it down</button>' : btn(`data-wallpick="${t.id}"`, 'Hang it…')) : '';
    return rowHtml({ pic: earned ? t.icon : '❔', name: `${earned ? t.name : 'An empty hook'}${keepsake ? ` ${tagHtml('keepsake')}` : ''}`, small: small(state), acts: act, state: earned ? '' : 'locked' });
  };
  const rows = TROPHIES.map((t) => row(t, false)).join('') + KEEPSAKES.map((k) => row(k, true)).join('');
  const next = TROPHY_SLOTS[lv + 1];
  const pick = swapIn ? `<p class="fs-xs gold">Pick the piece the ${WALL_PIECE[swapIn].name} takes the place of.</p>` : '';
  return `<p class="dim fs-xs">${mounted.size}/${slots} mounted${next ? ` (${next} at the next stage)` : ''} · each trophy or keepsake on the wall: +${TROPHY_XP}% xp (now +${mounted.size * TROPHY_XP}%). Deeds and quests earn them; the wall hangs the first it has room for, and you can swap any piece for another.</p>${pick}${rows}`;
}

/** Gathering 2: the curio shelf under the trophy wall (lore.ts): a row per trade, a full row a small lasting bonus. */
function curiosHtml(g: Game): string {
  const lv = g.s.homestead?.lv.trophywall ?? 0;
  if (!lv) return emptyHtml('🔮', 'Raise a trophy post first (Build tab): the curio shelf hangs under it.');
  const shelf = shelfOf(g.s);
  const slots = shelfSlots(g.s);
  const found = new Set(g.p.lore?.found ?? []);
  const rows = SHELF_SKILLS.map((skill) => {
    const done = setComplete(g.s, skill);
    const head = `${sectHtml(`${SKILL_BY_ID[skill].icon} ${SET_NAMES[skill]}`)}<div class="fs-xs ${done ? 'gold' : 'dim'}">${done ? `complete: ${setBonusLine(skill)}` : `all four: ${setBonusLine(skill)}`}</div>`;
    const items = setCurios(skill)
      .map((id) => {
        const c = MAT[id];
        const l = LORE_BY_CURIO[id];
        const on = shelf.includes(id);
        const have = countMat(g.p.inv, id) + (g.s.homestead?.store[id] ?? 0);
        const known = on || have > 0 || found.has(id);
        const why = on ? '' : shelfBlock(g, id);
        const state = on
          ? '<span class="gold">on the shelf</span>'
          : have
            ? `<span class="good">you have ${have}</span>${why ? ` · <span class="dim">${why}</span>` : ''}`
            : known
              ? '<span class="dim">found before: none in your bags</span>'
              : `<span class="dim">not found yet: it turns up ${l.at}</span>`;
        const act = on ? `<button data-unshelf="${id}">Take down</button>` : have && !why ? btn(`data-shelf="${id}"`, 'Set on shelf') : '';
        return rowHtml({ pic: known ? goodCell(id) : `<span class="lore-unk">${c.icon}</span>`, name: known ? c.name : 'An unknown curio', small: small(state), acts: act, state: known ? '' : 'locked' });
      })
      .join('');
    return head + items;
  }).join('');
  return `<p class="dim fs-xs">${shelf.length}/${slots} on the shelf${slots < SHELF_SLOTS[SHELF_SLOTS.length - 1] ? ` (${SHELF_SLOTS[lv + 1]} with the next stage of the wall)` : ''}. Curios turn up while gathering, in the crop rows and in your snares; each trade's four curios on the shelf give that trade a small lasting bonus. Visitors notice them.</p>${rows}`;
}

function gardenHtml(g: Game): string {
  const beds = gardenView(g) ?? [];
  const seeds = gardenSeeds(g);
  const empty = beds.filter((b) => !b.plot).length;
  const ripe = beds.filter((b) => b.ripe).length;
  const rows = beds
    .map((b) => {
      if (!b.plot || !b.crop) {
        const sow = seeds.map((c) => `<button data-sow="${b.i}" data-seed="${c.seed}" title="Sow ${MAT[c.seed].name} (you have ${haveForBuild(g, c.seed)})">${MAT[c.id].icon}</button>`).join('');
        return rowHtml({ pic: '🟫', name: `Bed ${b.i + 1}`, small: aside('tilled and empty'), acts: sow });
      }
      const state = b.ripe ? '<span class="good">ripe</span>' : `<span class="dim">${Math.floor(b.pct * 100)}% · ripe in ${fmtDuration(Math.ceil(b.left))}</span>`;
      return rowHtml({
        pic: goodCell(b.crop.id),
        name: `Bed ${b.i + 1}: ${b.crop.name}`,
        small: `${small(state)}<div class="bar thin${b.ripe ? '' : ' cr-growing'}"><i style="width:${Math.floor(b.pct * 100)}%"></i></div>`,
        acts: b.ripe ? btn(`data-harvest="${b.i}"`, 'Harvest') : '',
      });
    })
    .join('');
  const sowAllBtns = empty && seeds.length ? seeds.map((c) => `<button data-sowall="${c.seed}">Sow ${MAT[c.id].icon} in every empty bed</button>`).join('') : '';
  return `<p class="dim fs-xs">${GARDEN_BEDS.length} beds in the yard. What you sow grows while you are away too, and waits ripe in the ground. Seeds come from your bags, then the storehouse.</p>
    ${rows}
    <div class="cr-acts"><button id="hs-harvest" ${ripe ? 'class="primary"' : 'disabled'}>Harvest all (${ripe})</button>${sowAllBtns}</div>
    ${empty && !seeds.length ? '<p class="dim fs-xs">You have no seeds you can sow. The General Goods sells them.</p>' : ''}
    ${empty && countMat(g.p.inv, 'ware_seedpot') ? '<p class="dim fs-xs">Seedpots are for the Tilled Field: the beds take bare seed.</p>' : ''}
    ${hiveHtml(g)}
    ${coopHtml(g)}
    ${stallHtml(g)}`;
}

/** A hive or a coop not built yet: what it is, what it costs, and the button once it can be raised. */
function yardOffer(g: Game, pic: string, blurb: string, cost: { gold: number; mats: readonly { id: string; qty: number }[] }, level: number, why: string, button: [id: string, label: string]): string {
  const low = g.level('cultivation') < level;
  return rowHtml({
    pic,
    name: blurb,
    small: costHtml(g, cost.gold, cost.mats),
    right: low ? tagHtml(`Cultivation ${level}`, 'lock') : '',
    acts: why ? '' : btn(`id="${button[0]}"`, button[1]),
    state: low ? 'locked' : '',
  });
}

function hiveHtml(g: Game): string {
  const head = sectHtml('🐝 The beehive');
  const v = hiveView(g);
  if (!v) return head + yardOffer(g, '🐝', 'A straw skep on a stand beside the beds. Bees fill combs while you are away, faster with every bed sown.', HIVE_COST, HIVE_LEVEL, hiveBlock(g), ['hs-hive', 'Set up']);
  const state = v.combs >= v.cap ? '<span class="good">full: the bees rest until you take some</span>' : `<span class="dim">next comb in ${fmtDuration(Math.ceil(v.nextIn))} · one every ${fmtDuration(Math.round(v.secs))}${v.beds ? ` (${v.beds} bed${v.beds === 1 ? '' : 's'} in bloom)` : ' (sow the beds to speed them)'}</span>`;
  return head + rowHtml({ pic: '🍯', name: `${v.combs}/${v.cap} combs`, small: `${small(state)}${aside(`About ${Math.round(HIVE_WAX * 100)}% of combs come with beeswax. Teaches Cultivation.`)}`, acts: v.combs ? btn('id="hs-honey"', 'Take honey') : '' });
}

function coopHtml(g: Game): string {
  const head = sectHtml('🐔 The hen coop');
  const v = coopView(g);
  if (!v) return head + yardOffer(g, '🐔', "A little plank coop in the yard's corner. Hens lay while you are away, faster with every bed sown for them to scratch through.", COOP_COST, COOP_LEVEL, coopBlock(g), ['hs-coop', 'Build']);
  const state = v.eggs >= v.cap ? '<span class="good">full: the hens wait for you</span>' : `<span class="dim">next egg in ${fmtDuration(Math.ceil(v.nextIn))} · one every ${fmtDuration(Math.round(v.secs))}${v.beds ? ` (${v.beds} bed${v.beds === 1 ? '' : 's'} to scratch)` : ' (sow the beds to speed them)'}</span>`;
  const feathers = v.feathers ? ` · ${v.feathers} feather${v.feathers === 1 ? '' : 's'}` : '';
  return head + rowHtml({ pic: '🥚', name: `${v.eggs}/${v.cap} eggs${feathers}`, small: `${small(state)}${aside(`Eggs bake well at the hearth; a feather turns up in the straw for every ${FEATHER_EGGS} eggs.${v.run ? ' The hen run keeps them busy.' : ''} Teaches Cultivation.`)}`, acts: v.eggs || v.feathers ? btn('id="hs-eggs"', 'Collect eggs') : '' });
}

/** Adventurers × map 8: guests at the stall who would barter with the player standing by. */
function stallBarterBtn(g: Game): string {
  const book = barterBook(g, STALL_SITE);
  if (!book) return '';
  const who = new Set([...book.sells, ...book.buys].map((o) => o.agent.name));
  if (!who.size) return '';
  const names = [...who];
  return `<div class="cr-acts"><button id="hs-barter">Barter with ${escapeHtml(names.length > 1 ? `${names[0]} and ${names.length - 1} more` : names[0])}</button></div>`;
}

function stallHtml(g: Game): string {
  const h = g.s.homestead!;
  const st = h.stall;
  const sw = h.swapped;
  const sold = (h.sold ? ` It has sold ${h.sold.n} all told, for ${h.sold.gold}g.` : '') + (sw && sw.times ? ` Growers have swapped seed for it ${sw.times} time${sw.times === 1 ? '' : 's'}: ${sw.n} produce for ${sw.seed} seed.` : '');
  const head = `${sectHtml('🧺 The gate stall')}
    <p class="dim fs-xs">Leave produce by the gate at your price. Adventurers passing by buy when it is no dearer than they think it is worth, and leave the coin in the box.${sold}</p>${stallBarterBtn(g)}`;
  if (st) {
    const sug = stallSuggest(g, st.id);
    const have = haveForBuild(g, st.id);
    return `${head}${rowHtml({
      pic: goodCell(st.id),
      name: `${st.n}/${STALL_MAX} ${MAT[st.id].name} at <b class="gold">${st.price}g</b> each`,
      small: aside(`Going rate at the Trading Post: about ${sug}g.`),
      acts: '<button data-price="-1" title="Lower the price">−</button><button data-price="1" title="Raise the price">+</button>',
    })}<div class="cr-acts"><button data-stock="${st.id}" ${have ? 'class="primary"' : 'disabled'}>Add all (${have})</button><button id="hs-unstall">Take it back</button></div>`;
  }
  const goods = STALL_GOODS.filter((id) => haveForBuild(g, id) > 0);
  if (!goods.length) return `${head}${emptyHtml('🧺', 'The stall is bare. Grow some produce (or take some honey or eggs) to set out.')}`;
  return `${head}${goods.map((id) => rowHtml({ pic: goodCell(id), name: MAT[id].name, small: aside(`× ${haveForBuild(g, id)} · going rate about ${stallSuggest(g, id)}g`), acts: btn(`data-stock="${id}"`, 'Set out') })).join('')}`;
}

/** S3.5b: whose croft to look at, when another's can be seen from here. */
function whoHtml(g: Game): string {
  const shown = shownCroft(g).owner;
  const owners = croftOwners(g);
  if (!owners.length && !shown) return '';
  const btn = (name: string, label: string, on: boolean) => `<button data-croft="${name}" class="${on ? 'on' : ''}">${label}</button>`;
  return `<div class="croft-who">${btn('', 'Your croft', !shown)}${owners.map((o) => btn(escapeHtml(o), escapeHtml(o), o === shown)).join('')}</div>`;
}

/** S3.5b: another's croft as a visitor sees it, to read only. */
function visitHtml(face: CroftFace): string {
  const h = face.home;
  const row = (pic: string, name: string) => rowHtml({ pic, name });
  const structs = STRUCTS.map((s) => {
    const lv = h.lv[s.id] ?? 0;
    return row(s.icon, lv ? `<b>${s.levels[lv - 1].name}</b> ${pips(lv, s.levels.length)}` : `<b>${s.levels[0].name}</b> <span class="dim">Not built</span>`);
  }).join('');
  const ups = UPGRADES.filter((u) => hasUpgrade(h, u.id)).map((u) => row(u.icon, `<b>${u.name}</b>`)).join('');
  const beds = GARDEN_BEDS.map((_, i) => {
    const plot = h.garden?.[i];
    const crop = plot ? CROP[plot.crop] : undefined;
    return row(crop ? goodCell(crop.id) : '🟫', `Bed ${i + 1}: ${crop ? crop.name : '<span class="dim">Empty</span>'}`);
  }).join('');
  const yard = (h.hive ? row('🐝', '<b>Beehive</b>') : '') + (h.coop ? row('🐔', '<b>Hen Coop</b>') : '');
  const st = h.stall;
  const stall = st ? row(goodCell(st.id), `${st.n} ${MAT[st.id].name} at <b class="gold">${st.price}g</b> each`) : row('🧺', '<span class="dim">Empty</span>');
  return `<div class="croft-visit">${structs}${ups ? sectHtml('🛠 Croft upgrades') + ups : ''}${sectHtml('🌱 Garden')}${beds}${yard}${sectHtml('🧺 The gate stall')}${stall}<p class="dim fs-xs">${h.wall?.length ?? 0} on the wall · ${h.shelf?.length ?? 0} on the shelf</p></div>`;
}

export function homesteadHtml(g: Game): string {
  const who = whoHtml(g);
  const { owner, home } = shownCroft(g);
  if (owner) return who + visitHtml({ owner, home: home! });
  if (!g.s.homestead) return who + unclaimedHtml(g);
  const lv = (id: HomeStructId) => g.s.homestead!.lv[id] ?? 0;
  const tabs: [typeof tab, string, boolean][] = [
    ['build', '🔨 Build', true],
    ['garden', '🌱 Garden', true],
    ['smoke', `${STRUCT.smokehouse.icon} Smokehouse`, lv('smokehouse') > 0],
    ['store', `${STRUCT.storehouse.icon} Storehouse`, lv('storehouse') > 0],
    ['trophies', `${STRUCT.trophywall.icon} Trophies`, lv('trophywall') > 0],
    ['curios', '🔮 Curio shelf', lv('trophywall') > 0],
    ['decor', '🌼 Decorate', true],
  ];
  if (!tabs.find((t) => t[0] === tab)![2]) tab = 'build';
  const bar = tabs.map(([id, label, on]) => `<button data-hstab="${id}" class="${tab === id ? 'on' : ''}" ${on ? '' : 'disabled'}>${label}</button>`).join('');
  const body = tab === 'garden' ? gardenHtml(g) : tab === 'smoke' ? smokeHtml(g) : tab === 'store' ? storeHtml(g) : tab === 'trophies' ? trophyHtml(g) : tab === 'curios' ? curiosHtml(g) : tab === 'decor' ? decorHtml(g) : buildHtml(g);
  return `${who}<div class="tabs2 cr-tabs">${bar}</div>${body}`;
}

export function bindHomestead(el: HTMLElement, g: Game, refresh: () => void) {
  const on = (sel: string, f: () => unknown) => {
    const b = el.querySelector<HTMLElement>(sel);
    if (b) b.onclick = () => (f(), refresh());
  };
  // S2.4: every action is an op (game/ops.ts `home*`): solo, a plain call; `?realm=server`, the server runs it
  el.querySelectorAll<HTMLElement>('[data-croft]').forEach((b) => (b.onclick = () => (act(g, 'homeLook', b.dataset.croft || null), refresh())));
  on('#hs-claim', () => act(g, 'homeClaim'));
  on('#hs-rest', () => act(g, 'homeRest'));
  on('#hs-take', () => act(g, 'homeTakeDown'));
  on('#hs-cart', () => act(g, 'homeCart'));
  on('#hs-storeall', () => act(g, 'homeStoreAll'));
  on('#hs-harvest', () => act(g, 'homeHarvestAll'));
  on('#hs-unstall', () => act(g, 'homeUnstall'));
  on('#hs-barter', () => g.emit('campBarter', STALL_SITE));
  on('#hs-hive', () => act(g, 'homeHive'));
  on('#hs-honey', () => act(g, 'homeHoney'));
  on('#hs-coop', () => act(g, 'homeCoop'));
  on('#hs-eggs', () => act(g, 'homeEggs'));
  el.querySelectorAll<HTMLElement>('[data-sow]').forEach((b) => (b.onclick = () => (act(g, 'homeSow', +b.dataset.sow!, b.dataset.seed!), refresh())));
  el.querySelectorAll<HTMLElement>('[data-sowall]').forEach((b) => (b.onclick = () => (act(g, 'homeSowAll', b.dataset.sowall!), refresh())));
  el.querySelectorAll<HTMLElement>('[data-harvest]').forEach((b) => (b.onclick = () => (act(g, 'homeHarvest', +b.dataset.harvest!), refresh())));
  el.querySelectorAll<HTMLElement>('[data-stock]').forEach((b) => (b.onclick = () => (act(g, 'homeStock', b.dataset.stock!), refresh())));
  el.querySelectorAll<HTMLElement>('[data-price]').forEach(
    (b) =>
      (b.onclick = () => {
        const st = g.s.homestead?.stall;
        if (st) act(g, 'homePrice', st.price + Math.sign(+b.dataset.price!) * Math.max(1, Math.round(st.price * 0.1)));
        refresh();
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-hstab]').forEach((b) => (b.onclick = () => ((tab = b.dataset.hstab as typeof tab), (slid = null), refresh())));
  const line = el.querySelector<HTMLElement>('.cr-tabs');
  const open = line?.querySelector<HTMLElement>('.on');
  if (line && open) {
    line.scrollLeft = slid ?? open.offsetLeft + open.offsetWidth / 2 - line.clientWidth / 2;
    line.onscroll = () => (slid = line.scrollLeft);
  }
  el.querySelectorAll<HTMLElement>('[data-build]').forEach((b) => (b.onclick = () => (act(g, 'homeBuild', b.dataset.build as HomeStructId), refresh())));
  el.querySelectorAll<HTMLElement>('[data-hang]').forEach((b) => (b.onclick = () => (act(g, 'homeHang', b.dataset.hang!), refresh())));
  el.querySelectorAll<HTMLElement>('[data-take]').forEach((b) => (b.onclick = () => (act(g, 'homeTake', b.dataset.take!, b.dataset.n ? +b.dataset.n : Infinity), refresh())));
  el.querySelectorAll<HTMLElement>('[data-wallpick]').forEach((b) => (b.onclick = () => ((swapIn = b.dataset.wallpick || null), refresh())));
  el.querySelectorAll<HTMLElement>('[data-wallout]').forEach((b) => (b.onclick = () => (swapIn && act(g, 'swapWall', b.dataset.wallout!, swapIn), (swapIn = null), refresh())));
  el.querySelectorAll<HTMLElement>('[data-shelf]').forEach((b) => (b.onclick = () => (act(g, 'setOnShelf', b.dataset.shelf!), refresh())));
  el.querySelectorAll<HTMLElement>('[data-unshelf]').forEach((b) => (b.onclick = () => (act(g, 'takeFromShelf', b.dataset.unshelf!), refresh())));
  el.querySelectorAll<HTMLElement>('[data-upgrade]').forEach((b) => (b.onclick = () => (act(g, 'homeUpgrade', b.dataset.upgrade as UpgradeId), refresh())));
  el.querySelectorAll<HTMLElement>('[data-decpad]').forEach((b) => (b.onclick = () => ((pad = +b.dataset.decpad!), refresh())));
  el.querySelectorAll<HTMLElement>('[data-decor]').forEach((b) => (b.onclick = () => (act(g, 'homeDecor', b.dataset.decor!, pad), refresh())));
  el.querySelectorAll<HTMLElement>('[data-decmove]').forEach((b) => (b.onclick = () => (act(g, 'homeDecorMove', pad, +b.dataset.decmove!) && (pad = +b.dataset.decmove!), refresh())));
}
