import { escapeHtml } from '../core/util';
import { RARITY_COLORS } from '../data/items';
import type { Game } from '../game/game';
import { agentProfile } from '../game/profile';
import type { UI } from './ui';
import { guildTagHtml } from './guildui';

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
    this.el.className = 'panel frame';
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
    this.el.innerHTML = `<h2 class="title"><span data-pname></span><button class="x" data-close>✕</button></h2>
      <div data-pbody></div>
      <div class="row pf-whisper"><input data-win maxlength="120" placeholder="Whisper ${escapeHtml(a.name)}…" /><button data-wsend>Whisper</button></div>`;
    (this.el.querySelector('[data-close]') as HTMLElement).onclick = () => this.close();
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

  render() {
    const a = this.agentId ? this.g.sim.byId(this.agentId) : undefined;
    if (!a) {
      // left the realm for good
      const body = this.el.querySelector('[data-pbody]');
      if (body) body.innerHTML = `<p class="dim">This adventurer has left the realm.</p>`;
      return;
    }
    const p = agentProfile(this.g, a);
    (this.el.querySelector('[data-pname]') as HTMLElement).textContent = p.name;
    const gear = p.gear
      .map((s) => {
        if (!s.item) return `<div class="pf-slot empty" title="${s.slotName}">${s.slotName}</div>`;
        const it = s.item;
        const tip = this.ui.regTip(() => this.ui.itemTip(it));
        return `<div class="pf-slot" data-tip="${tip}" style="border-color:${RARITY_COLORS[it.rarity]}"><span class="dim">${s.slotName}</span> <span style="color:${RARITY_COLORS[it.rarity]}">${escapeHtml(it.name)}</span></div>`;
      })
      .join('');
    const skills = p.skills.map((s) => `<span class="pf-sk" title="${s.name}">${s.icon} ${s.lvl}</span>`).join('');
    const deeds = p.deeds.length
      ? p.deeds.map((d) => `<li><span class="t">${d.ago}</span> ${escapeHtml(d.text).replace(/\[([^\]]+)\]/g, '<b>[$1]</b>')}</li>`).join('')
      : `<li class="dim">Nothing worth telling yet.</li>`;
    const who = (l: { id: string; name: string }[]) => (l.length ? l.map((x) => `<a class="pf-link" data-agent="${x.id}">${escapeHtml(x.name)}</a>`).join(', ') : '<span class="dim">none</span>');
    const opCls = p.opinion.value >= 25 ? 'good' : p.opinion.value <= -20 ? 'bad' : 'dim';
    const goal = p.goal
      ? `<div class="row pf-head"><span class="dim">Goal:</span> <span>${escapeHtml(p.goal.text)}</span><span class="spacer"></span><span>${p.goal.pct}%</span></div><div class="pf-goalbar"><div style="width:${p.goal.pct}%"></div></div>`
      : '';
    const bonds = `<div class="row pf-head"><span class="dim">Friends:</span> <span>${who(p.friends)}</span></div>
      <div class="row pf-head"><span class="dim">Rivals:</span> <span>${who(p.rivals)}</span><span class="spacer"></span><span class="dim">Thinks of you:</span> <span class="${opCls}">${p.opinion.label}</span></div>${goal}`;
    const body = this.el.querySelector('[data-pbody]') as HTMLElement;
    body.innerHTML = `<div class="row pf-head"><span>${guildTagHtml(this.g, a.name, a.id)}${p.role}${this.g.sim.guilds.guildOf(a.id) ? ` <span class="dim">of ${escapeHtml(this.g.sim.guilds.guildOf(a.id)!.name)}</span>` : ''}</span><span class="${p.online ? 'good' : 'dim'}">● ${p.online ? 'Online' : 'Offline'}</span><span class="spacer"></span><span>Combat <b>${p.combat}</b> · Total <b>${p.total}</b></span></div>
${p.calling ? `<div class="row pf-head dim"><i>${escapeHtml(p.calling)}</i></div>` : ''}
      <div class="row pf-head"><span class="dim">Doing:</span> <span>${escapeHtml(p.activity)}</span><span class="spacer"></span><span class="dim">Purse:</span> <span class="gold">${p.wealth}</span></div>
      <div class="pf-skills">${skills}</div>
      <div class="title pf-sub">Equipped</div><div class="pf-gear">${gear}</div>
      <div class="dim" style="font-size:11px">${p.kills.toLocaleString()} kills · ${p.deaths} deaths</div>
      ${bonds}
      <div class="title pf-sub">Recent deeds</div><ul class="pf-deeds">${deeds}</ul>`;
  }
}
