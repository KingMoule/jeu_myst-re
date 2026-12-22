// S2.2 (docs/SERVER.md "S2.2"): the realm's `/ws`: one player at a time plays the server's realm. Loaded only with the
// realm flag on (app.ts); without it `/ws` and `/api/session` are what they were (no upgrade handler, a 404).
//
// - **Tickets**: `POST /api/session` with the player's key (`X-HM-Key`) gives a one-use ticket valid 30 s; the browser
//   opens `/ws?t=<ticket>` (it cannot put a header on a WebSocket, and the key never travels in a URL).
// - **Handshake**: `hello { proto, build }` -> `welcome` and the first `snap`, or `bye { reason }` and a close:
//   `update` (another build: the client reloads), `proto`, `full` (someone else is playing: S2 has one player),
//   `starting` (the realm still boots, with `retryInS`), `elsewhere` (the same player opened another tab: the newest
//   wins), `revoked`.
// - **Intents** (wire.ts): checked for shape, rate-limited (RULES.intents, then dropped and counted), validated and run
//   by `RealmHost.intent`; each one with a sequence number `s` gets an `ack { s, ok, err? }`.
// - **State down**: after every tick the realm calls back; every `hz / SEND_HZ` ticks each joined socket gets its
//   delta (wire.ts `ViewEncoder`). A socket that closes leaves the realm (its character saved).
// - S2.3: **ops** (`op { o, a, x }`, src/game/ops.ts): the panels' actions, in the intents' bucket, run by
//   `RealmHost.op`, acked with a reason (and the game's words); the view mirrors the realm's GameState the panels show
//   (`gs`). A new character needs a name: `hello { name }`, else `bye { reason: 'name', why }` (the client asks).
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { HttpError, route, type Route } from './api';
import type { Auth } from './auth';
import type { Buckets } from './limits';
import { RULES } from './limits';
import { NameError, type RealmHost } from './realm';
import { RealmFull } from './seats';
import { MAX_UP, PROTO, SEND_HZ, ViewEncoder, parseIntent, parseOp, type EncoderOptions } from '../src/game/realm/wire';
import { WS_LIMITS, WsConn, isUpgrade, refuseUpgrade, type WsLimits } from './wsock';
import { randomBytes } from 'node:crypto';

/** A socket must say hello within this (ms). */
export const HELLO_MS = 10_000;
/** A ticket's life (ms). */
export const TICKET_MS = 30_000;
/** Tickets outstanding at most (the oldest go first). */
const MAX_TICKETS = 256;
/** Sockets open at most (S2: one plays; the others are refused after their hello). */
const MAX_SOCKETS = 16;
/** ...and at once for one key: the device in play, one taking over, and what is left of cut connections. */
const MAX_SOCKETS_PER_KEY = 4;

export interface RealmWsOptions {
  realm: RealmHost;
  auth: Auth;
  buckets: Buckets;
  version: string;
  now: () => number;
  log: (line: string) => void;
  limits?: Partial<WsLimits>;
  /** Tests: a shorter wait for hello. */
  helloMs?: number;
  encoder?: EncoderOptions;
}

interface Session {
  pid: string;
  conn: WsConn;
  state: 'hello' | 'joining' | 'in' | 'gone';
  enc: ViewEncoder | null;
  /** Intents dropped by the rate limit. */
  dropped: number;
  /** The realm's character-change count this view last patched for (RealmHost.touches). */
  touched: number;
  sends: number;
  /** S2.3: the name a new character asked for in its hello. */
  name?: string;
}

export interface RealmSockets {
  routes: Route[];
  /** The server's `upgrade` handler (app.ts): `/ws` only. */
  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void;
  /** For `/status`: numbers only. */
  stats(): { sockets: number; playing: number; bytesOut: number; bytesIn: number; dropped: number };
  /** Closes every socket (the server stops). */
  close(): void;
}

export function realmSockets(o: RealmWsOptions): RealmSockets {
  const { realm, auth, buckets, now, log } = o;
  const limits: WsLimits = { ...WS_LIMITS, maxMessage: MAX_UP, ...o.limits };
  const tickets = new Map<string, { pid: string; until: number }>();
  const sessions = new Set<Session>();
  const totals = { bytesOut: 0, bytesIn: 0, dropped: 0 };
  const every = Math.max(1, Math.round(realm.hz / SEND_HZ));

  const send = (s: Session, msg: unknown) => s.conn.send(JSON.stringify(msg));
  const bye = (s: Session, reason: string, extra: Record<string, unknown> = {}) => {
    send(s, { t: 'bye', d: { reason, ...extra } });
    s.conn.close(1000, reason);
  };

  // every tick: each joined view sends its delta at SEND_HZ
  const onTick = (tick: number) => {
    if (tick % every) return;
    for (const s of sessions) {
      if (s.state !== 'in' || !s.enc) continue;
      if (!realm.seated(s.pid)) continue;
      try {
        // the character's patch: after the game said it changed (bags, gear, xp, gold), and with every keyframe
        const { enc } = s;
        const touches = realm.touchesOf(s.pid);
        if (touches !== s.touched || ++s.sends % enc.keyEvery === 0) {
          s.touched = touches;
          enc.touch();
        }
        const events = realm.takeEvents(s.pid);
        send(s, { t: 'd', d: realm.as(s.pid, () => enc.delta(events)) });
      } catch (e) {
        // (S3.6a: a view that cannot be made ends that socket, never the tick)
        log(`error: realm view: ${(e as Error)?.message ?? e}`);
        bye(s, 'error');
      }
    }
  };
  realm.afterTick.add(onTick);

  const join = async (s: Session) => {
    s.state = 'joining';
    try {
      await realm.join(s.pid, s.name);
    } catch (e) {
      if (e instanceof NameError) return bye(s, 'name', { why: e.why });
      if (e instanceof RealmFull) return bye(s, 'full');
      if (realm.state === 'running') log(`error: realm join: ${s.pid}: ${(e as Error)?.message ?? e}`);
      return bye(s, 'starting', { retryInS: 5 });
    }
    if ((s.state as Session['state']) === 'gone' || s.conn.closed) {
      // the socket left while the character loaded: leave again (nobody else is on this pid; a `gone` one may linger 2 s)
      if (![...sessions].some((x) => x !== s && x.pid === s.pid && x.state !== 'gone')) await realm.leave(s.pid).catch(() => {});
      return;
    }
    s.state = 'in';
    const g = realm.game;
    const enc = (s.enc = new ViewEncoder(g, () => realm.siteState(s.pid), o.encoder, { mirror: () => realm.mirrorState(s.pid), chat: () => realm.chatTail() }));
    realm.startView(s.pid);
    s.touched = realm.touchesOf(s.pid);
    const cfg = realm.config;
    send(s, {
      t: 'welcome',
      d: { proto: PROTO, build: o.version, realm: { id: realm.id, seed: cfg.seed, genVersion: cfg.genVersion }, pid: s.pid, hz: realm.hz, sendHz: SEND_HZ, time: g.now },
    });
    send(s, { t: 'snap', d: realm.as(s.pid, () => enc.snap()) });
  };

  const onMessage = (s: Session, text: string) => {
    let m: { t?: unknown; s?: unknown; d?: unknown };
    try {
      m = JSON.parse(text);
    } catch {
      return bye(s, 'bad');
    }
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return bye(s, 'bad');
    if (s.state === 'hello') {
      if (m.t !== 'hello') return bye(s, 'bad');
      const d = (m.d ?? {}) as { proto?: unknown; build?: unknown; name?: unknown };
      if (d.proto !== PROTO) return bye(s, 'proto');
      if (d.build !== o.version) return bye(s, 'update');
      if (realm.state !== 'running') return bye(s, 'starting', { retryInS: 5 });
      // the newest tab of a player wins: the older one is told and closed
      for (const x of sessions)
        if (x !== s && x.pid === s.pid && x.state !== 'gone') {
          x.state = 'gone';
          bye(x, 'elsewhere');
        }
      if (realm.full(s.pid)) return bye(s, 'full');
      if (typeof d.name === 'string' && d.name.length <= 64) s.name = d.name;
      void join(s);
      return;
    }
    if (s.state !== 'in') return; // still joining: dropped
    // pings and resyncs have their own buckets (a resync costs a whole snapshot)
    if (m.t === 'ping') {
      if (!buckets.take(`wsping:${s.pid}`, RULES.wsPing).ok) return void (s.dropped++, totals.dropped++);
      return void send(s, { t: 'pong', d: { t: (m.d as { t?: unknown })?.t ?? 0 } });
    }
    if (m.t === 'resync') {
      if (!buckets.take(`wsresync:${s.pid}`, RULES.resync).ok) return void (s.dropped++, totals.dropped++);
      const { enc } = s;
      if (enc && realm.seated(s.pid)) send(s, { t: 'snap', d: realm.as(s.pid, () => enc.snap()) });
      return;
    }
    if (!buckets.take(`ws:${s.pid}`, RULES.intents).ok) {
      s.dropped++;
      totals.dropped++;
      return;
    }
    // S2.3: a panel's op
    if (m.t === 'op') {
      const op = parseOp(m.d);
      const seq = Number.isInteger(m.s) ? (m.s as number) : null;
      const r = op ? realm.op(s.pid, op.o, op.a, op.x) : { err: 'bad' as string | null, msg: undefined as string | undefined };
      if (seq !== null) send(s, { t: 'ack', d: r.err ? { s: seq, ok: false, err: r.err, ...(r.msg ? { msg: String(r.msg).slice(0, 200) } : {}) } : { s: seq, ok: true } });
      s.enc?.touch();
      return;
    }
    const it = parseIntent(m.t, m.d);
    const seq = Number.isInteger(m.s) ? (m.s as number) : null;
    const err = it ? realm.intent(s.pid, it) : 'bad';
    if (seq !== null) send(s, { t: 'ack', d: err ? { s: seq, ok: false, err } : { s: seq, ok: true } });
    // the character changed by an intent (a drink, an ability): its patch goes out with the next send
    if (!err && s.enc && (it!.t === 'item' || it!.t === 'quaff' || it!.t === 'eat' || it!.t === 'ab')) s.enc.touch();
  };

  const onClose = (s: Session) => {
    if (!sessions.delete(s)) return;
    totals.bytesOut += s.conn.bytesOut;
    totals.bytesIn += s.conn.bytesIn;
    const was = s.state;
    s.state = 'gone';
    // the player leaves unless a newer tab of theirs took over
    if ((was === 'in' || was === 'joining') && ![...sessions].some((x) => x.pid === s.pid && x.state !== 'gone'))
      realm.leave(s.pid).catch((e) => log(`error: realm leave: ${(e as Error)?.message ?? e}`));
  };

  const routes: Route[] = [
    route('POST', '/api/session', 'player', ({ player }) => {
      if (realm.state !== 'running') throw new HttpError(503, 'starting', { retryInS: 5 }, { 'Retry-After': '5' });
      const t = now();
      for (const [k, v] of tickets) if (v.until <= t) tickets.delete(k);
      while (tickets.size >= MAX_TICKETS) tickets.delete(tickets.keys().next().value!);
      const ticket = randomBytes(24).toString('base64url');
      tickets.set(ticket, { pid: player!.id, until: t + TICKET_MS });
      return { ok: true, ticket, expiresInS: TICKET_MS / 1000 };
    }),
  ];

  const upgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = req.url ?? '';
    const q = url.indexOf('?');
    const path = q < 0 ? url : url.slice(0, q);
    if (path !== '/ws') return refuseUpgrade(socket, 404, 'Not found');
    if (!isUpgrade(req)) return refuseUpgrade(socket, 400, 'Bad request');
    const ticket = new URLSearchParams(q < 0 ? '' : url.slice(q + 1)).get('t') ?? '';
    const tk = tickets.get(ticket);
    tickets.delete(ticket); // one use, good or not
    const addr = req.socket.remoteAddress ?? '?';
    if (!tk || tk.until <= now()) {
      buckets.take(`authfail:${addr}`, RULES.authFail);
      return refuseUpgrade(socket, 401, 'Unauthorized');
    }
    // the key may have been revoked since the ticket: the player list says
    if (!auth.list().some((p) => p.id === tk.pid && !p.revoked)) return refuseUpgrade(socket, 401, 'Unauthorized');
    const own = [...sessions].filter((x) => x.pid === tk.pid).length;
    if (sessions.size >= MAX_SOCKETS || own >= MAX_SOCKETS_PER_KEY) return refuseUpgrade(socket, 503, 'Busy');
    const conn = WsConn.accept(req, socket, head, limits, now);
    const s: Session = { pid: tk.pid, conn, state: 'hello', enc: null, dropped: 0, touched: 0, sends: 0 };
    sessions.add(s);
    // a socket that never says hello is closed
    const helloTimer = setTimeout(() => s.state === 'hello' && !conn.closed && bye(s, 'bad'), o.helloMs ?? HELLO_MS);
    helloTimer.unref?.();
    conn.onMessage = (text) => {
      try {
        onMessage(s, text);
      } catch (e) {
        log(`error: realm socket: ${(e as Error)?.message ?? e}`);
        bye(s, 'error');
      }
    };
    conn.onClose = () => onClose(s);
  };

  return {
    routes,
    upgrade,
    stats: () => {
      let out = totals.bytesOut;
      let inn = totals.bytesIn;
      for (const s of sessions) ((out += s.conn.bytesOut), (inn += s.conn.bytesIn));
      return { sockets: sessions.size, playing: [...sessions].filter((s) => s.state === 'in').length, bytesOut: out, bytesIn: inn, dropped: totals.dropped };
    },
    close: () => {
      realm.afterTick.delete(onTick);
      for (const s of [...sessions]) bye(s, 'closing');
    },
  };
}
