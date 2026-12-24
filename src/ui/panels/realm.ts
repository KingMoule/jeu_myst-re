import { TASK_LABEL } from '../profile';
import { bindEcon, chronicleHtml, econHtml } from '../realmEcon';
import { worldBossRealmHtml } from '../worldboss';
import { bindSeason, seasonRealmHtml } from '../seasons';
import { escapeHtml, fmtGold, fmtNum } from '../../core/util';
import { ZONES } from '../../data/monsters';
import { totalLevel } from '../../game/state';
import { bindGuilds, guildTagHtml, guildsTabHtml } from '../guildui';
import { folkWhere } from '../../net/folkview';
import { $ } from './shared';
import type { UI } from '../ui';

export function renderRealm(ui: UI) {
  const g = ui.g;
  const el = $('#realm');
  const agents = g.s.agents;
  const label: Record<string, string> = { grinder: 'Fighter', hunter: 'Hunter', gatherer: 'Gatherer', crafter: 'Artisan', merchant: 'Merchant', casual: 'Wanderer' };
  let body = '';
  if (ui.realmTab === 'online') {
    const on = agents.filter((a) => a.online).sort((a, b) => g.sim.combatLevel(b) - g.sim.combatLevel(a));
    body = `${seasonRealmHtml(g)}${worldBossRealmHtml(g)}<table><tr><th>Name</th><th>Combat</th><th>Total</th><th class="nx">Style</th><th>Doing</th><th>Where</th></tr>
      <tr class="me"><td>${escapeHtml(g.p.name)}</td><td>${g.level('combat')}</td><td>${totalLevel(g.p.xp)}</td><td class="nx">—</td><td>—</td><td>${ZONES[g.world.zoneAt(g.p.x, g.p.y)].name}</td></tr>
      ${on.map((a) => `<tr><td>${guildTagHtml(g, a.name, a.id)}<span class="alink" data-agent="${a.id}">${escapeHtml(a.name)}</span>${!g.sim.mirrored && g.sim.parties.colorOf(a.id) ? ` <span class="alink" data-agent="${a.id}" title="Group: tap to ask to join" style="color:${g.sim.parties.colorOf(a.id)};text-decoration:none">◆</span>` : ''}</td><td>${g.sim.combatLevel(a)}</td><td>${totalLevel(a.xp)}</td><td class="dim nx">${label[a.personality]}</td><td>${a.task.ref === 'worldboss' ? 'World boss' : a.task.ref === 'gathering' ? 'At a gathering' : TASK_LABEL[a.task.kind] ?? ''}</td><td class="dim">${g.sim.mirrored ? escapeHtml(folkWhere(g, a.id)) : ZONES[g.world.zoneAt(a.x, a.y)].name}</td></tr>`).join('')}</table>`;
  } else if (ui.realmTab === 'top') {
    const all = [
      ...agents.map((a) => ({ id: a.id, name: a.name, cl: g.sim.combatLevel(a), tl: totalLevel(a.xp), gold: a.gold, kills: a.kills, deep: a.deepest ?? 0, me: false, online: a.online })),
      { id: '', name: g.p.name, cl: g.level('combat'), tl: totalLevel(g.p.xp), gold: g.p.gold, kills: g.p.stats.kills, deep: g.p.deepest ?? 0, me: true, online: true },
    ];
    const board = (title: string, key: 'tl' | 'cl' | 'gold' | 'kills' | 'deep', fmt: (v: number) => string) => {
      const sorted = [...all].sort((a, b) => b[key] - a[key]);
      const rank = sorted.findIndex((x) => x.me) + 1;
      return `<div><div class="title sect">${title}</div><table>${sorted
        .slice(0, 10)
        .map((x, i) => `<tr class="${x.me ? 'me' : ''}"><td class="dim">${i + 1}</td><td>${x.id ? `<span class="alink" data-agent="${x.id}">${escapeHtml(x.name)}</span>` : escapeHtml(x.name)}${x.online ? '' : ' <span class="dim">·</span>'}</td><td style="text-align:right">${fmt(x[key])}</td></tr>`)
        .join('')}${rank > 10 ? `<tr class="me"><td>${rank}</td><td>${escapeHtml(g.p.name)}</td><td style="text-align:right">${fmt((all.find((x) => x.me) as any)[key])}</td></tr>` : ''}</table></div>`;
    };
    body = `<div class="boards">${board('Total level', 'tl', String)}${board('Combat', 'cl', String)}${board('Wealth', 'gold', (v) => fmtGold(v))}${board('Slayers', 'kills', fmtNum)}${board('Deepest delve', 'deep', (v) => (v ? String(v) : '—'))}</div>`;
  } else if (ui.realmTab === 'guilds') {
    body = guildsTabHtml(g);
  } else if (ui.realmTab === 'chronicle') {
    body = chronicleHtml(g);
  } else {
    const L = g.s.ledger;
    const totalGold = agents.reduce((s, a) => s + a.gold, 0) + g.p.gold;
    const rows = Object.entries(L.goldIn).map(([k, v]) => `<tr><td>${k}</td><td class="good" style="text-align:right">+${fmtGold(v)}</td></tr>`).join('') + Object.entries(L.goldOut).map(([k, v]) => `<tr><td>${k}</td><td class="bad" style="text-align:right">−${fmtGold(v)}</td></tr>`).join('') + `<tr><td>market fees</td><td class="bad" style="text-align:right">−${fmtGold(g.s.market.taxCollected)}</td></tr>`;
    body = econHtml(g, `<p class="dim">Gold held by all adventurers: ${fmtGold(totalGold)}</p><table>${rows}</table>`);
  }
  el.innerHTML = `<h2 class="title">The Realm of Hollowmarch<button class="x" data-close>✕</button></h2>
    <div class="tabs2"><button data-rt="online" class="${ui.realmTab === 'online' ? 'on' : ''}">Online (${g.sim.onlineCount() + 1})</button><button data-rt="top" class="${ui.realmTab === 'top' ? 'on' : ''}">Leaderboards</button><button data-rt="guilds" class="${ui.realmTab === 'guilds' ? 'on' : ''}">Guilds</button><button data-rt="economy" class="${ui.realmTab === 'economy' ? 'on' : ''}">Economy</button><button data-rt="chronicle" class="${ui.realmTab === 'chronicle' ? 'on' : ''}">Chronicle</button></div>${body}`;
  if (ui.realmTab === 'economy') bindEcon(el, g, () => ui.renderRealm());
  if (ui.realmTab === 'online') bindSeason(el, g, () => ui.renderRealm());
  if (ui.realmTab === 'guilds') bindGuilds(el, g, () => ui.renderRealm(), (f) => (ui.chatFocused = f));
  ($('[data-close]', el) as HTMLElement).onclick = () => ui.toggle('realm', false);
  el.querySelectorAll<HTMLElement>('[data-rt]').forEach((b) => (b.onclick = () => ((ui.realmTab = b.dataset.rt as any), ui.renderRealm())));
}
