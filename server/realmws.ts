// S2.2 (docs/SERVER.md "S2.2"): the realm's `/ws`: the players' way into the server's realm (S3.6b: up to MAX_PLAYERS). Loaded only with the
// realm flag on (app.ts); without it `/ws` and `/api/session` are what they were (no upgrade handler, a 404).
//
// - **Tickets**: `POST /api/session` with the player's key (`X-HM-Key`) gives a one-use ticket valid 30 s; the browser
//   opens `/ws?t=<ticket>` (it cannot put a header on a WebSocket, and the key never travels in a URL).
// - **Handshake**: `hello { proto, build }` -> `welcome` and the first `snap`, or `bye { reason }` and a close:
//   `update` (another build: the client reloads), `proto`, `full` (no seat left, and nobody idle to give theirs up),
//   `starting` (the realm still boots, with `retryInS`), `elsewhere` (the same player opened another tab: the newest
//   wins), `revoked` (or a new key was given), `broken` (the character cannot be opened, or was put out for errors),
//   `idle`, `flood`. After these the client does not come back by itself; after `starting` and `error` it does.
// - **Intents** (wire.ts): checked for shape, rate-limited (RULES.intents, then dropped and counted), validated and run
//   by `RealmHost.intent`; each one with a sequence number `s` gets an `ack { s, ok, err? }`. A dropped op or line is
//   answered too (`busy`, `slow`): the page waits on it.
// - **State down**: after every tick the realm calls back; every `hz / SEND_HZ` ticks each joined socket gets its
//   delta (wire.ts `ViewEncoder`). A socket the client closes with code 1000 leaves the realm (its character saved);
//   one that ends in any other way keeps the seat GRACE_MS (`RealmHost.drop`).
// - S2.3: **ops** (`op { o, a, x }`, src/game/ops.ts): the panels' actions, in the intents' bucket, run by
//   `RealmHost.op`, acked with a reason (and the game's words); the view mirrors the realm's GameState the panels show
//   (`gs`). A new character needs a name: `hello { name }`, else `bye { reason: 'name', why }` (the client asks).
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { HttpError, badRequest, objectWith, readJson, route, type Route } from './api';
import type { Auth } from './auth';
import type { Buckets } from './limits';
import { RULES } from './limits';
import { DeleteError, NameError, type OpAnswer, type RealmHost } from './realm';
import { BrokenCharacter, NobodyThere, RealmFull, type OutReason } from './seats';
import { MAX_UP, PROTO, SEND_HZ, ViewEncoder, parseIntent, parseOp, tooDeep, type EncoderOptions } from '../src/game/realm/wire';
import { WS_LIMITS, WsConn, isUpgrade, refuseUpgrade, type WsLimits } from './wsock';
import { randomBytes } from 'node:crypto';

/** A socket must say hello within this (ms). */
export const HELLO_MS = 10_000;
/** A ticket's life (ms). */
export const TICKET_MS = 30_000;
/** Tickets outstanding at most (the oldest go first). */
const MAX_TICKETS = 256;
/** Sockets open at most: every player's, and those taking over from one or being refused. */
const MAX_SOCKETS = 48;
/** ...and at once for one key: the device in play, one taking over, and what is left of cut connections. */
const MAX_SOCKETS_PER_KEY = 4;
/** S3.6b: a socket with more than this many messages refused within FLOOD_MS is closed. */
export const FLOOD_MAX = 1000;
export const FLOOD_MS = 10_000;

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
  /** The key it came in with (its hash): revoked or replaced, the socket is closed. */
  keyHash: string;
  conn: WsConn;
  state: 'hello' | 'joining' | 'in' | 'gone';
  enc: ViewEncoder | null;
  /** The reason of the last word it was sent, if it was: nothing more is read from it or sent to it. */
  last: string | null;
  /** Messages refused by the rate limits; and since `floodAt`. */
  dropped: number;
  flood: number;
  floodAt: number;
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
  const tickets = new Map<string, { pid: string; keyHash: string; until: number }>();
  /** S3.6b: characters that could not be opened, and why: said once in the log. */
  const broken = new Set<string>();
  const sessions = new Set<Session>();
  /** The server stops: nobody comes in any more (a request half way through would hold the stop for ever). */
  let shut = false;
  const totals = { bytesOut: 0, bytesIn: 0, dropped: 0 };
  const every = Math.max(1, Math.round(realm.hz / SEND_HZ));

  const send = (s: Session, msg: unknown) => s.conn.send(JSON.stringify(msg));
  const bye = (s: Session, reason: string, extra: Record<string, unknown> = {}) => {
    if (s.last !== null) return;
    s.last = reason;
    send(s, { t: 'bye', d: { reason, ...extra } });
    s.conn.close(1000, reason);
  };
  /** Is another socket of the same player in (or on its way)? One that has not said hello holds no seat: it may never say it. */
  const elsewhere = (s: Session) => [...sessions].some((x) => x !== s && x.pid === s.pid && (x.state === 'in' || x.state === 'joining'));
  const leave = (pid: string) => void realm.leave(pid).catch((e) => log(`error: realm leave: ${(e as Error)?.message ?? e}`));
  /** S3.6b: the server ends this socket for good: its last word, and the seat is given back at once (unless another of theirs has it). */
  const end = (s: Session, reason: OutReason) => {
    if (s.state === 'gone') return;
    if (s.state === 'in') realm.countOut(reason);
    s.state = 'gone';
    bye(s, reason);
    if (!elsewhere(s)) leave(s.pid);
  };
  // (the realm puts a player out: it makes them leave itself)
  realm.onOut = (pid, why) => {
    for (const s of sessions)
      if (s.pid === pid && s.state !== 'gone') {
        s.state = 'gone';
        bye(s, why);
      }
  };
  /** A message over the limits: dropped and counted; too many of them, and the socket is closed. */
  const refuse = (s: Session) => {
    s.dropped++;
    totals.dropped++;
    const t = now();
    if (t - s.floodAt >= FLOOD_MS) {
      s.floodAt = t;
      s.flood = 0;
    }
    if (++s.flood <= FLOOD_MAX) return;
    log(`realm socket: ${s.pid} sent far too much and is closed`);
    end(s, 'flood');
  };
  /** Once a second: a player who was revoked is out, with or without a socket; so is a device whose key was replaced. */
  const checkKeys = () => {
    for (const p of auth.list()) if (p.revoked && realm.seated(p.id)) realm.putOut(p.id, 'revoked');
    for (const s of [...sessions]) if (s.state !== 'gone' && !auth.holds(s.pid, s.keyHash)) end(s, 'revoked');
  };

  // every tick: each joined view sends its delta at SEND_HZ
  const onTick = (tick: number) => {
    if (tick % realm.hz === 0) checkKeys();
    if (tick % every) return;
    for (const s of sessions) {
      if (s.state !== 'in' || s.last !== null || !s.enc) continue;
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
        // (S3.6a: a view that cannot be made ends that socket, never the tick; S3.6b: and counts against its player)
        const d = realm.view(s.pid, () => enc.delta(events));
        if (d) send(s, { t: 'd', d });
        else bye(s, 'error');
      } catch (e) {
        log(`error: realm view: ${(e as Error)?.message ?? e}`);
        bye(s, 'error');
      }
    }
  };
  realm.afterTick.add(onTick);

  const join = async (s: Session) => {
    s.state = 'joining';
    try {
      await realm.join(s.pid, s.name, () => s.state === 'joining' && !s.conn.closed);
    } catch (e) {
      if (e instanceof NobodyThere) return bye(s, 'full');
      if (e instanceof NameError) return bye(s, 'name', { why: e.why });
      if (e instanceof RealmFull) return bye(s, 'full');
      if (e instanceof BrokenCharacter) {
        const told = `${s.pid}: ${e.message}`;
        if (!broken.has(told)) log(`error: realm join: ${told}`);
        broken.add(told);
        return bye(s, 'broken');
      }
      if (realm.state === 'running') log(`error: realm join: ${s.pid}: ${(e as Error)?.message ?? e}`);
      return bye(s, 'starting', { retryInS: 5 });
    }
    if ((s.state as Session['state']) === 'gone' || s.conn.closed) {
      // the socket left while the character loaded: leave again (nobody else is on this pid; a `gone` one may linger 2 s)
      if (!elsewhere(s)) leave(s.pid);
      return;
    }
    s.state = 'in';
    const g = realm.game;
    const enc = (s.enc = new ViewEncoder(g, () => realm.siteState(s.pid), o.encoder, { mirror: () => realm.mirrorState(s.pid), chat: () => realm.chatTail(s.pid) }));
    realm.startView(s.pid);
    s.touched = realm.touchesOf(s.pid);
    const snap = realm.view(s.pid, () => enc.snap(), true);
    if (!snap) return bye(s, 'error');
    const cfg = realm.config;
    send(s, {
      t: 'welcome',
      d: { proto: PROTO, build: o.version, realm: { id: realm.id, seed: cfg.seed, genVersion: cfg.genVersion }, pid: s.pid, hz: realm.hz, sendHz: SEND_HZ, time: g.now, wall: g.wallClock() },
    });
    send(s, { t: 'snap', d: snap });
  };

  /** The ack of a message that wants one (it has a sequence number). */
  const answer = (s: Session, seq: unknown, r: OpAnswer) => {
    if (!Number.isInteger(seq)) return;
    send(s, { t: 'ack', d: r.err ? { s: seq, ok: false, err: r.err, ...(r.msg ? { msg: String(r.msg).slice(0, 200) } : {}) } : { s: seq, ok: true } });
  };

  const onMessage = (s: Session, text: string) => {
    if (s.last !== null || s.state === 'gone') return;
    if (tooDeep(text)) return bye(s, 'bad');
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
      if (typeof d.name === 'string' && d.name.length <= 64) s.name = d.name;
      join(s).catch((e) => {
        log(`error: realm join: ${s.pid}: ${(e as Error)?.message ?? e}`);
        bye(s, 'error');
      });
      return;
    }
    if (s.state !== 'in') return refuse(s); // still joining: dropped
    // pings and resyncs have their own buckets (a resync costs a whole snapshot)
    if (m.t === 'ping') {
      if (!buckets.take(`wsping:${s.pid}`, RULES.wsPing).ok) return refuse(s);
      const t = (m.d as { t?: unknown } | null | undefined)?.t;
      return void send(s, { t: 'pong', d: { t: typeof t === 'number' ? t : 0 } }); // (never what it likes: 16 kB back for 16 kB)
    }
    if (m.t === 'resync') {
      if (!buckets.take(`wsresync:${s.pid}`, RULES.resync).ok) return refuse(s);
      const { enc } = s;
      if (!enc || !realm.seated(s.pid)) return;
      const snap = realm.view(s.pid, () => enc.snap(), true);
      return snap ? void send(s, { t: 'snap', d: snap }) : bye(s, 'error');
    }
    if (!buckets.take(`ws:${s.pid}`, RULES.intents).ok) {
      refuse(s);
      if (s.last === null && (m.t === 'op' || m.t === 'chat')) answer(s, m.s, { err: m.t === 'op' ? 'busy' : 'slow' });
      return;
    }
    // L2: a typed line. A failed one is answered, never dropped in silence; what it says goes in no log
    if (m.t === 'chat') {
      const d = (m.d ?? {}) as { x?: unknown; w?: unknown };
      return answer(s, m.s, buckets.take(`chat:${s.pid}`, RULES.chat).ok ? realm.talk(s.pid, d.x, d.w === 1) : { err: 'slow' });
    }
    // S2.3: a panel's op
    if (m.t === 'op') {
      const op = parseOp(m.d);
      answer(s, m.s, op ? realm.op(s.pid, op.o, op.a, op.x) : { err: 'bad' });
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

  const onClose = (s: Session, code: number) => {
    if (!sessions.delete(s)) return;
    totals.bytesOut += s.conn.bytesOut;
    totals.bytesIn += s.conn.bytesIn;
    const was = s.state;
    s.state = 'gone';
    // nothing to do when a newer tab of theirs took over; a goodbye (1000) gives the seat back at once, anything else
    // (a tab closed, a network gone, a view of ours that failed) keeps it a while
    if ((was !== 'in' && was !== 'joining') || elsewhere(s)) return;
    if (s.last === 'error' || (s.last === null && code !== 1000)) realm.drop(s.pid).catch((e) => log(`error: realm leave: ${(e as Error)?.message ?? e}`));
    else leave(s.pid);
  };

  const routes: Route[] = [
    route('POST', '/api/session', 'player', ({ player }) => {
      if (realm.state !== 'running') throw new HttpError(503, 'starting', { retryInS: 5 }, { 'Retry-After': '5' });
      const t = now();
      for (const [k, v] of tickets) if (v.until <= t) tickets.delete(k);
      while (tickets.size >= MAX_TICKETS) tickets.delete(tickets.keys().next().value!);
      const ticket = randomBytes(24).toString('base64url');
      tickets.set(ticket, { pid: player!.id, keyHash: player!.keyHash, until: t + TICKET_MS });
      return { ok: true, ticket, expiresInS: TICKET_MS / 1000 };
    }),
    // S3.6c: a player's character is deleted for good (their key goes on working); the wrong name, or none: the answer says which it is
    route('POST', '/api/admin/players/:id/delete', 'admin', async ({ req, params }) => {
      const { name } = objectWith(await readJson(req), ['name']);
      if (name !== undefined && typeof name !== 'string') throw badRequest('name');
      if (realm.state !== 'running') throw new HttpError(503, 'starting');
      try {
        return { ok: true, character: await realm.deleteCharacter(params[0], name ?? '') };
      } catch (e) {
        if (!(e instanceof DeleteError)) throw e;
        throw e.why === 'not_found' ? new HttpError(404, 'not_found') : new HttpError(409, e.why, e.character ? { character: e.character } : {});
      }
    }),
  ];

  const upgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = req.url ?? '';
    const q = url.indexOf('?');
    const path = q < 0 ? url : url.slice(0, q);
    if (path !== '/ws') return refuseUpgrade(socket, 404, 'Not found');
    if (shut) return refuseUpgrade(socket, 503, 'Closing');
    if (!isUpgrade(req)) return refuseUpgrade(socket, 400, 'Bad request');
    const ticket = new URLSearchParams(q < 0 ? '' : url.slice(q + 1)).get('t') ?? '';
    const tk = tickets.get(ticket);
    tickets.delete(ticket); // one use, good or not
    const addr = req.socket.remoteAddress ?? '?';
    if (!tk || tk.until <= now()) {
      buckets.take(`authfail:${addr}`, RULES.authFail);
      return refuseUpgrade(socket, 401, 'Unauthorized');
    }
    // the key may have been revoked or replaced since the ticket
    if (!auth.holds(tk.pid, tk.keyHash)) return refuseUpgrade(socket, 401, 'Unauthorized');
    const own = [...sessions].filter((x) => x.pid === tk.pid).length;
    if (sessions.size >= MAX_SOCKETS || own >= MAX_SOCKETS_PER_KEY) return refuseUpgrade(socket, 503, 'Busy');
    const conn = WsConn.accept(req, socket, head, limits, now);
    const s: Session = { pid: tk.pid, keyHash: tk.keyHash, conn, state: 'hello', enc: null, last: null, dropped: 0, flood: 0, floodAt: 0, touched: 0, sends: 0 };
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
    conn.onClose = (code) => onClose(s, code);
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
      shut = true;
      realm.afterTick.delete(onTick);
      realm.onOut = null;
      for (const s of [...sessions]) bye(s, 'closing');
    },
  };
}
