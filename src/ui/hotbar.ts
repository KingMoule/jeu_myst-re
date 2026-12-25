import { fmtDuration } from '../core/util';
import { BUFF_LABELS, MAT, tonicDef } from '../data/items';
import { ABILITIES, POTION_CD, type Game } from '../game/game';
import { abilityLockHint, draughtHint, healCount } from './hotbarhints';
import { actionIcon } from './actionicons';
import { goodIcon } from './kit/kit';
import { signIcon } from './kit/signs';

function text(el: HTMLElement, value: string) {
  if (el.textContent !== value) el.textContent = value;
}

/** Keep the button, focus, touch target and tooltip identity through all HUD refreshes. */
function slot(parent: HTMLElement, key: string, icon: string, action: () => void) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'slot-ab';
  el.innerHTML = `<span class="key">${key}</span><span class="ic">${icon}</span><span class="cd"></span>`;
  el.onclick = action;
  el.onkeydown = e => {
    // The browser activates buttons natively. Enter must not also focus chat.
    if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
  };
  parent.appendChild(el);
  const overlay = el.querySelector<HTMLElement>('.cd')!;
  let previous = -1;
  el.addEventListener('animationend', () => el.classList.remove('ready'));
  function cooldown(left: number, duration: number) {
    const tenths = Math.max(0, Math.ceil(left * 10));
    if (tenths === previous) return;
    // (the last tenth is gone: one flash says that it can be used again, and nothing runs after it)
    if (!tenths || previous <= 0) {
      el.classList.toggle('cooling', tenths > 0);
      el.classList.toggle('ready', !tenths && previous > 0);
    }
    previous = tenths;
    text(overlay, tenths ? (tenths < 30 ? (tenths / 10).toFixed(1) : String(Math.ceil(tenths / 10))) : '');
    el.style.setProperty('--remaining', Math.min(100, tenths * 10 / duration) + '%');
  }
  return { el, cooldown };
}

/** A tonic's drawing, or a boon's sign (a boon is no good: `goodIcon` does not know it). */
export const tonicIcon = (id: string): string => (MAT[id] ? goodIcon(id) : signIcon(tonicDef(id)!.icon));

export function mountHotbar(g: Game, root: HTMLElement, tips: Map<string, () => string>) {
  let level = -1, lastFood = -1, lastPots = -1;
  const skills = ABILITIES.map((ab, i) => {
    const button = slot(root, ab.key, actionIcon(ab.id, ab.icon), () => g.useAbility(i));
    const el = button.el;
    el.dataset.ab = String(i);
    el.dataset.tip = 'hud:ab:' + i;
    tips.set(el.dataset.tip, () => {
      const hint = abilityLockHint(ab, g.level('combat'));
      return `<div class="nm gold">${ab.name}</div><div>${ab.desc}</div><div class="dim">Cooldown ${ab.cd}s</div>${hint ? `<div class="tip-lock">🔒 ${hint}</div>` : ''}`;
    });
    const lock = document.createElement('span');
    lock.className = 'lk';
    lock.textContent = 'Lv ' + ab.level;
    el.appendChild(lock);
    return { ...button, lock };
  });
  const eat = slot(root, 'Q', actionIcon('eat', '🍖'), () => g.quickEat());
  const drink = slot(root, 'E', actionIcon('drink', '🧪'), () => g.quickDrink());
  eat.el.dataset.eat = drink.el.dataset.pot = '1';
  eat.el.dataset.tip = 'hud:eat';
  drink.el.dataset.tip = 'hud:drink';
  tips.set('hud:eat', () => '<div class="nm gold">Eat</div><div>Eat your best food. With none left, it drinks a draught.</div><div class="dim">Hotkey: Q</div>');
  tips.set('hud:drink', () => {
    const hint = draughtHint(lastPots);
    return `<div class="nm gold">Draught</div><div>Drink the healing draught that best fits your wounds.</div><div class="dim">Hotkey: E · Cooldown ${POTION_CD}s</div>${hint ? `<div class="tip-lock">${hint}</div>` : ''}`;
  });
  const quantities = [eat, drink].map(({ el }) => {
    const count = document.createElement('span');
    count.className = 'q';
    el.appendChild(count);
    return count;
  });
  const buffs = new Map<string, HTMLElement>();
  const live = new Set<string>();
  return () => {
    const cl = g.level('combat');
    const cds = g.cooldowns;
    for (let i = 0; i < skills.length; i++) {
      const ab = ABILITIES[i];
      const { el, cooldown, lock } = skills[i];
      const locked = cl < ab.level;
      if (level !== cl) {
        el.classList.toggle('sealed', locked);
        lock.hidden = !locked;
        el.setAttribute('aria-label', ab.name + (locked ? ` (unlocks at Combat level ${ab.level})` : ''));
      }
      cooldown(locked ? 0 : (cds[ab.id] ?? 0) - g.now, ab.cd);
    }
    level = cl;
    const food = healCount(g.p.inv, false), pots = healCount(g.p.inv, true);
    if (food !== lastFood) {
      text(quantities[0], String(food));
      eat.el.setAttribute('aria-label', `Eat (${food} food)`);
      lastFood = food;
    }
    if (pots !== lastPots) {
      text(quantities[1], String(pots));
      drink.el.classList.toggle('locked', !pots);
      drink.el.setAttribute('aria-label', `Drink a draught (${pots} left)`);
      lastPots = pots;
    }
    drink.cooldown(g.potionCdUntil - g.now, POTION_CD);

    live.clear();
    for (const t of g.p.tonics ?? []) {
      const m = tonicDef(t.id);
      if (!m?.buff || t.until <= g.now) continue;
      const key = 'hud:buff:' + t.id + ':' + t.until;
      live.add(key);
      let count = buffs.get(key);
      if (!count) {
        const el = document.createElement('div');
        el.className = 'slot-ab buff';
        el.style.borderColor = m.color;
        el.dataset.tip = key;
        el.innerHTML = tonicIcon(t.id);
        count = document.createElement('span');
        count.className = 'q';
        el.appendChild(count);
        root.appendChild(el);
        buffs.set(key, count);
        tips.set(key, () => `<div class="nm" style="color:${m.color}">${m.name}</div><div class="good">${BUFF_LABELS[m.buff!.stat].replace('{v}', String(m.buff!.value))}</div><div class="dim">${fmtDuration(t.until - g.now)} left</div>`);
      }
      const left = t.until - g.now;
      text(count, left >= 60 ? Math.ceil(left / 60) + 'm' : Math.ceil(left) + 's');
    }
    for (const [key, count] of buffs) if (!live.has(key)) {
      count.parentElement!.remove();
      buffs.delete(key);
      tips.delete(key);
    }
  };
}
