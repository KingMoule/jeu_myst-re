// The Contract Board's window: what can be handed in now, then the contracts by time left, gear orders, the Moot's and
// the gathering's cards, the realm's needs (needsboard.ts), the patrons, and last what the board is (words folded away).
// contracts.css is layout only.
import './contracts.css';
import './soot.css';
import { act } from '../../game/ops';
import { escapeHtml, fmtDuration, fmtGold, fmtNum } from '../../core/util';
import { MAT } from '../../data/items';
import { SKILL_BY_ID } from '../../data/skills';
import { coinHtml, plural, urgentSummary } from '../text';
import type { BoardTab, Slates } from '../slates';
import { emptyHtml, gearIcon, gearName, goodCell, goodIcon, headHtml, plainCell, rowHtml, sectHtml, slipHtml, tagHtml } from '../kit/kit';
import { countMat } from '../../game/inventory';
import { GATHER_KINDS, GATHER_PLAYER_CAP, GATHER_REACH, SPONSOR_FEE, SPONSOR_TIER, currentGathering, playerGiftRep, playerGiftRoom, playerGiftThanks, sponsorBlock, sponsorName, sponsorWait } from '../../game/gatherings';
import { TITLE_PERKS, perkText, playerXp, GRAND_PATRON, PATRONS, PATRON_BY_ID, REP_GEAR, REP_TIERS, SECRET_TIER, TITLE_TIER, bestGearCandidate, contractRep, isJewel, matchingListings, playerTitle, rivalCost, gearTitle, grandEndsAt, patronFavourite, patronSecret, patronTier, playerGearReward, playerReward, repOf, repTier, type Contract, type GearContract } from '../../game/contracts';
import { NEEDS_ABOUT, bindNeedsBoard, haveHtml, needsBoardHtml, readyNeeds, whoWhen } from '../needsboard';
import { bindHuntBoard, huntBoardHtml } from '../huntboard';
import { $ } from './shared';
import type { UI } from '../ui';
import { signs } from '../kit/signs';
import { dress } from '../cut/sheets';
import { contracts } from '../cut/sheets/contracts';

const GEAR_ABOUT = 'Patrons want equipment, crafted or found. Hand in a piece from your bags; it earns more standing than a delivery of goods. Rings and amulets cannot be forged: find them, or buy one on the market.';

/** What the player remembers of this window's view: whether the words about the board are unfolded. */
const view = { about: false };

export function grandHtml(ui: UI): string {
  const g = ui.g;
  const gc = g.s.contracts.grand;
  // (R2-live: the Moot does not sit on a realm's page)
  if (!gc || g.sim.mirrored) return '';
  const left = Math.max(0, grandEndsAt(gc) - g.now);
  const lines = gc.lines
    .map((l) => {
      const have = countMat(g.p.inv, l.mat);
      const full = l.got >= l.qty;
      return rowHtml({
        pic: goodCell(l.mat),
        name: `${escapeHtml(MAT[l.mat].name)} ${haveHtml(l.got, l.qty)}${full || !have ? '' : ` <span class="k-n">${fmtNum(have)} in your bags</span>`}`,
        small: `<div class="bar thin ct-standing"><i style="width:${Math.round(Math.min(1, l.got / l.qty) * 100)}%"></i></div>`,
        acts: gc.done || full || have <= 0 ? '' : `<button data-gd="${l.mat}" class="primary">Deliver</button>`,
        tip: ui.regTip(() => ui.matTip(l.mat)),
      });
    })
    .join('');
  const reward = `${fmtGold(gc.gold)} + ${gc.reward.map((r) => `${r.qty} ${goodIcon(r.mat)} ${escapeHtml(MAT[r.mat].name)}`).join(', ')} + standing with every patron`;
  return `<div class="card ct-moot">
    <div class="ct-head"><b class="gold">Grand Contract of ${escapeHtml(GRAND_PATRON)}</b><span class="k-n">${gc.done ? 'Completed — a new order next week, in' : 'Closes in'} ${fmtDuration(left)}</span></div>
    <div class="dim fs-xs">A standing weekly order. Deliver piece by piece; the reward is paid when every line is full.</div>
    ${lines}
    <div class="ct-foot fs-xs">Reward: <span class="gold">${reward}</span></div></div>`;
}

/** The patron gathering announced or under way, with gift buttons. */
export function gatheringHtml(ui: UI): string {
  const g = ui.g;
  // (R2-live: no gatherings, and none to sponsor, on a realm's page)
  if (g.sim.mirrored) return '';
  const G = currentGathering(g.s);
  const C = g.s.contracts;
  if (!G) {
    const last = C.gatherLog?.[0];
    const next = C.gatherNextAt !== undefined ? Math.max(0, C.gatherNextAt - g.now) : 0;
    const lk = last ? GATHER_KINDS[last.patron] : null;
    const info = !last && !next ? '' : `<div class="dim fs-xs ct-gap">${lk && last ? `Last gathering: ${lk.icon} the ${escapeHtml(lk.name)} (${plural(last.guests, 'guest')}${last.top ? `, ${escapeHtml(last.top)} toasted` : ''}${last.sponsor ? `, sponsored by ${escapeHtml(last.sponsor)}` : ''}). ` : ''}${next ? `The next patron gathering is due in about ${fmtDuration(next)}.` : ''}</div>`;
    return info + sponsorHtml(ui);
  }
  const k = GATHER_KINDS[G.patron];
  const P = PATRON_BY_ID[G.patron];
  const open = g.now >= G.at;
  const near = !g.delve && Math.hypot(g.p.x - G.x - 0.5, g.p.y - G.y - 0.5) <= GATHER_REACH;
  const room = playerGiftRoom(G);
  const here = G.came.includes('player');
  const lines = k.wants
    .map((m) => {
      const have = countMat(g.p.inv, m);
      const q = Math.min(have, room);
      const prev = q > 0 ? `+${playerGiftRep(g.s, G, m, q)} standing, +${fmtGold(playerGiftThanks(g.s, G, m, q))}` : '';
      return rowHtml({
        pic: goodCell(m),
        name: `${escapeHtml(MAT[m].name)}${m === k.special ? ` ${tagHtml('prized', 'gold')}` : ''}`,
        small: `<div class="k-n">(in bags: ${fmtNum(have)})</div>${prev ? `<div class="good fs-xs">${prev}</div>` : ''}`,
        acts: open && near && q > 0 ? `<button data-gg="${m}" class="primary">Give ${q}</button>` : '',
        tip: ui.regTip(() => ui.matTip(m)),
      });
    })
    .join('');
  const when = open ? `Ends in ${fmtDuration(Math.max(0, G.ends - g.now))}` : `Begins in ${fmtDuration(Math.max(0, G.at - g.now))}`;
  return `<div class="card ct-host" style="--tc:${k.color}">
    <div class="ct-head"><b style="color:${k.color}">${k.icon} The ${escapeHtml(k.name)} — hosted by ${escapeHtml(P.name)}${G.sponsor ? `<span class="k-n"> · sponsored by ${escapeHtml(G.sponsor === 'player' ? 'you' : sponsorName(g, G) ?? 'an adventurer')}</span>` : ''}</b><span class="k-n">${when}</span></div>
    <div class="dim fs-xs">${escapeHtml(k.purpose)} Guests gather beside this board. Coming earns a little standing; gifts earn more and a small thank-you (up to ${GATHER_PLAYER_CAP} gifts each). The most generous guest is toasted at the end.</div>
    <div class="fs-xs">${G.came.length} guest${G.came.length === 1 ? '' : 's'} so far${here ? ` · <span class="good">you are here</span>` : ''}${G.by.player ? ` · you gave ${G.by.player}` : ''}${open && !near ? ' · <span class="bad">come closer to give</span>' : ''}</div>
    ${lines}</div>`;
}

/** Sponsor a gathering: one button per patron the player stands well enough with. */
export function sponsorHtml(ui: UI): string {
  const g = ui.g;
  const able = PATRONS.filter((p) => repTier(repOf(g.s, p.id)) >= SPONSOR_TIER && GATHER_KINDS[p.id]);
  if (!able.length) return `<div class="dim fs-xs ct-gap">Reach ${REP_TIERS[SPONSOR_TIER].name} standing with a patron to sponsor one of their gatherings.</div>`;
  const wait = sponsorWait(g.s);
  const btns = able
    .map((p) => {
      const k = GATHER_KINDS[p.id];
      const why = sponsorBlock(g, p.id);
      return `<button data-gsp="${p.id}" ${why ? `disabled title="${escapeHtml(why)}"` : ''} class="small">${k.icon} ${escapeHtml(k.name)}</button>`;
    })
    .join('');
  return `<div class="ct-gap"><div class="dim fs-xs">Sponsor a gathering: pay <span class="gold">${fmtGold(SPONSOR_FEE)}</span> and the host calls it within minutes. Sponsors earn standing, and guests remember who paid.${wait > 0 ? ` <span class="bad">Again in ${fmtDuration(wait)}.</span>` : ''}</div><div class="ct-acts">${btns}</div></div>`;
}

/** What a delivery pays: gold over experience. */
const payHtml = (gold: number, under: string): string => `<div class="ct-pay"><div class="gold ct-gold">${coinHtml(gold)}</div><div class="dim fs-xs">${under}</div></div>`;

/** The orders for gear, by time left: those a piece in the bags answers, and the rest. */
function gearOrders(ui: UI): { ready: string[]; rest: string[] } {
  const g = ui.g;
  const list = (g.s.contracts.gear ?? []).slice().sort((a, b) => a.expiresAt - b.expiresAt);
  const out: { ready: string[]; rest: string[] } = { ready: [], rest: [] };
  for (const gc of list) {
    const cand = bestGearCandidate(g, gc);
    const pt = REP_TIERS[patronTier(g.s, gc.patron)];
    const tip = cand ? ui.regTip(() => ui.itemTip(cand.item, `<div class="dim k-part">This is what you would hand in (the least valuable match in your bags).</div>`)) : '';
    const left = Math.max(0, gc.expiresAt - g.now);
    (cand ? out.ready : out.rest).push(rowHtml({
      pic: plainCell(gearIcon(gc.base), gearTitle(gc)),
      name: slipHtml(gearTitle(gc), gc.minRarity),
      small: `${cand ? `<div class="fs-xs good">Will hand in: ${gearName(cand.item)}</div>` : ''}${whoWhen(`for <span title="You are ${pt.name} to them">${escapeHtml(gc.patron)}</span>`, `${fmtDuration(left)} left${rivalHtml(ui, gc.patron, REP_GEAR)}${cand ? '' : marketHint(ui, gc)}`)}`,
      right: payHtml(playerGearReward(g.s, gc), `+${fmtNum(playerXp(g.s, gc.patron, gc.xp))} ${SKILL_BY_ID[gc.skill].name} xp`),
      acts: cand ? `<button data-gco="${gc.id}" class="primary">Hand in</button>` : '',
      tip,
    }));
  }
  return out;
}

/** " · Pell −3" when a delivery for this patron would cool their rival. */
export function rivalHtml(ui: UI, patron: string, pts: number): string {
  const rc = rivalCost(ui.g.s, patron, pts);
  return rc && rc.pts > 0 ? ` · <span title="Their rival cools a little; you never drop below a rank you have reached.">${escapeHtml(rc.name)} −${rc.pts}</span>` : '';
}

/** For jewellery orders: how many matching pieces are for sale. */
export function marketHint(ui: UI, gc: GearContract): string {
  if (!isJewel(gc.base)) return '';
  const ls = matchingListings(ui.g.s, gc).filter((l) => l.seller !== 'player');
  if (!ls.length) return '';
  const cheapest = Math.min(...ls.map((l) => l.price));
  return ` <span class="dim">(${ls.length} on the market, from ${fmtGold(cheapest)})</span>`;
}

export function patronsHtml(ui: UI): string {
  const g = ui.g;
  const rows = PATRONS.map((p) => {
    const pts = repOf(g.s, p.id);
    const t = repTier(pts);
    const T = REP_TIERS[t];
    const next = REP_TIERS[t + 1];
    const prog = next ? `${fmtNum(pts)} / ${fmtNum(next.at)}` : `${fmtNum(pts)}`;
    const toNext = next ? Math.min(1, Math.max(0, (pts - T.at) / (next.at - T.at))) : 1;
    const sec = patronSecret(p.id);
    const fav = patronFavourite(g.s, p.id);
    const worn = g.s.contracts.title === p.id && t >= TITLE_TIER;
    // (R2-live: the host's perk is about gatherings, which a realm's page does not have)
    const perk = TITLE_PERKS[p.id] && !(g.sim.mirrored && TITLE_PERKS[p.id] === 'host') ? perkText(p.id) : '';
    // (the row names their rival, and what their regard grants, each a word; its tooltip tells it)
    const grants = (at: number, what: string) => `<div${t >= at ? ' class="gold"' : ''}>${t >= at ? '✦' : '🔒'} ${what}${t >= at ? '' : ` <span class="dim">(at ${REP_TIERS[at].name})</span>`}</div>`;
    const tip = ui.regTip(() => `<div class="nm">${escapeHtml(p.name)}</div>${grants(TITLE_TIER, `Title: ${escapeHtml(p.title)}`)}${perk ? `<div>Title perk: ${escapeHtml(perk)}.${t >= TITLE_TIER ? ' <span class="dim">It applies whether or not you wear the title.</span>' : ''}</div>` : ''}${sec ? grants(SECRET_TIER, `Secret: ${escapeHtml(sec.name)}`) : ''}`);
    const extra = [
      `Rival: ${escapeHtml(PATRON_BY_ID[p.rival]?.name ?? '?')}`,
      t >= TITLE_TIER ? `<span class="gold">✦ ${escapeHtml(p.title)}</span>` : '<span>🔒 Title</span>',
      perk ? `<span${t >= TITLE_TIER ? ' class="gold"' : ''}>${t >= TITLE_TIER ? '✦' : '🔒'} Perk</span>` : '',
      sec ? `<span${t >= SECRET_TIER ? ' class="gold"' : ''}>${t >= SECRET_TIER ? '✦' : '🔒'} Secret</span>` : '',
      fav ? `Favourite: ${escapeHtml(fav.a.name)}` : '',
    ].filter(Boolean).join(' · ');
    return rowHtml({
      pic: GATHER_KINDS[p.id]?.icon ?? '📜',
      name: escapeHtml(p.name),
      small: `<div class="bar thin ct-standing" style="--fill:${T.color}"><i style="width:${Math.round(toNext * 100)}%"></i></div><div class="k-n">${extra}</div>`,
      right: `<div class="ct-pay fs-xs"><div><span style="color:${T.color}">${T.name}</span> <span class="dim">${prog}</span></div>${T.bonus ? `<div class="dim">+${Math.round(T.bonus * 100)}%</div>` : ''}</div>`,
      acts: t >= TITLE_TIER ? `<button class="small" data-title="${worn ? '' : p.id}">${worn ? 'Take off' : 'Wear'}</button>` : '',
      tip,
    });
  }).join('');
  const ttl = playerTitle(g.s);
  const lost = g.s.contracts.rivalLost ?? 0;
  return `<details id="cpat" class="ct-fold" ${ui.patronsOpen ? 'open' : ''}><summary class="dim">Patron standing${ttl ? ` · <span class="gold">✦ ${escapeHtml(ttl)}</span>` : ''}</summary>
    <div class="dim fs-xs ct-gap">Deliveries earn a patron's regard. Regard raises their rewards to you, trusted patrons send personal commissions for finer goods and share a trade secret, and those who hold you ${REP_TIERS[TITLE_TIER].name} grant a title you may wear. Every patron has a rival who cools a little when you work for the other — never below a rank you have already reached. Other adventurers court them too.${lost ? ` Standing lost to rivalries so far: ${fmtNum(lost)}.` : ''}</div>${rows}</details>`;
}

/** The slates' module, the first time the town's board is open (like the card, it brings the residents' words). */
export async function loadSlates(ui: UI) {
  const { Slates } = await import('../slates');
  ui.slates ??= new Slates(ui.g);
  ui.dirty.station = true;
}

export function bindBoardTabs(ui: UI, el: HTMLElement) {
  el.querySelectorAll<HTMLElement>('[data-bt]').forEach((b) => (b.onclick = () => ((ui.boardTab = b.dataset.bt as BoardTab), (ui.slateDrawn = ''), ui.hideTip(), ui.renderContracts())));
}

const boardHead = (sub: string): string => headHtml({ crest: '📜', title: 'Contract Board', sub });

/** Kit's or the wardens' slate in the board's window. */
export function renderSlate(ui: UI, slates: Slates, sub: string, tabs: string) {
  const tab = ui.boardTab as Exclude<BoardTab, 'notices'>;
  const body = tabs + slates.html(tab);
  const win = $('#station');
  if (ui.slateDrawn && (slates.held || body === ui.slateDrawn)) {
    // (the slate stays as it is, so no row moves and no open list shuts: only the title's count runs on)
    const count = $('.sub', win);
    if (count) count.innerHTML = signs(sub);
    return;
  }
  const el = ui.stationShell(boardHead(sub), body);
  el.classList.add('soot');
  dress(el, contracts);
  ui.slateDrawn = body;
  bindBoardTabs(ui, el);
  slates.bind(el, tab, () => ((ui.slateDrawn = ''), ui.renderContracts()));
}

/** A townsperson's (or a patron's own) contract. */
function contractRowHtml(ui: UI, c: Contract): string {
  const g = ui.g;
  const have = countMat(g.p.inv, c.mat);
  const left = Math.max(0, c.expiresAt - g.now);
  const pt = REP_TIERS[patronTier(g.s, c.patron)];
  const tip = ui.regTip(() => ui.matTip(c.mat, `<div class="k-part">For ${escapeHtml(c.patron)}, to whom you are <span style="color:${pt.color}">${pt.name}</span>${c.why ? `, ${c.from ? 'to ' : ''}${escapeHtml(c.why)}` : ''}.</div>`));
  const tag = c.forYou ? ` ${tagHtml('Commission', 'gold')}` : c.from ? ` ${tagHtml('<span class="warn">Urgent</span>', '', `To ${c.why ?? 'help'}`)}` : '';
  return rowHtml({
    pic: goodCell(c.mat),
    name: `${escapeHtml(MAT[c.mat].name)} ${haveHtml(have, c.qty)}${tag}`,
    small: whoWhen(`for ${escapeHtml(c.patron)}`, `${left < 300 ? `<span class="warn">${fmtDuration(left)} left</span>` : `${fmtDuration(left)} left`}${rivalHtml(ui, c.patron, contractRep(c))}`),
    right: payHtml(playerReward(g.s, c), `+${fmtNum(playerXp(g.s, c.patron, c.xp))} ${SKILL_BY_ID[c.skill].name} xp`),
    acts: have >= c.qty ? `<button data-ct="${c.id}" class="primary">Deliver</button>` : '',
    tip,
  });
}

export function renderContracts(ui: UI) {
  const g = ui.g;
  // (only the town with residents has slates beside the notices: its board is the one Kit answers at)
  const theirs = g.nearSeat('courier', 4.5);
  if (theirs && !ui.slates) void loadSlates(ui);
  const slates = theirs ? ui.slates : null;
  const C = g.s.contracts;
  const urg = urgentSummary(C.open, g.now);
  const sub = `<span>${C.byPlayer} delivered by you</span> · <span>${C.fulfilled} in all</span>${urg ? ` · <span class="warn">${urg}</span>` : ''}`;
  // (slates.ts draws the tabs, so none before it is here)
  const tabs = slates?.tabsHtml(ui.boardTab) ?? '';
  if (slates && ui.boardTab !== 'notices') return renderSlate(ui, slates, sub, tabs);
  // what can be handed in now stands first; each list by time left
  const open = C.open.slice().sort((a, b) => a.expiresAt - b.expiresAt);
  const ready = open.filter((c) => countMat(g.p.inv, c.mat) >= c.qty);
  const rest = open.filter((c) => !ready.includes(c));
  const gear = gearOrders(ui);
  const rows = (cs: Contract[]) => cs.map((c) => contractRowHtml(ui, c));
  const can = [...rows(ready), ...gear.ready, ...readyNeeds(g)];
  const list = (title: string, rs: string[]) => (rs.length ? sectHtml(title, rs.length) + rs.join('') : '');
  const el = ui.stationShell(
    boardHead(sub),
    `${tabs}${can.length ? `<div class="card on-chalk ct-ready">${list('You can fill now', can)}</div>` : ''}${list('Contracts', rows(rest))}${open.length || gear.ready.length ? '' : emptyHtml('📜', 'The board is bare. New contracts go up every few minutes.')}
     ${list('Gear orders', gear.rest)}
     ${huntBoardHtml(g)}
     ${grandHtml(ui)}
     ${gatheringHtml(ui)}
     ${needsBoardHtml(g, true)}
     ${patronsHtml(ui)}
     <details id="cabout" class="ct-fold" ${view.about ? 'open' : ''}><summary class="dim">About the board</summary>
       <p class="dim">Contracts pinned by the townsfolk, sealed in red wax. Bring what they ask before the contract comes down — and before someone else does.</p>
       ${C.gear?.length ? `<p class="dim">${GEAR_ABOUT}</p>` : ''}
       <p class="dim">${NEEDS_ABOUT}</p></details>`,
  );
  el.classList.add('soot');
  dress(el, contracts);
  if (slates) bindBoardTabs(ui, el);
  const det = el.querySelector<HTMLDetailsElement>('#cpat');
  if (det) det.ontoggle = () => (ui.patronsOpen = det.open);
  const about = el.querySelector<HTMLDetailsElement>('#cabout');
  if (about) about.ontoggle = () => (view.about = about.open);
  bindNeedsBoard(el, g, () => {
    ui.hideTip();
    ui.dirty.station = true;
  });
  bindHuntBoard(el, g, () => {
    ui.hideTip();
    ui.dirty.station = true;
  });
  el.querySelectorAll<HTMLElement>('[data-title]').forEach(
    (b) =>
      (b.onclick = () => {
        act(g, 'setPlayerTitle', b.dataset.title!);
        ui.dirty.station = true;
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-gsp]').forEach(
    (b) =>
      (b.onclick = () => {
        const r = act(g, 'sponsorGathering', b.dataset.gsp!);
        if (!r.ok) g.toast(r.msg, 'var(--bad)');
        ui.hideTip();
        ui.dirty.station = true;
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-gg]').forEach(
    (b) =>
      (b.onclick = () => {
        const r = act(g, 'playerGive', b.dataset.gg!);
        if (!r.ok) g.toast(r.msg, 'var(--bad)');
        ui.hideTip();
        ui.dirty.station = true;
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-gd]').forEach(
    (b) =>
      (b.onclick = () => {
        const r = act(g, 'grandDeliver', b.dataset.gd!);
        if (r === 'missing') g.toast('You carry none of that.', 'var(--bad)');
        else if (r === 'none') g.toast('That part of the order is closed.', 'var(--soft)');
        ui.hideTip();
        ui.dirty.station = true;
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-gco]').forEach(
    (b) =>
      (b.onclick = () => {
        const r = act(g, 'playerGearHandIn', +b.dataset.gco!);
        if (r === 'missing') g.toast('Nothing in your bags meets that order.', 'var(--bad)');
        else if (r === 'gone') g.toast('That order has already been filled.', 'var(--soft)');
        ui.hideTip();
        ui.dirty.station = true;
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-ct]').forEach(
    (b) =>
      (b.onclick = () => {
        const r = act(g, 'playerHandIn', +b.dataset.ct!);
        if (r === 'missing') g.toast('You do not carry enough.', 'var(--bad)');
        else if (r === 'gone') g.toast('That contract has already come down.', 'var(--soft)');
        ui.hideTip();
        ui.dirty.station = true;
      }),
  );
}
