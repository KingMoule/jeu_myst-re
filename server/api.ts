// `/status` and `/api/*`: JSON in, JSON out. Errors are `{ ok: false, error: <code> }` with the HTTP status
// (docs/design/server-s1.md "HTTP"). Two channels share the route table: the public port (player routes, the tunnel's
// traffic) and the local admin endpoint (admin routes only, see adminSocketPath in auth.ts).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { validLabel, type Auth, type Player } from './auth';
import { BODY_LIMIT, RULES, type Buckets, type Rule } from './limits';

export interface ApiContext {
  version: string;
  /** Server clock (ms); injected in tests. */
  now: () => number;
  startedAt: number;
  auth: Auth;
  buckets: Buckets;
  trustProxy: boolean;
  /** The base of invite links: `publicUrl`, else the server's own address. */
  linkBase: () => string;
  /** More `/status` blocks (S1.6 ops: state, mode, saves, backups, disk, errors, tick), numbers only. */
  statusExtra?: () => object;
  /** Routes other modules add (saves.ts, reports.ts), built by app.ts. */
  routes?: Route[];
}

export type Channel = 'public' | 'admin';

/** `GET /status`: numbers only, spoiler-free (the dev loop and the owner may read it). */
export interface StatusBody {
  ok: true;
  version: string;
  uptimeS: number;
  memMB: { rss: number; heapUsed: number };
  /** Players with a working key, and those seen in the last 5 minutes (S2: connected sockets). */
  players: { total: number; online: number };
}

const mb = (bytes: number) => Math.round((bytes / 1048576) * 10) / 10;

export function statusBody(ctx: ApiContext): StatusBody & Record<string, unknown> {
  const m = process.memoryUsage();
  return {
    ok: true,
    version: ctx.version,
    uptimeS: Math.max(0, Math.floor((ctx.now() - ctx.startedAt) / 1000)),
    memMB: { rss: mb(m.rss), heapUsed: mb(m.heapUsed) },
    players: ctx.auth.stats(),
    ...ctx.statusExtra?.(),
  };
}

export function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    ...headers,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(Buffer.byteLength(text)),
    'Cache-Control': 'no-store',
  });
  res.end(text);
}

export const apiError = (res: ServerResponse, status: number, error: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
  sendJson(res, status, { ok: false, error, ...extra }, headers);

/** An error answer: thrown anywhere under a route, sent as `{ ok: false, error: code, ...extra }`. */
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    public extra: Record<string, unknown> = {},
    public headers: Record<string, string> = {},
  ) {
    super(code);
  }
}

/** A success answer with a status other than 200 (e.g. 202 for a queued report). */
export class Reply {
  constructor(
    public status: number,
    public body: unknown,
  ) {}
}

export const rateLimited = (retryInS: number) => new HttpError(429, 'rate_limited', { retryInS }, { 'Retry-After': String(retryInS) });
export const badRequest = (field: string) => new HttpError(400, 'bad_request', { field });
// the rest of an oversized body is never read: the connection closes after the answer
const tooLarge = () => new HttpError(413, 'too_large', {}, { Connection: 'close' });

/**
 * The JSON body of a request: `application/json` only (415), at most `limit` bytes (413, checked on Content-Length
 * before reading and again while reading), parsed only after the size check (400 on bad JSON).
 */
export function readJson(req: IncomingMessage, limit = BODY_LIMIT): Promise<unknown> {
  const type = String(req.headers['content-type'] ?? '');
  if (!/^application\/json\s*(;|$)/i.test(type)) return Promise.reject(new HttpError(415, 'unsupported_media'));
  const declared = req.headers['content-length'];
  if (declared !== undefined && !(Number(declared) <= limit)) return Promise.reject(tooLarge());
  return new Promise((ok, fail) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    const finish = (err: Error | null, value?: unknown) => {
      if (done) return;
      done = true;
      req.off('data', onData).off('end', onEnd).off('error', onError);
      if (err) fail(err);
      else ok(value);
    };
    const onData = (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        req.pause();
        finish(tooLarge());
      } else chunks.push(c);
    };
    const onEnd = () => {
      try {
        finish(null, JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        finish(badRequest('body'));
      }
    };
    const onError = (e: Error) => finish(e);
    req.on('data', onData).on('end', onEnd).on('error', onError);
  });
}

/** Headers a reverse proxy or tunnel adds. A request carrying one came through a proxy. */
const PROXY_HEADER = /^(x-forwarded-.*|forwarded|via|x-real-ip|true-client-ip|cf-.*|tailscale-.*|x-envoy-.*)$/;
export const viaProxy = (req: IncomingMessage) => Object.keys(req.headers).some((h) => PROXY_HEADER.test(h));

/** The address rate limits use for anonymous requests: the socket's, or with `trustProxy` the first forwarded hop. */
export function clientAddr(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const first = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
    if (first && first.length <= 64) return first;
  }
  return req.socket.remoteAddress ?? 'local';
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
export interface Call {
  req: IncomingMessage;
  ctx: ApiContext;
  params: string[];
  player: Player | null;
}
export interface Route {
  method: Method;
  re: RegExp;
  auth: 'none' | 'player' | 'admin';
  run(c: Call): unknown;
}
export const route = (method: Method, path: string, auth: Route['auth'], run: Route['run']): Route => ({
  method,
  auth,
  run,
  re: new RegExp('^' + path.replace(/:\w+/g, '([^/]+)') + '$'),
});

/** An object with exactly these keys (no extras). */
export function objectWith(body: unknown, keys: string[]): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw badRequest('body');
  const extra = Object.keys(body).find((k) => !keys.includes(k));
  if (extra !== undefined) throw badRequest('body');
  return body as Record<string, unknown>;
}

const ROUTES: Route[] = [
  route('GET', '/status', 'none', ({ ctx }) => statusBody(ctx)),
  route('GET', '/api/health', 'none', () => ({ ok: true })),
  route('GET', '/api/me', 'player', ({ player }) => {
    const p = player!;
    return { ok: true, player: { id: p.id, label: p.label, realm: p.realm, createdAt: p.createdAt } };
  }),
  route('POST', '/api/admin/invites', 'admin', async ({ req, ctx }) => {
    const { label } = objectWith(await readJson(req), ['label']);
    if (!validLabel(label)) throw badRequest('label');
    const { player, link } = await ctx.auth.createInvite(label, ctx.linkBase());
    return { ok: true, player: { id: player.id, label: player.label }, link };
  }),
  route('GET', '/api/admin/players', 'admin', ({ ctx }) => ({ ok: true, players: ctx.auth.list() })),
  route('POST', '/api/admin/players/:id/revoke', 'admin', async ({ ctx, params }) => {
    if (!(await ctx.auth.revoke(params[0]))) throw new HttpError(404, 'not_found');
    return { ok: true };
  }),
  route('POST', '/api/admin/players/:id/rekey', 'admin', async ({ ctx, params }) => {
    const link = await ctx.auth.rekey(params[0], ctx.linkBase());
    if (!link) throw new HttpError(404, 'not_found');
    return { ok: true, link };
  }),
];

/** True for the paths this module answers (everything else is the static client). */
export const isApiPath = (pathname: string) =>
  pathname === '/status' || pathname === '/ws' || pathname === '/api' || pathname.startsWith('/api/');

function decodeParam(p: string): string {
  try {
    return decodeURIComponent(p);
  } catch {
    throw badRequest('path');
  }
}

export function spend(ctx: ApiContext, key: string, rule: Rule) {
  const t = ctx.buckets.take(key, rule);
  if (!t.ok) throw rateLimited(t.retryInS);
}

/** A failed key check: 401, or 429 once the address has failed too often. */
function refuse(ctx: ApiContext, addr: string): never {
  spend(ctx, `authfail:${addr}`, RULES.authFail);
  throw new HttpError(401, 'unauthorized');
}

export async function handleApi(req: IncomingMessage, res: ServerResponse, pathname: string, ctx: ApiContext, channel: Channel = 'public') {
  try {
    // admin routes exist only on the admin channel, and it has nothing else: elsewhere they are plain 404s
    const routes = (ctx.routes ? [...ROUTES, ...ctx.routes] : ROUTES).filter((r) => (r.auth === 'admin') === (channel === 'admin'));
    let params: string[] = [];
    const matching = routes.filter((r) => {
      const m = r.re.exec(pathname);
      if (m) params = m.slice(1).map(decodeParam);
      return !!m;
    });
    if (!matching.length) throw new HttpError(404, 'not_found');
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    const r = matching.find((x) => x.method === method);
    if (!r) throw new HttpError(405, 'method_not_allowed', {}, { Allow: [...new Set(matching.map((x) => x.method))].join(', ') });

    let player: Player | null = null;
    if (r.auth === 'admin') {
      // the admin endpoint is local IPC, which the tunnel cannot reach; a proxy header still means "not local"
      if (viaProxy(req)) throw new HttpError(403, 'forbidden');
      if (!ctx.auth.isAdminKey(req.headers['x-hm-admin'])) refuse(ctx, 'admin');
      spend(ctx, 'admin', RULES.admin);
    } else {
      const addr = clientAddr(req, ctx.trustProxy);
      if (r.auth === 'player') {
        player = ctx.auth.authPlayer(req.headers['x-hm-key']);
        if (!player) refuse(ctx, addr);
        spend(ctx, `api:${player.id}`, RULES.api);
      } else spend(ctx, `api@${addr}`, RULES.api);
    }

    const out = await r.run({ req, ctx, params, player });
    const status = out instanceof Reply ? out.status : 200;
    if (req.method === 'HEAD') {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return void res.end();
    }
    sendJson(res, status, out instanceof Reply ? out.body : out);
  } catch (e) {
    if (!(e instanceof HttpError)) throw e; // app.ts logs it and answers 500 `internal`
    apiError(res, e.status, e.code, e.extra, e.headers);
  }
}
