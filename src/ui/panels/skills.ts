// The Skills panel (docs/design/look2-ui.md, ticket A6). What is shown is in ../skillrow.ts (plain data, tested); here its
// html and what its buttons do. Its css (skills.css) is layout only. What is known of a skill is in the Marchbook (../wiki.ts).
import './skills.css';
import { fmtNum } from '../../core/util';
import { SKILL_BY_ID, levelProgress } from '../../data/skills';
import { howtoOpen, skillSections, skillXpLine, togglePin, xpRateLine, type SkillSection } from '../skillrow';
import { snareTipHtml } from '../trapping';
import { pinHunt } from '../../game/beastlore';
import { articleOf } from '../../game/wiki';
import { totalLevel } from '../../game/state';
import { headHtml, sectHtml } from '../kit/kit';
import { $, keyHints } from './shared';
import type { UI } from '../ui';
import { signs, skillIcon } from '../kit/signs';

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
  for (const attr of ['data-pin', 'data-howto', 'data-close', 'data-read']) {
    const value = active.getAttribute(attr);
    if (value !== null) return `[${attr}="${CSS.escape(value)}"]`;
  }
}

/** "Mark on map" (the Marchbook's). */
export function markBeast(ui: UI, kind: string) {
  if (pinHunt(ui.g, kind)) ui.toast('Pinned. Follow the gold arrow.');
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
      return `<div class="nm gold">${skillIcon(s.id)} ${s.name} ${lq.level}</div><div>${s.desc}</div><hr><div>${skillXpLine(lq, fmtNum)}</div>${rate ? `<div class="good">${rate}</div>` : ''}<div class="dim">Total: ${fmtNum(g.p.xp[s.id])} xp</div><div class="dim">${pin ? 'Pinned to your health frame. Click or tap to unpin.' : on ? 'Shown on your health frame (the last skill you trained). Click or tap to pin it there.' : 'Click or tap to pin it to your health frame.'}</div>${s.id === 'trapping' ? snareTipHtml(g) : ''}`;
    });
    // (its article, once the skill has been used at all)
    const read = articleOf(g, { skill: s.id });
    const book = read ? `<button type="button" class="sk-book" data-read="${read}" title="Read about ${s.name}" aria-label="Read about ${s.name}">📔</button>` : '<span class="sk-book"></span>';
    return `<div class="sk-line"><button type="button" aria-pressed="${pin}" class="sk-row${on ? ' sk-on' : ''}${pin ? ' pin' : ''}" data-pin="${s.id}" data-tip="${tip}"><span class="sk-ic">${skillIcon(s.id)}</span><span class="k-main"><span class="row"><span class="sk-name">${s.name}</span><span class="spacer"></span>${pin ? '<span class="fs-xs" aria-label="Pinned">📌</span>' : ''}${label ? `<span class="k-n">${label}</span>` : ''}<b class="sk-lvl fs-lg">${level}</b></span><span class="bar thin"><i style="width:${pct * 100}%"></i></span></span></button>${book}</div>`;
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
  const body = `<button type="button" class="sk-march" data-read="">📔 Open the Marchbook</button>${skillsHtml(ui)}`;
  // Live XP updates replace the markup. Restore only the control that already had focus.
  const focus = skillFocusSelector(el);
  const top = el.scrollTop;
  el.innerHTML = signs(`<h2 class="title">${headHtml({ crest: '📜', title: 'Skills', sub: `Total level ${totalLevel(g.p.xp)}` })}<button class="x" data-close>✕</button></h2>${body}`);
  el.scrollTop = top;
  ($('[data-close]', el) as HTMLElement).onclick = () => ui.toggle('skills', false);
  el.querySelectorAll<HTMLElement>('[data-read]').forEach((b) => (b.onclick = () => ui.readAbout(b.dataset.read!)));
  if (focus) el.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  const fold = el.querySelector<HTMLElement>('[data-howto]');
  if (fold) {
    // (a click comes before the fold moves: what it will be is the other of what it is)
    fold.onclick = () => (view.howto = !(fold.parentElement as HTMLDetailsElement).open);
    // (Enter opens the chat and Space strikes unless the fold keeps them; Escape still closes)
    fold.onkeydown = (e) => { if (e.key !== 'Escape') e.stopPropagation(); };
  }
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
