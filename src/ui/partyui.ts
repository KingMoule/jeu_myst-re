import { escapeHtml } from '../core/util';
import type { Game } from '../game/game';
import type { UI } from './ui';
import { COMP_TUNE, PARTY_CHAT_COLOR, ROLE_INFO } from '../game/parties';
import { PARTY_EVENTS, PartyApi, PendingConfirm, ToastDedupe, countdown, type PartyResult, type PartyView, type PendingKind } from './partyapi';

/** Same breakpoint as the phone HUD in style.css: the frame folds into one chip there. */
const PHONE_Q = '(max-width: 700px), (pointer: coarse) and (max-height: 500px)';
const BAD = '#ff8a70';

/** One API and one toast filter per game, shared by the frame, the invite card and the profile card. */
interface Kit {
  api: PartyApi;
  /** Party ops sent to the home server: the toast waits until the mirrored party shows the change. */
  pending: PendingConfirm;
  report: (r: PartyResult, okText?: string) => void;
  say: (t: string, c: string) => void;
  redraw: (() => void)[];
  /** `◆` with its tooltip (hover, or tap and long-press on a phone). */
  dia: (color: string) => string;
  ui?: UI;
}
const kits = new WeakMap<Game, Kit>();
/** (R2-live: on a realm's page the adventurers' cards neither invite nor take a request to join.) */
const diaTip = (g: Game) => `<div class="nm" style="color:${PARTY_CHAT_COLOR}">◆ Party</div><div>You fight together and share the spoils: kill XP nearby, gold from elites, rolls on rare finds.</div><div class="dim">Up to 5.${g.sim.mirrored ? '' : " Open a member's card to ask to join, or invite anyone from theirs."}</div>`;
function kit(g: Game) {
  let k = kits.get(g);
  if (!k) {
    const api = new PartyApi(g);
    const dd = new ToastDedupe();
    const say = (t: string, c: string) => {
      if (dd.allow(t, performance.now())) g.toast(t, c);
    };
    // the core toasts some answers itself: note every toast so the UI never repeats one
    g.on('toast', (t: string) => dd.allow(t, performance.now()));
    // every action answers with a toast: the reason when it fails; a confirmation (`okText` given) for the actions
    // the core does not announce itself (kick, a new leader)
    const redraw: (() => void)[] = [];
    const report = (r: PartyResult, okText?: string) => {
      if (!r.ok) say(r.reason || 'That did not work.', BAD);
      else if (okText !== undefined) say(r.reason || okText, PARTY_CHAT_COLOR);
      for (const f of redraw) f();
    };
    // the tooltip registry drops old entries: register again now and then
    let tipId = '';
    let tipAt = -1e9;
    const dia = (color: string) => {
      const ui = kits.get(g)?.ui;
      if (!ui) return `<span class="pty-dia" style="color:${color}" title="Party: you fight together and share the spoils">◆</span>`;
      if (performance.now() - tipAt > 20000) ((tipId = ui.regTip(() => diaTip(g))), (tipAt = performance.now()));
      return `<span class="pty-dia" style="color:${color}" data-tip="${tipId}">◆</span>`;
    };
    k = { api, pending: new PendingConfirm(), report, say, redraw, dia };
    kits.set(g, k);
  }
  return k;
}

const hpColor = (f: number) => (f > 0.5 ? '#4fc45a' : f > 0.25 ? '#e0b43c' : '#e04848');
const roleBadge = (role: keyof typeof ROLE_INFO | null) => {
  const ri = role ? ROLE_INFO[role] : null;
  return ri ? `<span class="pty-role" style="color:${ri.color}" title="${ri.name}: ${escapeHtml(ri.desc)}">${ri.icon}</span>` : '<span class="pty-role"></span>';
};

/** The party frame (one row per member), the incoming invite card and the refusal toasts. */
export function mountPartyUI(g: Game, ui?: UI) {
  const k = kit(g);
  k.ui = ui;
  const { api, pending, report, say, redraw, dia } = k;
  const css = document.createElement('style');
  css.textContent = `
#partyinv { position: absolute; left: 50%; bottom: 104px; transform: translateX(-50%); width: 380px; max-width: calc(100% - 16px); padding: var(--sp-4) var(--sp-5); display: none; font-size: var(--fs-md); line-height: 1.35; border-color: ${PARTY_CHAT_COLOR}; z-index: 6; }
#partyinv.on { display: block; }
.pty-dia { cursor: help; }
#partyinv .pty-inv-h { font-size: var(--fs-lg); }
#partyinv .pty-goal { margin-top: var(--sp-2); }
#partyinv .pty-goal b { color: #fff3d0; }
#partyinv .pty-btns { margin-top: var(--sp-4); gap: var(--sp-4); }
#partyinv .pty-btns button { flex: 1; min-height: 44px; font-size: var(--fs-lg); }
#partyinv .pty-cd { display: flex; align-items: center; gap: var(--sp-3); margin-top: var(--sp-3); font-size: var(--fs-xs); color: var(--dim); }
#partyinv .pty-cdbar { flex: 1; height: 4px; background: #2a1e14; border-radius: 2px; overflow: hidden; }
#partyinv .pty-cdbar i { display: block; height: 100%; background: ${PARTY_CHAT_COLOR}; transition: width 0.25s linear; }
#partyinv .pty-cdbar i.low { background: #e0b43c; }
#partyframe { position: absolute; left: 10px; top: 104px; width: 220px; padding: var(--sp-2) var(--sp-3) var(--sp-3); font-size: var(--fs-sm); display: none; }
#partyframe .pty-chip { display: flex; align-items: center; gap: var(--sp-3); width: 100%; min-height: 0; padding: var(--sp-1) var(--sp-2); background: none; border: 0; font-family: Georgia, serif; font-size: var(--fs-md); color: var(--gold); text-align: left; }
#partyframe .pty-chip:hover { background: rgba(255,255,255,0.05); }
#partyframe .pty-chip .pty-dia { padding: 0 2px; }
#partyframe .pty-chip .caret { margin-left: auto; color: var(--dim); font-size: var(--fs-sm); }
#partyframe .pty-chip .low { display: none; width: 7px; height: 7px; border-radius: 50%; background: #e04848; box-shadow: 0 0 4px #e04848; }
#partyframe.folded .pty-chip .low.on { display: inline-block; }
#partyframe.folded .pty-body { display: none; }
#partyframe.folded { width: auto; }
#partyframe.folded .pty-chip { gap: var(--sp-4); padding-right: var(--sp-4); }
#partyframe .pty-goal { padding: 0 var(--sp-2) var(--sp-2); font-size: var(--fs-xs); color: #d9cba8; line-height: 1.3; }
#partyframe .pty-m { display: flex; align-items: center; gap: var(--sp-2); min-height: 22px; padding: 0 var(--sp-1); border-radius: 3px; }
#partyframe .pty-m.you { background: rgba(255,215,90,0.06); }
#partyframe .pty-m.far .pty-nm, #partyframe .pty-m.far .pty-bar { opacity: 0.55; }
#partyframe .pty-soon { flex: none; color: #e0b43c; font-size: var(--fs-xs); cursor: help; }
#partyframe .pty-role { width: 16px; flex: none; text-align: center; font-size: var(--fs-xs); cursor: help; }
#partyframe .pty-nm { flex: 0 1 auto; width: 84px; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
#partyframe .pty-nm .lead { color: var(--gold); margin-right: 2px; cursor: help; }
#partyframe .pty-bar { flex: 1; height: 6px; background: #2a1e14; border: 1px solid #000; border-radius: 2px; overflow: hidden; min-width: 40px; }
#partyframe .pty-bar i { display: block; height: 100%; transition: width 0.3s; }
#partyframe .pty-more { flex: none; width: 24px; min-height: 22px; height: 22px; padding: 0; font-size: var(--fs-md); line-height: 1; }
#partyframe .pty-more.on { border-color: var(--gold); color: var(--gold); }
#partyframe .pty-menu { display: flex; gap: var(--sp-2); margin: var(--sp-1) 0 var(--sp-2) 22px; }
#partyframe .pty-me { margin: var(--sp-2) var(--sp-1) 0; font-size: var(--fs-xs); line-height: 1.25; }
#partyframe .pty-leave { margin-top: var(--sp-3); width: 100%; }
#profile .pty-card { margin: var(--sp-2) 0 var(--sp-4); padding: var(--sp-3) var(--sp-4); border: 1px solid var(--border); border-radius: var(--radius-lg); background: rgba(0,0,0,0.18); gap: var(--sp-4); font-size: var(--fs-sm); }
#profile .pty-card .gl { min-width: 0; }
#profile .pty-card button { flex: none; }
#chat .log .party .n { color: inherit; font-weight: bold; }
@media ${PHONE_Q} {
  #partyinv { left: 8px; right: 8px; width: auto; max-width: none; transform: none; bottom: 152px; }
  /* a sheet is open (a profile card, the bags...): the invite becomes one strip above it, still answerable */
  #partyinv.on.over { top: max(6px, env(safe-area-inset-top)); bottom: auto; z-index: 22; display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-4); padding: var(--sp-3) var(--sp-4); box-shadow: 0 0 0 1px #000, 0 6px 22px rgba(0,0,0,0.8); }
  #partyinv.over .pty-inv-h { flex: 1 1 0; min-width: 0; font-size: var(--fs-md); line-height: 1.25; }
  #partyinv.over .pty-goal, #partyinv.over .pty-note { display: none; }
  #partyinv.over .pty-btns { margin: 0; flex: none; }
  #partyinv.over .pty-btns button { flex: none; min-width: 84px; font-size: var(--fs-md); }
  #partyinv.over .pty-cd { flex-basis: 100%; margin: 0; }
  #partyframe { left: 8px; width: min(240px, calc(calc(100 * var(--vw)) - 150px)); z-index: 6; }
  #partyframe .pty-chip { min-height: 40px; }
  #partyframe .pty-m { min-height: 42px; }
  #partyframe .pty-more { width: 44px; height: 40px; min-height: 40px; font-size: var(--fs-lg); }
  #partyframe .pty-menu { margin-left: 0; }
  #partyframe .pty-menu button { flex: 1; min-height: 40px; }
  /* toasts ("... joined your party") read over the chip: style.css lifts #toasts above every sheet on a phone */
  /* an open sheet hides the frame instead of letting its text show through */
  #ui:has(> .panel.open) #partyframe { visibility: hidden; }
}`;
  document.head.appendChild(css);

  // inside #ui (scaled with the interface size), before the panels so an open panel or sheet covers them
  const root = document.getElementById('ui') ?? document.body;
  const before = root.querySelector('#inv');
  const add = (el: HTMLElement) => (before ? root.insertBefore(el, before) : root.appendChild(el));
  const phone = window.matchMedia?.(PHONE_Q);

  // ---------------------------------------------------------------- incoming invite
  const inv = document.createElement('div');
  inv.id = 'partyinv';
  inv.className = 'frame';
  inv.setAttribute('role', 'dialog');
  inv.setAttribute('aria-label', 'Party invite');
  add(inv);
  let invKey = '';
  let invTotal = 25;
  let invFrom = '';
  let invSecs = 99;
  let invAnswered = false;
  const showInvite = () => {
    const v = api.invite();
    if (!v) {
      if (invKey && !invAnswered && invSecs <= 1) say(`${invFrom}'s invite expired.`, '#cccccc');
      if (invKey) inv.classList.remove('on');
      invKey = '';
      return;
    }
    const key = `${v.from}@${v.expires}`;
    if (key !== invKey) {
      invKey = key;
      invFrom = v.from;
      invAnswered = false;
      invTotal = Math.max(1, v.expires - g.now);
      const ri = v.role ? ROLE_INFO[v.role] : null;
      const ask = v.size > 1 ? `invites you to their party <span class="dim">(${v.size}/${v.cap})</span>` : 'asks you to team up';
      inv.innerHTML = `<div class="pty-inv-h">${dia(PARTY_CHAT_COLOR)} <b>${escapeHtml(v.from)}</b> ${ask}</div>
        <div class="pty-goal"><span class="dim">Goal:</span> <b>${escapeHtml(v.goal)}</b></div>
        ${ri ? `<div class="fs-xs pty-note">They need a <b style="color:${ri.color}">${ri.icon} ${ri.name}</b>, and you fit.</div>` : ''}
        <div class="dim fs-xs pty-note">Partymates share kill XP nearby and fight at your side.</div>
        <div class="row pty-btns"><button class="primary" data-a>Accept</button><button data-d>Decline</button></div>
        <div class="pty-cd" aria-hidden="true"><span class="pty-cdbar"><i></i></span><span data-s></span></div>`;
      (inv.querySelector('[data-a]') as HTMLElement).onclick = () => {
        invAnswered = true;
        report(api.accept());
      };
      (inv.querySelector('[data-d]') as HTMLElement).onclick = () => {
        invAnswered = true;
        report(api.decline());
      };
      inv.classList.add('on');
    }
    placeInvite();
    const cd = countdown(g.now, v.expires, invTotal);
    invSecs = cd.secs;
    const bar = inv.querySelector('.pty-cdbar i') as HTMLElement;
    bar.style.width = (cd.frac * 100).toFixed(1) + '%';
    bar.classList.toggle('low', cd.secs <= 8);
    (inv.querySelector('[data-s]') as HTMLElement).textContent = `${cd.secs} s`;
  };
  // never under an open panel or sheet, never over the profile card: answerable while the 30 s run
  const placeInvite = () => {
    const sheet = !!phone?.matches && !!root.querySelector(':scope > .panel.open');
    inv.classList.toggle('over', sheet);
    const prof = document.getElementById('profile');
    let left = '';
    if (!phone?.matches && prof?.classList.contains('open')) {
      // desktop: slide left of the profile card when they would overlap
      const half = inv.offsetWidth / 2;
      const room = prof.offsetLeft - 12 - half;
      if (room < root.clientWidth / 2) left = Math.max(half + 8, room) + 'px';
    }
    if (inv.style.left !== left) inv.style.left = left;
  };
  g.on(PARTY_EVENTS.invite, showInvite);

  // ---------------------------------------------------------------- party frame
  const frame = document.createElement('div');
  frame.id = 'partyframe';
  frame.className = 'frame';
  frame.setAttribute('role', 'group');
  frame.setAttribute('aria-label', 'Party');
  frame.innerHTML = `<button class="pty-chip" data-chip aria-expanded="true"></button>
    <div class="pty-body"><div class="pty-goal" data-goal></div><div data-rows></div><div class="pty-me dim" data-me></div>
    <button class="small pty-leave" data-leave>Leave party</button></div>`;
  add(frame);
  const chip = frame.querySelector('[data-chip]') as HTMLButtonElement;
  const goalEl = frame.querySelector('[data-goal]') as HTMLElement;
  const rowsEl = frame.querySelector('[data-rows]') as HTMLElement;
  const meEl = frame.querySelector('[data-me]') as HTMLElement;
  (frame.querySelector('[data-leave]') as HTMLElement).onclick = () => report(api.leave());
  let folded = !!phone?.matches;
  chip.onclick = () => {
    folded = !folded;
    refresh();
  };
  let menuFor: string | null = null;
  let sig = '';
  let partyId = -1;
  const bars = new Map<string, HTMLElement>();

  const build = (v: PartyView) => {
    const menus = v.youLead;
    if (menuFor && !v.members.some((m) => m.ref === menuFor && !m.you)) menuFor = null;
    bars.clear();
    rowsEl.innerHTML = v.members
      .map((m) => {
        const nmColor = m.you ? '#ffd75a' : v.color;
        const lead = m.leader ? '<span class="lead" title="Party leader">★</span>' : '';
        const nm = `<span class="pty-nm" ${m.you ? '' : `data-agent="${m.ref}"`} style="color:${nmColor}" title="${escapeHtml(m.name)}${m.leader ? ' (leader)' : ''}">${lead}${escapeHtml(m.name)}</span>`;
        const more = menus && !m.you ? `<button class="pty-more${menuFor === m.ref ? ' on' : ''}" data-more="${m.ref}" aria-label="Options for ${escapeHtml(m.name)}" aria-expanded="${menuFor === m.ref}">⋯</button>` : '';
        const menu =
          menuFor === m.ref
            ? `<div class="pty-menu"><button class="small" data-lead="${m.ref}">★ Make leader</button><button class="small danger" data-kick="${m.ref}">Kick</button></div>`
            : '';
        // out of sharing range: dimmed; about to log off: a small mark
        const soon = m.leaving ? '<span class="pty-soon" title="Has to go after this fight">↩</span>' : '';
        const cls = `pty-m${m.you ? ' you' : ''}${m.near ? '' : ' far'}`;
        return `<div class="${cls}" data-ref="${m.ref}" ${m.near ? '' : 'title="Too far away to share kills"'}>${roleBadge(m.role)}${nm}${soon}<span class="pty-bar"><i></i></span>${more}</div>${menu}`;
      })
      .join('');
    rowsEl.querySelectorAll<HTMLElement>('.pty-m').forEach((row) => bars.set(row.dataset.ref!, row.querySelector('.pty-bar i') as HTMLElement));
    rowsEl.querySelectorAll<HTMLElement>('[data-more]').forEach(
      (b) =>
        (b.onclick = () => {
          menuFor = menuFor === b.dataset.more ? null : b.dataset.more!;
          refresh();
          (rowsEl.querySelector(`.pty-menu button`) as HTMLElement | null)?.focus();
        }),
    );
    const nameOf = (ref: string) => v.members.find((m) => m.ref === ref)?.name ?? '?';
    const confirm = (r: PartyResult, kind: PendingKind, ref: string, text: string) => {
      if (g.remoteOp && r.ok) {
        pending.expect(kind, ref, text, performance.now() / 1000);
        for (const f of redraw) f();
      } else report(r, text);
    };
    rowsEl.querySelectorAll<HTMLElement>('[data-lead]').forEach(
      (b) =>
        (b.onclick = () => {
          menuFor = null;
          confirm(api.setLeader(b.dataset.lead!), 'lead', b.dataset.lead!, `${nameOf(b.dataset.lead!)} now leads the party.`);
        }),
    );
    rowsEl.querySelectorAll<HTMLElement>('[data-kick]').forEach(
      (b) =>
        (b.onclick = () => {
          menuFor = null;
          confirm(api.kick(b.dataset.kick!), 'kick', b.dataset.kick!, `${nameOf(b.dataset.kick!)} was removed from the party.`);
        }),
    );
  };

  const place = () => {
    // under the player frame (desktop) or under the menu buttons (phone), whatever their height
    const a = document.getElementById(phone?.matches ? 'menubar' : 'pframe');
    if (a && a.offsetHeight) frame.style.top = a.offsetTop + a.offsetHeight + 8 + 'px';
  };

  const refresh = () => {
    showInvite();
    const v = api.view();
    for (const t of pending.check(v, performance.now() / 1000)) say(t, PARTY_CHAT_COLOR);
    if (!v) {
      frame.style.display = 'none';
      sig = '';
      menuFor = null;
      return;
    }
    frame.style.display = 'block';
    // a new party starts as the chip on a phone (the player opens it when they want the rows)
    if (v.id !== partyId) ((partyId = v.id), (folded = !!phone?.matches));
    place();
    frame.classList.toggle('folded', folded);
    chip.setAttribute('aria-expanded', String(!folded));
    const s = JSON.stringify([v.members.map((m) => [m.ref, m.name, m.role, m.leader, m.near, m.leaving]), v.color, v.youLead, menuFor]);
    if (s !== sig) {
      sig = s;
      build(v);
    }
    let low = false;
    for (const m of v.members) {
      const f = m.hp / m.maxHp;
      if (f < 0.35) low = true;
      const bar = bars.get(m.ref);
      if (!bar) continue;
      bar.style.width = (Math.max(0, Math.min(1, f)) * 100).toFixed(0) + '%';
      bar.style.background = hpColor(f);
      bar.parentElement!.title = `${Math.ceil(m.hp)} / ${Math.round(m.maxHp)} health`;
    }
    const chipHtml = `${dia(v.color)} Party <b>${v.size}/${v.max}</b><span class="low${low ? ' on' : ''}" title="A partymate is low on health"></span><span class="caret">${folded ? '▸' : '▾'}</span>`;
    if (chip.innerHTML !== chipHtml) chip.innerHTML = chipHtml;
    // today's group make-up (Parties 4.0): balanced bonus or the role it seeks
    const p = api.comp();
    const nr = p.need ? ROLE_INFO[p.need] : null;
    const comp = p.balanced
      ? ` · <span style="color:#ffe08a" title="A true Warden, a true Mender and a Striker: +${Math.round((COMP_TUNE.balancedFocusDmg - 1) * 100)}% damage on the elite you hunt.">Balanced</span>`
      : nr && v.size < v.max
        ? ` · <span title="The group is looking for one.">seeking a <span style="color:${nr.color}">${nr.name}</span></span>`
        : '';
    const goalHtml = `<span class="dim">Goal:</span> ${escapeHtml(v.goal)}${comp}`;
    if (goalEl.innerHTML !== goalHtml) goalEl.innerHTML = goalHtml;
    const mine = v.members.find((m) => m.you)?.role;
    const mi = mine ? ROLE_INFO[mine] : null;
    const meHtml = mi ? `You are the <b style="color:${mi.color}">${mi.name}</b>: ${escapeHtml(mi.desc)}${g.delve ? ' (not below ground)' : ''}` : '';
    if (meEl.innerHTML !== meHtml) meEl.innerHTML = meHtml;
    meEl.style.display = meHtml ? '' : 'none';
  };

  let tick = 0;
  const loop = () => {
    if (++tick % 15 === 0) refresh();
    requestAnimationFrame(loop);
  };
  g.on(PARTY_EVENTS.changed, refresh);
  g.on(PARTY_EVENTS.answer, refresh);
  for (const ev of PARTY_EVENTS.roster) g.on(ev, refresh);
  redraw.push(refresh);
  requestAnimationFrame(loop);
}

/**
 * The party line of an adventurer's profile card: "Invite to party", or their group with "Ask to join".
 * Rebuilt only when what it shows changes, so a focused button keeps its focus.
 */
export function renderProfileParty(g: Game, el: HTMLElement, agentId: string) {
  // R2-live §8: the adventurers of a realm's page are not teamed up with
  if (g.sim.mirrored) {
    el.innerHTML = '';
    el.style.display = 'none';
    return;
  }
  const { api, report, dia } = kit(g);
  const a = g.sim.byId(agentId);
  const grp = api.groupOf(agentId);
  const mine = api.view();
  const inv = api.invite();
  // the card of whoever invites the player answers that invite too (a phone sheet would hide the invite card)
  const inviting = !!inv && (inv.fromRef === agentId || (grp !== null && inv.partyId === grp.id));
  const s = JSON.stringify([agentId, grp && [grp.id, grp.size, grp.leader, grp.goal, grp.yours], !!mine, mine?.youLead, inviting]);
  if (el.dataset.sig === s) return;
  el.dataset.sig = s;
  let html = '';
  if (!a) html = '';
  else if (grp?.yours) html = `${dia(grp.color)} <span>In your party${grp.leader === a.name ? ', and leads it' : ''}.</span>`;
  else if (grp)
    html = `${dia(grp.color)} <span class="gl">Group ${grp.size}/${grp.cap} led by <b>${escapeHtml(grp.leader)}</b><br><span class="dim">${escapeHtml(grp.goal)}</span></span><span class="spacer"></span>${inviting ? '<button class="primary" data-pacc>Accept</button><button data-pdec>Decline</button>' : ''}<button data-pask ${inviting ? 'hidden' : ''} ${grp.full ? 'disabled title="This group is full."' : ''}>${grp.full ? 'Full' : 'Ask to join'}</button>`;
  // only a leader (or someone alone) can invite: no dead button for a member
  else if (inviting) html = `${dia(PARTY_CHAT_COLOR)} <span class="gl">Asks you to team up.</span><span class="spacer"></span><button class="primary" data-pacc>Accept</button><button data-pdec>Decline</button>`;
  else if (!mine || mine.youLead) html = `<span class="dim">Not in a group.</span><span class="spacer"></span><button class="primary" data-pinv>Invite to party</button>`;
  el.innerHTML = html;
  el.style.display = html ? '' : 'none';
  const ask = el.querySelector<HTMLElement>('[data-pask]');
  const again = () => ((el.dataset.sig = ''), renderProfileParty(g, el, agentId));
  if (ask && grp) ask.onclick = () => (report(api.askToJoin(grp.id)), again());
  const acc = el.querySelector<HTMLElement>('[data-pacc]');
  if (acc) acc.onclick = () => (report(api.accept()), again());
  const dec = el.querySelector<HTMLElement>('[data-pdec]');
  if (dec) dec.onclick = () => (report(api.decline()), again());
  const invb = el.querySelector<HTMLElement>('[data-pinv]');
  if (invb && a) invb.onclick = () => (report(api.inviteAgent(agentId)), again());
}
