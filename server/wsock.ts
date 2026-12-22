// S2.2: the server side of a WebSocket (RFC 6455), the small subset the realm's `/ws` needs: the upgrade handshake,
// text frames both ways (fragmented ones reassembled), ping/pong, close, no extensions and no compression. Node built-ins
// only (the server adds no dependency for it; docs/SERVER.md "S2.2"). Browsers and Node's built-in `WebSocket` (the
// tests) are the clients.
//
// Limits (docs/design/server-s1.md §4): a message over `maxMessage` bytes closes the socket (1009); an unmasked client
// frame, a binary frame or a bad opcode closes it (1002/1003); a client whose outgoing buffer passes `maxBuffered` is
// dropped (a slow consumer never holds the server's memory); the server pings every `pingEveryMs` and drops a socket
// silent for `idleMs`.
import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const KEY_RE = /^[A-Za-z0-9+/]{22}==$/;

export interface WsLimits {
  /** Largest message accepted from a client (bytes, after reassembly). */
  maxMessage: number;
  /** Outgoing bytes waiting in the socket beyond which the client is dropped. */
  maxBuffered: number;
  pingEveryMs: number;
  idleMs: number;
}

export const WS_LIMITS: WsLimits = { maxMessage: 16 * 1024, maxBuffered: 1024 * 1024, pingEveryMs: 15_000, idleMs: 45_000 };
/** Frames one message may come in (a flood of tiny continuations never grows the fragment list). */
export const MAX_FRAGMENTS = 64;
const utf8 = new TextDecoder('utf-8', { fatal: true });

/** `Sec-WebSocket-Accept` for a client's key. */
export const acceptKey = (key: string) => createHash('sha1').update(key + GUID).digest('base64');

/** Refuses an upgrade with a plain HTTP answer and closes the socket. */
export function refuseUpgrade(socket: Duplex, status: number, text: string) {
  if (socket.writable) socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: ${Buffer.byteLength(text)}\r\n\r\n${text}`);
  socket.destroy();
}

/** Is this request a well-formed WebSocket upgrade (version 13, a 16-byte key)? */
export function isUpgrade(req: IncomingMessage): boolean {
  const up = String(req.headers.upgrade ?? '').toLowerCase();
  const conn = String(req.headers.connection ?? '').toLowerCase();
  const key = String(req.headers['sec-websocket-key'] ?? '');
  return req.method === 'GET' && up === 'websocket' && conn.split(/\s*,\s*/).includes('upgrade') && req.headers['sec-websocket-version'] === '13' && KEY_RE.test(key);
}

/** One accepted WebSocket. */
export class WsConn {
  /** A whole text message from the client. */
  onMessage: ((text: string) => void) | null = null;
  /** The socket is gone (once): the code the close carried (1006 when it just dropped). */
  onClose: ((code: number) => void) | null = null;
  bytesIn = 0;
  bytesOut = 0;
  closed = false;
  private buf: Buffer = Buffer.alloc(0);
  private frags: Buffer[] = [];
  private fragBytes = 0;
  private lastIn: number;
  private pinger: ReturnType<typeof setInterval>;
  private closeSent = false;
  /** A protocol error closed the socket: whatever else arrives is dropped unread. */
  private failed = false;

  constructor(
    private readonly socket: Duplex,
    private readonly limits: WsLimits,
    private readonly now: () => number,
  ) {
    this.lastIn = now();
    socket.on('data', (d: Buffer) => this.data(d));
    socket.on('close', () => this.gone(1006));
    // (the server's sockets stay half open by default: a client that has closed its side is gone)
    socket.on('end', () => {
      socket.end();
      this.gone(1006);
    });
    socket.on('error', () => this.gone(1006));
    this.pinger = setInterval(() => {
      if (this.now() - this.lastIn > this.limits.idleMs) return this.terminate();
      this.frame(0x9, Buffer.alloc(0));
    }, limits.pingEveryMs);
    this.pinger.unref?.();
  }

  /** Accepts an upgrade (the caller checked `isUpgrade` and its own auth); `head` is the data read past the headers. */
  static accept(req: IncomingMessage, socket: Duplex, head: Buffer, limits: WsLimits = WS_LIMITS, now: () => number = Date.now): WsConn {
    const key = String(req.headers['sec-websocket-key']);
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`);
    (socket as Duplex & { setNoDelay?: (b: boolean) => void }).setNoDelay?.(true);
    const c = new WsConn(socket, limits, now);
    if (head.length) c.data(head);
    return c;
  }

  /** Outgoing bytes still waiting in the socket. */
  get buffered(): number {
    return (this.socket as Duplex & { writableLength?: number }).writableLength ?? 0;
  }

  /** Sends a text message (false when the socket is closed or was dropped as a slow consumer). */
  send(text: string): boolean {
    if (this.closed || this.closeSent) return false;
    if (this.buffered > this.limits.maxBuffered) {
      this.terminate();
      return false;
    }
    this.frame(0x1, Buffer.from(text, 'utf8'));
    return true;
  }

  /** A clean close: the close frame with its code, then the socket ends once the client answers (or after 2 s). */
  close(code = 1000, reason = '') {
    if (this.closed || this.closeSent) return;
    const r = Buffer.from(reason.slice(0, 120), 'utf8');
    const body = Buffer.alloc(2 + r.length);
    body.writeUInt16BE(code, 0);
    r.copy(body, 2);
    this.frame(0x8, body);
    this.closeSent = true;
    const t = setTimeout(() => this.terminate(), 2000);
    t.unref?.();
    this.socket.end();
  }

  /** Drops the socket at once. */
  terminate() {
    this.socket.destroy();
    this.gone(1006);
  }

  private gone(code: number) {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.pinger);
    this.onClose?.(code);
  }

  private frame(op: number, payload: Buffer) {
    const n = payload.length;
    const head = n < 126 ? Buffer.alloc(2) : n < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
    head[0] = 0x80 | op;
    if (n < 126) head[1] = n;
    else if (n < 65536) {
      head[1] = 126;
      head.writeUInt16BE(n, 2);
    } else {
      head[1] = 127;
      head.writeBigUInt64BE(BigInt(n), 2);
    }
    this.bytesOut += head.length + n;
    if (!this.socket.writable) return;
    this.socket.write(n ? Buffer.concat([head, payload]) : head);
  }

  private fail(code: number) {
    this.failed = true;
    this.frags = [];
    this.fragBytes = 0;
    this.buf = Buffer.alloc(0);
    this.close(code);
  }

  private data(d: Buffer) {
    if (this.closed || this.failed) return;
    this.lastIn = this.now();
    this.bytesIn += d.length;
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      const fin = (b[0] & 0x80) !== 0;
      const op = b[0] & 0x0f;
      if (b[0] & 0x70) return this.fail(1002); // no extension was agreed: reserved bits must be clear
      const masked = (b[1] & 0x80) !== 0;
      let len = b[1] & 0x7f;
      let at = 2;
      if (len === 126) {
        if (b.length < 4) return;
        len = b.readUInt16BE(2);
        at = 4;
      } else if (len === 127) {
        if (b.length < 10) return;
        const big = b.readBigUInt64BE(2);
        if (big > BigInt(this.limits.maxMessage)) return this.fail(1009);
        len = Number(big);
        at = 10;
      }
      if (!masked) return this.fail(1002); // a client's frames are always masked
      if (op >= 0x8 && (len > 125 || !fin)) return this.fail(1002);
      if (op < 0x8 && this.fragBytes + len > this.limits.maxMessage) return this.fail(1009);
      if (b.length < at + 4 + len) return;
      const mask = b.subarray(at, at + 4);
      const payload = Buffer.from(b.subarray(at + 4, at + 4 + len));
      for (let i = 0; i < len; i++) payload[i] ^= mask[i & 3];
      this.buf = b.subarray(at + 4 + len);
      if (this.closeSent && op !== 0x8) continue;
      switch (op) {
        case 0x0: // continuation (an empty one only as the last; never more than MAX_FRAGMENTS in all)
          if (!this.frags.length) return this.fail(1002);
          if (!len && !fin) return this.fail(1002);
          if (this.frags.length >= MAX_FRAGMENTS) return this.fail(1009);
          this.frags.push(payload);
          this.fragBytes += len;
          if (fin) this.message();
          break;
        case 0x1: // text
          if (this.frags.length) return this.fail(1002);
          this.frags.push(payload);
          this.fragBytes = len;
          if (fin) this.message();
          break;
        case 0x8: // close: answer it (once) and end
          if (!this.closeSent) {
            this.frame(0x8, payload.subarray(0, 2));
            this.closeSent = true;
          }
          this.socket.end();
          // (S3.6a: a client that never closes its own side must not keep the server from stopping)
          setTimeout(() => this.socket.destroy(), 2000).unref?.();
          this.gone(len >= 2 ? payload.readUInt16BE(0) : 1005);
          return;
        case 0x9: // ping
          this.frame(0xa, payload);
          break;
        case 0xa: // pong: lastIn is enough
          break;
        default: // binary and reserved opcodes: this endpoint speaks text only
          return this.fail(1003);
      }
    }
  }

  private message() {
    let text: string;
    try {
      text = utf8.decode(Buffer.concat(this.frags));
    } catch {
      return this.fail(1007); // not UTF-8: a text frame must be
    }
    this.frags = [];
    this.fragBytes = 0;
    this.onMessage?.(text);
  }
}
