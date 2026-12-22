// L2: a chat line another person typed. Plain text all the way: escaped, with none of the marks the game's own lines get (place
// names, [items], names to click), so nothing in it can pass for the game's; set apart so its letters cannot turn the line round.
import { escapeHtml } from '../core/util';
import type { ChatMsg } from '../game/game';

/** `me`: the reader's own name; `ts`: the line's time, as HTML. */
export function playerLineHtml(m: ChatMsg, me: string, ts: string): string {
  const who = `<bdi>[${escapeHtml(m.from)}]</bdi>`;
  const text = `<bdi>${escapeHtml(m.text)}</bdi>`;
  if (m.kind === 'whisper') return `<div class="wh">${ts}${m.out ? `To ${who}` : `${who} whispers`}: ${text}</div>`;
  return `<div class="plr">${ts}<span class="${m.from === me ? 'me' : 'pn'}">${who}</span>: ${text}</div>`;
}
