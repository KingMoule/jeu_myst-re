// An adventurer's profile card, dressed from the interface kit (docs/design/look2-ui.md). Its css is layout only.
import './panels/soot.css';
import './panels/profile.css';
import { escapeHtml } from '../core/util';
import { PERSONALITIES } from '../data/names';
import { CLOSED_PROFILE } from '../data/realmclosed';
import { levelForXp } from '../data/skills';
import type { Game } from '../game/game';
import { agentProfile, wealthBracket } from '../game/profile';
import { onCrew } from '../game/raising';
import { totalLevel, type AgentState } from '../game/state';
import type { UI } from './ui';
import { guildTagHtml } from './guildui';
import { renderProfileParty } from './partyui';
import { plural } from './text';
import { gearCell, plainCell, sectHtml, winHead } from './kit/kit';
import { endAbove } from './panels/shared';
import { attuneIcon, skillIcon } from './kit/signs';
import { nameMenu } from './kit/menus';
import { dress } from './cut/sheets';
import { profile } from './cut/sheets/profile';

/** What an adventurer is at, in a word (the Realm list's "Doing", and a sighted adventurer's card). */
export const TASK_LABEL: Record<string, string> = { idle: 'In town', gather: 'Gathering', fight: 'Hunting', craft: 'Crafting', trade: 'Trading', rift: 'At the Rift', return: 'Travelling' };

/** Who it is in a word (html), what stands under it, and their Combat level large beside it. */
const whoHtml = (who: string, more: string, combat: number, total: number): string =>
  `<div class="pf-who"><div><div>${who}</div>${more}</div><div class="pf-lv"><b>${combat}</b><span>Combat</span><span class="dim">Total ${total}</span></div></div>`;
/** The same of this one: the errands that have a name of their own first. */
export const doingLabel = (g: Game, a: AgentState): string =>
  a.task.ref === 'worldboss' ? 'World boss' : a.task.ref === 'gathering' ? 'At a gathering' : onCrew(g, a) ? 'At the raising' : (TASK_LABEL[a.task.kind] ?? '');

/** Adventurer profile panel: opened by clicking an adventurer in the world, the Realm list or chat. */
export class ProfilePanel {
  el: HTMLElement;
  agentId: string | null = null;
  private timer = 0;

  constructor(
    private ui: UI,
    private g: Game,
  ) {
    this.el = document.createElement('div');
    this.el.id = 'profile';
    nameMenu(this.el, 'profile');
    this.el.className = 'panel frame soot';
    ui.root.appendChild(this.el);
    // delegated: any [data-agent] element, or a speaker name in chat
    ui.root.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const link = t.closest<HTMLElement>('[data-agent]');
      if (link && (!this.el.contains(link) || link.classList.contains('pf-link'))) return this.open(link.dataset.agent!);
      const nm = t.closest<HTMLElement>('#chatlog [data-name]');
      if (nm) {
        const a = this.g.s.agents.find((x) => x.name === nm.dataset.name);
        if (a) this.open(a.id);
      }
    });
  }

  get isOpen() {
    return this.el.classList.contains('open');
  }

  open(id: string) {
    const a = this.g.sim.byId(id);
    if (!a) return;
    this.agentId = id;
    this.el.classList.add('open');
    this.el.innerHTML = `${winHead({ title: '<span data-pname></span>' })}
      <div class="row pty-card card" data-pparty></div>
      <div class="cut-scroll" data-pbody></div>${this.g.sim.mirrored ? '' : `\n      <div class="row pf-whisper"><input data-win maxlength="120" placeholder="Whisper ${escapeHtml(a.name)}…" /><button data-wsend>Whisper</button></div>`}`;
    this.el.style.setProperty('--len', String(Math.max(6, a.name.length)));
    // (the head on the sheet is dressed as this one's, always the same)
    dress(this.el, profile, [...id].reduce((n, c) => n + c.charCodeAt(0), 0));
    (this.el.querySelector('[data-close]') as HTMLElement).onclick = () => this.close();
    // (R2-live: the adventurers of a realm's page are not talked to)
    if (this.g.sim.mirrored) return this.render();
    const input = this.el.querySelector<HTMLInputElement>('[data-win]')!;
    const send = () => {
      const t = input.value.trim();
      const ag = this.agentId ? this.g.sim.byId(this.agentId) : undefined;
      if (t && ag) this.g.sim.whisper(ag, t);
      input.value = '';
    };
    input.onfocus = () => (this.ui.chatFocused = true);
    input.onblur = () => (this.ui.chatFocused = false);
    input.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') send();
      else if (e.key === 'Escape') input.blur();
    };
    (this.el.querySelector('[data-wsend]') as HTMLElement).onclick = send;
    this.render();
  }

  close() {
    this.el.classList.remove('open');
    this.agentId = null;
    this.ui.hideTip();
  }

  update(dt: number) {
    if (!this.isOpen) return;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 1;
      this.render();
    }
  }

  private tiesHtml(p: ReturnType<typeof agentProfile>): string {
    const link = (x: { id: string; name: string }) => `<a class="pf-link" data-agent="${x.id}">${escapeHtml(x.name)}</a>`;
    let out = '';
    const c = p.challenge;
    if (c?.offered)
      out += `<div class="row pf-head pf-challenge"><span class="bad">Challenges you:</span> <span>most kills in 30 minutes${c.wager ? `, <span class="gold">${c.wager}g</span> at stake` : ', for bragging rights'}</span><span class="spacer"></span><button class="primary" data-ch-accept>Accept</button><button data-ch-decline>Decline</button></div>`;
    else if (c)
      out += `<div class="row pf-head pf-challenge"><span class="dim">Contest:</span> <span>you <b>${c.you}</b> · them <b>${c.them}</b></span><span class="spacer"></span><span class="dim">${Math.ceil((c.left ?? 0) / 60)}m left${c.wager ? ` · ${c.wager}g` : ''}</span></div>`;
    const fl = this.g.sim.ties.favors.loan;
    if (fl && fl.from === p.id) {
      if (!fl.accepted)
        out += `<div class="row pf-head pf-challenge"><span class="good">Offers you a loan:</span> <span><span class="gold">${fl.gold}g</span>, no interest</span><span class="spacer"></span><button class="primary" data-fv-accept>Accept</button><button data-fv-decline>Decline</button></div>`;
      else {
        const left = fl.left ?? 0;
        const due = left > 0 ? `due in ${Math.ceil(left / 60)}m of play` : '<span class="bad">overdue</span>';
        out += `<div class="row pf-head pf-challenge"><span class="dim">You owe them:</span> <span class="gold">${fl.gold}g</span> <span class="dim">${due}</span><span class="spacer"></span><button data-fv-repay ${this.g.p.gold >= 1 ? '' : 'disabled'}>Repay${this.g.p.gold < fl.gold ? ` ${Math.floor(this.g.p.gold)}g` : ''}</button></div>`;
      }
    }
    const loans: string[] = [];
    if (p.owes) loans.push(`owes ${link(p.owes)} <span class="gold">${p.owes.gold}g</span>`);
    for (const x of p.owedBy.slice(0, 3)) loans.push(`${link(x)} owes them <span class="gold">${x.gold}g</span>`);
    if (loans.length) out += `<div class="row pf-head"><span class="dim">Loans:</span> <span>${loans.join('; ')}</span></div>`;
    return out;
  }

  /** R2-live §8: an adventurer on a realm's page. Only what the realm's list tells; nothing is made up for the rest. */
  private renderSighted(a: AgentState) {
    const guild = this.g.sim.guilds.guildOf(a.id);
    const role = PERSONALITIES.find((p) => p.id === a.personality)?.label ?? a.personality;
    (this.el.querySelector('[data-pname]') as HTMLElement).textContent = a.name;
    (this.el.querySelector('[data-pbody]') as HTMLElement).innerHTML = `${whoHtml(`${guildTagHtml(this.g, a.name, a.id)}${role}${guild ? ` <span class="dim">of ${escapeHtml(guild.name)}</span>` : ''}`, '', levelForXp(a.xp.combat), totalLevel(a.xp))}
      <div class="row pf-head"><span class="dim">Doing:</span> <span>${a.online ? doingLabel(this.g, a) : 'Offline'}</span><span class="spacer"></span><span class="dim">Purse:</span> <span class="gold">${wealthBracket(a.gold)}</span></div>
      <div class="dim fs-xs">${plural(a.kills, 'kill')}</div>
      <p class="dim">${CLOSED_PROFILE}</p>`;
  }

  render() {
    const a = this.agentId ? this.g.sim.byId(this.agentId) : undefined;
    if (!a) {
      // left the realm for good
      const body = this.el.querySelector('[data-pbody]');
      if (body) body.innerHTML = `<p class="dim">This adventurer has left the realm.</p>`;
      this.el.querySelector<HTMLElement>('[data-pparty]')?.style.setProperty('display', 'none');
      return;
    }
    const party = this.el.querySelector<HTMLElement>('[data-pparty]');
    if (party) renderProfileParty(this.g, party, a.id);
    if (this.g.sim.mirrored) return this.renderSighted(a);
    const p = agentProfile(this.g, a);
    (this.el.querySelector('[data-pname]') as HTMLElement).textContent = p.name;
    // (worn gear in one line of cells: the name and all about it in each one's tooltip, an empty slot's name in its own)
    const gear = p.gear
      .map((s) => {
        const it = s.item;
        if (!it) return plainCell('', s.slotName, { tip: this.ui.regTip(() => `<div class="dim">${s.slotName}</div>`) });
        return gearCell(it, { tip: this.ui.regTip(() => this.ui.itemTip(it)) });
      })
      .join('');
    const skills = p.skills.map((s) => `<span class="k-chip" title="${s.name}">${skillIcon(s.id)} <b>${s.lvl}</b></span>`).join('');
    const deeds = p.deeds.length
      ? p.deeds.map((d) => `<li><span class="t">${d.ago}</span><span>${escapeHtml(d.text).replace(/\[([^\]]+)\]/g, '<b>[$1]</b>')}</span></li>`).join('')
      : `<li class="dim">Nothing worth telling yet.</li>`;
    // (nobody: no line for it)
    const who = (word: string, l: { id: string; name: string }[]) => (l.length ? `<div class="row pf-head"><span class="dim">${word}:</span> <span>${l.map((x) => `<a class="pf-link" data-agent="${x.id}">${escapeHtml(x.name)}</a>`).join(', ')}</span></div>` : '');
    const opCls = p.opinion.value >= 25 ? 'good' : p.opinion.value <= -20 ? 'bad' : 'dim';
    const goal = p.goal
      ? `<div class="row pf-head pf-goal"><span class="dim">Goal:</span> <span title="${escapeHtml(p.goal.text)}">${escapeHtml(p.goal.text)}</span><span class="spacer"></span><span>${p.goal.pct}%</span></div><div class="bar thin pf-goalbar"><i style="width:${p.goal.pct}%"></i></div>`
      : '';
    const bonds = `${who('Friends', p.friends)}${who('Grudges', p.rivals)}`;
    const duels = p.duels.length
      ? `${sectHtml('Challenges')}<ul class="pf-deeds">${p.duels
        .slice(0, 3)
        .map((d) => `<li><span class="t">${d.ago}</span> <span class="${d.res > 0 ? 'good' : d.res < 0 ? 'bad' : 'dim'}">${escapeHtml(d.text)}</span></li>`)
        .join('')}</ul>`
      : '';
    const body = this.el.querySelector('[data-pbody]') as HTMLElement;
    body.innerHTML = `${whoHtml(`${guildTagHtml(this.g, a.name, a.id)}${p.role}${this.g.sim.guilds.guildOf(a.id) ? ` <span class="dim">of ${escapeHtml(this.g.sim.guilds.guildOf(a.id)!.name)}</span>` : ''}`, `<div class="${p.online ? 'good' : 'dim'}">● ${p.online ? 'Online' : 'Offline'}<span class="dim"> · Purse:</span> <span class="gold">${p.wealth}</span></div><div><span class="dim">Thinks of you:</span> <span class="${opCls}">${p.opinion.label}</span></div>${p.calling ? `<div class="dim">${escapeHtml(p.calling)}</div>` : ''}`, p.combat, p.total)}
${p.standing ? `<div class="row pf-head"><span class="dim">Patrons:</span> <span>${escapeHtml(p.standing)}</span>${p.title ? `<span class="spacer"></span><span class="gold">✦ ${escapeHtml(p.title)}</span>` : ''}</div>` : ''}
      <div class="row pf-head"><span class="dim">Doing:</span> <span>${escapeHtml(p.activity)}</span></div>
      ${goal}
      <div class="k-chips pf-skills">${skills}</div>
      ${p.attune.length ? `<div class="row pf-head pf-attune"><span class="dim">Attuned:</span> ${p.attune.map((n) => `<span data-tip="${this.ui.regTip(() => `<div class="nm">${attuneIcon(n)} ${escapeHtml(n.name)}</div><div>${escapeHtml(n.desc)}</div>`)}">${attuneIcon(n)}${p.attune.length > 2 ? '' : ` ${escapeHtml(n.name)}`}</span>`).join('')}</div>` : ''}
      ${sectHtml(`Equipped<span class="k-n">${plural(p.kills, 'kill')} · ${plural(p.deaths, 'death')}</span>`)}<div class="pf-gear">${gear}</div>
      ${this.tiesHtml(p)}
      ${sectHtml('Recent deeds')}<ul class="pf-deeds">${deeds}</ul>${bonds}${duels}`;
    endAbove(body, '.sect');
    const acc = body.querySelector<HTMLElement>('[data-ch-accept]');
    const dec = body.querySelector<HTMLElement>('[data-ch-decline]');
    if (acc) acc.onclick = () => (this.g.sim.ties.acceptChallenge(), this.render());
    if (dec) dec.onclick = () => (this.g.sim.ties.declineChallenge(), this.render());
    const fv = this.g.sim.ties.favors;
    const fa = body.querySelector<HTMLElement>('[data-fv-accept]');
    const fd = body.querySelector<HTMLElement>('[data-fv-decline]');
    const fr = body.querySelector<HTMLElement>('[data-fv-repay]');
    if (fa) fa.onclick = () => (fv.accept(), this.render());
    if (fd) fd.onclick = () => (fv.decline(), this.render());
    if (fr) fr.onclick = () => (fv.repay(), this.render());
  }
}
