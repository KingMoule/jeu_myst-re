// `/status` and `/api/*`: JSON in, JSON out. Errors are `{ ok: false, error: <code> }` with the HTTP status
// (docs/design/server-s1.md "HTTP API"). S1.0 has the two read-only routes; the rest arrive ticket by ticket.
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface ApiContext {
  version: string;
  /** Server clock (ms); injected in tests. */
  now: () => number;
  startedAt: number;
}

/** `GET /status`: numbers only, spoiler-free (the dev loop and the owner may read it). */
export interface StatusBody {
  ok: true;
  version: string;
  uptimeS: number;
  memMB: { rss: number; heapUsed: number };
}

const mb = (bytes: number) => Math.round((bytes / 1048576) * 10) / 10;

export function statusBody(ctx: ApiContext): StatusBody {
  const m = process.memoryUsage();
  return {
    ok: true,
    version: ctx.version,
    uptimeS: Math.max(0, Math.floor((ctx.now() - ctx.startedAt) / 1000)),
    memMB: { rss: mb(m.rss), heapUsed: mb(m.heapUsed) },
  };
}

export function sendJson(res: ServerResponse, status: number, body: unknown) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(Buffer.byteLength(text)),
    'Cache-Control': 'no-store',
  });
  res.end(text);
}

export const apiError = (res: ServerResponse, status: number, error: string, extra: Record<string, unknown> = {}) =>
  sendJson(res, status, { ok: false, error, ...extra });

type Handler = (ctx: ApiContext, req: IncomingMessage) => unknown;

const ROUTES: Record<string, Partial<Record<'GET' | 'POST' | 'PUT' | 'DELETE', Handler>>> = {
  '/status': { GET: (ctx) => statusBody(ctx) },
  '/api/health': { GET: () => ({ ok: true }) },
};

/** True for the paths this module answers (everything else is the static client). */
export const isApiPath = (pathname: string) =>
  pathname === '/status' || pathname === '/ws' || pathname === '/api' || pathname.startsWith('/api/');

export function handleApi(req: IncomingMessage, res: ServerResponse, pathname: string, ctx: ApiContext) {
  const route = ROUTES[pathname];
  if (!route) return apiError(res, 404, 'not_found');
  const method = req.method === 'HEAD' ? 'GET' : (req.method as keyof typeof route);
  const handler = route[method];
  if (!handler) {
    res.setHeader('Allow', Object.keys(route).join(', '));
    return apiError(res, 405, 'method_not_allowed');
  }
  const body = handler(ctx, req);
  if (req.method === 'HEAD') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return void res.end();
  }
  sendJson(res, 200, body);
}
