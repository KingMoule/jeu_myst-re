// L2 (docs/design/server-s3.md §4.4): the chat box on the realm's page. What is typed goes to the server, which signs it and
// sends it back: nothing is shown as said before that. The mute list is this page's own (the server never hears of it).
import { CLOSED_PARTY } from '../data/realmclosed';
import type { ChatMsg, Game } from '../game/game';
import { checkName } from '../game/realm/wire';

const MUTES_KEY = 'hollowmarch.mutes';
const MUTES_MAX = 200;
export type MuteStore = Pick<Storage, 'getItem' | 'setItem'>;

export const TALK_SAID = {
  slow: 'Slow down: the realm has not passed that on. Wait a moment before your next line.',
  down: 'You are not connected: nobody heard that.',
  lost: 'The connection broke off: your last line may not have been heard.',
  empty: 'There was nothing to say in that.',
  self: 'That is you.',
  usage: 'To whisper: /w Name and what you want to say.',
  commands: 'You can use /w Name text, /mute Name and /unmute Name.',
  other: 'The realm did not pass that on.',
};

/** The browser's own store, where there is one. */
export function pageStore(): MuteStore | null {
  try {
    return 'document' in globalThis ? ((globalThis as { localStorage?: MuteStore }).localStorage ?? null) : null;
  } catch {
    return null; // (refused by the browser: the list lasts as long as the page)
  }
}

export class RealmTalk {
  /** Muted names, as typed, by the name in small letters. */
  private readonly muted = new Map<string, string>();
  /** The player was told to slow down, and no line of theirs has passed since. */
  private slow = false;

  constructor(
    private readonly g: Game,
    /** Sends a line (`whisper`: it begins with a name); false when the page is not connected. */
    private readonly send: (line: string, whisper: boolean) => boolean,
    private readonly store: MuteStore | null = null,
  ) {
    try {
      const kept = JSON.parse(store?.getItem(MUTES_KEY) ?? '[]') as unknown;
      for (const n of Array.isArray(kept) ? kept.slice(0, MUTES_MAX) : []) {
        const c = checkName(n);
        if ('name' in c) this.muted.set(c.name.toLowerCase(), c.name);
      }
    } catch {
      // damaged or refused: an empty list
    }
  }

  /** The player typed a line and pressed Enter. `redraw`: what the chat box shows has changed (a mute); `unsent`: not connected, the line is theirs to send again. */
  typed(line: string): 'redraw' | 'unsent' | null {
    const [, cmd, rest] = /^\/(\S*)\s*(.*)$/s.exec(line) ?? [];
    if (cmd === undefined) {
      return this.pass(line, false);
    }
    switch (cmd.toLowerCase()) {
      case 'w':
      case 'whisper':
        if (/^\S+\s+\S/.test(rest)) return this.pass(rest, true);
        this.g.system(TALK_SAID.usage);
        return null;
      case 'mute':
      case 'unmute':
        return this.mute(rest, cmd.toLowerCase() === 'mute') ? 'redraw' : null;
    }
    // (never said aloud: a slip in "/w Name secret" would tell everyone)
    this.g.system(TALK_SAID.commands);
    return null;
  }

  private pass(line: string, whisper: boolean): 'unsent' | null {
    if (this.send(line, whisper)) return null;
    this.g.system(TALK_SAID.down);
    return 'unsent';
  }

  /** The server's answer to a line. */
  answered(ok: boolean, err?: string, msg?: string) {
    if (ok) return void (this.slow = false);
    if (err === 'slow') {
      if (!this.slow) this.g.system(TALK_SAID.slow, '#ffb070');
      this.slow = true;
      return;
    }
    if (err === 'nobody') {
      const folk = this.g.s.agents.some((a) => a.name.toLowerCase() === (msg ?? '').toLowerCase());
      return this.g.system(folk ? CLOSED_PARTY : `Nobody called ${msg || 'that'} is in the realm.`);
    }
    if (err === 'offline') return this.g.system(`${msg} is not online.`);
    this.g.system((TALK_SAID as Record<string, string>)[err ?? ''] ?? TALK_SAID.other);
  }

  /** Is this line of someone the player does not want to read? (Only what players typed; never one's own words.) */
  mutes(m: ChatMsg): boolean {
    return !!m.plr && !m.out && m.from !== this.g.p.name && this.muted.has(m.from.toLowerCase());
  }

  private mute(raw: string, on: boolean): boolean {
    if (!raw.trim()) {
      this.g.system(this.muted.size ? `Muted: ${[...this.muted.values()].join(', ')}. /unmute Name to read them again.` : 'You have muted nobody. /mute Name hides what a player says.');
      return false;
    }
    const c = checkName(raw);
    if (!('name' in c)) return this.g.system('That is not a name.'), false;
    const low = c.name.toLowerCase();
    if (low === this.g.p.name.toLowerCase()) return this.g.system(TALK_SAID.self), false;
    if (on === this.muted.has(low)) return this.g.system(on ? `${c.name} is muted already.` : `${c.name} is not muted.`), false;
    if (on) {
      if (this.muted.size >= MUTES_MAX) this.muted.delete(this.muted.keys().next().value!);
      this.muted.set(low, c.name);
    } else this.muted.delete(low);
    try {
      this.store?.setItem(MUTES_KEY, JSON.stringify([...this.muted.values()]));
    } catch {
      // (full or refused: it holds until the page is closed)
    }
    this.g.system(on ? `You will not read ${c.name} any more. /unmute ${c.name} to undo.` : `You read ${c.name} again.`);
    return true;
  }
}
