import { fmtNum } from '../../core/util';
import { SKILLS, SKILL_BY_ID, levelProgress } from '../../data/skills';
import { skillPctLabel, skillXpLine, togglePin, xpRateLine } from '../skillrow';
import { snareTipHtml } from '../trapping';
import { loreHalvesHtml, loreTabHtml, type LoreHalf, type LoreView } from '../lore';
import { beastTabHtml } from '../beastlore';
import { beastLands, beastPage } from '../../game/beastlore';
import { townWire } from '../../game/townkit';
import { totalLevel } from '../../game/state';
import { $, keyHints } from './shared';
import type { UI } from '../ui';

/** Where each kind of skill is trained, as a short scannable list under the skills panel. */
const SKILL_HOWTO: readonly [string, string][] = [
  ['Gathering', 'click trees, ore veins and fishing spots.'],
  ['Trapping', 'click a warren mound in the wilds.'],
  ['Crafting', 'visit the Forge, Hearth and Workbench in town.'],
  ['Talismanry', 'carve monster trophies into rings and amulets at the Trophy Lodge outside the west gate.'],
  ['Leatherwork', 'cure hides and stitch them at the Tannery outside the north wall.'],
  ['Stonewright', "cut stone at the crags, dress it at the Mason's Yard east of town, and lay blocks on the realm's works."],
];

function skillFocusSelector(panel: HTMLElement): string | undefined {
  const active = document.activeElement;
  if (!active || !panel.contains(active)) return;
  for (const attr of ['data-pin', 'data-sk', 'data-close', 'data-lore-view', 'data-lore-half', 'data-beast', 'data-beast-mark', 'data-ferry']) {
    const value = active.getAttribute(attr);
    if (value !== null) return `[${attr}="${CSS.escape(value)}"]`;
  }
}

/** Monster lore: "Mark on map", the nearest ground of a kind, pinned as the wardens' tally pins its own. */
export function markBeast(ui: UI, kind: string) {
  const g = ui.g;
  const hunt = townWire(g).hunts?.[kind]?.[0];
  const page = beastPage(g, kind);
  const { guide } = g.world;
  if (!hunt || !page || !guide?.setGround) return;
  const [, x, y, lo, hi] = hunt;
  guide.setGround({ x, y, name: page.name, band: [lo, hi] });
  guide.update(g.p.x, g.p.y, g.now);
  ui.toast('Pinned. Follow the gold arrow.');
}

export function renderSkills(ui: UI) {
  ui.dirty.skills = false;
  const g = ui.g;
  const el = $('#skills');
  const rows = ui.skillsTab === 'lore' ? '' : SKILLS.map((s) => {
    const lp = levelProgress(g.p.xp[s.id]);
    const on = s.id === ui.hudSkillId;
    const pin = s.id === ui.pinnedSkill;
    const tip = ui.regTip(() => {
      const lq = levelProgress(g.p.xp[s.id]);
      const rate = xpRateLine(ui.xpRate.perHour(s.id, g.now), lq.need - lq.cur, fmtNum);
      return `<div class="nm gold">${s.icon} ${s.name} ${lq.level}</div><div>${s.desc}</div><hr><div>${skillXpLine(lq, fmtNum)}</div>${rate ? `<div class="good">${rate}</div>` : ''}<div class="dim">Total: ${fmtNum(g.p.xp[s.id])} xp</div><div class="dim">${pin ? 'Pinned to your health frame. Click or tap to unpin.' : on ? 'Shown on your health frame (the last skill you trained). Click or tap to pin it there.' : 'Click or tap to pin it to your health frame.'}</div>${s.id === 'trapping' ? snareTipHtml(g) : ''}`;
    });
    const pct = skillPctLabel(lp);
    return `<button type="button" aria-pressed="${pin}" class="skill${on ? ' on' : ''}${pin ? ' pin' : ''}" data-pin="${s.id}" data-tip="${tip}"><span class="ic">${s.icon}</span><span style="flex:1"><span class="row"><span>${s.name}</span><span class="spacer"></span>${pin ? '<span class="sk-pin" aria-label="Pinned">📌</span>' : ''}${pct ? `<span class="sk-pct">${pct}</span>` : ''}<b>${lp.level}</b></span><span class="bar" style="height:7px"><i style="width:${lp.pct * 100}%"></i></span></span></button>`;
  }).join('');
  const tabs = `<div class="tabs2"><button data-sk="skills" class="${ui.skillsTab === 'skills' ? 'on' : ''}">Skills</button><button data-sk="lore" class="${ui.skillsTab === 'lore' ? 'on' : ''}">📜 Lore</button></div>`;
  const body =
    ui.skillsTab === 'lore'
      ? loreHalvesHtml(ui.loreHalf) +
        (ui.loreHalf === 'beasts'
          ? beastTabHtml(beastLands(g), (kind) => beastPage(g, kind), (fn) => ui.regTip(fn), ui.loreView)
          : '<button data-ferry>♫ The ferryman’s box <span>Open ›</span></button>' + loreTabHtml(g, (fn) => ui.regTip(fn), ui.loreView))
      : `${rows}
    <ul class="sk-how fs-xs">${SKILL_HOWTO.map(([k, v]) => `<li><b>${k}</b> ${keyHints(v)}</li>`).join('')}</ul>`;
  // Live XP updates replace the markup. Restore only the control that already had focus.
  const focus = skillFocusSelector(el);
  const top = el.scrollTop;
  el.innerHTML = `<h2 class="title">Skills <span class="sub">Total level ${totalLevel(g.p.xp)}</span><button class="x" data-close>✕</button></h2>${tabs}${body}`;
  el.scrollTop = top;
  ($('[data-close]', el) as HTMLElement).onclick = () => ui.toggle('skills', false);
  el.querySelectorAll<HTMLElement>('[data-sk]').forEach((b) => (b.onclick = () => ((ui.skillsTab = b.dataset.sk as 'skills' | 'lore'), ui.hideTip(), ui.renderSkills())));
  el.querySelectorAll<HTMLElement>('[data-lore-half]').forEach((b) => (b.onclick = () => ((ui.loreHalf = b.dataset.loreHalf as LoreHalf), ui.hideTip(), ui.renderSkills())));
  el.querySelectorAll<HTMLElement>('[data-beast-mark]').forEach((b) => (b.onclick = () => ui.markBeast(b.dataset.beastMark!)));
  el.querySelectorAll<HTMLButtonElement>('[data-lore-view]').forEach(b => {
    b.onclick = () => {
      ui.loreView = b.dataset.loreView as LoreView;
      ui.hideTip();
      ui.renderSkills();
    };
  });
  if (focus) el.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  const box = el.querySelector<HTMLButtonElement>('[data-ferry]');
  if (box) box.onclick = () => { ui.hideTip(); ui.ferry.open(ui, g); };
  el.querySelectorAll<HTMLElement>('[data-pin]').forEach(
    (row) =>
      (row.onclick = () => {
        g.s.settings.hudSkill = togglePin(ui.pinnedSkill, row.dataset.pin!) ?? undefined;
        const sk = SKILL_BY_ID[row.dataset.pin as keyof typeof SKILL_BY_ID];
        ui.toast(ui.pinnedSkill ? `📌 ${sk.name} pinned to your health frame` : `${sk.name} unpinned: the frame follows your last skill`, undefined, 1800);
        ui.hideTip();
        ui.renderSkills();
        ui.updateHud();
      }),
  );
}
