// The Skills panel (docs/design/look2-ui.md, ticket A6). What is shown is in ../skillrow.ts (plain data, tested); here its
// html and what its buttons do. Its css (skills.css) is layout only; the Lore tab's contents are lore.ts and beastlore.ts.
import './skills.css';
import { fmtNum } from '../../core/util';
import { SKILL_BY_ID, levelProgress } from '../../data/skills';
import { howtoOpen, skillSections, skillXpLine, togglePin, xpRateLine, type SkillSection } from '../skillrow';
import { snareTipHtml } from '../trapping';
import { loreHalvesHtml, loreTabHtml, type LoreHalf, type LoreView } from '../lore';
import { beastTabHtml } from '../beastlore';
import { beastLands, beastPage } from '../../game/beastlore';
import { townWire } from '../../game/townkit';
import { totalLevel } from '../../game/state';
import { headHtml, sectHtml } from '../kit/kit';
import { $, keyHints } from './shared';
import type { UI } from '../ui';

/** What the panel remembers of its view: the how-to, once the player has folded or opened it. */
const view: { howto?: boolean } = {};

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
  for (const attr of ['data-pin', 'data-howto', 'data-sk', 'data-close', 'data-lore-view', 'data-lore-half', 'data-beast', 'data-beast-mark', 'data-ferry']) {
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

// ---- its html
function sectionHtml(ui: UI, sect: SkillSection): string {
  const g = ui.g;
  const rows = sect.rows.map(({ def: s, level, pct, label }) => {
    const on = s.id === ui.hudSkillId;
    const pin = s.id === ui.pinnedSkill;
    const tip = ui.regTip(() => {
      const lq = levelProgress(g.p.xp[s.id]);
      const rate = xpRateLine(ui.xpRate.perHour(s.id, g.now), lq.need - lq.cur, fmtNum);
      return `<div class="nm gold">${s.icon} ${s.name} ${lq.level}</div><div>${s.desc}</div><hr><div>${skillXpLine(lq, fmtNum)}</div>${rate ? `<div class="good">${rate}</div>` : ''}<div class="dim">Total: ${fmtNum(g.p.xp[s.id])} xp</div><div class="dim">${pin ? 'Pinned to your health frame. Click or tap to unpin.' : on ? 'Shown on your health frame (the last skill you trained). Click or tap to pin it there.' : 'Click or tap to pin it to your health frame.'}</div>${s.id === 'trapping' ? snareTipHtml(g) : ''}`;
    });
    return `<button type="button" aria-pressed="${pin}" class="sk-row${on ? ' sk-on' : ''}${pin ? ' pin' : ''}" data-pin="${s.id}" data-tip="${tip}"><span class="sk-ic">${s.icon}</span><span class="k-main"><span class="row"><span class="sk-name">${s.name}</span><span class="spacer"></span>${pin ? '<span class="fs-xs" aria-label="Pinned">📌</span>' : ''}${label ? `<span class="k-n">${label}</span>` : ''}<b class="sk-lvl fs-lg">${level}</b></span><span class="bar thin"><i style="width:${pct * 100}%"></i></span></span></button>`;
  });
  return `<div class="sk-${sect.kind}">${sectHtml(sect.title, sect.rows.length)}${rows.join('')}</div>`;
}

function skillsHtml(ui: UI): string {
  const xp = ui.g.p.xp;
  return `${skillSections(xp).map((s) => sectionHtml(ui, s)).join('')}
    <details class="sk-fold"${howtoOpen(totalLevel(xp), view.howto) ? ' open' : ''}><summary class="title" data-howto>Where to train</summary><ul class="sk-how fs-xs">${SKILL_HOWTO.map(([k, v]) => `<li><b>${k}</b> ${keyHints(v)}</li>`).join('')}</ul></details>`;
}

export function renderSkills(ui: UI) {
  ui.dirty.skills = false;
  const g = ui.g;
  const el = $('#skills');
  const tabs = `<div class="tabs2"><button data-sk="skills" class="${ui.skillsTab === 'skills' ? 'on' : ''}">Skills</button><button data-sk="lore" class="${ui.skillsTab === 'lore' ? 'on' : ''}">📜 Lore</button></div>`;
  const body =
    ui.skillsTab === 'lore'
      ? loreHalvesHtml(ui.loreHalf) +
        (ui.loreHalf === 'beasts'
          ? beastTabHtml(beastLands(g), (kind) => beastPage(g, kind), (fn) => ui.regTip(fn), ui.loreView)
          : '<button data-ferry>♫ The ferryman’s box <span>Open ›</span></button>' + loreTabHtml(g, (fn) => ui.regTip(fn), ui.loreView))
      : skillsHtml(ui);
  // Live XP updates replace the markup. Restore only the control that already had focus.
  const focus = skillFocusSelector(el);
  const top = el.scrollTop;
  el.innerHTML = `<h2 class="title">${headHtml({ crest: '📜', title: 'Skills', sub: `Total level ${totalLevel(g.p.xp)}` })}<button class="x" data-close>✕</button></h2>${tabs}${body}`;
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
  const fold = el.querySelector<HTMLElement>('[data-howto]');
  if (fold) {
    // (a click comes before the fold moves: what it will be is the other of what it is)
    fold.onclick = () => (view.howto = !(fold.parentElement as HTMLDetailsElement).open);
    // (Enter opens the chat and Space strikes unless the fold keeps them; Escape still closes)
    fold.onkeydown = (e) => { if (e.key !== 'Escape') e.stopPropagation(); };
  }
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
