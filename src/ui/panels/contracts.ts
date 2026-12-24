import { act } from '../../game/ops';
import { escapeHtml, fmtDuration, fmtGold, fmtNum } from '../../core/util';
import { BASE, MAT, RARITY_COLORS } from '../../data/items';
import { SKILL_BY_ID } from '../../data/skills';
import { plural, urgentSummary } from '../text';
import type { BoardTab, Slates } from '../slates';
import { matIcon } from '../maticon';
import { countMat } from '../../game/inventory';
import { GATHER_KINDS, GATHER_PLAYER_CAP, GATHER_REACH, SPONSOR_FEE, SPONSOR_TIER, currentGathering, playerGiftRep, playerGiftRoom, playerGiftThanks, sponsorBlock, sponsorName, sponsorWait } from '../../game/gatherings';
import { TITLE_PERKS, perkText, playerXp, GRAND_PATRON, PATRONS, PATRON_BY_ID, REP_GEAR, REP_TIERS, SECRET_TIER, TITLE_TIER, bestGearCandidate, contractRep, isJewel, matchingListings, playerTitle, rivalCost, contractTitle, gearTitle, grandEndsAt, patronFavourite, patronSecret, patronTier, playerGearReward, playerReward, repOf, repTier, type GearContract } from '../../game/contracts';
import { bindNeedsBoard, needsBoardHtml } from '../needsboard';
import { $ } from './shared';
import type { UI } from '../ui';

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
      const tip = ui.regTip(() => ui.matTip(l.mat));
      return `<div class="row fs-sm" data-tip="${tip}" style="gap:6px;margin:2px 0"><span>${matIcon(l.mat)}</span><span style="flex:1">${escapeHtml(MAT[l.mat].name)} <span class="${full ? 'good' : 'dim'}">${fmtNum(l.got)} / ${fmtNum(l.qty)}</span> <span class="dim fs-xs">(in bags: ${fmtNum(have)})</span></span>
        ${gc.done || full ? '' : `<button data-gd="${l.mat}" ${have > 0 ? 'class="primary"' : 'disabled'}>Deliver</button>`}</div>`;
    })
    .join('');
  const reward = `${fmtGold(gc.gold)} + ${gc.reward.map((r) => `${r.qty} ${MAT[r.mat].icon} ${escapeHtml(MAT[r.mat].name)}`).join(', ')} + standing with every patron`;
  return `<div class="card" style="border-color:#c9a24a66;background:#c9a24a14;margin-top:var(--sp-3)">
    <div class="row" style="justify-content:space-between"><b style="color:#ffd47a">Grand Contract of ${escapeHtml(GRAND_PATRON)}</b><span class="dim fs-xs">${gc.done ? 'Completed — a new order next week, in' : 'Closes in'} ${fmtDuration(left)}</span></div>
    <div class="dim fs-xs" style="margin:2px 0 4px">A standing weekly order. Deliver piece by piece; the reward is paid when every line is full.</div>
    ${lines}
    <div class="fs-xs" style="margin-top:4px">Reward: <span class="gold">${reward}</span></div></div>`;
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
    const info = !last && !next ? '' : `<div class="dim fs-xs" style="margin:4px 0 4px">${lk && last ? `Last gathering: ${lk.icon} the ${escapeHtml(lk.name)} (${plural(last.guests, 'guest')}${last.top ? `, ${escapeHtml(last.top)} toasted` : ''}${last.sponsor ? `, sponsored by ${escapeHtml(last.sponsor)}` : ''}). ` : ''}${next ? `The next patron gathering is due in about ${fmtDuration(next)}.` : ''}</div>`;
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
      const tip = ui.regTip(() => ui.matTip(m));
      const prev = q > 0 ? `+${playerGiftRep(g.s, G, m, q)} standing, +${fmtGold(playerGiftThanks(g.s, G, m, q))}` : '';
      return `<div class="row fs-sm" data-tip="${tip}" style="gap:6px;margin:2px 0"><span>${matIcon(m)}</span><span style="flex:1">${escapeHtml(MAT[m].name)}${m === k.special ? ' <span class="fs-xs" style="color:#ffd47a">prized</span>' : ''} <span class="dim fs-xs">(in bags: ${fmtNum(have)})</span> <span class="good fs-xs">${prev}</span></span>
        <button data-gg="${m}" ${open && near && q > 0 ? '' : 'disabled'}>Give${q > 0 ? ` ${q}` : ''}</button></div>`;
    })
    .join('');
  const when = open ? `Ends in ${fmtDuration(Math.max(0, G.ends - g.now))}` : `Begins in ${fmtDuration(Math.max(0, G.at - g.now))}`;
  return `<div class="card" style="border-color:${k.color}66;background:${k.color}14;margin-top:var(--sp-3)">
    <div class="row" style="justify-content:space-between"><b style="color:${k.color}">${k.icon} The ${escapeHtml(k.name)} — hosted by ${escapeHtml(P.name)}${G.sponsor ? `<span class="dim fs-xs" style="font-weight:normal"> · sponsored by ${escapeHtml(G.sponsor === 'player' ? 'you' : sponsorName(g, G) ?? 'an adventurer')}</span>` : ''}</b><span class="dim fs-xs">${when}</span></div>
    <div class="dim fs-xs" style="margin:2px 0 4px">${escapeHtml(k.purpose)} Guests gather beside this board. Coming earns a little standing; gifts earn more and a small thank-you (up to ${GATHER_PLAYER_CAP} gifts each). The most generous guest is toasted at the end.</div>
    <div class="fs-xs" style="margin-bottom:2px">${G.came.length} guest${G.came.length === 1 ? '' : 's'} so far${here ? ` · <span class="good">you are here</span>` : ''}${G.by.player ? ` · you gave ${G.by.player}` : ''}${open && !near ? ' · <span class="bad">come closer to give</span>' : ''}</div>
    ${lines}</div>`;
}

/** Sponsor a gathering: one button per patron the player stands well enough with. */
export function sponsorHtml(ui: UI): string {
  const g = ui.g;
  const able = PATRONS.filter((p) => repTier(repOf(g.s, p.id)) >= SPONSOR_TIER && GATHER_KINDS[p.id]);
  if (!able.length) return `<div class="dim fs-xs" style="margin:0 0 8px">Reach ${REP_TIERS[SPONSOR_TIER].name} standing with a patron to sponsor one of their gatherings.</div>`;
  const wait = sponsorWait(g.s);
  const btns = able
    .map((p) => {
      const k = GATHER_KINDS[p.id];
      const why = sponsorBlock(g, p.id);
      return `<button data-gsp="${p.id}" ${why ? `disabled title="${escapeHtml(why)}"` : ''} class="small" style="margin:2px 4px 2px 0">${k.icon} ${escapeHtml(k.name)}</button>`;
    })
    .join('');
  return `<div style="margin:2px 0 8px"><div class="dim fs-xs">Sponsor a gathering: pay <span class="gold">${fmtGold(SPONSOR_FEE)}</span> and the host calls it within minutes. Sponsors earn standing, and guests remember who paid.${wait > 0 ? ` <span class="bad">Again in ${fmtDuration(wait)}.</span>` : ''}</div>${btns}</div>`;
}

export function gearOrdersHtml(ui: UI): string {
  const g = ui.g;
  const list = (g.s.contracts.gear ?? []).slice().sort((a, b) => a.expiresAt - b.expiresAt);
  if (!list.length) return '';
  const rows = list
    .map((gc) => {
      const cand = bestGearCandidate(g, gc);
      const pt = REP_TIERS[patronTier(g.s, gc.patron)];
      const tip = cand ? ui.regTip(() => ui.itemTip(cand.item, `<div class="dim" style="margin-top:4px">This is what you would hand in (the least valuable match in your bags).</div>`)) : '';
      const left = Math.max(0, gc.expiresAt - g.now);
      return `<div class="recipe" ${tip ? `data-tip="${tip}"` : ''}><span class="ic">${BASE[gc.base].icon}</span><div style="flex:1"><div><span style="color:${RARITY_COLORS[gc.minRarity]}">${escapeHtml(gearTitle(gc))}</span> <span class="dim fs-xs">for ${escapeHtml(gc.patron)}</span> <span class="fs-xs" style="color:${pt.color}">${pt.name}</span></div>
        <div class="fs-xs">${cand ? `<span class="good">Will hand in: <span style="color:${RARITY_COLORS[cand.item.rarity]}">${escapeHtml(cand.item.name)}</span></span>` : `<span class="bad">Nothing suitable in your bags</span>${marketHint(ui, gc)}`} · <span class="dim">expires in ${fmtDuration(left)}</span>${rivalHtml(ui, gc.patron, REP_GEAR)}</div></div>
        <div style="text-align:right;width:110px"><div class="gold">${fmtGold(playerGearReward(g.s, gc))}</div><div class="dim fs-xs">+${fmtNum(playerXp(g.s, gc.patron, gc.xp))} ${SKILL_BY_ID[gc.skill].name} xp</div></div>
        <button data-gco="${gc.id}" ${cand ? '' : 'disabled'}>Hand in</button></div>`;
    })
    .join('');
  return `<div class="title sect">Gear orders</div><div class="dim fs-xs" style="margin-bottom:4px">Patrons want equipment, crafted or found. Hand in a piece from your bags; it earns more standing than a delivery of goods. Rings and amulets cannot be forged: find them, or buy one on the market.</div>${rows}`;
}

/** " · Pell −3" when a delivery for this patron would cool their rival. */
export function rivalHtml(ui: UI, patron: string, pts: number): string {
  const rc = rivalCost(ui.g.s, patron, pts);
  return rc && rc.pts > 0 ? ` · <span style="color:#b8a0c8" title="Their rival cools a little; you never drop below a rank you have reached.">${escapeHtml(rc.name)} −${rc.pts}</span>` : '';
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
    const sec = patronSecret(p.id);
    const fav = patronFavourite(g.s, p.id);
    const worn = g.s.contracts.title === p.id && t >= TITLE_TIER;
    // (R2-live: the host's perk is about gatherings, which a realm's page does not have)
    const perk = TITLE_PERKS[p.id] && !(g.sim.mirrored && TITLE_PERKS[p.id] === 'host') ? perkText(p.id) : '';
    const ptip = perk
      ? ui.regTip(() => `<div class="nm" style="color:#ffcf6a">${escapeHtml(p.title)}</div><div>Title perk: ${escapeHtml(perk)}.</div><div class="dim">${t >= TITLE_TIER ? 'Yours: it applies whether or not you wear the title.' : `Earned at ${REP_TIERS[TITLE_TIER].name} with ${escapeHtml(p.name)}.`}</div>`)
      : '';
    const extra = [
      `Rival: ${escapeHtml(PATRON_BY_ID[p.rival]?.name ?? '?')}`,
      t >= TITLE_TIER
        ? `<span style="color:#ffcf6a">✦ Title: ${escapeHtml(p.title)}</span> <button class="small" data-title="${worn ? '' : p.id}">${worn ? 'Take off' : 'Wear'}</button>`
        : `🔒 Title: ${escapeHtml(p.title)} (${REP_TIERS[TITLE_TIER].name})`,
      perk ? `<span data-tip="${ptip}" style="${t >= TITLE_TIER ? 'color:#ffcf6a' : ''};border-bottom:1px dotted">${t >= TITLE_TIER ? '✦' : '🔒'} Perk</span>` : '',
      sec ? `${t >= SECRET_TIER ? '✦' : '🔒'} Secret: ${escapeHtml(sec.name)}${t >= SECRET_TIER ? '' : ` (${REP_TIERS[SECRET_TIER].name})`}` : '',
      fav ? `Favourite: ${escapeHtml(fav.a.name)} <span style="color:${REP_TIERS[fav.tier].color}">(${REP_TIERS[fav.tier].name})</span>` : '',
    ].filter(Boolean).join(' · ');
    return `<div class="row fs-xs" style="gap:6px"><span style="flex:1">${escapeHtml(p.name)}</span><span style="color:${T.color};width:70px">${T.name}</span><span class="dim" style="width:70px;text-align:right">${prog}</span><span class="dim" style="width:40px;text-align:right">${T.bonus ? `+${Math.round(T.bonus * 100)}%` : ''}</span></div>${extra ? `<div class="dim fs-xs" style="margin:0 0 3px 8px">${extra}</div>` : ''}`;
  }).join('');
  const ttl = playerTitle(g.s);
  const lost = g.s.contracts.rivalLost ?? 0;
  return `<details id="cpat" style="margin-top:10px" ${ui.patronsOpen ? 'open' : ''}><summary class="dim" style="cursor:pointer">Patron standing${ttl ? ` · <span style="color:#ffcf6a">✦ ${escapeHtml(ttl)}</span>` : ''}</summary>
    <div class="dim fs-xs" style="margin:4px 0">Deliveries earn a patron's regard. Regard raises their rewards to you, trusted patrons send personal commissions for finer goods and share a trade secret, and those who hold you ${REP_TIERS[TITLE_TIER].name} grant a title you may wear. Every patron has a rival who cools a little when you work for the other — never below a rank you have already reached. Other adventurers court them too.${lost ? ` Standing lost to rivalries so far: ${fmtNum(lost)}.` : ''}</div>${rows}</details>`;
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

/** Kit's or the wardens' slate in the board's window. */
export function renderSlate(ui: UI, slates: Slates, sub: string, tabs: string) {
  const tab = ui.boardTab as Exclude<BoardTab, 'notices'>;
  const body = tabs + slates.html(tab);
  const win = $('#station');
  if (ui.slateDrawn && (slates.held || body === ui.slateDrawn)) {
    // (the slate stays as it is, so no row moves and no open list shuts: only the title's count runs on)
    const count = $('.sub', win);
    if (count) count.innerHTML = sub;
    return;
  }
  const el = ui.stationShell(`Contract Board <span class="sub">${sub}</span>`, body);
  ui.slateDrawn = body;
  bindBoardTabs(ui, el);
  slates.bind(el, tab, () => ((ui.slateDrawn = ''), ui.renderContracts()));
}

export function renderContracts(ui: UI) {
  const g = ui.g;
  // (only the town with residents has slates beside the notices: its board is the one Kit answers at)
  const theirs = g.nearSeat('courier', 4.5);
  if (theirs && !ui.slates) void loadSlates(ui);
  const slates = theirs ? ui.slates : null;
  const C = g.s.contracts;
  const urg = urgentSummary(C.open, g.now);
  const sub = `${C.byPlayer} delivered by you · ${C.fulfilled} in all${urg ? ` · <span class="warn">${urg}</span>` : ''}`;
  // (slates.ts draws the tabs, so none before it is here)
  const tabs = slates?.tabsHtml(ui.boardTab) ?? '';
  if (slates && ui.boardTab !== 'notices') return renderSlate(ui, slates, sub, tabs);
  const rows = C.open
    .slice()
    .sort((a, b) => a.expiresAt - b.expiresAt)
    .map((c) => {
      const have = countMat(g.p.inv, c.mat);
      const ok = have >= c.qty;
      const left = Math.max(0, c.expiresAt - g.now);
      const tip = ui.regTip(() => ui.matTip(c.mat));
      const pt = REP_TIERS[patronTier(g.s, c.patron)];
      const gold = playerReward(g.s, c);
      const tag = c.forYou
        ? ` <span class="fs-xs" style="color:#ffcf6a;border:1px solid #ffcf6a55;border-radius:3px;padding:0 3px">Commission</span>`
        : c.from
          ? ` <span class="fs-xs" title="${escapeHtml(`To ${c.why ?? 'help'}`)}" style="color:#e8a86a;border:1px solid #e8a86a55;border-radius:3px;padding:0 3px">Urgent</span>`
          : '';
      return `<div class="recipe" data-tip="${tip}"><span class="ic">${matIcon(c.mat)}</span><div style="flex:1"><div>${escapeHtml(contractTitle(c))}${tag} <span class="dim fs-xs">for ${escapeHtml(c.patron)}</span> <span class="fs-xs" style="color:${pt.color}">${pt.name}</span></div>
        <div class="fs-xs"><span class="${ok ? 'good' : 'bad'}">In bags: ${fmtNum(have)} / ${c.qty}</span> · ${left < 300 ? `<span class="warn">expires in ${fmtDuration(left)}</span>` : `<span class="dim">expires in ${fmtDuration(left)}</span>`}${c.from && c.why ? ` · <span style="color:#e8a86a">to ${escapeHtml(c.why)}</span>` : ''}${rivalHtml(ui, c.patron, contractRep(c))}</div></div>
        <div style="text-align:right;width:110px"><div class="gold">${fmtGold(gold)}</div><div class="dim fs-xs">+${fmtNum(playerXp(g.s, c.patron, c.xp))} ${SKILL_BY_ID[c.skill].name} xp</div></div>
        <button data-ct="${c.id}" ${ok ? 'class="primary"' : 'disabled'}>Deliver</button></div>`;
    })
    .join('');
  const el = ui.stationShell(
    `Contract Board <span class="sub">${sub}</span>`,
    `${tabs}<p class="dim">Contracts pinned by the townsfolk, sealed in red wax. Bring what they ask before the contract comes down — and before someone else does.</p>
     ${gatheringHtml(ui)}
     ${grandHtml(ui)}
     ${rows || '<p class="dim">The board is bare. New contracts go up every few minutes.</p>'}
     ${gearOrdersHtml(ui)}
     ${needsBoardHtml(g)}
     ${patronsHtml(ui)}`,
  );
  if (slates) bindBoardTabs(ui, el);
  const det = el.querySelector<HTMLDetailsElement>('#cpat');
  if (det) det.ontoggle = () => (ui.patronsOpen = det.open);
  bindNeedsBoard(el, g, () => {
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
        if (!r.ok) g.toast(r.msg, '#ff8080');
        ui.hideTip();
        ui.dirty.station = true;
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-gg]').forEach(
    (b) =>
      (b.onclick = () => {
        const r = act(g, 'playerGive', b.dataset.gg!);
        if (!r.ok) g.toast(r.msg, '#ff8080');
        ui.hideTip();
        ui.dirty.station = true;
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-gd]').forEach(
    (b) =>
      (b.onclick = () => {
        const r = act(g, 'grandDeliver', b.dataset.gd!);
        if (r === 'missing') g.toast('You carry none of that.', '#ff8080');
        else if (r === 'none') g.toast('That part of the order is closed.', '#cccccc');
        ui.hideTip();
        ui.dirty.station = true;
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-gco]').forEach(
    (b) =>
      (b.onclick = () => {
        const r = act(g, 'playerGearHandIn', +b.dataset.gco!);
        if (r === 'missing') g.toast('Nothing in your bags meets that order.', '#ff8080');
        else if (r === 'gone') g.toast('That order has already been filled.', '#cccccc');
        ui.hideTip();
        ui.dirty.station = true;
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-ct]').forEach(
    (b) =>
      (b.onclick = () => {
        const r = act(g, 'playerHandIn', +b.dataset.ct!);
        if (r === 'missing') g.toast('You do not carry enough.', '#ff8080');
        else if (r === 'gone') g.toast('That contract has already come down.', '#cccccc');
        ui.hideTip();
        ui.dirty.station = true;
      }),
  );
}
