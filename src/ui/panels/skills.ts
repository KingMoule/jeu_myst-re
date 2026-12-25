// The Skills panel (docs/design/look2-ui.md, ticket A6). What is shown is in ../skillrow.ts (plain data, tested); here its
// html and what its buttons do. Its css (skills.css) is layout only. What is known of a skill is in the Marchbook (../wiki.ts).
import './skills.css';
import { fmtNum } from '../../core/util';
import { MAX_LEVEL, SKILL_BY_ID, levelProgress } from '../../data/skills';
import { howtoOpen, skillSections, skillXpLine, togglePin, xpRateLine, type SkillSection } from '../skillrow';
import { snareTipHtml } from '../trapping';
import { pinHunt } from '../../game/beastlore';
import { totalLevel } from '../../game/state';
import { barHtml, sectHtml, wayHtml } from '../kit/kit';
import { $ } from './shared';
import type { UI } from '../ui';
import { signs, skillIcon } from '../kit/signs';
import { dress } from '../cut/sheets';
import { skills } from '../cut/sheets/skills';

/** What the panel remembers of its view: "Where to train", once the player has shut or opened it. */
const view: { howto?: boolean } = {};

/** Where each kind of skill is trained, as a short scannable list on top of the rows. */
const SKILL_HOWTO: readonly [string, string][] = [
  ['Gathering', 'click trees, ore veins and fishing spots.'],
  ['Trapping', 'click a warren mound in the wilds.'],
  ['Cultivation', 'plant seeds on the Tilled Field outside town.'],
  ['Crafting', 'in town: Forge, Hearth, Workbench, Alembic (alchemy), Runestone Circle (enchanting).'],
  ['Kilncraft', "fire clay at the Kiln in the Mason's Yard."],
  ['Talismanry', 'carve trophies at the Trophy Lodge outside the west gate.'],
  ['Leatherwork', 'stitch hides at the Tannery outside the north wall.'],
  ['Stonewright', "dress stone from the crags at the Mason's Yard east of town."],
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
  const rows = sect.rows.map(({ def: s, level, label }) => {
    const on = s.id === ui.hudSkillId;
    const pin = s.id === ui.pinnedSkill;
    const lq0 = levelProgress(g.p.xp[s.id]);
    const tip = ui.regTip(() => {
      const lq = levelProgress(g.p.xp[s.id]);
      const rate = xpRateLine(ui.xpRate.perHour(s.id, g.now), lq.need - lq.cur, fmtNum);
      return `<div class="nm gold">${skillIcon(s.id)} ${s.name} ${lq.level}</div><div>${s.desc}</div><hr><div>${skillXpLine(lq, fmtNum)}</div>${rate ? `<div class="good">${rate}</div>` : ''}<div class="dim">Total: ${fmtNum(g.p.xp[s.id])} xp</div><div class="dim">${pin ? 'Pinned to your health frame. Click to unpin.' : on ? 'Shown on your health frame (the last skill you trained). Click to pin it there.' : 'Click to pin it to your health frame.'}</div>${s.id === 'trapping' ? snareTipHtml(g) : ''}`;
    });
    // (its name is the door to its page, at the line of the player's own level; the rest of the row pins it)
    const name = `<button type="button" class="sk-name" data-read="skill.${s.id}" data-row="you" title="Read about ${s.name}">${s.name}</button>`;
    return `<div class="sk-line"><button type="button" aria-label="Pin ${s.name}, level ${level}, to your health frame" aria-pressed="${pin}" class="sk-row${on ? ' sk-on' : ''}${pin ? ' pin' : ''}" data-pin="${s.id}" data-tip="${tip}"><span class="sk-ic">${skillIcon(s.id)}</span><span></span>${level >= MAX_LEVEL ? `<span class="sk-xp">${label ?? ''}</span>` : wayHtml(lq0.cur, lq0.need, level + 1)}<b class="sk-lvl">${level}</b></button>${name}</div>`;
  });
  return `<div class="sk-${sect.kind}">${sectHtml(sect.title, sect.rows.length)}${rows.join('')}</div>`;
}

const howto = (ui: UI) => howtoOpen(totalLevel(ui.g.p.xp), view.howto);

function skillsHtml(ui: UI): string {
  const how = howto(ui) ? `<ul class="sk-how" id="sk-how">${SKILL_HOWTO.map(([k, v]) => `<li><b>${k}</b> ${v}</li>`).join('')}</ul>` : '';
  return how + skillSections(ui.g.p.xp).map((s) => sectionHtml(ui, s)).join('');
}

export function renderSkills(ui: UI) {
  ui.dirty.skills = false;
  const g = ui.g;
  const el = $('#skills');
  // Live XP updates replace the markup. Restore only the control that already had focus.
  const focus = skillFocusSelector(el);
  const top = el.querySelector('.cut-scroll')?.scrollTop ?? 0;
  const total = totalLevel(g.p.xp);
  el.innerHTML = signs(`${barHtml(`<span class="k-title">Skills</span><span class="sk-doors"><button type="button" data-howto aria-expanded="${howto(ui)}"${howto(ui) ? ' class="on"' : ''}>Where to train</button><button type="button" data-read="" title="Open the Marchbook">The Marchbook</button></span><span class="sk-total">${total}<small>total level</small></span>`)}<div class="cut-scroll">${skillsHtml(ui)}</div>`);
  dress(el, skills, 2 + Math.floor(total / 130));
  $('.cut-scroll', el).scrollTop = top;
  ($('[data-close]', el) as HTMLElement).onclick = () => ui.toggle('skills', false);
  el.querySelectorAll<HTMLElement>('[data-read]').forEach((b) => (b.onclick = () => ui.readAbout(b.dataset.read!, false, b.dataset.row)));
  if (focus) el.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  // (on top of the rows, so it is seen as it opens)
  ($('[data-howto]', el) as HTMLElement).onclick = () => {
    view.howto = !howto(ui);
    $('.cut-scroll', el).scrollTop = 0;
    ui.renderSkills();
  };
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
