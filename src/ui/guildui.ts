import { escapeHtml } from '../core/util';
import type { Game } from '../game/game';
import { GUILD_CHAT_COLOR, HALL, HALL_MAX, hallPerkText, INVITE_TOTAL_LEVEL, PLAYER_FOUND_FEE, QUEST_BANK_CUT, questPurse, questText, type Guild, type GuildQuest, type HallLine } from '../game/guilds';
import { CHAIN_STEPS, chainBonus } from '../game/questchains';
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
        `<tr class="${gd === mine ? 'me' : ''}"><td class="dim">${i + 1}</td><td><span style="color:${gd.color}">&lt;${escapeHtml(gd.tag)}&gt;</span> ${gName(gd)}<div class="dim" style="font-size:10px">led by ${escapeHtml(G.nameOf(gd.leader))}</div></td><td style="text-align:right">${gd.members.length}</td><td style="text-align:right">${tl.toLocaleString()}</td><td style="text-align:right">${gd.renown}</td><td style="text-align:right">${gd.laurels ?? 0}</td><td style="text-align:right">${gd.questsDone ?? 0}</td><td style="text-align:right">${gd.crowns ?? 0}</td><td style="text-align:right" class="gold">${fmtG(gd.bank)}</td></tr>`,
    )
    .join('');
  const table = G.list.length
    ? `<table><tr><th>#</th><th>Guild</th><th>Members</th><th>Total lv</th><th>Renown</th><th title="Weekly contests won">🏆</th><th title="Guild quests completed">⚑</th><th title="World bosses where the guild dealt the most damage">👑</th><th>Bank</th></tr>${rows}</table>`
    : `<p class="dim">No guild has been founded yet.</p>`;
  let me: string;
  if (mine) {
    const names = mine.members.map((m) => `<span${m === mine.leader ? ' title="Leader"' : ''}>${m === mine.leader ? '★ ' : ''}${escapeHtml(G.nameOf(m))}</span>`).join(', ');
    me = `<div class="frame" style="padding:6px 8px;margin-bottom:8px"><div style="color:${mine.color}"><b>&lt;${escapeHtml(mine.tag)}&gt; ${gName(mine, 300)}</b></div>
      <div class="dim" style="font-size:11px">Members: ${names}</div>
      <div class="row" style="margin-top:4px"><span class="dim" style="font-size:11px">Your guild's chat appears as [Guild].</span><span class="spacer"></span><button data-gleave>Leave guild</button></div>
      ${questHtml(g, mine)}${hallHtml(g, mine)}</div>`;
  } else {
    const tl = totalLevel(g.p.xp);
    me = `<div class="frame" style="padding:6px 8px;margin-bottom:8px"><div class="dim" style="font-size:11px">${tl >= INVITE_TOTAL_LEVEL ? 'Guild leaders may invite you while you adventure.' : `Guilds start recruiting adventurers at total level ${INVITE_TOTAL_LEVEL}.`}</div>
      <div class="row" style="margin-top:4px;gap:6px"><input data-gname maxlength="24" placeholder="Guild name" style="flex:1" /><button data-gfound>Found (${PLAYER_FOUND_FEE}g)</button></div><div data-gerr class="bad" style="font-size:11px"></div></div>`;
  }
  return me + feudHtml(g) + raceHtml(g) + contestHtml(g) + questBoardHtml(g) + `<div class="title" style="margin-top:8px">Guilds</div>` + table;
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

/** The player's guild quest: goal, progress, time left, purse and the top hands. */
function questHtml(g: Game, gd: Guild): string {
  const G = g.sim.guilds;
  const q = G.questOf(gd);
  if (!q) return '';
  const pct = Math.min(100, Math.floor((q.have / q.need) * 100));
  if (q.state !== 'open') {
    const next = Math.max(0, (q.next ?? g.now) - g.now);
    const last = q.need > 1 ? `Last quest ${q.state === 'done' ? '<span class="good">completed</span>' : `lapsed at ${pct}%`}: ${escapeHtml(questText(q))}. ` : '';
    return `<div style="margin-top:6px;font-size:12px"><b>Guild quest</b> <span class="dim" style="font-size:11px">${last}A new quest goes up in ${fmtLeft(next)}.</span>${chainHtml(g, gd, null)}</div>`;
  }
  const top = Object.entries(q.by)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([ref, v]) => `${escapeHtml(G.nameOf(ref))} ${v}`)
    .join(' · ');
  return `<div style="margin-top:6px;font-size:12px"><div class="row"><b>Guild quest</b><span class="spacer"></span><span class="dim" style="font-size:11px">ends in ${fmtLeft(Math.max(0, q.ends - g.now))}</span></div>
    <div>${escapeHtml(questText(q))} <span class="dim">— ${q.have}/${q.need}</span></div>
    <div class="gqbar"><div style="width:${pct}%;background:${gd.color}"></div></div>
    <div class="dim" style="font-size:10px">Purse <span class="gold">${fmtG(questPurse(q))}</span>: ${Math.round(QUEST_BANK_CUT * 100)}% to the bank, the rest shared by contribution. You: ${q.by.player ?? 0}.${top ? ` Top hands: ${top}.` : ''}</div>${chainHtml(g, gd, q)}</div>`;
}

/** The guild's quest chain: name, step pips and the bonus waiting at the end. */
function chainHtml(g: Game, gd: Guild, q: GuildQuest | null): string {
  const C = g.sim.guilds.chains;
  const c = C.chainOf(gd);
  if (!c) return '';
  const st = C.stepOf(c);
  const pips = Array.from({ length: CHAIN_STEPS }, (_, i) => (i < c.step ? '◆' : i === c.step ? '◈' : '◇')).join('');
  return `<div class="gchain" style="font-size:11px;margin-top:2px"><span title="Quest chain: ${CHAIN_STEPS} linked guild quests">⛓</span> <b>${escapeHtml(c.name)}</b> <span style="color:${gd.color}">${pips}</span> <span class="dim">step ${st.no}/${st.of}: ${escapeHtml(st.label)} · ${q && q.state === 'open' && q.chain === st.no ? `bonus at the end ≈ <span class="gold">${fmtG(chainBonus(c.purses + questPurse(q) * (CHAIN_STEPS - c.step)))}</span>` : 'bonus purse at the end'}</span></div>`;
}

/** The running inter-guild quest race (two progress bars) and the last outcomes. */
function raceHtml(g: Game): string {
  const C = g.sim.guilds.chains;
  const sc = C.raceScore();
  const past = C.raceLog.slice(-3).reverse();
  if (!sc && !past.length) return '';
  const mine = g.sim.guilds.playerGuild;
  const tag = (gd: Guild) => `<span style="color:${gd.color}">&lt;${escapeHtml(gd.tag)}&gt;</span>`;
  const bar = (gd: Guild, v: number) => {
    const pct = Math.min(100, Math.floor((v / sc!.need) * 100));
    return `<tr class="${gd === mine ? 'me' : ''}"><td>${tag(gd)}</td><td style="width:60%"><div class="gqbar"><div style="width:${pct}%;background:${gd.color}"></div></div></td><td style="text-align:right">${v}/${sc!.need}</td></tr>`;
  };
  const live = sc
    ? `<div class="row"><b>Guild Race</b> <span class="dim" style="font-size:11px">${escapeHtml(sc.goal)}</span><span class="spacer"></span><span class="dim" style="font-size:11px">ends in ${fmtLeft(sc.left)}</span></div>
    ${mine === sc.a || mine === sc.b ? `<div style="font-size:10px;color:#9fe0ff">Your guild is racing: your deeds toward the goal count for it. First to the mark wins.</div>` : ''}
    <table>${bar(sc.a, sc.ha)}${bar(sc.b, sc.hb)}</table>`
    : `<div class="row"><b>Guild Races</b></div>`;
  const hist = past.length
    ? `<div class="dim" style="font-size:10px">Recent races: ${past
        .map((r) => {
          const a = `<span style="color:${r.colorA}">&lt;${escapeHtml(r.tagA)}&gt;</span>`;
          const b = `<span style="color:${r.colorB}">&lt;${escapeHtml(r.tagB)}&gt;</span>`;
          return r.winner === '' ? `${a} = ${b}` : `${r.winner === 'a' ? a : b} beat ${r.winner === 'a' ? b : a}${r.bell ? ' (at the bell)' : ''}`;
        })
        .join(' · ')}</div>`
    : '';
  return `<div class="frame" style="padding:6px 8px;margin-bottom:8px">${live}${hist}</div>`;
}

/** Every guild's current quest, so rivals' progress is visible. */
function questBoardHtml(g: Game): string {
  const G = g.sim.guilds;
  const rows = G.list
    .map((gd) => ({ gd, q: G.questOf(gd) }))
    .filter((x) => x.q && x.q.state === 'open')
    .map(({ gd, q }) => {
      const pct = Math.min(100, Math.floor((q!.have / q!.need) * 100));
      const chain = q!.chain ? ` <span title="Quest chain step" style="color:${gd.color}">⛓${q!.chain}/${CHAIN_STEPS}</span>` : '';
      return `<tr><td><span style="color:${gd.color}">&lt;${escapeHtml(gd.tag)}&gt;</span></td><td class="dim" style="font-size:11px">${escapeHtml(questText(q!))}${chain}</td><td style="width:70px"><div class="gqbar"><div style="width:${pct}%;background:${gd.color}"></div></div></td><td style="text-align:right">${pct}%</td></tr>`;
    })
    .join('');
  if (!rows) return '';
  return `<div class="frame" style="padding:6px 8px;margin-bottom:8px"><b>Guild quests</b> <span class="dim" style="font-size:10px">Each guild posts shared quests; every member's deeds count. Completed quests pay a purse and add renown.</span><table>${rows}</table></div>`;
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
    ? `<div class="row"><b>Guild Feud</b> <span class="dim" style="font-size:11px">${escapeHtml(F.cur?.spark ?? '')}</span><span class="spacer"></span><span class="dim" style="font-size:11px">ends in ${fmtLeft(sc.left)}</span></div>
    ${mine === sc.a || mine === sc.b ? `<div style="font-size:10px;color:#ff9f7a">Your guild is in this feud: your hunting, gathering and crafting score for it.</div>` : ''}
    <table><tr><th>Guild</th><th>Hunt</th><th>Harvest</th><th>Craft</th><th>Total</th></tr>${row(sc.a, sc.pa)}${row(sc.b, sc.pb)}</table>`
    : `<div class="row"><b>Guild Feuds</b></div>`;
  const hist = past.length
    ? `<div class="dim" style="font-size:10px">Recent feuds: ${past
        .map((r) => {
          const a = `<span style="color:${r.colorA}">&lt;${escapeHtml(r.tagA)}&gt;</span>`;
          const b = `<span style="color:${r.colorB}">&lt;${escapeHtml(r.tagB)}&gt;</span>`;
          return r.winner === '' ? `${a} = ${b}` : r.winner === 'a' ? `${a} beat ${b}` : `${b} beat ${a}`;
        })
        .join(' · ')}</div>`
    : '';
  return `<div class="frame" style="padding:6px 8px;margin-bottom:8px">${live}${hist}</div>`;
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
.gtag { font-weight: bold; font-size: 0.92em; }
.gname { display: inline-block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: bottom; }
.gqbar { height: 6px; background: rgba(255,255,255,0.12); border-radius: 3px; overflow: hidden; margin: 3px 0; }
.gqbar > div { height: 100%; }`;
  document.head.appendChild(css);
  const inv = document.createElement('div');
  inv.id = 'guildinv';
  inv.className = 'frame';
  document.body.appendChild(inv);
  const G = () => g.sim.guilds;
  g.on('guildInvite', (gd: Guild, leader: string) => {
    inv.innerHTML = `<div style="color:${gd.color}"><b>${escapeHtml(leader)}</b> invites you to join <b>&lt;${escapeHtml(gd.tag)}&gt; ${gName(gd, 260)}</b> (${gd.members.length} members).</div>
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
