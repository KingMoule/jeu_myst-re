/**
 * S2.2: the socket to the server's realm (`/ws`, docs/SERVER.md "S2.2"). A one-use ticket from `POST /api/session` (the
 * invite key in its header, never in a URL), then `hello`; the server's messages go to a `RealmView`. A dropped socket
 * reconnects with backoff (1, 2, 4... 30 s) and gets a fresh snapshot; a `bye` for another build, protocol or a full
 * realm does not. Runs in the browser and in Node (the tests: Node's built-in WebSocket).
 * S2.3: a new character's name goes with the hello (`name`; a `bye { reason: 'name', why }` before the first snapshot
 * rejects `connect` with `name:<why>`: the page asks for one and connects again), and the panels' ops (`op`) travel with
 * a sequence number the view keeps pending until the server's ack.
 */
import { PROTO, type Intent } from '../game/realm/wire';
import { RealmView } from './realmview';

export interface RealmClientEnv {
  /** A request to the server with the player's key (ServerLink.api). */
  api(path: string, init: { method?: string; body?: string }): Promise<Response>;
  /** The socket's address for a ticket (`ws(s)://<host>/ws?t=...`). */
  wsUrl(ticket: string): string;
  WebSocket: typeof WebSocket;
  setTimeout(fn: () => void, ms: number): unknown;
}

/** A `bye` the client does not reconnect after. */
const FINAL = new Set(['update', 'proto', 'full', 'revoked', 'elsewhere', 'bad', 'closing', 'name', 'broken', 'idle', 'flood']);

/** How long a page that has not joined yet waits for a server that starts (s), and how often it asks. */
const JOIN_WAIT_S = 180;
const JOIN_EVERY_S = 2;
/** `beat`: seconds of silence before the page says so, before it opens another socket, and for one that never joins. */
export const QUIET_S = 4;
export const DEAD_S = 10;
export const JOIN_DEAD_S = 20;
/** Whether a first connection failed for something that passes: the realm still starts, the server restarts, no network. */
const passes = (e: unknown) => /^(starting|closed|unavailable|session 50[0234])$/.test((e as Error)?.message ?? '') || ['TypeError', 'TimeoutError', 'AbortError'].includes((e as Error)?.name);

export class RealmClient {
  readonly view = new RealmView();
  ws: WebSocket | null = null;
  private seq = 0;
  private backoff = 1;
  private stopped = false;
  /** Bytes and messages received (the tests' bandwidth numbers). */
  bytesIn = 0;
  msgsIn = 0;
  sent = 0;
  connects = 0;
  /** L2: the server is there and answers: what is sent now arrives. False from a lost (or silent) connection to the next snapshot. */
  live = false;
  /** L2: `live` changed, on a page that goes on trying (`onStop`: one that does not). */
  onLink: ((up: boolean) => void) | null = null;
  /** `beat`: the clock then, the messages there had been, and the seconds without one since (or without a snapshot). */
  private beatAt = 0;
  private beatIn = 0;
  private quiet = 0;
  /** Connected, but silent for QUIET_S. */
  private hushed = false;
  /** Why the realm cannot be played (a final `bye`, or no session), for the player's notice. */
  onStop: ((reason: string) => void) | null = null;
  /** S2.3: the name a new character asks for (sent with hello; a known character keeps theirs). */
  name: string | undefined;

  /** What came since `hold`, to be heard in order. */
  private held: (() => void)[] | null = null;
  /** The page is between its game and those who listen to it: what the server says waits for `release`. */
  hold() {
    this.held ??= [];
  }
  release() {
    const { held } = this;
    this.held = null;
    for (const f of held ?? []) this.guard(f);
  }

  /** Where what a listener threw goes (the page's error log). */
  onError: (e: unknown) => void = (e) => console.error(e);
  private thrown = '';
  /** One listener that breaks costs neither the rest of what the server said nor the page its start; told once. */
  private guard(f: () => void) {
    try {
      f();
    } catch (e) {
      const what = String((e as Error)?.stack ?? e);
      if (what !== this.thrown) this.onError(e);
      this.thrown = what;
    }
  }

  constructor(
    private readonly env: RealmClientEnv,
    readonly build: string,
  ) {
    this.view.resync = () => this.raw({ t: 'resync' });
  }

  /** Opens the socket; resolves on the first snapshot, rejects with the reason if the server says bye first. */
  connect(): Promise<void> {
    return new Promise((ok, fail) => {
      void (async () => {
        let ticket: string;
        try {
          const r = await this.env.api('/api/session', { method: 'POST', body: '{}' });
          const j = (await r.json()) as { ok?: boolean; ticket?: string; error?: string };
          if (!r.ok || !j.ticket) throw new Error(j.error || `session ${r.status}`);
          ticket = j.ticket;
        } catch (e) {
          return fail(e);
        }
        const ws = new this.env.WebSocket(this.env.wsUrl(ticket));
        this.ws = ws;
        this.connects++;
        let first = true;
        ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', d: this.name ? { proto: PROTO, build: this.build, name: this.name } : { proto: PROTO, build: this.build } }));
        ws.onmessage = (e: MessageEvent) => {
          const text = String(e.data);
          this.bytesIn += text.length;
          this.msgsIn++;
          let m: { t: string; d?: unknown };
          try {
            m = JSON.parse(text);
          } catch {
            return;
          }
          // a last word counts at once, held or not: no other socket is opened after it (why is told in its turn)
          const reason = m.t === 'bye' ? String((m.d as { reason?: unknown })?.reason ?? 'bye') : '';
          // (a name to choose is asked before the first snapshot: the page connects again with one)
          const final = FINAL.has(reason) && !(first && reason === 'name');
          if (final) this.stopped = true;
          if (this.held) this.held.push(() => hear(m, reason, final));
          else hear(m, reason, final);
        };
        const hear = (m: { t: string; d?: unknown }, reason: string, final: boolean) => {
          this.guard(() => this.view.apply(m));
          if (m.t === 'snap' && first) {
            first = false;
            this.backoff = 1;
            this.setLive(true);
            ok();
          }
          if (m.t === 'bye') {
            const why = (m.d as { why?: unknown })?.why;
            if (first) fail(new Error(reason === 'name' ? `name:${String(why ?? 'name')}` : reason));
            if (final) this.stop(reason);
          }
        };
        ws.onclose = () => {
          if (this.ws !== ws) return;
          this.ws = null;
          this.hushed = false;
          this.setLive(false);
          // what was held from a lost socket is not heard, the next one starts afresh (a last word is still told)
          if (this.held && !this.stopped) this.held.length = 0;
          // before the first snapshot the caller hears of it (and retries if it wants); after, the client reconnects
          if (first) fail(new Error('closed'));
          else if (!this.stopped) this.retry();
        };
        ws.onerror = () => {};
      })();
    });
  }

  /**
   * The first connection of a page: like `connect`, but it waits for a server that is starting (a page opened in the
   * seconds the realm takes to rise). Anything that does not pass by itself is thrown at once, the last reason after
   * JOIN_WAIT_S. `onWait`: called once, when the wait begins.
   */
  async join(onWait?: () => void): Promise<void> {
    for (let k = 0; ; k++) {
      try {
        return await this.connect();
      } catch (e) {
        if (this.stopped || !passes(e) || k * JOIN_EVERY_S >= JOIN_WAIT_S) throw e;
        if (!k) onWait?.();
        await new Promise<void>((ok) => this.env.setTimeout(ok, JOIN_EVERY_S * 1000));
      }
    }
  }

  private retry() {
    const wait = this.backoff;
    this.backoff = Math.min(30, this.backoff * 2);
    this.env.setTimeout(() => {
      if (this.stopped) return;
      this.connect().catch((e) => {
        if (this.stopped || this.ws !== null) return;
        // (a key that is no longer any good does not get better)
        if ((e as Error)?.message === 'unauthorized') this.stop('revoked');
        else this.retry();
      });
    }, wait * 1000);
  }

  private stop(reason: string) {
    this.stopped = true;
    this.setLive(false);
    this.onStop?.(reason);
  }

  private setLive(on: boolean) {
    this.quiet = 0;
    if (this.live === on) return;
    this.live = on;
    if (!on) this.view.unanswered();
    if (!this.stopped) this.onLink?.(on);
  }

  /**
   * L2: called every frame. The server sends ten times a second: a socket that is silent is a network that is gone, which
   * a browser may take minutes to notice. After QUIET_S nothing more is sent on it, after DEAD_S another is opened; one that
   * brings no snapshot is given JOIN_DEAD_S. Long frames count for little: a page that slept has not listened.
   */
  beat() {
    const t = this.view.clock();
    this.quiet += Math.min(0.25, Math.max(0, t - this.beatAt));
    this.beatAt = t;
    const { ws } = this;
    if (this.stopped || !ws) return void (this.quiet = 0);
    if (this.msgsIn !== this.beatIn) {
      this.beatIn = this.msgsIn;
      this.quiet = 0;
      // (it was only slow)
      if (this.hushed) this.setLive(true);
      this.hushed = false;
      return;
    }
    if (this.live && this.quiet >= QUIET_S) {
      this.setLive(false);
      this.hushed = true;
    } else if (this.hushed && this.quiet >= DEAD_S - QUIET_S) {
      this.hushed = false;
      this.quiet = 0;
      this.ws = null; // (its own end, whenever it comes, is nobody's business any more)
      ws.onmessage = null;
      ws.close();
      this.retry();
    } else if (!this.live && !this.hushed && this.quiet >= JOIN_DEAD_S) {
      this.quiet = 0;
      ws.close(); // (`onclose` tries again)
    }
  }

  /** Closes for good (no reconnect). S3.6b: code 1000 says goodbye: the server gives the seat back at once. Any other end keeps it a while. */
  close() {
    this.stopped = true;
    this.ws?.close(1000);
    this.ws = null;
  }

  private raw(m: unknown) {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify(m));
      this.sent++;
    }
  }

  /** An intent, with a sequence number the server acknowledges. */
  send(it: Intent) {
    if (!this.live) return;
    const { t, ...d } = it;
    this.raw({ t, s: ++this.seq, d });
  }

  /** S2.3: a panel's op (src/game/ops.ts): pending in the view until the server's ack. False if the socket is down. */
  op(o: string, a: unknown[], x?: Record<number, string>): boolean {
    return this.ask('op', o, x ? { o, a, x } : { o, a });
  }

  /** L2: a typed line (`whisper`: it begins with a name). False if the socket is down. */
  chat(x: string, whisper: boolean): boolean {
    return this.ask('chat', 'chat', whisper ? { x, w: 1 } : { x });
  }

  /** Sends what the server answers, pending as `name` until it does. */
  private ask(t: string, name: string, d: unknown): boolean {
    if (!this.live || !this.ws || this.ws.readyState !== 1) return false;
    const s = ++this.seq;
    this.view.pend(s, name);
    this.raw({ t, s, d });
    return true;
  }
}
