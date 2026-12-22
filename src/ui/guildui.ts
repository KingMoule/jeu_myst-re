import { escapeHtml } from '../core/util';
import type { Game } from '../game/game';
import { act } from '../game/ops';
import { GUILD_CHAT_COLOR, HALL, HALL_MAX, hallPerkText, INVITE_TOTAL_LEVEL, PLAYER_FOUND_FEE, QUEST_BANK_CUT, questPurse, questText, type Guild, type HallLine } from '../game/guilds';
import { WAGER_TAX } from '../game/feuds';
import { CHARTER_BANK_CUT, charterName, RACE_BONUS, sealPurse, stepPurse, stepText, stepTitle } from '../game/charters';
import { MAT } from '../data/items';
import { totalLevel } from '../game/state';

const fmtG = (v: number) => `${Math.floor(v).toLocaleString()}g`;
/** A guild name that never breaks a layout: ellipsis past the width, full name on hover. */
const gName = (gd: Guild, w = 170) => `<span class="gname" style="max-width:${w}px" title="${escapeHtml(gd.name)}">${escapeHtml(gd.name)}</span>`;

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
        `<tr class="${gd === mine ? 'me' : ''}"><td class="dim">${i + 1}</td><td><span style="color:${gd.color}">&lt;${escapeHtml(gd.tag)}&gt;</span> ${gName(gd)}<div class="dim fs-xs">led by ${escapeHtml(G.nameOf(gd.leader))}</div></td><td style="text-align:right">${gd.members.length}</td><td style="text-align:right">${tl.toLocaleString()}</td><td style="text-align:right">${gd.renown}</td><td style="text-align:right">${gd.laurels ?? 0}</td><td style="text-align:right">${gd.questsDone ?? 0}</td>${g.sim.mirrored ? '' : `<td style="text-align:right">${gd.crowns ?? 0}</td>`}<td style="text-align:right" class="gold">${fmtG(gd.bank)}</td></tr>`,
    )
    .join('');
  const table = G.list.length
    ? `<div class="tscroll"><table><tr><th>#</th><th>Guild</th><th>Members</th><th>Total lv</th><th>Renown</th><th title="Weekly contests won">🏆</th><th title="Guild quests completed">⚑</th>${g.sim.mirrored ? '' : '<th title="World bosses where the guild dealt the most damage">👑</th>'}<th>Bank</th></tr>${rows}</table></div>`
    : `<p class="dim">No guild has been founded yet.</p>`;
  let me: string;
  if (mine) {
    const names = mine.members.map((m) => `<span${m === mine.leader ? ' title="Leader"' : ''}>${m === mine.leader ? '★ ' : ''}${escapeHtml(G.nameOf(m))}</span>`).join(', ');
    me = `<div class="card"><div style="color:${mine.color}"><b>&lt;${escapeHtml(mine.tag)}&gt; ${gName(mine, 300)}</b></div>
      <div class="dim fs-xs">Members: ${names}</div>
      <div class="row" style="margin-top:4px"><span class="dim fs-xs">Your guild's chat appears as [Guild].</span><span class="spacer"></span><button data-gleave>Leave guild</button></div>
      ${charterHtml(g, mine)}${questHtml(g, mine)}${hallHtml(g, mine)}</div>`;
  } else {
    const tl = totalLevel(g.p.xp);
    me = `<div class="card"><div class="dim fs-xs">${g.sim.mirrored ? 'Found a guild of your own: adventurers of the realm may ask to join it.' : tl >= INVITE_TOTAL_LEVEL ? 'Guild leaders may invite you while you adventure.' : `Guilds start recruiting adventurers at total level ${INVITE_TOTAL_LEVEL}.`}</div>
      <div class="row" style="margin-top:4px;gap:6px"><input data-gname maxlength="24" placeholder="Guild name" style="flex:1" /><button data-gfound>Found (${PLAYER_FOUND_FEE}g)</button></div><div data-gerr class="bad fs-xs"></div></div>`;
  }
  return me + feudHtml(g) + contestHtml(g) + questBoardHtml(g) + `<div class="title sect">Guilds</div>` + table;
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
    return `<tr><td>${h.name}</td><td style="color:${gd.color}">${pips}</td><td class="dim fs-xs">${now}</td><td style="text-align:right">${next}</td></tr>`;
  }).join('');
  return `<div class="fs-sm" style="margin-top:6px"><div class="row"><b>Guild hall</b><span class="spacer"></span><span>Bank <span class="gold">${fmtG(gd.bank)}</span></span><button data-gdon="100"${g.p.gold >= 100 ? '' : ' disabled'}>Donate 100g</button><button data-gdon="1000"${g.p.gold >= 1000 ? '' : ' disabled'}>1,000g</button></div>
    <table style="margin-top:2px">${rows}</table>
    <div class="dim fs-xs">${lead ? 'As leader you decide what the bank builds. Upgrades are paid from the guild bank.' : 'The leader spends the bank on upgrades; donations help.'}</div><div data-gherr class="bad fs-xs"></div></div>`;
}

/** Guilds 4.0: the player's guild charter (a chain of three tasks), the rival racing it, and the hand-in button. */
export function charterHtml(g: Game, gd: Guild): string {
  const C = g.sim.guilds.charters;
  const c = C.cur;
  if (!c) return '';
  const seals = `<span class="dim fs-xs" title="Charters sealed · charter races won">📜 ${gd.charters ?? 0} · 🏁 ${gd.chartersWon ?? 0}</span>`;
  if (c.state !== 'open') {
    const next = Math.max(0, (c.next ?? g.now) - g.now);
    const last = c.last
      ? `Last charter, ${escapeHtml(charterName(c))}: ${c.last === 'won' ? '<span class="good">sealed first</span>' : c.last === 'lost' ? `sealed first by &lt;${escapeHtml(c.winner ?? '?')}&gt;` : c.last === 'sealed' ? '<span class="good">sealed</span>' : 'ran out of time'}. `
      : '';
    return `<div class="fs-sm gcharter" style="margin-top:6px"><div class="row"><b>Guild charter</b><span class="spacer"></span>${seals}</div><div class="dim fs-xs">${last}The hall sends a new charter in ${fmtLeft(next)}.</div></div>`;
  }
  const me = c.sides[0];
  const steps = c.steps
    .map((st, i) => {
      const done = i < me.step;
      const cur = i === me.step;
      const pct = cur ? Math.min(100, Math.floor((me.have / st.need) * 100)) : done ? 100 : 0;
      return `<li class="${done ? 'done' : cur ? 'cur' : 'dim'}"><div class="row"><span>${done ? '✔' : cur ? '▸' : '·'} <b>${escapeHtml(stepTitle(c, i))}</b></span><span class="spacer"></span><span class="gold fs-xs">${fmtG(stepPurse(st))}</span></div>
        <div class="fs-xs${cur ? '' : ' dim'}">${escapeHtml(stepText(st))}${cur ? ` — ${me.have}/${st.need}` : ''}</div>${cur ? `<div class="gqbar"><div style="width:${pct}%;background:${gd.color}"></div></div>` : ''}</li>`;
    })
    .join('');
  const rival = c.sides[1];
  const rg = rival ? g.sim.guilds.list.find((x) => x.id === rival.guild) : null;
  const race = rival
    ? `<div class="fs-xs">Racing <span style="color:${rg?.color ?? '#ccc'}">&lt;${escapeHtml(rival.tag)}&gt;</span>: ${rival.step >= 3 ? '<b>sealed it first</b>' : `task ${rival.step + 1}/3, ${Math.floor((rival.have / c.steps[rival.step].need) * 100)}%`}${c.winner ? '' : ` · first to seal earns +${Math.round(RACE_BONUS * 100)}% on the seal`}</div>`
    : '';
  const d = C.canDeliver();
  const hand = d
    ? `<div class="row fs-xs" style="gap:6px"><span class="dim">In your bags: ${d.have} ${escapeHtml(MAT[d.mat]?.name ?? d.mat)}.</span><span class="spacer"></span><button data-gcdeliver${d.have > 0 ? '' : ' disabled'}>Hand in ${Math.min(d.have, d.want)}</button></div>`
    : '';
  const top = Object.entries(me.by)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([ref, v]) => `${escapeHtml(g.sim.guilds.nameOf(ref))} ${v}`)
    .join(' · ');
  return `<div class="fs-sm gcharter" style="margin-top:6px"><div class="row"><b>Guild charter</b>&nbsp;<span style="color:${gd.color}">${escapeHtml(charterName(c))}</span><span class="spacer"></span><span class="dim fs-xs">ends in ${fmtLeft(Math.max(0, c.ends - g.now))}</span></div>
    <ol class="gcsteps">${steps}</ol>${hand}${race}
    <div class="dim fs-xs">Each task pays its purse (${Math.round(CHARTER_BANK_CUT * 100)}% to the bank, the rest by contribution); sealing all three pays <span class="gold">${fmtG(sealPurse(c))}</span> more. ${seals}${top ? ` Hands on this task: ${top}.` : ''}</div></div>`;
}

/** The player's guild quest: goal, progress, time left, purse and the top hands. */
function questHtml(g: Game, gd: Guild): string {
  const G = g.sim.guilds;
  const q = G.questOf(gd);
  if (!q) return '';
  const pct = Math.min(100, Math.floor((q.have / q.need) * 100));
  if (q.state !== 'open') {
    const next = Math.max(0, (q.next ?? g.now) - g.now);
    const last = q.need > 1 ? `Last quest ${q.state === 'done' ? '<span class="good">completed</span>' : `lapsed at ${pct}%`}: ${escapeHtml(questText(q))}. ` : '';
    return `<div class="fs-sm" style="margin-top:6px"><b>Guild quest</b> <span class="dim fs-xs">${last}A new quest goes up in ${fmtLeft(next)}.</span></div>`;
  }
  const top = Object.entries(q.by)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([ref, v]) => `${escapeHtml(G.nameOf(ref))} ${v}`)
    .join(' · ');
  return `<div class="fs-sm" style="margin-top:6px"><div class="row"><b>Guild quest</b><span class="spacer"></span><span class="dim fs-xs">ends in ${fmtLeft(Math.max(0, q.ends - g.now))}</span></div>
    <div>${escapeHtml(questText(q))} <span class="dim">— ${q.have}/${q.need}</span></div>
    <div class="gqbar"><div style="width:${pct}%;background:${gd.color}"></div></div>
    <div class="dim fs-xs">Purse <span class="gold">${fmtG(questPurse(q))}</span>: ${Math.round(QUEST_BANK_CUT * 100)}% to the bank, the rest shared by contribution. You: ${q.by.player ?? 0}.${top ? ` Top hands: ${top}.` : ''}</div></div>`;
}

/** Every guild's current quest, so rivals' progress is visible. */
function questBoardHtml(g: Game): string {
  const G = g.sim.guilds;
  const rows = G.list
    .map((gd) => ({ gd, q: G.questOf(gd) }))
    .filter((x) => x.q && x.q.state === 'open')
    .map(({ gd, q }) => {
      const pct = Math.min(100, Math.floor((q!.have / q!.need) * 100));
      return `<tr><td><span style="color:${gd.color}">&lt;${escapeHtml(gd.tag)}&gt;</span></td><td class="dim fs-xs">${escapeHtml(questText(q!))}</td><td style="width:70px"><div class="gqbar"><div style="width:${pct}%;background:${gd.color}"></div></div></td><td style="text-align:right">${pct}%</td></tr>`;
    })
    .join('');
  if (!rows) return '';
  return `<div class="card"><b>Guild quests</b> <span class="dim fs-xs">Each guild posts shared quests; every member's deeds count. Completed quests pay a purse and add renown.</span><table>${rows}</table></div>`;
}

function fmtLeft(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  return d > 0 ? `${d}d ${h}h` : `${h}h ${Math.floor((sec % 3600) / 60)}m`;
}

/** The running guild feud's scoreboard, and the last outcomes. */
function feudHtml(g: Game): string {
  const F = g.sim.guilds.feuds;
  const sc = F.score();
  const past = F.history.slice(-3).reverse();
  if (!sc && !past.length) return '';
  const n = (v: number) => Math.round(v).toLocaleString();
  const mine = g.sim.guilds.playerGuild;
  const tag = (gd: Guild) => `<span style="color:${gd.color}">&lt;${escapeHtml(gd.tag)}&gt;</span>`;
  const row = (gd: Guild, p: [number, number, number]) =>
    `<tr class="${gd === mine ? 'me' : ''}"><td>${tag(gd)}</td><td style="text-align:right">${n(p[0])}</td><td style="text-align:right">${n(p[1])}</td><td style="text-align:right">${n(p[2])}</td><td style="text-align:right"><b>${n(p[0] + p[1] + p[2])}</b></td></tr>`;
  const live = sc
    ? `<div class="row"><b>Guild Feud</b> <span class="dim fs-xs">${escapeHtml(F.cur?.spark ?? '')}</span><span class="spacer"></span><span class="dim fs-xs">ends in ${fmtLeft(sc.left)}</span></div>
    ${mine === sc.a || mine === sc.b ? `<div class="fs-xs" style="color:#ff9f7a">Your guild is in this feud: your hunting, gathering and crafting score for it.</div>` : ''}
    <table><tr><th>Guild</th><th>Hunt</th><th>Harvest</th><th>Craft</th><th>Total</th></tr>${row(sc.a, sc.pa)}${row(sc.b, sc.pb)}</table>${wagerHtml(g)}`
    : `<div class="row"><b>Guild Feuds</b></div>`;
  const hist = past.length
    ? `<div class="dim fs-xs">Recent feuds: ${past
        .map((r) => {
          const a = `<span style="color:${r.colorA}">&lt;${escapeHtml(r.tagA)}&gt;</span>`;
          const b = `<span style="color:${r.colorB}">&lt;${escapeHtml(r.tagB)}&gt;</span>`;
          const res = r.winner === '' ? `${a} = ${b}` : r.winner === 'a' ? `${a} beat ${b}` : `${b} beat ${a}`;
          return res + (r.pot ? ` <span class="gold">(${n(r.pot)}g pot)</span>` : '') + (r.truce ? ' 🕊' : '');
        })
        .join(' · ')}</div>`
    : '';
  const truces = F.truces.length
    ? `<div class="dim fs-xs">Truces: ${F.truces
        .map((t) => `&lt;${escapeHtml(t.tagA)}&gt; 🕊 &lt;${escapeHtml(t.tagB)}&gt; (${fmtLeft(t.until - g.now)})`)
        .join(' · ')}</div>`
    : '';
  return `<div class="card">${live}${hist}${truces}</div>`;
}

/** The feud's wager: the pot, or the challenge waiting on the player (as guild leader). */
function wagerHtml(g: Game): string {
  const F = g.sim.guilds.feuds;
  const f = F.cur;
  if (!f) return '';
  if (f.stake) return `<div class="fs-xs">Wager: <span class="gold">${f.stake.toLocaleString()}g</span> a side · winner takes the <span class="gold">${(f.stake * 2).toLocaleString()}g</span> pot (${Math.round(WAGER_TAX * 100)}% house cut).</div>`;
  const o = F.wagerOffer();
  if (!o) return '';
  const mine = g.sim.guilds.playerGuild!;
  return `<div class="row fs-xs" style="gap:6px"><span>&lt;${escapeHtml(o.foe.tag)}&gt; challenges you to a wager of <span class="gold">${o.gold.toLocaleString()}g</span> a side (${fmtLeft(o.left)} to accept).</span><span class="spacer"></span><button data-gwager${mine.bank >= o.gold ? '' : ' disabled'}>Accept from bank</button></div><div data-gwerr class="bad fs-xs"></div>`;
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
  const past = champs.length ? `<div class="dim fs-xs">Recent winners: ${champs.map((c) => `<span style="color:${c.color}">&lt;${escapeHtml(c.tag)}&gt;</span> (${c.pts.toLocaleString()})`).join(' · ')}</div>` : '';
  return `<div class="card"><div class="row"><b>Weekly Guild Contest</b> <span class="dim fs-xs">week ${G.contest.week + 1}</span><span class="spacer"></span><span class="dim fs-xs">ends in ${fmtLeft(Math.max(0, G.contestLeft))}</span></div>
    <div class="dim fs-xs">Members earn points by hunting, gathering and crafting. The top guild each week earns a laurel 🏆.</div>
    <table><tr><th>#</th><th>Guild</th><th>Hunt</th><th>Harvest</th><th>Craft</th><th>Total</th></tr>${rows}</table>${past}</div>`;
}

export function bindGuilds(el: HTMLElement, g: Game, rerender: () => void, setFocus: (f: boolean) => void) {
  const leave = el.querySelector<HTMLElement>('[data-gleave]');
  if (leave) leave.onclick = () => (act(g, 'guildLeave'), rerender());
  el.querySelectorAll<HTMLElement>('[data-ghall]').forEach(
    (b) =>
      (b.onclick = () => {
        const err = act(g, 'guildBuild', b.dataset.ghall as HallLine);
        if (err) (el.querySelector('[data-gherr]') as HTMLElement).textContent = err;
        else rerender();
      }),
  );
  const dl = el.querySelector<HTMLElement>('[data-gcdeliver]');
  if (dl) dl.onclick = () => (act(g, 'guildDeliver'), rerender());
  el.querySelectorAll<HTMLElement>('[data-gwager]').forEach(
    (b) =>
      (b.onclick = () => {
        const err = act(g, 'guildWager');
        if (err) {
          const e = el.querySelector<HTMLElement>('[data-gwerr]');
          if (e) e.textContent = err;
        } else rerender();
      }),
  );
  // S2.4: every action is an op (game/ops.ts `guild*`): solo, a plain call; `?realm=server`, the server runs it
  el.querySelectorAll<HTMLElement>('[data-gdon]').forEach((b) => (b.onclick = () => (act(g, 'guildDonate', Number(b.dataset.gdon)), rerender())));
  const input = el.querySelector<HTMLInputElement>('[data-gname]');
  const btn = el.querySelector<HTMLElement>('[data-gfound]');
  if (!input || !btn) return;
  const go = () => {
    const err = act(g, 'guildFound', input.value);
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
#guildinv { position: absolute; left: 50%; top: 40%; transform: translateX(-50%); padding: 10px 14px; z-index: 25; display: none; text-align: center; font-size: var(--fs-md); }
#guildinv .row { justify-content: center; margin-top: var(--sp-4); gap: var(--sp-4); }
#chat .log .guild .n { color: inherit; font-weight: bold; }
.gtag { font-weight: bold; font-size: 0.92em; }
.gname { display: inline-block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: bottom; }
.gqbar { height: 6px; background: rgba(255,255,255,0.12); border-radius: 3px; overflow: hidden; margin: 3px 0; }
.gqbar > div { height: 100%; }
.gcsteps { list-style: none; margin: 3px 0; padding: 0; }
.gcsteps li { padding: 2px 6px; border-left: 2px solid rgba(255,255,255,0.12); margin: 2px 0; }
.gcsteps li.cur { border-left-color: currentColor; background: rgba(255,255,255,0.04); }
.gcsteps li.done { opacity: 0.7; }`;
  document.head.appendChild(css);
  const inv = document.createElement('div');
  inv.id = 'guildinv';
  inv.className = 'frame';
  document.body.appendChild(inv);
  const G = () => g.sim.guilds;
  g.on('guildInvite', (gd: Guild, leader: string) => {
    inv.innerHTML = `<div style="color:${gd.color}"><b>${escapeHtml(leader)}</b> invites you to join <b>&lt;${escapeHtml(gd.tag)}&gt; ${gName(gd, 260)}</b> (${gd.members.length} members).</div>
      <div class="dim fs-xs">Guildmates chat on the <span style="color:${GUILD_CHAT_COLOR}">[Guild]</span> channel and like to group up.</div>
      <div class="row"><button class="primary" data-a>Accept</button><button data-d>Decline</button></div>`;
    inv.style.display = 'block';
    (inv.querySelector('[data-a]') as HTMLElement).onclick = () => act(g, 'guildAccept');
    (inv.querySelector('[data-d]') as HTMLElement).onclick = () => act(g, 'guildDecline');
  });
  g.on('guild', () => {
    if (!G().invite) inv.style.display = 'none';
  });
  setInterval(() => {
    if (!G().invite) inv.style.display = 'none';
  }, 1000);
}
