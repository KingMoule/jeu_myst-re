// Chat box idle state: when nothing new arrives for a while and the player is not using the chat, the box fades to a
// light state (no frame, no tabs, a few lines over the world) so it stops covering the view; a new line, a hover, a
// tap or focusing the input brings it back. Unread party lines and incoming whispers keep it awake until the player
// looks at the chat (hover, tap, focus), and on phones they show as a count on the folded Chat button.

/** Seconds without a new line or any use of the chat before it fades. */
export const CHAT_IDLE_S = 14;

export interface ChatIdle {
  /** Seconds since the last new line or use of the chat. */
  quiet: number;
  /** Party lines and incoming whispers that arrived while the player was not looking at the chat. */
  unread: number;
  hover: boolean;
  focus: boolean;
}

export function newChatIdle(): ChatIdle {
  return { quiet: 0, unread: 0, hover: false, focus: false };
}

/**
 * How a new line touches the idle state: 'chatter' (realm talk, trade calls, announcements) scrolls by in the light
 * strip without waking the box (the realm talks all the time); 'wake' (your own lines, guild, system notes) brings the
 * box back; 'important' (party lines, incoming whispers) wakes it too and counts as unread until the player looks.
 */
export type ChatLineWeight = 'chatter' | 'wake' | 'important';

export function chatLineWeight(kind: string, fromMe: boolean, out = false): ChatLineWeight {
  if ((kind === 'whisper' && !out) || (kind === 'party' && !fromMe)) return 'important';
  if (kind === 'me' || kind === 'whisper' || kind === 'party' || kind === 'guild' || kind === 'system') return 'wake';
  return 'chatter';
}

/** A new chat line was shown. */
export function noteChatLine(s: ChatIdle, w: ChatLineWeight) {
  if (w === 'chatter') return;
  s.quiet = 0;
  if (w === 'important' && !s.hover && !s.focus) s.unread++;
}

/** The player looked at / used the chat: it wakes and the unread count clears. */
export function engageChat(s: ChatIdle) {
  s.quiet = 0;
  s.unread = 0;
}

export function tickChatIdle(s: ChatIdle, dt: number) {
  if (s.hover || s.focus) s.quiet = 0;
  else s.quiet += dt;
}

/** Whether the chat box should be in its light state. */
export function chatIsIdle(s: ChatIdle): boolean {
  return !s.hover && !s.focus && s.unread === 0 && s.quiet >= CHAT_IDLE_S;
}

/** The unread badge for the folded Chat button: null when none, "9+" past nine. */
export function unreadBadge(s: ChatIdle): string | null {
  return s.unread <= 0 ? null : s.unread > 9 ? '9+' : String(s.unread);
}
