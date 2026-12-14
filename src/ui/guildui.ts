import { escapeHtml } from '../core/util';
import type { Game } from '../game/game';
import { GUILD_CHAT_COLOR, INVITE_TOTAL_LEVEL, PLAYER_FOUND_FEE, type Guild } from '../game/guilds';
import { totalLevel } from '../game/state';

const fmtG = (v: number) => `${Math.floor(v).toLocaleString()}g`;

/** `<TAG>` badge for a speaker / adventurer name (empty when guildless). */
export function guildTagHtml(g: Game, name: string): string {
  const gd = g.sim.guilds.tagForName(name);
  return gd ? `<span class="gtag" title="${escapeHtml(gd.name)}" style="color:${gd.color}">&lt;${escapeHtml(gd.tag)}&gt;</span> ` : '';
}

/** Realm panel "Guilds" tab: leaderboard + the player's guild actions. */
export function guildsTabHtml(g: Game): string {
  const G = g.sim.guilds;
  const mine = G.playerGuild;
  const rows = [...G.list]
    .map((gd) => ({ gd, tl: G.totalLevels(gd) }))
    .sort((a, b) => b.tl - a.tl)
    .map(
      ({ gd, tl }, i) =>
        `<tr class="${gd === mine ? 'me' : ''}"><td class="dim">${i + 1}</td><td><span style="color:${gd.color}">&lt;${escapeHtml(gd.tag)}&gt;</span> ${escapeHtml(gd.name)}<div class="dim" style="font-size:10px">led by ${escapeHtml(G.nameOf(gd.leader))}</div></td><td style="text-align:right">${gd.members.length}</td><td style="text-align:right">${tl.toLocaleString()}</td><td style="text-align:right">${gd.renown}</td><td style="text-align:right" class="gold">${fmtG(gd.bank)}</td></tr>`,
    )
    .join('');
  const table = G.list.length
    ? `<table><tr><th>#</th><th>Guild</th><th>Members</th><th>Total lv</th><th>Renown</th><th>Bank</th></tr>${rows}</table>`
    : `<p class="dim">No guild has been founded yet.</p>`;
  let me: string;
  if (mine) {
    const names = mine.members.map((m) => `<span${m === mine.leader ? ' title="Leader"' : ''}>${m === mine.leader ? '★ ' : ''}${escapeHtml(G.nameOf(m))}</span>`).join(', ');
    me = `<div class="frame" style="padding:6px 8px;margin-bottom:8px"><div style="color:${mine.color}"><b>&lt;${escapeHtml(mine.tag)}&gt; ${escapeHtml(mine.name)}</b></div>
      <div class="dim" style="font-size:11px">Members: ${names}</div>
      <div class="row" style="margin-top:4px"><span class="dim" style="font-size:11px">Your guild's chat appears as [Guild].</span><span class="spacer"></span><button data-gleave>Leave guild</button></div></div>`;
  } else {
    const tl = totalLevel(g.p.xp);
    me = `<div class="frame" style="padding:6px 8px;margin-bottom:8px"><div class="dim" style="font-size:11px">${tl >= INVITE_TOTAL_LEVEL ? 'Guild leaders may invite you while you adventure.' : `Guilds start recruiting adventurers at total level ${INVITE_TOTAL_LEVEL}.`}</div>
      <div class="row" style="margin-top:4px;gap:6px"><input data-gname maxlength="24" placeholder="Guild name" style="flex:1" /><button data-gfound>Found (${PLAYER_FOUND_FEE}g)</button></div><div data-gerr class="bad" style="font-size:11px"></div></div>`;
  }
  return me + table;
}

export function bindGuilds(el: HTMLElement, g: Game, rerender: () => void, setFocus: (f: boolean) => void) {
  const G = g.sim.guilds;
  const leave = el.querySelector<HTMLElement>('[data-gleave]');
  if (leave) leave.onclick = () => (G.leave(), rerender());
  const input = el.querySelector<HTMLInputElement>('[data-gname]');
  const btn = el.querySelector<HTMLElement>('[data-gfound]');
  if (!input || !btn) return;
  const go = () => {
    const err = G.found(input.value);
    if (err) (el.querySelector('[data-gerr]') as HTMLElement).textContent = err;
    else rerender();
  };
  input.onfocus = () => setFocus(true);
  input.onblur = () => setFocus(false);
  input.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') go();
  };
  btn.onclick = go;
}

/** Guild invite prompt. */
export function mountGuildUI(g: Game) {
  const css = document.createElement('style');
  css.textContent = `
#guildinv { position: absolute; left: 50%; top: 40%; transform: translateX(-50%); padding: 10px 14px; z-index: 25; display: none; text-align: center; font-size: 13px; }
#guildinv .row { justify-content: center; margin-top: 8px; gap: 8px; }
#chat .log .guild .n { color: inherit; font-weight: bold; }
.gtag { font-weight: bold; font-size: 0.92em; }`;
  document.head.appendChild(css);
  const inv = document.createElement('div');
  inv.id = 'guildinv';
  inv.className = 'frame';
  document.body.appendChild(inv);
  const G = () => g.sim.guilds;
  g.on('guildInvite', (gd: Guild, leader: string) => {
    inv.innerHTML = `<div style="color:${gd.color}"><b>${escapeHtml(leader)}</b> invites you to join <b>&lt;${escapeHtml(gd.tag)}&gt; ${escapeHtml(gd.name)}</b> (${gd.members.length} members).</div>
      <div class="dim" style="font-size:11px">Guildmates chat on the <span style="color:${GUILD_CHAT_COLOR}">[Guild]</span> channel and like to group up.</div>
      <div class="row"><button class="primary" data-a>Accept</button><button data-d>Decline</button></div>`;
    inv.style.display = 'block';
    (inv.querySelector('[data-a]') as HTMLElement).onclick = () => G().acceptInvite();
    (inv.querySelector('[data-d]') as HTMLElement).onclick = () => G().declineInvite();
  });
  g.on('guild', () => {
    if (!G().invite) inv.style.display = 'none';
  });
  setInterval(() => {
    if (!G().invite) inv.style.display = 'none';
  }, 1000);
}
