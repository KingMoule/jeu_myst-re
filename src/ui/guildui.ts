// Guilds: the Realm window's tab, in the interface kit's cards and rows (docs/design/look2-ui.md B4), the guild's tag
// beside a name, and the invite. panels/guild.css is layout only.
import './panels/guild.css';
import './panels/mates.css';
import { escapeHtml } from '../core/util';
import { rowHtml, sectHtml, tagHtml } from './kit/kit';
import type { Game } from '../game/game';
import { act } from '../game/ops';
import { GUILD_CHAT_COLOR, HALL, HALL_MAX, hallPerkText, INVITE_TOTAL_LEVEL, PLAYER_FOUND_FEE, QUEST_BANK_CUT, questPurse, questText, type Guild, type HallLine } from '../game/guilds';
import { WAGER_TAX } from '../game/feuds';
import { CHARTER_BANK_CUT, charterName, RACE_BONUS, sealPurse, stepPurse, stepText, stepTitle } from '../game/charters';
import { MAT } from '../data/items';
import { totalLevel } from '../game/state';
import { nameMenu } from './kit/menus';
import { dress } from './cut/sheets';
import { faceOf, recruits } from './cut/sheets/ask';

const fmtG = (v: number) => `${Math.floor(v).toLocaleString()}g`;
/** A guild name that never breaks a layout: ellipsis past the width, full name on hover. */
const gName = (gd: Guild, w = 170) => `<span class="gname" style="max-width:${w}px" title="${escapeHtml(gd.name)}">${escapeHtml(gd.name)}</span>`;

/** `<TAG>` badge for a speaker / adventurer name (empty when guildless). */
export function guildTagHtml(g: Game, name: string, ref?: string): string {
  const gd = ref ? g.sim.guilds.guildOf(ref) : g.sim.guilds.tagForName(name);
  return gd ? `<span class="gtag" title="${escapeHtml(gd.name)}" style="color:${gd.color}">&lt;${escapeHtml(gd.tag)}&gt;</span> ` : '';
}

/** A card's title, what is told beside it, and (at the right) its clock or its button. */
const headRow = (title: string, beside = '', right = ''): string => `<div class="gd-head"><span class="title">${title}</span>${beside}<span class="spacer"></span>${right}</div>`;
const card = (body: string, cls = ''): string => `<div class="card gd-card${cls}">${body}</div>`;
const note = (html: string): string => `<div class="dim fs-xs">${html}</div>`;
/** How far a task is, in the guild's colour. */
const progress = (pct: number, color: string): string => `<div class="bar thin" style="--fill:${color}"><i style="width:${pct}%"></i></div>`;
const tagOf = (gd: { color: string; tag: string }): string => `<span style="color:${gd.color}">&lt;${escapeHtml(gd.tag)}&gt;</span>`;
const num = (v: string | number): string => `<td class="gd-num">${v}</td>`;

/** Realm panel "Guilds" tab: the player's guild, the feud, the contest, the quests, and the leaderboard. */
export function guildsTabHtml(g: Game): string {
  const G = g.sim.guilds;
  const mine = G.playerGuild;
  const rows = [...G.list]
    .map((gd) => ({ gd, tl: G.totalLevels(gd) }))
    .sort((a, b) => b.tl - a.tl)
    .map(
      ({ gd, tl }, i) =>
        `<tr class="${gd === mine ? 'me' : ''}"><td class="dim">${i + 1}</td><td>${tagOf(gd)} ${gName(gd)}<div class="dim fs-xs">led by ${escapeHtml(G.nameOf(gd.leader))}</div></td>${num(gd.members.length)}${num(tl.toLocaleString())}${num(gd.renown)}${num(gd.laurels ?? 0)}${num(gd.questsDone ?? 0)}${g.sim.mirrored ? '' : num(gd.crowns ?? 0)}<td class="gd-num gold">${fmtG(gd.bank)}</td></tr>`,
    )
    .join('');
  const table = G.list.length
    ? `<div class="tscroll"><table><tr><th>#</th><th>Guild</th><th>Members</th><th>Total lv</th><th>Renown</th><th title="Weekly contests won">🏆</th><th title="Guild quests completed">⚑</th>${g.sim.mirrored ? '' : '<th title="World bosses where the guild dealt the most damage">👑</th>'}<th>Bank</th></tr>${rows}</table></div>`
    : `<p class="dim">No guild has been founded yet.</p>`;
  let me: string;
  if (mine) {
    me = card(`${headRow(`<span style="color:${mine.color}">&lt;${escapeHtml(mine.tag)}&gt; ${gName(mine, 300)}</span>`, '', '<button data-gleave>Leave guild</button>')}${note("Your guild's chat appears as [Guild].")}`)
      + charterHtml(g, mine) + questHtml(g, mine) + hallHtml(g, mine) + membersHtml(g, mine);
  } else {
    const tl = totalLevel(g.p.xp);
    me = card(`${note(g.sim.mirrored ? 'Found a guild of your own: adventurers of the realm may ask to join it.' : tl >= INVITE_TOTAL_LEVEL ? 'Guild leaders may invite you while you adventure.' : `Guilds start recruiting adventurers at total level ${INVITE_TOTAL_LEVEL}.`)}
      <div class="gd-found"><input data-gname maxlength="24" placeholder="Guild name" aria-label="Guild name" /><button data-gfound class="primary">Found (${PLAYER_FOUND_FEE}g)</button></div><div data-gerr class="bad fs-xs"></div>`);
  }
  return me + feudHtml(g) + contestHtml(g) + questBoardHtml(g) + sectHtml('Guilds', G.list.length) + table;
}

/** Who is in the player's guild, the leader starred. */
function membersHtml(g: Game, gd: Guild): string {
  const rows = gd.members
    .map((m) => {
      const lead = m === gd.leader;
      return rowHtml({ pic: lead ? '★' : '👤', name: `<span${lead ? ' title="Leader"' : ''}>${escapeHtml(g.sim.guilds.nameOf(m))}</span>` });
    })
    .join('');
  return card(`${headRow('Members', `<span class="k-n">${gd.members.length}</span>`)}<div class="gd-members">${rows}</div>`);
}

const HALL_PIC: Record<HallLine, string> = { ring: '⚔', loft: '🏮', bench: '🔧', coffer: '💰' };

/** The player's guild hall: levels, perks and (for the leader) build buttons; anyone can donate. */
function hallHtml(g: Game, gd: Guild): string {
  const G = g.sim.guilds;
  const lead = gd.leader === 'player';
  const rows = HALL.map((h) => {
    const lvl = G.hallLevel(gd, h.id);
    const cost = G.nextCost(gd, h.id);
    const pips = `<span style="color:${gd.color}">${'◆'.repeat(lvl) + '◇'.repeat(HALL_MAX - lvl)}</span>`;
    const can = cost != null && lead && gd.bank >= cost;
    return rowHtml({
      pic: HALL_PIC[h.id],
      name: `${h.name} ${pips}`,
      small: note(lvl ? hallPerkText(h, lvl) : 'not built'),
      right: cost == null ? '<span class="dim fs-xs">complete</span>' : !lead ? `<span class="dim fs-xs">next: ${fmtG(cost)}</span>` : can ? '' : tagHtml(`Build (${fmtG(cost)})`, 'lock', 'The guild bank is short.'),
      acts: can ? `<button data-ghall="${h.id}" class="primary">Build (${fmtG(cost!)})</button>` : '',
    });
  }).join('');
  return card(`${headRow('Guild hall', `<span class="fs-sm">Bank <span class="gold">${fmtG(gd.bank)}</span></span>`)}
    <div class="gd-acts"><button data-gdon="100"${g.p.gold >= 100 ? '' : ' disabled'}>Donate 100g</button><button data-gdon="1000"${g.p.gold >= 1000 ? '' : ' disabled'}>1,000g</button></div>
    ${rows}
    ${note(lead ? 'As leader you decide what the bank builds. Upgrades are paid from the guild bank.' : 'The leader spends the bank on upgrades; donations help.')}<div data-gherr class="bad fs-xs"></div>`);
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
    return card(`${headRow('Guild charter', '', seals)}${note(`${last}The hall sends a new charter in ${fmtLeft(next)}.`)}`, ' gcharter');
  }
  const me = c.sides[0];
  const d = C.canDeliver();
  const steps = c.steps
    .map((st, i) => {
      const done = i < me.step;
      const cur = i === me.step;
      const pct = cur ? Math.min(100, Math.floor((me.have / st.need) * 100)) : done ? 100 : 0;
      const bags = cur && d ? note(`In your bags: ${d.have} ${escapeHtml(MAT[d.mat]?.name ?? d.mat)}.`) : '';
      return rowHtml({
        pic: done ? '✓' : cur ? '▸' : '·',
        name: `<b>${escapeHtml(stepTitle(c, i))}</b>`,
        small: `<div class="fs-xs${cur ? '' : ' dim'}">${escapeHtml(stepText(st))}${cur ? ` — ${me.have}/${st.need}` : ''}</div>${cur ? progress(pct, gd.color) : ''}${bags}`,
        right: `<span class="gold fs-xs">${fmtG(stepPurse(st))}</span>`,
        acts: cur && d && d.have > 0 ? `<button data-gcdeliver class="primary">Hand in ${Math.min(d.have, d.want)}</button>` : '',
        state: cur ? 'nd-reserved' : '',
      });
    })
    .join('');
  const rival = c.sides[1];
  const rg = rival ? g.sim.guilds.list.find((x) => x.id === rival.guild) : null;
  const race = rival
    ? `<div class="fs-xs">Racing <span style="color:${rg?.color ?? 'var(--soft)'}">&lt;${escapeHtml(rival.tag)}&gt;</span>: ${rival.step >= 3 ? '<b>sealed it first</b>' : `task ${rival.step + 1}/3, ${Math.floor((rival.have / c.steps[rival.step].need) * 100)}%`}${c.winner ? '' : ` · first to seal earns +${Math.round(RACE_BONUS * 100)}% on the seal`}</div>`
    : '';
  const top = Object.entries(me.by)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([ref, v]) => `${escapeHtml(g.sim.guilds.nameOf(ref))} ${v}`)
    .join(' · ');
  return card(
    `${headRow('Guild charter', `<span class="fs-sm" style="color:${gd.color}">${escapeHtml(charterName(c))}</span>`, `<span class="dim fs-xs">ends in ${fmtLeft(Math.max(0, c.ends - g.now))}</span>`)}
    ${steps}${race}
    ${note(`Each task pays its purse (${Math.round(CHARTER_BANK_CUT * 100)}% to the bank, the rest by contribution); sealing all three pays <span class="gold">${fmtG(sealPurse(c))}</span> more. ${seals}${top ? ` Hands on this task: ${top}.` : ''}`)}`,
    ' gcharter',
  );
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
    return card(`${headRow('Guild quest')}${note(`${last}A new quest goes up in ${fmtLeft(next)}.`)}`);
  }
  const top = Object.entries(q.by)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([ref, v]) => `${escapeHtml(G.nameOf(ref))} ${v}`)
    .join(' · ');
  return card(`${headRow('Guild quest', '', `<span class="dim fs-xs">ends in ${fmtLeft(Math.max(0, q.ends - g.now))}</span>`)}
    <div class="fs-sm">${escapeHtml(questText(q))} <span class="dim">— ${q.have}/${q.need}</span></div>
    ${progress(pct, gd.color)}
    ${note(`Purse <span class="gold">${fmtG(questPurse(q))}</span>: ${Math.round(QUEST_BANK_CUT * 100)}% to the bank, the rest shared by contribution. You: ${q.by.player ?? 0}.${top ? ` Top hands: ${top}.` : ''}`)}`);
}

/** Every guild's current quest, so rivals' progress is visible. */
function questBoardHtml(g: Game): string {
  const G = g.sim.guilds;
  const rows = G.list
    .map((gd) => ({ gd, q: G.questOf(gd) }))
    .filter((x) => x.q && x.q.state === 'open')
    .map(({ gd, q }) => {
      const pct = Math.min(100, Math.floor((q!.have / q!.need) * 100));
      return rowHtml({ pic: '⚑', name: tagOf(gd), small: `${note(escapeHtml(questText(q!)))}${progress(pct, gd.color)}`, right: `<span class="k-n">${pct}%</span>` });
    });
  if (!rows.length) return '';
  return card(`${headRow('Guild quests', `<span class="k-n">${rows.length}</span>`)}${note("Each guild posts shared quests; every member's deeds count. Completed quests pay a purse and add renown.")}${rows.join('')}`);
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
  const row = (gd: Guild, p: [number, number, number]) => `<tr class="${gd === mine ? 'me' : ''}"><td>${tagOf(gd)}</td>${num(n(p[0]))}${num(n(p[1]))}${num(n(p[2]))}${num(`<b>${n(p[0] + p[1] + p[2])}</b>`)}</tr>`;
  const live = sc
    ? `${headRow('Guild Feud', `<span class="dim fs-xs">${escapeHtml(F.cur?.spark ?? '')}</span>`, `<span class="dim fs-xs">ends in ${fmtLeft(sc.left)}</span>`)}
    ${mine === sc.a || mine === sc.b ? `<div class="fs-xs warn">Your guild is in this feud: your hunting, gathering and crafting score for it.</div>` : ''}
    <table><tr><th>Guild</th><th>Hunt</th><th>Harvest</th><th>Craft</th><th>Total</th></tr>${row(sc.a, sc.pa)}${row(sc.b, sc.pb)}</table>${wagerHtml(g)}`
    : headRow('Guild Feuds');
  const hist = past.length
    ? note(`Recent feuds: ${past
        .map((r) => {
          const a = `<span style="color:${r.colorA}">&lt;${escapeHtml(r.tagA)}&gt;</span>`;
          const b = `<span style="color:${r.colorB}">&lt;${escapeHtml(r.tagB)}&gt;</span>`;
          const res = r.winner === '' ? `${a} = ${b}` : r.winner === 'a' ? `${a} beat ${b}` : `${b} beat ${a}`;
          return res + (r.pot ? ` <span class="gold">(${n(r.pot)}g pot)</span>` : '') + (r.truce ? ' 🕊' : '');
        })
        .join(' · ')}`)
    : '';
  const truces = F.truces.length
    ? note(`Truces: ${F.truces
        .map((t) => `&lt;${escapeHtml(t.tagA)}&gt; 🕊 &lt;${escapeHtml(t.tagB)}&gt; (${fmtLeft(t.until - g.now)})`)
        .join(' · ')}`)
    : '';
  return card(`${live}${hist}${truces}`);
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
  const can = mine.bank >= o.gold;
  return `<div class="gd-wager fs-xs"><span>&lt;${escapeHtml(o.foe.tag)}&gt; challenges you to a wager of <span class="gold">${o.gold.toLocaleString()}g</span> a side (${fmtLeft(o.left)} to accept).</span>${can ? '<button data-gwager class="primary">Accept from bank</button>' : tagHtml('Accept from bank', 'lock', 'The guild bank is short.')}</div><div data-gwerr class="bad fs-xs"></div>`;
}

/** Weekly contest standings (points from members' kills, gathering and crafting). */
function contestHtml(g: Game): string {
  const G = g.sim.guilds;
  if (!G.list.length) return '';
  const mine = G.playerGuild;
  const st = G.standings().slice(0, 8);
  const n = (v: number) => Math.round(v).toLocaleString();
  const rows = st
    .map(({ gd, pts, total }, i) => `<tr class="${gd === mine ? 'me' : ''}"><td class="dim">${i + 1}</td><td>${tagOf(gd)}</td>${num(n(pts[0]))}${num(n(pts[1]))}${num(n(pts[2]))}${num(`<b>${n(total)}</b>`)}</tr>`)
    .join('');
  const champs = (g.s.guilds?.champions ?? []).slice(-3).reverse();
  const past = champs.length ? note(`Recent winners: ${champs.map((c) => `<span style="color:${c.color}">&lt;${escapeHtml(c.tag)}&gt;</span> (${c.pts.toLocaleString()})`).join(' · ')}`) : '';
  return card(`${headRow('Weekly Guild Contest', `<span class="dim fs-xs">week ${G.contest.week + 1}</span>`, `<span class="dim fs-xs">ends in ${fmtLeft(Math.max(0, G.contestLeft))}</span>`)}
    ${note('Members earn points by hunting, gathering and crafting. The top guild each week earns a laurel 🏆.')}
    <table><tr><th>#</th><th>Guild</th><th>Hunt</th><th>Harvest</th><th>Craft</th><th>Total</th></tr>${rows}</table>${past}`);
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
  if (document.activeElement === input) setFocus(true); // (a redraw gave it the focus back before this)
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
#chat .log .guild .n { color: inherit; font-weight: bold; }
.gtag { font-weight: bold; font-size: var(--fs-xs); }
.gname { display: inline-block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: bottom; }
`;
  document.head.appendChild(css);
  const inv = document.createElement('div');
  inv.id = 'guildinv';
  nameMenu(inv, 'guild-invite');
  inv.className = 'frame';
  // (in #ui: it grows with the interface, and gives way to an open window, mates.css)
  (document.getElementById('ui') ?? document.body).appendChild(inv);
  const G = () => g.sim.guilds;
  g.on('guildInvite', (gd: Guild, leader: string) => {
    inv.innerHTML = `<b class="ask-who">${escapeHtml(leader)}</b>
      <div class="ask-what">invites you to join <b style="color:${gd.color}">&lt;${escapeHtml(gd.tag)}&gt; ${gName(gd, 260)}</b> (${gd.members.length} members).</div>
      <div class="ask-note">Guildmates chat on the <span style="color:${GUILD_CHAT_COLOR}">[Guild]</span> channel and like to group up.</div>
      <div class="ask-btns"><button class="primary" data-a>Accept</button><button data-d>Decline</button></div>`;
    inv.style.display = 'block';
    dress(inv, recruits, faceOf(leader));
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
