// Reports (S1.4, docs/design/server-s1.md "Reports and play data"): players' reports and the server's own errors go to
// an outbox in the data folder (`reports/outbox/*.json`), and a forwarder files each one as a GitHub issue with a
// fine-grained token (`secrets/github.token`). Players need no GitHub account. Issues are spoiler-free: a generic
// title, the version and kind, and the data only as an encoded `HMR1:` block (`scripts/report.ts` decodes it).
// One report at a time, retries with backoff, at most 5 issues a day, duplicates dropped.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, promises as fsp, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { badRequest, objectWith, readJson, Reply, route, spend, type Route } from './api';
import { REPORT_BODY_LIMIT, RULES } from './limits';

export const PLAYER_KINDS = ['player-report', 'play-data', 'client-error'] as const;
export type ReportKind = (typeof PLAYER_KINDS)[number] | 'server-report';
export const TITLES: Record<ReportKind, string> = {
  'player-report': 'Player report',
  'play-data': 'Play data',
  'client-error': 'Client error',
  'server-report': 'Server report',
};
/** An encoded block as the game builds it (`encodeReport`: gzip + base64, or plain base64 without CompressionStream). */
export const DATA_RE = /^HMR[01]:[A-Za-z0-9+/=]+$/;
export const ISSUES_PER_DAY = 5;
export const OUTBOX_MAX = 200;
/** GitHub refuses bodies over 65,536 characters: a longer block continues in comments (the decoder joins them). */
export const BODY_MAX = 60_000;
const BACKOFF_MIN_MS = 60_000;
const BACKOFF_MAX_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** A fine-grained token (`github_pat_...`) or a classic one; never logged. */
const TOKEN_RE = /^[A-Za-z0-9_]{20,255}$/;

export const tokenFile = (dataDir: string) => join(dataDir, 'secrets', 'github.token');

/** The token, or null when the file is missing or does not hold one (the outbox then just fills). */
export async function readToken(dataDir: string): Promise<string | null> {
  try {
    const t = (await fsp.readFile(tokenFile(dataDir), 'utf8')).trim();
    return TOKEN_RE.test(t) ? t : null;
  } catch {
    return null;
  }
}

/** `status` 0: no answer (network error or timeout). */
export interface GhResult {
  status: number;
  number?: number;
  retryAfterS?: number;
}

export interface GitHub {
  createIssue(title: string, body: string, labels: string[]): Promise<GhResult>;
  comment(issue: number, body: string): Promise<GhResult>;
  /** Whether a token is there (nothing is sent without one). */
  ready(): Promise<boolean>;
}

/** GitHub's REST API. `apiBase` and `fetch` are replaced in tests (a fake endpoint: tests never reach GitHub). */
export function githubClient(o: { repo: string; token: () => Promise<string | null>; apiBase?: string; fetch?: typeof fetch; timeoutMs?: number }): GitHub {
  const base = (o.apiBase ?? 'https://api.github.com').replace(/\/+$/, '');
  const post = async (path: string, body: unknown): Promise<GhResult> => {
    const token = await o.token();
    if (!token) return { status: 0 };
    try {
      const r = await (o.fetch ?? fetch)(base + path, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'hollowmarch-server',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(o.timeoutMs ?? 20_000),
      });
      const j = (await r.json().catch(() => ({}))) as { number?: unknown };
      const ra = Number(r.headers.get('retry-after'));
      return { status: r.status, number: Number.isInteger(j.number) ? (j.number as number) : undefined, retryAfterS: ra > 0 ? ra : undefined };
    } catch {
      return { status: 0 };
    }
  };
  return {
    createIssue: (title, body, labels) => post(`/repos/${o.repo}/issues`, { title, body, labels }),
    comment: (issue, body) => post(`/repos/${o.repo}/issues/${issue}/comments`, { body }),
    ready: async () => !!(await o.token()),
  };
}

interface ServerError {
  stack: string;
  count: number;
  firstAt: number;
  lastAt: number;
}

interface Item {
  format: 1;
  id: string;
  kind: ReportKind;
  /** Duplicates share it: the kind and a hash of the data (server errors: of the stack). */
  key: string;
  createdAt: number;
  version: string;
  /** The encoded block (player reports); server errors are encoded when sent, with their final count. */
  data?: string;
  error?: ServerError;
  attempts: number;
  nextAt: number;
  /** Set once the issue exists; long blocks then go on in comments. */
  issue?: number;
  partsSent?: number;
}

interface DayState {
  format: 1;
  /** UTC day number. */
  day: number;
  sent: number;
  /** Keys filed that day (duplicates are dropped). */
  keys: string[];
}

export type PumpResult = 'idle' | 'sent' | 'retry' | 'failed' | 'duplicate' | 'capped' | 'no-token' | 'busy';

export interface Reports {
  /** Queues a player's report; a duplicate (same kind and data, queued or filed today) returns the first one's id. */
  enqueue(kind: ReportKind, data: string): Promise<string>;
  /** Queues a server error (deduplicated by stack per day; repeats raise its count). Never throws. */
  serverError(err: unknown): void;
  /** The same without waking the forwarder: for `uncaughtException`, just before the process exits. */
  serverErrorSync(err: unknown): void;
  /** One forwarding attempt (the loop calls it; tests call it directly). */
  pump(): Promise<PumpResult>;
  /** For /status: numbers only. */
  stats(): { queued: number; sentToday: number; failed: number };
  close(): Promise<void>;
}

export interface ReportsOptions {
  dataDir: string;
  version: string;
  now?: () => number;
  log?: (line: string) => void;
  /** Null: no forwarding at all (the outbox fills). */
  github: GitHub | null;
  /** Runs the forwarding loop on timers (default true; tests pump by hand). */
  autoStart?: boolean;
  outboxMax?: number;
}

const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const utcDay = (t: number) => Math.floor(t / DAY_MS);
const stamp = (t: number) => new Date(t).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

/** A stack without machine paths (they name the account's home folder): file names and positions only. */
export function cleanStack(err: unknown): string {
  const e = err instanceof Error ? err : new Error(String(err));
  // a path starts after a space, a bracket or a quote: `node:internal/...` and URLs inside words are left alone
  const text = (e.stack || `${e.name}: ${e.message}`).replace(/(?<=^|[\s('"])(?:file:\/\/\/?)?(?:[A-Za-z]:)?(?:[\\/][^\\/\s:()'"]+)+[\\/]/gm, '');
  return text.slice(0, 4000);
}

/** `HMR1:` + base64 of the gzipped JSON, like the game's `encodeReport`. */
export const encodeBlock = (value: unknown) => 'HMR1:' + gzipSync(Buffer.from(JSON.stringify(value), 'utf8')).toString('base64');

export async function openReports(o: ReportsOptions): Promise<Reports> {
  const now = o.now ?? Date.now;
  const log = o.log ?? (() => {});
  const max = o.outboxMax ?? OUTBOX_MAX;
  const root = join(o.dataDir, 'reports');
  const outDir = join(root, 'outbox');
  const failDir = join(root, 'failed');
  const tmpDir = join(o.dataDir, 'tmp');
  const stateFile = join(root, 'state.json');
  for (const d of [outDir, failDir, tmpDir]) mkdirSync(d, { recursive: true });

  const outbox: { file: string; item: Item }[] = [];
  for (const f of readdirSync(outDir).filter((n) => n.endsWith('.json')).sort()) {
    try {
      const item = JSON.parse(readFileSync(join(outDir, f), 'utf8')) as Item;
      if (item && typeof item.key === 'string' && (item.data || item.error)) outbox.push({ file: f, item });
    } catch {
      log(`report ${f} unreadable: moved to failed`);
      await fsp.rename(join(outDir, f), join(failDir, f)).catch(() => {});
    }
  }
  let failed = readdirSync(failDir).length;
  let day: DayState = { format: 1, day: utcDay(now()), sent: 0, keys: [] };
  try {
    const s = JSON.parse(readFileSync(stateFile, 'utf8')) as DayState;
    if (s && Number.isInteger(s.day) && Number.isInteger(s.sent) && Array.isArray(s.keys)) day = s;
  } catch {
    // first start: an empty day
  }
  const today = () => {
    const d = utcDay(now());
    if (day.day !== d) {
      day = { format: 1, day: d, sent: 0, keys: [] };
    }
    return day;
  };
  const tmpName = (name: string) => join(tmpDir, `${name}.${process.pid}.${randomBytes(4).toString('hex')}`);
  const writeAtomic = async (file: string, value: unknown) => {
    const tmp = tmpName('report');
    await fsp.writeFile(tmp, JSON.stringify(value));
    await fsp.rename(tmp, file);
  };
  const writeAtomicSync = (file: string, value: unknown) => {
    const tmp = tmpName('report');
    writeFileSync(tmp, JSON.stringify(value));
    renameSync(tmp, file);
  };
  const newItem = (kind: ReportKind, key: string, extra: Partial<Item>): { file: string; item: Item } => {
    const t = now();
    const id = 'r_' + randomBytes(6).toString('hex');
    const item: Item = { format: 1, id, kind, key, createdAt: t, version: o.version, attempts: 0, nextAt: t, ...extra };
    return { file: `${String(t).padStart(15, '0')}-${id}.json`, item };
  };
  /** Room for one more: the oldest reports go first beyond the cap. */
  const makeRoom = async () => {
    while (outbox.length >= max) {
      const old = outbox.shift()!;
      log(`report outbox full (${max}): oldest dropped`);
      await fsp.rm(join(outDir, old.file), { force: true });
    }
  };

  let timer: NodeJS.Timeout | null = null;
  let running = !!(o.autoStart ?? true);
  let sending = false;
  const wake = (ms: number) => {
    if (!running) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void loop(), Math.max(0, Math.min(ms, BACKOFF_MAX_MS)));
    timer.unref();
  };
  const loop = async () => {
    timer = null;
    let r: PumpResult;
    try {
      do r = await pump();
      while (r === 'failed' || r === 'duplicate');
    } catch (e) {
      log(`report forwarder: ${(e as Error).message}`);
      r = 'retry';
    }
    if (!running) return;
    if (r === 'sent') return wake(2000);
    if (r === 'capped') return wake((today().day + 1) * DAY_MS - now() + 1000);
    if (r === 'no-token') return wake(600_000);
    const next = outbox.reduce((m, x) => Math.min(m, x.item.nextAt), Infinity);
    if (next < Infinity) wake(next - now());
  };

  const queueError = (err: unknown, sync: boolean) => {
    try {
      const stack = cleanStack(err);
      const key = 'server-report:' + sha(stack).slice(0, 16);
      const t = now();
      const d = today();
      const queued = outbox.find((x) => x.item.key === key && x.item.issue === undefined);
      if (queued) {
        const e = queued.item.error!;
        e.count++;
        e.lastAt = t;
        // written at once (a small file, a rare event): no write can land after the report was sent and removed
        writeAtomicSync(join(outDir, queued.file), queued.item);
        return;
      }
      if (d.keys.includes(key)) return; // filed today already
      const x = newItem('server-report', key, { error: { stack, count: 1, firstAt: t, lastAt: t } });
      while (outbox.length >= max) rmSync(join(outDir, outbox.shift()!.file), { force: true });
      outbox.push(x);
      writeAtomicSync(join(outDir, x.file), x.item);
      if (!sync) wake(0);
    } catch {
      // reporting an error must never raise another
    }
  };

  /** The issue's body (or its first part) and the comments that continue the block. */
  const render = (x: Item): { body: string; rest: string[] } => {
    const data = x.data ?? encodeBlock({ app: 'hollowmarch-server', kind: 'server-report', v: x.version, ...x.error });
    const head = `Filed by the home server.\n\n---\nVersion ${x.version} · ${x.kind} · ${stamp(x.createdAt)}\n\n`;
    const summary = x.kind === 'server-report' ? 'Server data' : 'Game data';
    if (head.length + data.length + 80 <= BODY_MAX) {
      return { body: `${head}<details><summary>${summary} (for the developer)</summary>\n\n${data}\n\n</details>`, rest: [] };
    }
    // the block continues in comments: base64 only, so the decoder reads body and comments joined as one block
    const first = BODY_MAX - head.length - 60;
    const intro = `${head}${summary} continues in the comments.\n\n`;
    const rest: string[] = [];
    for (let i = first; i < data.length; i += BODY_MAX) rest.push(data.slice(i, i + BODY_MAX));
    return { body: intro + data.slice(0, first), rest };
  };

  /** Out of the outbox list (it may have been dropped already, by the cap, while it was being sent). */
  const drop = (x: { file: string; item: Item }) => {
    const i = outbox.indexOf(x);
    if (i >= 0) outbox.splice(i, 1);
  };
  const retryLater = async (x: { file: string; item: Item }, r: GhResult) => {
    const it = x.item;
    it.attempts++;
    const backoff = Math.min(BACKOFF_MAX_MS, BACKOFF_MIN_MS * 2 ** (it.attempts - 1));
    it.nextAt = now() + Math.max(backoff, (r.retryAfterS ?? 0) * 1000);
    log(`report forward failed (status ${r.status}), retry in ${Math.round((it.nextAt - now()) / 1000)} s`);
    await writeAtomic(join(outDir, x.file), it);
  };
  const giveUp = async (x: { file: string; item: Item }, r: GhResult) => {
    drop(x);
    await fsp.rename(join(outDir, x.file), join(failDir, x.file)).catch(() => {});
    failed++;
    log(`report refused by GitHub (status ${r.status}): moved to reports/failed`);
  };
  /** No answer, rate limits, server errors and a refused token (401/403: kept until the token is fixed) are retried;
   * any other 4xx moves the report to `reports/failed/`. */
  const refused = async (x: { file: string; item: Item }, r: GhResult): Promise<PumpResult> => {
    if (r.status === 0 || r.status === 401 || r.status === 403 || r.status === 429 || r.status >= 500) {
      await retryLater(x, r);
      return 'retry';
    }
    await giveUp(x, r);
    return 'failed';
  };
  const done = async (x: { file: string; item: Item }) => {
    drop(x);
    await fsp.rm(join(outDir, x.file), { force: true });
  };

  async function pump(): Promise<PumpResult> {
    if (sending) return 'busy';
    const d = today();
    const t = now();
    // an issue already filed with comments still to post goes first and does not count again
    const x = outbox.find((e) => e.item.issue !== undefined && e.item.nextAt <= t) ?? outbox.find((e) => e.item.nextAt <= t);
    if (!x) return 'idle';
    if (x.item.issue === undefined && d.keys.includes(x.item.key)) {
      await done(x);
      return 'duplicate';
    }
    if (x.item.issue === undefined && d.sent >= ISSUES_PER_DAY) return 'capped';
    if (!o.github || !(await o.github.ready())) return 'no-token';
    sending = true;
    try {
      const it = x.item;
      const { body, rest } = render(it);
      if (it.issue === undefined) {
        const labels = [it.kind === 'server-report' ? 'server-report' : 'player-report'];
        const r = await o.github.createIssue(TITLES[it.kind], body, labels);
        if (r.status !== 201 || r.number === undefined) return await refused(x, r);
        it.issue = r.number;
        it.partsSent = 0;
        d.sent++;
        d.keys.push(it.key);
        await writeAtomic(stateFile, d);
        log(`report filed (${it.kind}), ${d.sent} today`);
      }
      while ((it.partsSent ?? 0) < rest.length) {
        const r = await o.github.comment(it.issue!, rest[it.partsSent ?? 0]);
        if (r.status !== 201) return await refused(x, r);
        it.partsSent = (it.partsSent ?? 0) + 1;
        await writeAtomic(join(outDir, x.file), it);
      }
      await done(x);
      return 'sent';
    } finally {
      sending = false;
    }
  }

  if (running) wake(5000);

  return {
    async enqueue(kind, data) {
      const key = `${kind}:${sha(data).slice(0, 16)}`;
      const queued = outbox.find((x) => x.item.key === key);
      if (queued) return queued.item.id;
      if (today().keys.includes(key)) return 'r_filed';
      await makeRoom();
      const x = newItem(kind, key, { data });
      await writeAtomic(join(outDir, x.file), x.item);
      outbox.push(x);
      wake(0);
      return x.item.id;
    },
    serverError: (err) => queueError(err, false),
    serverErrorSync: (err) => queueError(err, true),
    pump,
    stats: () => ({ queued: outbox.length, sentToday: today().sent, failed }),
    async close() {
      running = false;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

/** `POST /api/report`: the encoded block as the game builds it; the player's words ride inside it, never in clear. */
export function reportRoutes(reports: Reports): Route[] {
  return [
    route('POST', '/api/report', 'player', async ({ req, ctx, player }) => {
      spend(ctx, `report:${player!.id}`, RULES.report);
      const body = objectWith(await readJson(req, REPORT_BODY_LIMIT), ['kind', 'data']);
      if (!(PLAYER_KINDS as readonly unknown[]).includes(body.kind)) throw badRequest('kind');
      if (typeof body.data !== 'string' || !DATA_RE.test(body.data)) throw badRequest('data');
      spend(ctx, 'reports:all', RULES.reportsAll);
      const id = await reports.enqueue(body.kind as ReportKind, body.data);
      return new Reply(202, { ok: true, id });
    }),
  ];
}
