import { escapeHtml } from '../core/util';
import type { Game } from '../game/game';
import { PARTY_CHAT_COLOR, ROLE_INFO } from '../game/parties';

/** Party invite prompt + a small party frame (members, health, leave). */
export function mountPartyUI(g: Game) {
  const css = document.createElement('style');
  css.textContent = `
#partyinv { position: absolute; left: 50%; top: 32%; transform: translateX(-50%); padding: 10px 14px; z-index: 25; display: none; text-align: center; font-size: 13px; }
#partyinv .row { justify-content: center; margin-top: 8px; gap: 8px; }
#partyframe { position: absolute; left: 10px; top: 120px; padding: 6px 8px; font-size: 12px; min-width: 150px; display: none; z-index: 5; }
#partyframe .pm { display: flex; align-items: center; gap: 6px; margin: 2px 0; }
#partyframe .bar { flex: 1; height: 4px; background: #2a1e14; border-radius: 2px; overflow: hidden; min-width: 50px; }
#partyframe .bar i { display: block; height: 100%; background: #4c4; }
#partyframe .role { width: 14px; text-align: center; font-size: 11px; cursor: help; }
#partyframe .myrole { font-size: 10px; margin-top: 3px; max-width: 170px; line-height: 1.25; }
#partyframe button { font-size: 11px; padding: 1px 8px; margin-top: 4px; }
#chat .log .party .n { color: inherit; font-weight: bold; }`;
  document.head.appendChild(css);

  const inv = document.createElement('div');
  inv.id = 'partyinv';
  inv.className = 'frame';
  document.body.appendChild(inv);
  const frame = document.createElement('div');
  frame.id = 'partyframe';
  frame.className = 'frame';
  frame.innerHTML = `<div data-h></div><div data-rows></div><button data-leave>Leave party</button>`;
  document.body.appendChild(frame);
  const head = frame.querySelector('[data-h]') as HTMLElement;
  const rowsEl = frame.querySelector('[data-rows]') as HTMLElement;

  const P = () => g.sim.parties;
  (frame.querySelector('[data-leave]') as HTMLElement).onclick = () => P().leave();
  g.on('partyInvite', (leader: string, size: number) => {
    inv.innerHTML = `<div style="color:${PARTY_CHAT_COLOR}"><b>${escapeHtml(leader)}</b> invites you to their party (${size}/4).</div>
      <div class="dim" style="font-size:11px">Members share kill XP nearby and fight at your side.</div>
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
    head.innerHTML = `<div style="color:${p.color};margin-bottom:3px">◆ Party (${p.members.length}/4)</div>`;
    const mine = p.roles.get('player');
    const mi = mine ? ROLE_INFO[mine] : null;
    rowsEl.innerHTML = rows + (mi ? `<div class="myrole dim">You are the <b style="color:${mi.color}">${mi.name}</b>: ${escapeHtml(mi.desc)}${g.delve ? ' (not below ground)' : ''}</div>` : '');
  };
  const loop = () => {
    timer++;
    if (timer % 15 === 0) refresh();
    requestAnimationFrame(loop);
  };
  g.on('party', refresh);
  requestAnimationFrame(loop);
}
