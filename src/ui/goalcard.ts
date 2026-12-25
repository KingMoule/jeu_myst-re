// The goal's lines on the corner card, where a tip shares it (ui.ts `renderGoals`).
import { escapeHtml } from '../core/util';

/**
 * The goal above a tip that shares its card: its title and count, and `how`, its instruction (HTML). A tip never takes the
 * place of what to do; it takes the place of the reward's line.
 */
export function goalKept(icon: string, title: string, tally?: string | null, how = ''): string {
  const line = (cls: string) => `<div class="${cls}">${icon} ${escapeHtml(title)}${tally ? ` <span class="g-n">${escapeHtml(tally)}</span>` : ''}</div>`;
  return how ? `<div class="g-kept">${line('g-title')}<div class="g-how">${how}</div></div>` : line('g-title g-kept');
}

/**
 * Whether the card is only its title: the bags and a station's window share the page (`on`: `data-on`, cut/safe.ts; the css is cut/hud.css).
 * Never on a large screen (`roomy`), nor for a `plain` goal, which keeps what to do.
 */
export const goalFolded = (on = '', roomy = false, plain = false): boolean => !roomy && !plain && ['inv', 'station'].every((id) => on.split(' ').includes(id));

/** The folded card's words for a tooltip (HTML), from its lines: whether each is a title, and its text. */
export const goalWords = (lines: [title: boolean, text: string][]): string =>
  lines.filter(([, text]) => text.trim()).map(([title, text]) => `<div${title ? ' class="nm gold"' : ''}>${escapeHtml(text.trim())}</div>`).join('');
