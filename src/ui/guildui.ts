import { escapeHtml } from '../core/util';
import type { Game } from '../game/game';
import { GUILD_CHAT_COLOR, HALL, HALL_MAX, hallPerkText, INVITE_TOTAL_LEVEL, PLAYER_FOUND_FEE, type Guild, type HallLine } from '../game/guilds';
import { totalLevel } from '../game/state';

const fmtG = (v: number) => `${Math.floor(v).toLocaleString()}g`;

/** `<TAG>` badge for a speaker / adventurer name (empty when guildless). */
export function guildTagHtml(g: Game, name: string, ref?: string): string {
  const gd = ref ? g.sim.guilds.guildOf(ref) : g.sim.guilds.tagForName(name);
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
        `<tr class="${gd === mine ? 'me' : ''}"><td class="dim">${i + 1}</td><td><span style="color:${gd.color}">&lt;${escapeHtml(gd.tag)}&gt;</span> ${escapeHtml(gd.name)}<div class="dim" style="font-size:10px">led by ${escapeHtml(G.nameOf(gd.leader))}</div></td><td style="text-align:right">${gd.members.length}</td><td style="text-align:right">${tl.toLocaleString()}</td><td style="text-align:right">${gd.renown}</td><td style="text-align:right">${gd.laurels ?? 0}</td><td style="text-align:right" class="gold">${fmtG(gd.bank)}</td></tr>`,
    )
    .join('');
  const table = G.list.length
    ? `<table><tr><th>#</th><th>Guild</th><th>Members</th><th>Total lv</th><th>Renown</th><th title="Weekly contests won">🏆</th><th>Bank</th></tr>${rows}</table>`
    : `<p class="dim">No guild has been founded yet.</p>`;
  let me: string;
  if (mine) {
    const names = mine.members.map((m) => `<span${m === mine.leader ? ' title="Leader"' : ''}>${m === mine.leader ? '★ ' : ''}${escapeHtml(G.nameOf(m))}</span>`).join(', ');
    me = `<div class="frame" style="padding:6px 8px;margin-bottom:8px"><div style="color:${mine.color}"><b>&lt;${escapeHtml(mine.tag)}&gt; ${escapeHtml(mine.name)}</b></div>
      <div class="dim" style="font-size:11px">Members: ${names}</div>
      <div class="row" style="margin-top:4px"><span class="dim" style="font-size:11px">Your guild's chat appears as [Guild].</span><span class="spacer"></span><button data-gleave>Leave guild</button></div>
      ${hallHtml(g, mine)}</div>`;
  } else {
    const tl = totalLevel(g.p.xp);
    me = `<div class="frame" style="padding:6px 8px;margin-bottom:8px"><div class="dim" style="font-size:11px">${tl >= INVITE_TOTAL_LEVEL ? 'Guild leaders may invite you while you adventure.' : `Guilds start recruiting adventurers at total level ${INVITE_TOTAL_LEVEL}.`}</div>
      <div class="row" style="margin-top:4px;gap:6px"><input data-gname maxlength="24" placeholder="Guild name" style="flex:1" /><button data-gfound>Found (${PLAYER_FOUND_FEE}g)</button></div><div data-gerr class="bad" style="font-size:11px"></div></div>`;
  }
  return me + contestHtml(g) + `<div class="title" style="margin-top:8px">Guilds</div>` + table;
}

/** The player's guild hall: levels, perks and (for the leader) build buttons; anyone can donate. */
function hallHtml(g: Game, gd: Guild): string {
  const G = g.sim.guilds;
  const lead = gd.leader === 'player';
  const rows = HALL.map((h) => {
    const lvl = G.hallLevel(gd, h.id);
    const cost = G.nextCost(gd, h.id);
    const pips = '◆'.repeat(lvl) + '◇'.repeat(HALL_MAX - lvl);
    const now = lvl ? hallPerkText(h, lvl) : 'not built';
    const next = cost == null ? '<span class="dim">complete</span>' : lead ? `<button data-ghall="${h.id}"${gd.bank >= cost ? '' : ' disabled'}>Build (${fmtG(cost)})</button>` : `<span class="dim">next: ${fmtG(cost)}</span>`;
    return `<tr><td>${h.name}</td><td style="color:${gd.color}">${pips}</td><td class="dim" style="font-size:11px">${now}</td><td style="text-align:right">${next}</td></tr>`;
  }).join('');
  return `<div style="margin-top:6px;font-size:12px"><div class="row"><b>Guild hall</b><span class="spacer"></span><span>Bank <span class="gold">${fmtG(gd.bank)}</span></span><button data-gdon="100"${g.p.gold >= 100 ? '' : ' disabled'}>Donate 100g</button><button data-gdon="1000"${g.p.gold >= 1000 ? '' : ' disabled'}>1,000g</button></div>
    <table style="margin-top:2px">${rows}</table>
    <div class="dim" style="font-size:10px">${lead ? 'As leader you decide what the bank builds. Upgrades are paid from the guild bank.' : 'The leader spends the bank on upgrades; donations help.'}</div><div data-gherr class="bad" style="font-size:11px"></div></div>`;
}

function fmtLeft(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  return d > 0 ? `${d}d ${h}h` : `${h}h ${Math.floor((sec % 3600) / 60)}m`;
}

/** Weekly contest standings (points from members' kills, gathering and crafting). */
function contestHtml(g: Game): string {
  const G = g.sim.guilds;
  if (!G.list.length) return '';
  const mine = G.playerGuild;
  const st = G.standings().slice(0, 8);
  const n = (v: number) => Math.round(v).toLocaleString();
  const rows = st
    .map(({ gd, pts, total }, i) => `<tr class="${gd === mine ? 'me' : ''}"><td class="dim">${i + 1}</td><td><span style="color:${gd.color}">&lt;${escapeHtml(gd.tag)}&gt;</span></td><td style="text-align:right">${n(pts[0])}</td><td style="text-align:right">${n(pts[1])}</td><td style="text-align:right">${n(pts[2])}</td><td style="text-align:right"><b>${n(total)}</b></td></tr>`)
    .join('');
  const champs = (g.s.guilds?.champions ?? []).slice(-3).reverse();
  const past = champs.length ? `<div class="dim" style="font-size:10px">Recent winners: ${champs.map((c) => `<span style="color:${c.color}">&lt;${escapeHtml(c.tag)}&gt;</span> (${c.pts.toLocaleString()})`).join(' · ')}</div>` : '';
  return `<div class="frame" style="padding:6px 8px;margin-bottom:8px"><div class="row"><b>Weekly Guild Contest</b> <span class="dim" style="font-size:11px">week ${G.contest.week + 1}</span><span class="spacer"></span><span class="dim" style="font-size:11px">ends in ${fmtLeft(Math.max(0, G.contestLeft))}</span></div>
    <div class="dim" style="font-size:10px">Members earn points by hunting, gathering and crafting. The top guild each week earns a laurel 🏆.</div>
    <table><tr><th>#</th><th>Guild</th><th>Hunt</th><th>Harvest</th><th>Craft</th><th>Total</th></tr>${rows}</table>${past}</div>`;
}

export function bindGuilds(el: HTMLElement, g: Game, rerender: () => void, setFocus: (f: boolean) => void) {
  const G = g.sim.guilds;
  const leave = el.querySelector<HTMLElement>('[data-gleave]');
  if (leave) leave.onclick = () => (G.leave(), rerender());
  el.querySelectorAll<HTMLElement>('[data-ghall]').forEach(
    (b) =>
      (b.onclick = () => {
        const err = G.playerBuild(b.dataset.ghall as HallLine);
        if (err) (el.querySelector('[data-gherr]') as HTMLElement).textContent = err;
        else rerender();
      }),
  );
  el.querySelectorAll<HTMLElement>('[data-gdon]').forEach((b) => (b.onclick = () => (G.donate(Number(b.dataset.gdon)), rerender())));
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
