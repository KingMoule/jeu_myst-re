// The HTTP server: one origin for the client build, `/status` and `/api/*` (later `/ws`). Started in-process by the
// tests on port 0, and by `server/main.ts` for real.
import { existsSync, promises as fsp } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { apiError, handleApi, isApiPath, type ApiContext } from './api';
import type { ServerConfig } from './config';
import { sendText, serveStatic } from './static';
import { openStorage, type Storage, type StorageDeps } from './storage';

export const VERSION: string = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';

/** Longest request target accepted (414 beyond). */
export const MAX_URL = 2048;

export interface StartOptions {
  /** One line per start and stop (and errors); console.log by default. */
  log?: (line: string) => void;
  now?: () => number;
  /** Injected failure points and clocks (tests). */
  deps?: { storage?: StorageDeps };
}

export interface ServerApp {
  server: Server;
  storage: Storage;
  port: number;
  url: string;
  /** Stops accepting, lets open requests finish (3 s at most), logs the stop line. Safe to call twice. */
  close(reason?: string): Promise<void>;
}

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  // invite links carry a key in the URL fragment: never leak the page address to other sites
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN',
};

export const logLine = (line: string) => console.log(`[hm-server] ${new Date().toISOString()} ${line}`);

export async function startServer(config: ServerConfig, opts: StartOptions = {}): Promise<ServerApp> {
  const log = opts.log ?? logLine;
  const now = opts.now ?? Date.now;
  await fsp.mkdir(config.dataDir, { recursive: true });
  // takes the data folder's lock: a second server on the same folder stops here
  const storage = await openStorage(config, { log, now, ...opts.deps?.storage });
  const ctx: ApiContext = { version: VERSION, now, startedAt: now() };

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    const url = req.url ?? '/';
    if (url.length > MAX_URL) return sendText(res, 414, 'URI too long');
    const q = url.indexOf('?');
    const pathname = q < 0 ? url : url.slice(0, q);
    if (!pathname.startsWith('/')) return sendText(res, 400, 'Bad request');
    if (isApiPath(pathname)) return handleApi(req, res, pathname, ctx);
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
    await serveStatic(req, res, config.buildDir, pathname);
  };

  const server = createServer((req, res) => {
    handle(req, res).catch((e) => {
      log(`error ${(e as Error)?.message ?? e}`);
      if (res.headersSent) return void res.destroy();
      const url = req.url ?? '';
      if (isApiPath(url.split('?')[0])) apiError(res, 500, 'internal');
      else sendText(res, 500, 'Internal error');
    });
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 64;
  server.maxConnections = 256;

  try {
    await new Promise<void>((ok, fail) => {
      const onError = (e: NodeJS.ErrnoException) =>
        fail(e.code === 'EADDRINUSE' ? new Error(`port ${config.port} is already in use: set HM_PORT or "port" in the config`) : e);
      server.once('error', onError);
      server.listen(config.port, config.host, () => {
        server.off('error', onError);
        ok();
      });
    });
  } catch (e) {
    await storage.close();
    throw e;
  }
  const port = (server.address() as AddressInfo).port;
  const host = config.host.includes(':') ? `[${config.host}]` : config.host;
  const url = `http://${host}:${port}`;
  const client = existsSync(join(config.buildDir, 'index.html')) ? 'ok' : 'missing (npm run build)';
  log(`start v${VERSION} ${url} pid=${process.pid} data=${config.dataDir} client=${client}`);

  let closing: Promise<void> | null = null;
  const close = (reason = 'close') =>
    (closing ??= new Promise<void>((ok) => {
      const force = setTimeout(() => server.closeAllConnections(), 3000);
      force.unref();
      server.close(() => {
        clearTimeout(force);
        storage.close().then(
          () => log(`stop (${reason}) after ${Math.floor((now() - ctx.startedAt) / 1000)} s`),
          (e) => log(`stop (${reason}): ${(e as Error).message}`),
        ).finally(ok);
      });
      server.closeIdleConnections();
    }));

  return { server, storage, port, url, close };
}
