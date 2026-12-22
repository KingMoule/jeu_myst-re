// L2 (docs/design/server-s3.md §4.4): what the players of a realm type to one another. The server signs a line with the
// character's name and cleans it here; the page shows it as plain text (ui/playerline.ts). DOM-free.

/** The longest line (in characters as a reader counts them). */
export const CHAT_MAX = 200;
/** A line's flags on the wire (a chat row's sixth field): typed by a player; the reader's own whisper (`from` is who it went to). */
export const L_PLAYER = 1;
export const L_OUT = 2;

/**
 * A typed line as the realm says it, or null when nothing is left of it. Out go control and format characters (those that
 * turn the reading direction, the zero-width ones), lone surrogates, private and unassigned ones, "letters" that show as
 * nothing, and marks piled up on a letter; line breaks are spaces.
 */
export function cleanLine(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw
    .slice(0, CHAT_MAX * 8)
    .replace(/[\t-\r\p{Z}]+/gu, ' ')
    .replace(/[\p{C}\u034f\u115f\u1160\u17b4\u17b5\u2800\u3164\uffa0]/gu, '')
    .replace(/(\p{M}{2})\p{M}+/gu, '$1')
    .replace(/ {2,}/g, ' ')
    .trim();
  // (marks with nothing to sit on show as nothing)
  if (!/[^\p{M} ]/u.test(s)) return null;
  return [...s].slice(0, CHAT_MAX).join('').trim() || null;
}

/** Whom a whisper's words (`Name the rest`) are for: the longest of `names` they begin with (names may hold spaces), and what is left to say. */
export function addressee<T extends { name: string }>(line: string, names: Iterable<T>): { to: T; text: string } | null {
  const low = line.toLowerCase();
  let to: T | null = null;
  for (const e of names) if (low.startsWith(e.name.toLowerCase() + ' ') && (!to || e.name.length > to.name.length)) to = e;
  const text = to ? line.slice(to.name.length).trim() : '';
  return to && text ? { to, text } : null;
}
