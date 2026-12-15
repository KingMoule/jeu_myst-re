import { escapeHtml } from '../core/util';
import type { Game } from '../game/game';
import { COMP_TUNE, PARTY_CHAT_COLOR, ROLE_INFO, type PartyRole } from '../game/parties';

/** Party invite prompt + a small party frame (members, health, leave). */
export function mountPartyUI(g: Game) {
  const css = document.createElement('style');
  css.textContent = `
#partyinv { position: absolute; left: 50%; top: 32%; transform: translateX(-50%); padding: 10px 14px; z-index: 25; display: none; text-align: center; font-size: var(--fs-md); }
#partyinv .row { justify-content: center; margin-top: var(--sp-4); gap: var(--sp-4); }
#partyframe { position: absolute; left: 10px; top: 120px; padding: var(--sp-3) var(--sp-4); font-size: var(--fs-sm); min-width: 150px; display: none; z-index: 5; }
#partyframe .pm { display: flex; align-items: center; gap: 6px; margin: 2px 0; }
#partyframe .bar { flex: 1; height: 4px; background: #2a1e14; border-radius: 2px; overflow: hidden; min-width: 50px; }
#partyframe .bar i { display: block; height: 100%; background: #4c4; }
#partyframe .role { width: 14px; text-align: center; font-size: var(--fs-xs); cursor: help; }
#partyframe .myrole { font-size: var(--fs-xs); margin-top: 3px; max-width: 170px; line-height: 1.25; }
#partyframe button { margin-top: var(--sp-2); }
#chat .log .party .n { color: inherit; font-weight: bold; }
#chat .tabs .lfmbtn { margin-left: auto; }
#chat .tabs .lfmbtn.on { color: #8fe3c8; }
#lfmpop { position: absolute; z-index: 26; display: none; padding: var(--sp-3) var(--sp-4); font-size: var(--fs-sm); max-width: 240px; }
#lfmpop .row { display: flex; flex-wrap: wrap; gap: var(--sp-2); margin-top: var(--sp-3); }
#lfmpop button { min-width: 0; }`;
  document.head.appendChild(css);

  const inv = document.createElement('div');
  inv.id = 'partyinv';
  inv.className = 'frame';
  document.body.appendChild(inv);
  const frame = document.createElement('div');
  frame.id = 'partyframe';
  frame.className = 'frame';
  frame.innerHTML = `<div data-h></div><div data-rows></div><button class="small" data-leave>Leave party</button>`;
  document.body.appendChild(frame);
  const head = frame.querySelector('[data-h]') as HTMLElement;
  const rowsEl = frame.querySelector('[data-rows]') as HTMLElement;

  const P = () => g.sim.parties;

  // Parties 5.0: the player's own group call (a Group button by the chat tabs, or /lfm [role])
  const pop = document.createElement('div');
  pop.id = 'lfmpop';
  pop.className = 'frame';
  document.body.appendChild(pop);
  const tabs = document.querySelector('#chat .tabs');
  const btn = document.createElement('button');
  btn.className = 'lfmbtn';
  btn.textContent = '⚑ Group';
  btn.title = 'Call for partymates (or type /lfm mender)';
  tabs?.appendChild(btn);
  let popKey = '';
  const renderPop = () => {
    const L = P().lfm;
    popKey = L ? `on|${L.coming.length}|${L.joined}` : `off|${P().lfmBlock() ?? ''}`.replace(/\d+s\.$/, '');
    if (L) {
      const ri = L.role ? ROLE_INFO[L.role] : null;
      const left = Math.max(0, Math.ceil(L.until - g.now));
      pop.innerHTML = `<div style="color:${PARTY_CHAT_COLOR}">Calling for ${ri ? `a <b style="color:${ri.color}">${ri.icon} ${ri.name}</b>` : 'partymates'}… (<span data-left>${left}</span>s)</div>
        <div class="dim fs-xs">${L.coming.length ? `${L.coming.length} on the way.` : 'Waiting for answers.'}</div>
        <div class="row"><button class="small" data-cancel>Stop calling</button></div>`;
      (pop.querySelector('[data-cancel]') as HTMLElement).onclick = (e) => (e.stopPropagation(), P().cancelLfm(), renderPop());
    } else {
      const why = P().lfmBlock();
      const roles = (['warden', 'mender', 'striker'] as PartyRole[])
        .map((r) => `<button class="small" data-r="${r}" title="${escapeHtml(ROLE_INFO[r].desc)}" style="color:${ROLE_INFO[r].color}">${ROLE_INFO[r].icon} ${ROLE_INFO[r].name}</button>`)
        .join('');
      pop.innerHTML = `<div style="color:${PARTY_CHAT_COLOR}">Looking for group</div>
        <div class="dim fs-xs">Adventurers near your level who are free may answer.</div>
        ${why ? `<div class="dim fs-xs" style="margin-top:4px">${escapeHtml(why)}</div>` : `<div class="row"><button class="small primary" data-r="">Anyone</button>${roles}</div>`}`;
      pop.querySelectorAll<HTMLElement>('[data-r]').forEach(
        (b) =>
          (b.onclick = (e) => {
            e.stopPropagation();
            P().postLfm((b.dataset.r || null) as PartyRole | null);
            renderPop();
          }),
      );
    }
    btn.classList.toggle('on', !!L);
  };
  const placePop = () => {
    const r = btn.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(window.innerWidth - 250, r.left - 120))}px`;
    pop.style.top = `${Math.max(8, r.top - pop.offsetHeight - 6)}px`;
  };
  btn.onclick = (e) => {
    e.stopPropagation();
    if (pop.style.display === 'block') return void (pop.style.display = 'none');
    renderPop();
    pop.style.display = 'block';
    placePop();
  };
  pop.onclick = (e) => e.stopPropagation();
  document.addEventListener('click', () => (pop.style.display = 'none'));
  (frame.querySelector('[data-leave]') as HTMLElement).onclick = () => P().leave();
  g.on('partyInvite', (leader: string, size: number, role?: PartyRole | null) => {
    const ri = role ? ROLE_INFO[role] : null;
    inv.innerHTML = `<div style="color:${PARTY_CHAT_COLOR}"><b>${escapeHtml(leader)}</b> invites you to their party (${size}/4).</div>
      ${ri ? `<div class="fs-xs">They need a <b style="color:${ri.color}">${ri.icon} ${ri.name}</b>, and you fit.</div>` : ''}
      <div class="dim fs-xs">Members share kill XP nearby and fight at your side.</div>
      <div class="row"><button class="primary" data-a>Accept</button><button data-d>Decline</button></div>`;
    inv.style.display = 'block';
    (inv.querySelector('[data-a]') as HTMLElement).onclick = () => P().acceptInvite();
    (inv.querySelector('[data-d]') as HTMLElement).onclick = () => P().declineInvite();
  });
  g.on('party', () => {
    if (!P().invite) inv.style.display = 'none';
  });

  let timer = 0;
  const refresh = () => {
    if (!P().invite) inv.style.display = 'none';
    const p = P().playerParty;
    if (!p) {
      frame.style.display = 'none';
      return;
    }
    frame.style.display = 'block';
    const rows = p.members
      .map((id) => {
        let pct = 1;
        if (id === 'player') pct = g.p.hp / g.stats.maxHp;
        else {
          const a = g.sim.byId(id);
          if (a) pct = a.hp / g.sim.stats(a).maxHp;
        }
        const nm = escapeHtml(P().nameOf(id));
        const role = p.roles.get(id);
        const ri = role ? ROLE_INFO[role] : null;
        const badge = ri ? `<span class="role" style="color:${ri.color}" title="${ri.name}: ${escapeHtml(ri.desc)}">${ri.icon}</span>` : '<span class="role"></span>';
        return `<div class="pm">${badge}<span style="color:${id === 'player' ? '#ffd75a' : p.color}">${id === p.members[0] ? '★ ' : ''}${nm}</span><span class="bar"><i style="width:${Math.max(0, Math.min(100, pct * 100)).toFixed(0)}%"></i></span></div>`;
      })
      .join('');
    const nr = p.need ? ROLE_INFO[p.need] : null;
    const comp = p.balanced
      ? ` <span class="dim fs-xs" style="color:#ffe08a" title="A true Warden, a true Mender and a Striker: +${Math.round((COMP_TUNE.balancedFocusDmg - 1) * 100)}% damage on the elite you hunt.">· Balanced</span>`
      : nr && p.members.length < 4
        ? ` <span class="dim fs-xs" title="The group is looking for one.">· seeking a <span style="color:${nr.color}">${nr.name}</span></span>`
        : '';
    head.innerHTML = `<div style="color:${p.color};margin-bottom:3px">◆ Party (${p.members.length}/4)${comp}</div>`;
    const mine = p.roles.get('player');
    const mi = mine ? ROLE_INFO[mine] : null;
    rowsEl.innerHTML = rows + (mi ? `<div class="myrole dim">You are the <b style="color:${mi.color}">${mi.name}</b>: ${escapeHtml(mi.desc)}${g.delve ? ' (not below ground)' : ''}</div>` : '');
  };
  const loop = () => {
    timer++;
    if (timer % 15 === 0) {
      refresh();
      btn.classList.toggle('on', !!P().lfm);
      if (pop.style.display === 'block') {
        const L = P().lfm;
        const key = L ? `on|${L.coming.length}|${L.joined}` : `off|${P().lfmBlock() ?? ''}`.replace(/\d+s\.$/, '');
        if (key !== popKey) renderPop();
        else if (L) {
          const el = pop.querySelector('[data-left]');
          if (el) el.textContent = String(Math.max(0, Math.ceil(L.until - g.now)));
        }
      }
    }
    requestAnimationFrame(loop);
  };
  g.on('party', refresh);
  requestAnimationFrame(loop);
}
