/**
 * Server mode (home server S1.3/S1.4, docs/design/server-s1.md): when the home server serves the game, its page carries
 * `<meta name="hm-server">`. The GitHub Pages build serves the same page without it, so there `connectServer` returns
 * null at once: no request, no storage touched, solo as always. Only main.ts and the report form use this module;
 * src/game stays DOM-free.
 *
 * Saves: the game still saves on this device every time; in server mode the same JSON also goes to `PUT /api/save`
 * (at most every 10 s, the newest copy waiting). Which copy wins at load: the server's rev first (a newer rev written
 * by another device wins over this device's older lineage), then, within the same rev, the newest `savedAt` (this
 * device's progress that never reached the server). A 409 while playing means another device saved: this tab stops
 * sending, keeps saving here and says so; nothing is overwritten on either side.
 */
import { migrate, unpackSave } from '../game/save';
import type { GameState } from '../game/state';

/** Where the invite key lives once it has left the address bar. */
export const KEY_STORE = 'hollowmarch.server.key';
/** `{ rev }`: the server rev this device's local copy descends from (`wiped` after Delete character). */
export const SYNC_STORE = 'hollowmarch.server.sync';
export const KEY_RE = /^hm1_[A-Za-z0-9_-]{43}$/;
/** Shortest gap between two saves sent (the server takes one every 10 s per player). */
export const PUT_GAP_MS = 10_000;
/** The server's body cap for a save. */
export const MAX_SAVE_BODY = 4 * 1024 * 1024;
/** The same notice comes back at most this often. */
const RENOTICE_MS = 60_000;

export interface NetEnv {
  /** Whether the page carries the server-mode tag. */
  hasMeta(): boolean;
  location: { pathname: string; search: string; hash: string };
  /** Replaces the address without a reload (history.replaceState). */
  replaceUrl(url: string): void;
  storage: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void } | null;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
}

export function browserEnv(): NetEnv {
  let storage: NetEnv['storage'] = null;
  try {
    storage = window.localStorage;
  } catch {
    // storage blocked: server mode still works for this page
  }
  return {
    hasMeta: () => !!document.querySelector('meta[name="hm-server"]'),
    location: window.location,
    replaceUrl: (url) => history.replaceState(history.state, '', url),
    storage,
    fetch: (url, init) => fetch(url, init),
    now: () => Date.now(),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
  };
}

/** `?solo` in the address: this device's own game. */
const SOLO_RE = /[?&]solo(?:[=&]|$)/;

/**
 * Whether this page asks for the server's realm: `?realm=server`, or a page carrying `<meta name="hm-realm">` (the
 * server runs its realm) with no `realm=` in the address. Any other `realm=` value (`off`) and `?solo` say no.
 */
export function wantsRealm(search: string, hasRealmMeta: boolean): boolean {
  if (SOLO_RE.test(search)) return false;
  const asked = /[?&]realm=([^&]*)/.exec(search);
  return asked ? asked[1] === 'server' : hasRealmMeta;
}

/** Server mode, or null (solo: the Pages build, `?solo`). Moves a `#k=` key into storage and out of the address. */
export function connectServer(env: NetEnv): ServerLink | null {
  if (!env.hasMeta()) return null;
  if (SOLO_RE.test(env.location.search)) return null;
  const hash = env.location.hash.replace(/^#/, '');
  const parts = hash ? hash.split('&') : [];
  const k = parts.find((p) => p.startsWith('k='));
  if (k !== undefined) {
    const key = k.slice(2);
    if (KEY_RE.test(key)) env.storage?.setItem(KEY_STORE, key);
    // the key never stays in the address (history, screenshots, a shared link), valid or not
    const rest = parts.filter((p) => !p.startsWith('k=')).join('&');
    env.replaceUrl(env.location.pathname + env.location.search + (rest ? '#' + rest : ''));
  }
  const stored = env.storage?.getItem(KEY_STORE) ?? null;
  return new ServerLink(env, stored && KEY_RE.test(stored) ? stored : null);
}

interface Pending {
  json: string;
  savedAt: number;
  time: number;
}

export class ServerLink {
  /** The server's rev this game descends from: the base of the next save sent. */
  rev: number | null = null;
  /** False once saves stop going to the server in this tab (no key, revoked, conflict, too large). */
  active: boolean;
  private notices: string[] = [];
  private listener: ((text: string) => void) | null = null;
  private stopped = '';
  private stoppedAt = -Infinity;
  private offline = false;
  private pending: Pending | null = null;
  private inflight = false;
  private timer = false;
  private lastPutAt = -Infinity;
  /** World time of the last copy the server took (a tab that did not run since sends nothing). */
  private sentTime = NaN;

  constructor(
    private env: NetEnv,
    readonly key: string | null,
  ) {
    this.active = !!key;
  }

  /** Short English notices for the player (toasts); the ones raised before the UI exists wait for it. */
  onNotice(fn: (text: string) => void) {
    this.listener = fn;
    for (const t of this.notices.splice(0)) fn(t);
  }

  private notice(text: string) {
    if (this.listener) this.listener(text);
    else this.notices.push(text);
  }

  /** A request to the server with the player's key (`X-HM-Key`) and a JSON body. */
  api(path: string, init: { method?: string; body?: string; timeoutMs?: number } = {}): Promise<Response> {
    const headers: Record<string, string> = { 'X-HM-Key': this.key ?? '' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    const timeout = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(init.timeoutMs ?? 30_000) : undefined;
    return this.env.fetch(path, { method: init.method ?? 'GET', headers, body: init.body, signal: timeout, cache: 'no-store' });
  }

  private readSync(): { rev: number | null; wiped?: boolean } {
    try {
      const v = JSON.parse(this.env.storage?.getItem(SYNC_STORE) ?? 'null');
      if (v && typeof v === 'object') return { rev: Number.isInteger(v.rev) ? v.rev : null, wiped: v.wiped === true };
    } catch {
      // unreadable: as if never synced
    }
    return { rev: null };
  }

  private writeSync(v: { rev: number | null; wiped?: boolean }) {
    try {
      this.env.storage?.setItem(SYNC_STORE, JSON.stringify(v));
    } catch {
      // storage full: the next save tries again
    }
  }

  /**
   * The game to start from: the server's copy or this device's (`local`, already loaded), or null for a new character.
   * Falls back to the local copy when the server cannot be reached.
   */
  async load(local: GameState | null): Promise<GameState | null> {
    if (!this.key) {
      this.notice('No invite key: this game is saved on this device only.');
      return local;
    }
    const sync = this.readSync();
    this.rev = sync.rev;
    let r: Response;
    let body: { rev?: unknown; savedAt?: unknown; packed?: unknown };
    try {
      r = await this.api('/api/save', { timeoutMs: 15_000 });
      body = await r.json();
    } catch {
      this.offline = true;
      this.notice('The server is unreachable: playing from this device for now.');
      return local;
    }
    if (r.status === 401) {
      this.stop('This invite link no longer works: saving on this device only.');
      return local;
    }
    if (r.ok && body.rev === null) {
      // no save on the server yet: this device's copy (if any) is sent as the first one
      this.rev = null;
      return sync.wiped ? null : local;
    }
    if (!r.ok || !Number.isInteger(body.rev) || typeof body.packed !== 'string') {
      this.offline = true;
      this.notice('The server is unreachable: playing from this device for now.');
      return local;
    }
    const rev = body.rev as number;
    const savedAt = Number(body.savedAt) || 0;
    this.rev = rev;
    if (sync.wiped) return null;
    // within the same rev, this device's newer copy holds progress the server never got
    if (local && sync.rev === rev && local.savedAt > savedAt) return local;
    let remote: GameState;
    try {
      remote = migrate(JSON.parse(unpackSave(body.packed as string)));
    } catch {
      // Never let the first automatic save replace an unreadable server copy.
      // This device's fallback is not descended from that revision.
      this.rev = null;
      this.stop('The server save could not be read. Saving on this device only.');
      return local;
    }
    this.sentTime = remote.time;
    if (local && sync.rev !== rev && local.savedAt > savedAt) this.notice('Loaded the newest save from the server.');
    return remote;
  }

  /** Delete character: the next load starts a new character even though the server still holds the old one. */
  forget() {
    this.writeSync({ rev: this.rev, wiped: true });
  }

  /**
   * saveGame's sink: records which server rev the local copy descends from, then sends the copy (never throws).
   * `time` is the world time: a tab whose game did not run since the last copy sent sends nothing.
   */
  push(json: string, savedAt: number, time: number) {
    this.writeSync({ rev: this.rev });
    if (!this.active) {
      if (this.stopped && this.env.now() - this.stoppedAt >= RENOTICE_MS) this.stop(this.stopped, true);
      return;
    }
    if (time === this.sentTime) return;
    this.pending = { json, savedAt, time };
    void this.flush();
  }

  /** Stops sending saves in this tab; a `repeat` notice comes back every minute while the game keeps saving here. */
  private stop(text: string, repeat = false) {
    this.active = false;
    this.pending = null;
    this.stopped = repeat ? text : '';
    this.stoppedAt = this.env.now();
    this.notice(text);
  }

  private async flush() {
    if (this.inflight || !this.pending || !this.active) return;
    const wait = this.lastPutAt + PUT_GAP_MS - this.env.now();
    if (wait > 0) {
      if (!this.timer) {
        this.timer = true;
        this.env.setTimeout(() => {
          this.timer = false;
          void this.flush();
        }, wait);
      }
      return;
    }
    const p = this.pending;
    this.pending = null;
    const body = `{"baseRev":${JSON.stringify(this.rev)},"savedAt":${p.savedAt},"packed":${JSON.stringify(p.json)}}`;
    if (body.length > MAX_SAVE_BODY) return this.stop('This save is too large for the server: it is kept on this device.');
    this.inflight = true;
    this.lastPutAt = this.env.now();
    try {
      const r = await this.api('/api/save', { method: 'PUT', body });
      const j = (await r.json().catch(() => ({}))) as { rev?: unknown; retryInS?: unknown };
      if (r.ok && Number.isInteger(j.rev)) {
        const base = this.rev;
        this.rev = j.rev as number;
        this.sentTime = p.time;
        // A reload before the next timer must still recognise a newer local copy.
        // Do not undo a delete or take ownership of another tab's new lineage.
        const local = this.readSync();
        if (!local.wiped && local.rev === base) this.writeSync({ rev: this.rev });
        if (this.offline) this.notice('Saving on the server again.');
        this.offline = false;
      } else if (r.status === 409) this.stop('This game was saved on another device. Reload to continue from the newest save.', true);
      else if (r.status === 401) this.stop('This invite link no longer works: saving on this device only.');
      else if (r.status === 413) this.stop('This save is too large for the server: it is kept on this device.');
      else if (r.status === 429) {
        // try again when the server allows it, unless a newer copy is already waiting
        this.pending ??= p;
        this.lastPutAt = this.env.now() + (Number(j.retryInS) || 10) * 1000 - PUT_GAP_MS;
      } else this.unreachable();
    } catch {
      this.unreachable();
    } finally {
      this.inflight = false;
    }
    if (this.pending) void this.flush();
  }

  /** Sends a report to the server, which files it (`HMR1:` play data; the player's words ride inside it). */
  async report(data: string): Promise<boolean> {
    if (!this.key) return false;
    try {
      const r = await this.api('/api/report', { method: 'POST', body: JSON.stringify({ kind: 'player-report', data }) });
      return r.status === 202;
    } catch {
      return false;
    }
  }

  /** The copy was not taken: the next timed save tries again. */
  private unreachable() {
    if (!this.offline) this.notice('The server is unreachable: saving on this device for now.');
    this.offline = true;
  }

}
