import { act } from '../game/ops';
import { barterBook } from '../game/campbarter';
import { STALL_SITE } from '../game/croftguests';
import { escapeHtml, fmtDuration } from '../core/util';
import { BOONS, MAT } from '../data/items';
import { CHARM_VISIT, CLAIM_COST, COOP_COST, CROFT_NAME, DECORS, DECOR_PADS, FEATHER_EGGS, GARDEN_BEDS, HIVE_COST, HIVE_WAX, HOMEFIRE, STALL_MAX, SMOKE_RECIPES, STORE_KINDS, STRUCT, STRUCTS, KEEPSAKES, TROPHIES, TROPHY_SLOTS, TROPHY_XP, UPGRADES, type HomeStructId, type UpgradeId, type WallPiece } from '../data/homestead';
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
import { LORE_BY_CURIO, LORE_COLOR, SET_NAMES, SHELF_SKILLS, SHELF_SLOTS } from '../data/lore';
import { SKILL_BY_ID } from '../data/skills';
import { countMat } from '../game/inventory';
import { setBonusLine, setComplete, setCurios, shelfBlock, shelfOf, shelfSlots } from '../game/lore';

/** The croft's window: which part of it is shown (UI only). */
let tab: 'build' | 'garden' | 'smoke' | 'store' | 'trophies' | 'curios' | 'decor' = 'build';
/** Homestead 5: the decoration spot picked in the Decorate tab (UI only). */
let pad = 0;
/** Quests Q5: the earned piece the player is about to hang in the place of another (UI only). */
let swapIn: string | null = null;

export function homesteadTitle(g: Game): string {
  const { owner } = shownCroft(g);
  if (owner) return `${escapeHtml(owner)}'s croft`;
  const h = g.s.homestead;
  if (!h) return `${CROFT_NAME} <span class="sub">unclaimed</span>`;
  return `${CROFT_NAME} <span class="sub">Homestead ${homeLevel(g.s)}/${STRUCTS.reduce((n, s) => n + s.levels.length, 0)} · ${h.visits} visit${h.visits === 1 ? '' : 's'}</span>`;
}


function costHtml(g: Game, id: HomeStructId): string {
  const nx = nextLevel(g, id);
  if (!nx) return '';
  const parts = [`<span style="color:${g.p.gold >= nx.gold ? '#ffd700' : '#ff8080'}">${nx.gold}g</span>`];
  for (const m of nx.mats) {
    const have = haveForBuild(g, m.id);
    parts.push(`<span style="color:${have >= m.qty ? '#cfe8b0' : '#ff8080'}" title="${MAT[m.id].name}: you have ${have} (bags and storehouse)">${MAT[m.id].icon} ${m.qty} ${MAT[m.id].name}</span>`);
  }
  return parts.join(' · ');
}

function unclaimedHtml(g: Game): string {
  const can = g.p.gold >= CLAIM_COST;
  const list = STRUCTS.map((s) => `<li>${s.icon} <b>${s.levels[0].name}</b> <span class="dim">— ${s.blurb}</span></li>`).join('');
  return `<p style="font-style:italic;margin:0 0 8px">A square of thistle and bramble inside an old split-rail fence, a short walk from the walls. A weathered stake by the gate reads: <b>for claim, ${CLAIM_COST} gold, apply at the stake</b>.</p>
    <div class="row" style="margin-bottom:8px"><button id="hs-claim" ${can ? '' : 'disabled'}>Buy the claim (${CLAIM_COST}g)</button>${can ? '' : `<span class="dim fs-xs" style="margin-left:6px">You have ${Math.floor(g.p.gold)}g.</span>`}</div>
    <div class="dim fs-xs">Once it is yours, clear it and build, in three stages each, from planks, bars and hides:</div>
    <ul class="fs-xs" style="margin:4px 0 0 16px;padding:0">${list}</ul>`;
}

function buildHtml(g: Game): string {
  const h = g.s.homestead!;
  const rows = STRUCTS.map((s) => {
    const lv = h.lv[s.id] ?? 0;
    const cur = lv ? s.levels[lv - 1] : null;
    const nx = nextLevel(g, s.id);
    const why = buildBlock(g, s.id);
    const pips = Array.from({ length: s.levels.length }, (_, i) => `<span style="color:${i < lv ? '#ffcf6a' : '#4a4030'}">◆</span>`).join('');
    const now = cur ? `<div class="fs-xs">${cur.does}</div>` : `<div class="dim fs-xs">${s.blurb}</div>`;
    const next = nx
      ? `<div class="fs-xs" style="margin-top:3px"><span class="dim">Next: <b>${nx.name}</b> — ${nx.does}</span><br>${costHtml(g, s.id)}</div>`
      : '<div class="fs-xs" style="color:#ffcf6a;margin-top:3px">Fully built.</div>';
    const btn = nx ? `<button data-build="${s.id}" ${why ? `disabled title="${why}"` : ''}>${lv ? 'Upgrade' : 'Build'}</button>` : '';
    return `<div class="recipe" style="align-items:flex-start"><span class="ic">${s.icon}</span><div style="flex:1"><b>${cur ? cur.name : `${s.levels[0].name}`}</b> ${pips}${cur ? '' : ' <span class="dim">— staked out</span>'}${now}${next}</div>${btn}</div>`;
  }).join('');
  return `${rows}<p class="dim fs-xs">Materials come from your bags first, then from the storehouse. The homestead's level is the sum of its structures' stages.</p>${upgradesHtml(g)}${hearthHtml(g)}${visitsHtml(g)}`;
}

/** Homestead 5: a cost line (gold and goods, red when short). */
function costLine(g: Game, gold: number, mats: { id: string; qty: number }[]): string {
  return [`<span style="color:${g.p.gold >= gold ? '#ffd700' : '#ff8080'}">${gold}g</span>`, ...mats.map((m) => `<span style="color:${haveForBuild(g, m.id) >= m.qty ? '#cfe8b0' : '#ff8080'}" title="${MAT[m.id].name}: you have ${haveForBuild(g, m.id)} (bags and storehouse)">${MAT[m.id].icon} ${m.qty} ${MAT[m.id].name}</span>`)].join(' · ');
}

/** Homestead 5: the croft upgrades, built once each. */
function upgradesHtml(g: Game): string {
  const h = g.s.homestead!;
  const rows = UPGRADES.map((u) => {
    const built = hasUpgrade(h, u.id);
    const why = upgradeBlock(g, u.id);
    const body = built ? `<div class="fs-xs" style="color:#ffcf6a">Built. ${u.does}</div>` : `<div class="dim fs-xs">${u.blurb} ${u.does}</div><div class="fs-xs" style="margin-top:3px">${costLine(g, u.gold, u.mats)} · <span class="dim">Cultivation ${u.level}</span></div>`;
    return `<div class="recipe" style="align-items:flex-start"><span class="ic">${u.icon}</span><div style="flex:1"><b>${u.name}</b>${body}</div>${built ? '' : `<button data-upgrade="${u.id}" ${why ? `disabled title="${why}"` : ''}>Build</button>`}</div>`;
  }).join('');
  return `<div style="margin:8px 0 4px;color:#e8d8a8">🛠 Croft upgrades</div>${rows}`;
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
      return `<div class="recipe ${picked ? 'on' : ''}" style="${picked ? 'outline:1px solid #ffcf6a;' : ''}"><span class="ic">${d ? d.icon : '⬚'}</span><div style="flex:1">${d ? `<b>${d.name}</b>` : '<span class="dim">Bare ground</span>'} <span class="dim fs-xs">· ${DECOR_PADS[i].name}</span></div>${move}<button data-decpad="${i}" ${picked ? 'disabled' : ''}>${picked ? 'Picked' : 'Pick'}</button></div>`;
    })
    .join('');
  const here = spots[pad];
  const kinds = DECORS.map((d) => {
    const why = decorBlock(g, d.id, pad);
    return `<div class="recipe" style="align-items:flex-start"><span class="ic">${d.icon}</span><div style="flex:1"><b>${d.name}</b> <span class="dim fs-xs">· charm ${d.charm}</span><div class="dim fs-xs">${d.blurb}</div><div class="fs-xs" style="margin-top:3px">${costLine(g, d.gold, d.mats)}</div></div><button data-decor="${d.id}" ${why ? `disabled title="${why}"` : ''}>${here ? 'Replace' : 'Set up'}</button></div>`;
  }).join('');
  const admired = h.admired ? ` Passers-by have stopped to admire it ${h.admired} time${h.admired === 1 ? '' : 's'}.` : '';
  return `<div class="dim fs-xs" style="margin-bottom:6px">Charm ${charm}: friends call ${charm ? `about ${Math.round(CHARM_VISIT * charm * 100)}% more often, and passers-by stop at the gate stall more readily` : 'as often as ever'}. Each kind counts once.${admired}</div>
    ${spotRows}
    <div style="margin:10px 0 4px;color:#e8d8a8">Set up ${DECOR_PADS[pad].name}</div>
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
  return `<div style="margin:8px 0 4px;color:#ffc890">${b.icon} The hearth</div>
    <div class="recipe"><span class="ic">🔥</span><div style="flex:1">${b.name}: <b>+${b.buff.value}% xp</b> for ${Math.round(b.buff.dur / 60)} min, once a day. Resting inside the fence heals ${['', 'twice', 'three times', 'four times'][lv]} as fast.<div class="dim fs-xs">${done ? `Rested today. The fire is laid again in ${fmtDuration(homefireIn(g))}.` : 'The fire is laid.'}${nextTier ? ` A homestead of level ${nextTier.from} burns warmer.` : ''}</div></div><button id="hs-rest" ${done ? 'disabled' : ''}>Rest</button></div>`;
}

function visitsHtml(g: Game): string {
  const h = g.s.homestead!;
  if (!h.visits) return '<p class="dim fs-xs">No one has come calling yet. Friends among the adventurers stop by a place with something built on it.</p>';
  const last = h.last ? ` The last to call was <b>${h.last.name}</b>, ${fmtDuration(Math.max(0, g.now - h.last.t))} ago.` : '';
  return `<p class="dim fs-xs">Adventurers have called ${h.visits} time${h.visits === 1 ? '' : 's'}.${last}</p>`;
}

function smokeHtml(g: Game): string {
  const v = rackView(g);
  if (!v) return '<p class="dim">Build a drying rack first (Build tab).</p>';
  const ready = v.ready.reduce((t, r) => t + r.qty, 0);
  const hanging = v.rec
    ? `<div class="recipe"><span class="ic">${MAT[v.rec.raw].icon}</span><div style="flex:1">${v.hanging} × ${MAT[v.rec.out].name} smoking <span class="dim">— next in ${fmtDuration(Math.ceil(v.nextIn))}, all in ${fmtDuration(Math.ceil(v.nextIn + (v.hanging - 1) * v.secs))}</span></div></div>`
    : '<p class="dim fs-xs">Nothing hangs over the fire.</p>';
  const readyRows = v.ready.length
    ? v.ready.map((r) => `<div class="recipe"><span class="ic">${MAT[r.id].icon}</span><div style="flex:1">${r.qty} × ${MAT[r.id].name} <span class="dim">ready · about ${carterPrice(g, r.id)}g each at the Trading Post</span></div></div>`).join('')
    : '';
  const hangs = SMOKE_RECIPES.map((r) => {
    const why = hangBlock(g, r.raw);
    const have = haveForBuild(g, r.raw);
    const locked = v.lv < r.lvl || g.level('cooking') < r.cook;
    return `<div class="recipe ${locked ? 'locked' : ''}"><span class="ic">${MAT[r.raw].icon}</span><div style="flex:1">${r.per > 1 ? `${r.per} ` : ''}${MAT[r.raw].name} → ${MAT[r.out].name}<div class="dim fs-xs">${locked ? why : `you have ${have}`}</div></div><button data-hang="${r.raw}" ${why ? `disabled title="${why}"` : ''}>Hang all</button></div>`;
  }).join('');
  return `<div class="dim fs-xs" style="margin-bottom:6px">The rack holds ${v.size} portions (${v.room} free) and smokes one every ${fmtDuration(v.secs)}, while you are away too. What is smoked waits on the rack.</div>
    ${hanging}${readyRows}
    <div class="row" style="margin:6px 0"><button id="hs-take" ${ready ? '' : 'disabled'}>Take down (${ready})</button><button id="hs-cart" ${ready ? '' : 'disabled'} title="A carter takes it to the Trading Post and lists it at the going price">Send to the Trading Post</button></div>
    ${hangs}
    <p class="dim fs-xs">One kind hangs at a time. Raw catches come from your bags first, then from the storehouse. Taking food down teaches a little Cooking.</p>`;
}

function storeHtml(g: Game): string {
  const h = g.s.homestead!;
  const cap = storeKinds(g);
  if (!cap) return '<p class="dim">Build a timber shed first (Build tab).</p>';
  const ids = Object.keys(h.store).sort((a, b) => MAT[a].name.localeCompare(MAT[b].name));
  const rows = ids
    .map((id) => `<div class="recipe"><span class="ic">${MAT[id].icon}</span><div style="flex:1">${MAT[id].name} <span class="dim">× ${h.store[id]}</span></div><button data-take="${id}" data-n="10">Take 10</button><button data-take="${id}">Take all</button></div>`)
    .join('');
  const more = STORE_KINDS.findIndex((k) => k > cap);
  return `<div class="row" style="margin-bottom:6px"><span class="dim fs-xs" style="flex:1">${ids.length}/${cap} kinds${more > 0 ? ` (${STORE_KINDS[more]} at the next stage)` : ''} · no stack limit to speak of</span><button id="hs-storeall">Store all goods</button></div>
    ${rows || '<p class="dim fs-xs">Empty. Click a material in your bags to store it here.</p>'}
    <p class="dim fs-xs">Kept apart from the Vault. Building and the smokehouse draw on it directly.</p>`;
}

function trophyHtml(g: Game): string {
  const lv = g.s.homestead?.lv.trophywall ?? 0;
  if (!lv) return '<p class="dim">Raise a trophy post first (Build tab).</p>';
  const mounted = new Set(mountedTrophies(g.s).map((t) => t.id));
  const slots = TROPHY_SLOTS[lv];
  // Quests Q5: a piece waiting for a hook picks the one it takes (UI only); a stale pick is dropped
  if (swapIn && (mounted.has(swapIn) || !pieceEarned(g.s, swapIn))) swapIn = null;
  const row = (t: WallPiece, keepsake: boolean) => {
    const earned = pieceEarned(g.s, t.id);
    if (keepsake && !earned) return '';
    const on = mounted.has(t.id);
    const state = on ? '<span style="color:#ffcf6a">on the wall</span>' : earned ? '<span class="dim">no room on the wall</span>' : `<span class="dim">${t.how}</span>`;
    const btn = on && swapIn ? `<button data-wallout="${t.id}">Take down for the ${WALL_PIECE[swapIn].name}</button>` : !on && earned ? (swapIn === t.id ? '<button data-wallpick="">Keep it down</button>' : `<button data-wallpick="${t.id}">Hang it…</button>`) : '';
    return `<div class="recipe ${earned ? '' : 'locked'}"><span class="ic">${earned ? t.icon : '❔'}</span><div style="flex:1">${earned ? t.name : 'An empty hook'}${keepsake ? ' <span class="dim fs-xs">keepsake</span>' : ''}<div class="fs-xs">${state}</div></div>${btn}</div>`;
  };
  const rows = TROPHIES.map((t) => row(t, false)).join('') + KEEPSAKES.map((k) => row(k, true)).join('');
  const next = TROPHY_SLOTS[lv + 1];
  const pick = swapIn ? `<div class="fs-xs" style="color:#ffcf6a;margin-bottom:6px">Pick the piece the ${WALL_PIECE[swapIn].name} takes the place of.</div>` : '';
  return `<div class="dim fs-xs" style="margin-bottom:6px">${mounted.size}/${slots} mounted${next ? ` (${next} at the next stage)` : ''} · each trophy or keepsake on the wall: +${TROPHY_XP}% xp (now +${mounted.size * TROPHY_XP}%). Deeds and quests earn them; the wall hangs the first it has room for, and you can swap any piece for another.</div>${pick}${rows}`;
}

/** Gathering 2: the curio shelf under the trophy wall (lore.ts): a row per trade, a full row a small lasting bonus. */
function curiosHtml(g: Game): string {
  const lv = g.s.homestead?.lv.trophywall ?? 0;
  if (!lv) return '<p class="dim">Raise a trophy post first (Build tab): the curio shelf hangs under it.</p>';
  const shelf = shelfOf(g.s);
  const slots = shelfSlots(g.s);
  const found = new Set(g.p.lore?.found ?? []);
  const rows = SHELF_SKILLS.map((skill) => {
    const done = setComplete(g.s, skill);
    const head = `<div style="margin:8px 0 2px;color:${done ? LORE_COLOR : '#cfc6b0'}">${SKILL_BY_ID[skill].icon} ${SET_NAMES[skill]} <span class="${done ? '' : 'dim '}fs-xs">· ${done ? `complete: ${setBonusLine(skill)}` : `all four: ${setBonusLine(skill)}`}</span></div>`;
    const items = setCurios(skill)
      .map((id) => {
        const c = MAT[id];
        const l = LORE_BY_CURIO[id];
        const on = shelf.includes(id);
        const have = countMat(g.p.inv, id) + (g.s.homestead?.store[id] ?? 0);
        const known = on || have > 0 || found.has(id);
        const why = on ? '' : shelfBlock(g, id);
        const state = on
          ? '<span style="color:#ffcf6a">on the shelf</span>'
          : have
            ? `<span class="good">you have ${have}</span>`
            : known
              ? '<span class="dim">found before: none in your bags</span>'
              : `<span class="dim">not found yet: it turns up ${l.at}</span>`;
        const btn = on ? `<button data-unshelf="${id}">Take down</button>` : have ? `<button data-shelf="${id}" ${why ? `disabled title="${why}"` : ''}>Set on shelf</button>` : '';
        return `<div class="recipe ${known ? '' : 'locked'}"><span class="ic">${known ? c.icon : `<span class="lore-unk">${c.icon}</span>`}</span><div style="flex:1">${known ? c.name : 'An unknown curio'}<div class="fs-xs">${state}</div></div>${btn}</div>`;
      })
      .join('');
    return head + items;
  }).join('');
  return `<div class="dim fs-xs" style="margin-bottom:6px">${shelf.length}/${slots} on the shelf${slots < SHELF_SLOTS[SHELF_SLOTS.length - 1] ? ` (${SHELF_SLOTS[lv + 1]} with the next stage of the wall)` : ''}. Curios turn up while gathering, in the crop rows and in your snares; each trade's four curios on the shelf give that trade a small lasting bonus. Visitors notice them.</div>${rows}`;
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
        return `<div class="recipe"><span class="ic">🟫</span><div style="flex:1">Bed ${b.i + 1} <span class="dim">— tilled and empty</span></div>${sow}</div>`;
      }
      const state = b.ripe ? '<span style="color:#cfe8b0">ripe</span>' : `<span class="dim">${Math.floor(b.pct * 100)}% · ripe in ${fmtDuration(Math.ceil(b.left))}</span>`;
      return `<div class="recipe"><span class="ic">${MAT[b.crop.id].icon}</span><div style="flex:1">Bed ${b.i + 1}: ${b.crop.name} ${state}</div>${b.ripe ? `<button data-harvest="${b.i}">Harvest</button>` : ''}</div>`;
    })
    .join('');
  const sowAllBtns = empty && seeds.length ? seeds.map((c) => `<button data-sowall="${c.seed}">Sow ${MAT[c.id].icon} in every empty bed</button>`).join('') : '';
  return `<div class="dim fs-xs" style="margin-bottom:6px">${GARDEN_BEDS.length} beds in the yard. What you sow grows while you are away too, and waits ripe in the ground. Seeds come from your bags, then the storehouse.</div>
    ${rows}
    <div class="row" style="margin:6px 0;flex-wrap:wrap;gap:4px"><button id="hs-harvest" ${ripe ? '' : 'disabled'}>Harvest all (${ripe})</button>${sowAllBtns}</div>
    ${empty && !seeds.length ? '<p class="dim fs-xs">You have no seeds you can sow. The General Goods sells them.</p>' : ''}
    ${empty && countMat(g.p.inv, 'ware_seedpot') ? '<p class="dim fs-xs">Seedpots are for the Tilled Field: the beds take bare seed.</p>' : ''}
    ${hiveHtml(g)}
    ${coopHtml(g)}
    ${stallHtml(g)}`;
}

function hiveHtml(g: Game): string {
  const head = '<div style="margin:10px 0 4px;color:#f0b030">🐝 The beehive</div>';
  const v = hiveView(g);
  if (!v) {
    const why = hiveBlock(g);
    const cost = [`<span style="color:${g.p.gold >= HIVE_COST.gold ? '#ffd700' : '#ff8080'}">${HIVE_COST.gold}g</span>`, ...HIVE_COST.mats.map((m) => `<span style="color:${haveForBuild(g, m.id) >= m.qty ? '#cfe8b0' : '#ff8080'}">${MAT[m.id].icon} ${m.qty} ${MAT[m.id].name}</span>`)].join(' · ');
    return `${head}<div class="recipe"><span class="ic">🐝</span><div style="flex:1">A straw skep on a stand beside the beds. Bees fill combs while you are away, faster with every bed sown.<div class="fs-xs">${cost}</div></div><button id="hs-hive" ${why ? `disabled title="${why}"` : ''}>Set up</button></div>`;
  }
  const state = v.combs >= v.cap ? '<span style="color:#cfe8b0">full: the bees rest until you take some</span>' : `<span class="dim">next comb in ${fmtDuration(Math.ceil(v.nextIn))} · one every ${fmtDuration(Math.round(v.secs))}${v.beds ? ` (${v.beds} bed${v.beds === 1 ? '' : 's'} in bloom)` : ' (sow the beds to speed them)'}</span>`;
  return `${head}<div class="recipe"><span class="ic">🍯</span><div style="flex:1">${v.combs}/${v.cap} combs ${state}<div class="dim fs-xs">About ${Math.round(HIVE_WAX * 100)}% of combs come with beeswax. Teaches Cultivation.</div></div><button id="hs-honey" ${v.combs ? '' : 'disabled'}>Take honey</button></div>`;
}

function coopHtml(g: Game): string {
  const head = '<div style="margin:10px 0 4px;color:#f0e2c4">🐔 The hen coop</div>';
  const v = coopView(g);
  if (!v) {
    const why = coopBlock(g);
    const cost = [`<span style="color:${g.p.gold >= COOP_COST.gold ? '#ffd700' : '#ff8080'}">${COOP_COST.gold}g</span>`, ...COOP_COST.mats.map((m) => `<span style="color:${haveForBuild(g, m.id) >= m.qty ? '#cfe8b0' : '#ff8080'}">${MAT[m.id].icon} ${m.qty} ${MAT[m.id].name}</span>`)].join(' · ');
    return `${head}<div class="recipe"><span class="ic">🐔</span><div style="flex:1">A little plank coop in the yard's corner. Hens lay while you are away, faster with every bed sown for them to scratch through.<div class="fs-xs">${cost}</div></div><button id="hs-coop" ${why ? `disabled title="${why}"` : ''}>Build</button></div>`;
  }
  const state = v.eggs >= v.cap ? '<span style="color:#cfe8b0">full: the hens wait for you</span>' : `<span class="dim">next egg in ${fmtDuration(Math.ceil(v.nextIn))} · one every ${fmtDuration(Math.round(v.secs))}${v.beds ? ` (${v.beds} bed${v.beds === 1 ? '' : 's'} to scratch)` : ' (sow the beds to speed them)'}</span>`;
  const feathers = v.feathers ? ` · ${v.feathers} feather${v.feathers === 1 ? '' : 's'}` : '';
  return `${head}<div class="recipe"><span class="ic">🥚</span><div style="flex:1">${v.eggs}/${v.cap} eggs${feathers} ${state}<div class="dim fs-xs">Eggs bake well at the hearth; a feather turns up in the straw for every ${FEATHER_EGGS} eggs.${v.run ? ' The hen run keeps them busy.' : ''} Teaches Cultivation.</div></div><button id="hs-eggs" ${v.eggs || v.feathers ? '' : 'disabled'}>Collect eggs</button></div>`;
}

/** Adventurers × map 8: guests at the stall who would barter with the player standing by. */
function stallBarterBtn(g: Game): string {
  const book = barterBook(g, STALL_SITE);
  if (!book) return '';
  const who = new Set([...book.sells, ...book.buys].map((o) => o.agent.name));
  if (!who.size) return '';
  const names = [...who];
  return `<div class="row" style="margin-bottom:6px"><button id="hs-barter">Barter with ${escapeHtml(names.length > 1 ? `${names[0]} and ${names.length - 1} more` : names[0])}</button></div>`;
}

function stallHtml(g: Game): string {
  const h = g.s.homestead!;
  const st = h.stall;
  const sw = h.swapped;
  const sold = (h.sold ? ` It has sold ${h.sold.n} all told, for ${h.sold.gold}g.` : '') + (sw && sw.times ? ` Growers have swapped seed for it ${sw.times} time${sw.times === 1 ? '' : 's'}: ${sw.n} produce for ${sw.seed} seed.` : '');
  const head = `<div style="margin:10px 0 4px;color:#e8d8a8">🧺 The gate stall</div>
    <div class="dim fs-xs" style="margin-bottom:6px">Leave produce by the gate at your price. Adventurers passing by buy when it is no dearer than they think it is worth, and leave the coin in the box.${sold}</div>${stallBarterBtn(g)}`;
  if (st) {
    const sug = stallSuggest(g, st.id);
    const have = haveForBuild(g, st.id);
    return `${head}<div class="recipe"><span class="ic">${MAT[st.id].icon}</span><div style="flex:1">${st.n}/${STALL_MAX} ${MAT[st.id].name} at <b style="color:#ffd700">${st.price}g</b> each<div class="dim fs-xs">Going rate at the Trading Post: about ${sug}g.</div></div>
      <button data-price="-1" title="Lower the price">−</button><button data-price="1" title="Raise the price">+</button></div>
      <div class="row" style="gap:4px"><button data-stock="${st.id}" ${have ? '' : 'disabled'}>Add all (${have})</button><button id="hs-unstall">Take it back</button></div>`;
  }
  const goods = STALL_GOODS.filter((id) => haveForBuild(g, id) > 0);
  if (!goods.length) return `${head}<p class="dim fs-xs">The stall is bare. Grow some produce (or take some honey or eggs) to set out.</p>`;
  return `${head}${goods.map((id) => `<div class="recipe"><span class="ic">${MAT[id].icon}</span><div style="flex:1">${MAT[id].name} <span class="dim">× ${haveForBuild(g, id)} · going rate about ${stallSuggest(g, id)}g</span></div><button data-stock="${id}">Set out</button></div>`).join('')}`;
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
  const row = (icon: string, body: string) => `<div class="recipe"><span class="ic">${icon}</span><div style="flex:1">${body}</div></div>`;
  const head = (text: string) => `<div style="margin:8px 0 4px;color:#e8d8a8">${text}</div>`;
  const structs = STRUCTS.map((s) => {
    const lv = h.lv[s.id] ?? 0;
    const pips = Array.from({ length: s.levels.length }, (_, i) => `<span style="color:${i < lv ? '#ffcf6a' : '#4a4030'}">◆</span>`).join('');
    return row(s.icon, lv ? `<b>${s.levels[lv - 1].name}</b> ${pips}` : `<b>${s.levels[0].name}</b> <span class="dim">Not built</span>`);
  }).join('');
  const ups = UPGRADES.filter((u) => hasUpgrade(h, u.id)).map((u) => row(u.icon, `<b>${u.name}</b>`)).join('');
  const beds = GARDEN_BEDS.map((_, i) => {
    const plot = h.garden?.[i];
    const crop = plot ? CROP[plot.crop] : undefined;
    return row(crop ? MAT[crop.id].icon : '🟫', `Bed ${i + 1}: ${crop ? crop.name : '<span class="dim">Empty</span>'}`);
  }).join('');
  const yard = (h.hive ? row('🐝', '<b>Beehive</b>') : '') + (h.coop ? row('🐔', '<b>Hen Coop</b>') : '');
  const st = h.stall;
  const stall = st ? row(MAT[st.id].icon, `${st.n} ${MAT[st.id].name} at <b style="color:#ffd700">${st.price}g</b> each`) : row('🧺', '<span class="dim">Empty</span>');
  return `<div class="croft-visit">${structs}${ups ? head('🛠 Croft upgrades') + ups : ''}${head('🌱 Garden')}${beds}${yard}${head('🧺 The gate stall')}${stall}<p class="dim fs-xs">${h.wall?.length ?? 0} on the wall · ${h.shelf?.length ?? 0} on the shelf</p></div>`;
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
  const bar = tabs.map(([id, label, on]) => `<button data-hstab="${id}" class="${tab === id ? 'on' : ''}" ${on ? '' : 'disabled'}>${label}</button>`).join(' ');
  const body = tab === 'garden' ? gardenHtml(g) : tab === 'smoke' ? smokeHtml(g) : tab === 'store' ? storeHtml(g) : tab === 'trophies' ? trophyHtml(g) : tab === 'curios' ? curiosHtml(g) : tab === 'decor' ? decorHtml(g) : buildHtml(g);
  return `${who}<div class="row" style="flex-wrap:wrap;gap:4px;margin-bottom:8px">${bar}</div>${body}`;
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
  el.querySelectorAll<HTMLElement>('[data-hstab]').forEach((b) => (b.onclick = () => ((tab = b.dataset.hstab as typeof tab), refresh())));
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
