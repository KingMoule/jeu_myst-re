// The HTTP server: one origin for the client build, `/status` and `/api/*` (later `/ws`). Started in-process by the
// tests on port 0, and by `server/main.ts` for real.
import { existsSync, promises as fsp } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { apiError, handleApi, isApiPath, type ApiContext } from './api';
import { adminSocketPath, openAuth, type Auth } from './auth';
import type { ServerConfig } from './config';
import { Buckets, RULES } from './limits';
import { countErrors, startOps, type Ops } from './ops';
import { githubClient, openReports, readToken, reportRoutes, type GitHub, type Reports } from './reports';
import { saveRoutes } from './saves';
import { sendText, serveStatic } from './static';
import { openStorage, type Storage, type StorageDeps } from './storage';
import type { RealmHost, RealmOptions } from './realm';
import type { RealmSockets } from './realmws';

export const VERSION: string = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';

/** Longest request target accepted (414 beyond). */
export const MAX_URL = 2048;

export interface StartOptions {
  /** One line per start and stop (and errors); console.log by default. */
  log?: (line: string) => void;
  now?: () => number;
  /** Injected failure points and clocks (tests). `reports.github` replaces GitHub (tests: a fake endpoint). */
  deps?: {
    storage?: StorageDeps;
    reports?: { github?: GitHub | null; autoStart?: boolean; outboxMax?: number };
    /** S2.1, with `config.realm`: the realm host's options (tests: no warm-up, their own loop). */
    realm?: Partial<Omit<RealmOptions, 'storage' | 'log'>>;
    /** S2.2: the realm sockets' encoder options (tests: a smaller area). */
    realmView?: import('../src/game/realm/wire').EncoderOptions;
    /** S2.2: how long a realm socket may wait before its hello (tests: shorter). */
    realmHelloMs?: number;
    /** S3.6b: the realm sockets' limits (tests: a ping and a silence of milliseconds). */
    realmLimits?: Partial<import('./wsock').WsLimits>;
  };
}

export interface ServerApp {
  server: Server;
  storage: Storage;
  /** The report outbox and its GitHub forwarder (also takes the process's uncaught errors, main.ts). */
  reports: Reports;
  port: number;
  url: string;
  /** The admin API's local endpoint (named pipe or Unix socket). */
  adminPath: string;
  /** Backups, disk budget and the `/status` ops blocks (S1.6). */
  ops: Ops;
  /** S2.1: the realm host when `config.realm` is on (booting in the background after the server listens), else null. */
  realm: RealmHost | null;
  /** Resolves when the realm runs (or failed to boot: see its state); at once without a realm. */
  realmReady: Promise<void>;
  /** S2.2: the realm's `/ws` when `config.realm` is on, else null. */
  sockets: RealmSockets | null;
  /** Stops accepting, lets open requests finish (3 s at most), saves the realm, logs the stop line. Safe to call twice. */
  close(reason?: string): Promise<void>;
}

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  // invite links carry a key in the URL fragment: never leak the page address to other sites
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN',
};

export const logLine = (line: string) => console.log(`[hm-server] ${new Date().toISOString()} ${line}`);

/** Listens on a TCP port or an IPC path; a taken port gets a readable message. */
function listen(server: Server, where: { port: number; host: string } | { path: string }) {
  return new Promise<void>((ok, fail) => {
    const onError = (e: NodeJS.ErrnoException) =>
      fail(e.code === 'EADDRINUSE' && 'port' in where ? new Error(`port ${where.port} is already in use: set HM_PORT or "port" in the config`) : e);
    server.once('error', onError);
    const done = () => {
      server.off('error', onError);
      ok();
    };
    if ('path' in where) server.listen(where.path, done);
    else server.listen(where.port, where.host, done);
  });
}

function limitServer(server: Server) {
  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 64;
  server.maxConnections = 256;
}

export async function startServer(config: ServerConfig, opts: StartOptions = {}): Promise<ServerApp> {
  const now = opts.now ?? Date.now;
  const errors = countErrors(opts.log ?? logLine, now);
  const log = errors.log;
  await fsp.mkdir(config.dataDir, { recursive: true });
  // takes the data folder's lock: a second server on the same folder stops here
  const storage = await openStorage(config, { log, now, ...opts.deps?.storage });
  let auth: Auth;
  let reports: Reports;
  try {
    auth = await openAuth(storage, { dataDir: config.dataDir, now, log });
    const rd = opts.deps?.reports;
    const github = rd?.github !== undefined ? rd.github : githubClient({ repo: config.repo, token: () => readToken(config.dataDir) });
    reports = await openReports({ dataDir: config.dataDir, version: VERSION, now, log, github, autoStart: rd?.autoStart, outboxMax: rd?.outboxMax });
  } catch (e) {
    await storage.close();
    throw e;
  }
  let ops: Ops;
  let realm: RealmHost | null = null;
  let sockets: RealmSockets | null = null;
  let realmReady: Promise<void> = Promise.resolve();
  try {
    // a backup takes what the server holds in memory first: the keys, and the realm (S2.1) when it runs
    const flush = async () => {
      await auth.flush();
      if (realm?.state === 'running') await realm.save('backup');
    };
    ops = await startOps({ config, storage, version: VERSION, log, now, errors: errors.stats, flush });
  } catch (e) {
    await reports.close();
    await storage.close();
    throw e;
  }
  let url = '';
  const ctx: ApiContext = {
    version: VERSION,
    now,
    startedAt: now(),
    auth,
    buckets: new Buckets(now),
    trustProxy: config.trustProxy,
    linkBase: () => config.publicUrl || url,
    // S2.1: with a realm, the tick block is the realm's (and its own block); without one, S1's placeholder
    statusExtra: () => ({ ...ops.status(), ...(realm ? { tick: realm.tickStatus(), realm: { ...realm.status(), net: sockets?.stats() } } : {}), reports: reports.stats() }),
    routes: [...saveRoutes(storage), ...reportRoutes(reports)],
  };

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    const reqUrl = req.url ?? '/';
    if (reqUrl.length > MAX_URL) return sendText(res, 414, 'URI too long');
    const q = reqUrl.indexOf('?');
    const pathname = q < 0 ? reqUrl : reqUrl.slice(0, q);
    if (!pathname.startsWith('/')) return sendText(res, 400, 'Bad request');
    const api = isApiPath(pathname);
    const g = ctx.buckets.take('global', RULES.global);
    if (!g.ok) {
      const headers = { 'Retry-After': String(g.retryInS) };
      return api ? apiError(res, 503, 'unavailable', { retryInS: g.retryInS }, headers) : sendText(res, 503, 'Busy', headers);
    }
    if (api) return handleApi(req, res, pathname, ctx, 'public');
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
    await serveStatic(req, res, config.buildDir, pathname, config.realm);
  };
  /** The admin endpoint: admin routes only, JSON only. */
  const handleAdmin = async (req: IncomingMessage, res: ServerResponse) => {
    const reqUrl = req.url ?? '/';
    if (reqUrl.length > MAX_URL) return apiError(res, 414, 'too_long');
    const q = reqUrl.indexOf('?');
    await handleApi(req, res, q < 0 ? reqUrl : reqUrl.slice(0, q), ctx, 'admin');
  };
  const failed = (req: IncomingMessage, res: ServerResponse, e: unknown, json: boolean) => {
    log(`error ${(e as Error)?.message ?? e}`);
    reports.serverError(e);
    if (res.headersSent) return void res.destroy();
    if (json || isApiPath((req.url ?? '').split('?')[0])) apiError(res, 500, 'internal');
    else sendText(res, 500, 'Internal error');
  };

  const server = createServer((req, res) => void handle(req, res).catch((e) => failed(req, res, e, false)));
  const admin = createServer((req, res) => void handleAdmin(req, res).catch((e) => failed(req, res, e, true)));
  limitServer(server);
  limitServer(admin);
  const adminPath = adminSocketPath(config.dataDir);

  try {
    await listen(server, { port: config.port, host: config.host });
    // a socket file left by a crash: ours to replace, the data lock is held
    if (process.platform !== 'win32') await fsp.rm(adminPath, { force: true });
    await listen(admin, { path: adminPath });
    if (process.platform !== 'win32') await fsp.chmod(adminPath, 0o600);
  } catch (e) {
    server.close();
    admin.close();
    await ops.stop();
    await reports.close();
    await storage.close();
    throw e;
  }
  const port = (server.address() as AddressInfo).port;
  const host = config.host.includes(':') ? `[${config.host}]` : config.host;
  url = `http://${host}:${port}`;
  const client = existsSync(join(config.buildDir, 'index.html')) ? 'ok' : 'missing (npm run build)';
  log(`start v${VERSION} ${url} pid=${process.pid} mode=${config.mode} data=${config.dataDir} client=${client}${config.realm ? ' realm=on' : ''}`);

  // S2.1: the realm boots after the server listens (the health check and `/status` answer meanwhile). Loaded only
  // when the flag is on: without it the server never loads the game code.
  if (config.realm) {
    const { RealmHost } = await import('./realm');
    const begun = RealmHost.begin({ storage, log, onError: (e) => reports.serverError(e), folk: config.folk, ...opts.deps?.realm });
    realm = begun.host;
    realmReady = begun.ready.catch(() => {}); // logged by the host; its state says `failed`
    // S2.2: the realm's `/ws` and its tickets (`POST /api/session`); without the flag neither exists
    const { realmSockets } = await import('./realmws');
    sockets = realmSockets({ realm, auth, buckets: ctx.buckets, version: VERSION, now, log, encoder: opts.deps?.realmView, helloMs: opts.deps?.realmHelloMs, limits: opts.deps?.realmLimits });
    ctx.routes!.push(...sockets.routes);
    const live = sockets;
    server.on('upgrade', (req, socket, head) => {
      try {
        live.upgrade(req, socket, head);
      } catch (e) {
        log(`error: upgrade: ${(e as Error)?.message ?? e}`);
        socket.destroy();
      }
    });
  }

  let closing: Promise<void> | null = null;
  const stop = (srv: Server) =>
    new Promise<void>((ok) => {
      const force = setTimeout(() => srv.closeAllConnections(), 3000);
      force.unref();
      srv.close(() => {
        clearTimeout(force);
        ok();
      });
      srv.closeIdleConnections();
    });
  const close = (reason = 'close') =>
    (closing ??= (async () => {
      sockets?.close();
      await Promise.all([stop(server), stop(admin), ops.stop()]);
      try {
        // the realm stops ticking and saves (a boot in progress stops at its next slice) before the storage closes
        await realm?.close();
        await reports.close();
        await auth.flush();
        await storage.close();
        log(`stop (${reason}) after ${Math.floor((now() - ctx.startedAt) / 1000)} s`);
      } catch (e) {
        log(`stop (${reason}): ${(e as Error).message}`);
      }
      if (process.platform !== 'win32') await fsp.rm(adminPath, { force: true }).catch(() => {});
    })());

  return { server, storage, reports, port, url, adminPath, ops, realm, realmReady, sockets, close };
}
