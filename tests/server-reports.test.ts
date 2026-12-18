// S1.4: reports through the home server: POST /api/report into the outbox, and the forwarder filing GitHub issues
// against a FAKE GitHub endpoint (a local HTTP server: tests never reach GitHub). Generic titles, encoded bodies,
// labels, retries with backoff, failed reports, 5 issues a day, duplicates, server errors, long blocks in comments.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { startServer, type ServerApp } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig, type ServerConfig } from '../server/config';
import { cleanStack, githubClient, ISSUES_PER_DAY, openReports, readToken, tokenFile, type Reports } from '../server/reports';
import { decodeBlock, isServerReport } from '../scripts/reportdecode';

const TOKEN = 'github_pat_' + 'T'.repeat(60);
const tmp = mkdtempSync(join(tmpdir(), 'hm-reports-'));
let clock = Date.UTC(2026, 11, 18, 3, 0, 0);
const logs: string[] = [];

/** The fake GitHub: records every request, answers from a script (default: 201 with the next issue number). */
interface Hit {
  method: string;
  url: string;
  auth: string;
  body: { title?: string; body: string; labels?: string[] };
}
const hits: Hit[] = [];
const script: { status: number; headers?: Record<string, string> }[] = [];
let issueNo = 100;
let gh: Server;
let ghUrl = '';

const block = (value: unknown) => 'HMR1:' + gzipSync(Buffer.from(JSON.stringify(value))).toString('base64');
const fakeGitHub = (dataDir: string) => githubClient({ repo: 'owner/repo', token: () => readToken(dataDir), apiBase: ghUrl });

beforeAll(async () => {
  gh = createServer((req, res) => {
    let text = '';
    req.on('data', (c) => (text += c));
    req.on('end', () => {
      hits.push({ method: req.method ?? '', url: req.url ?? '', auth: String(req.headers.authorization ?? ''), body: JSON.parse(text) });
      const s = script.shift() ?? { status: 201 };
      res.writeHead(s.status, { 'Content-Type': 'application/json', ...s.headers });
      res.end(JSON.stringify(s.status === 201 ? { number: ++issueNo } : { message: 'nope' }));
    });
  });
  await new Promise<void>((ok) => gh.listen(0, '127.0.0.1', ok));
  ghUrl = `http://127.0.0.1:${(gh.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((ok) => gh.close(ok));
  rmSync(tmp, { recursive: true, force: true });
});

/** A reports module on its own data folder, pumped by hand. */
async function fresh(name: string, o: { token?: boolean; outboxMax?: number } = {}) {
  const dataDir = join(tmp, name);
  mkdirSync(join(dataDir, 'secrets'), { recursive: true });
  if (o.token !== false) writeFileSync(tokenFile(dataDir), TOKEN + '\n');
  const reports = await openReports({ dataDir, version: '9.9.9', now: () => clock, log: (l) => logs.push(l), github: fakeGitHub(dataDir), autoStart: false, outboxMax: o.outboxMax });
  return { dataDir, reports, outbox: () => readdirSync(join(dataDir, 'reports', 'outbox')) };
}
const pumpAll = async (r: Reports) => {
  const out: string[] = [];
  for (let i = 0; i < 50; i++) {
    const x = await r.pump();
    out.push(x);
    if (x === 'idle' || x === 'capped' || x === 'retry' || x === 'no-token') break;
  }
  return out;
};

describe('reports through the home server (S1.4)', () => {
  let app: ServerApp;
  let config: ServerConfig;
  let key = '';

  beforeAll(async () => {
    const dataDir = join(tmp, 'app-data');
    mkdirSync(join(tmp, 'app'), { recursive: true });
    config = { ...defaultConfig(join(tmp, 'home'), join(tmp, 'app')), port: 0, dataDir, buildDir: join(tmp, 'app', 'dist') };
    app = await startServer(config, { log: (l) => logs.push(l), now: () => clock, deps: { reports: { github: fakeGitHub(dataDir), autoStart: false } } });
    mkdirSync(join(dataDir, 'secrets'), { recursive: true });
    writeFileSync(tokenFile(dataDir), TOKEN);
    const adminKey = readFileSync(adminKeyFile(dataDir), 'utf8').trim();
    const text = JSON.stringify({ label: 'Reporter' });
    const r = await post('/api/admin/invites', text, { 'X-HM-Admin': adminKey }, true);
    key = String(r.body.link).split('#k=')[1];
  });
  afterAll(() => app?.close());

  function post(path: string, text: string, headers: Record<string, string>, admin = false): Promise<{ status: number; body: Record<string, unknown> }> {
    return new Promise((ok, fail) => {
      const where = admin ? { socketPath: app.adminPath } : { host: '127.0.0.1', port: app.port };
      const req = request({ ...where, path, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text), ...headers } }, (res) => {
        let t = '';
        res.on('data', (c) => (t += c));
        res.on('end', () => ok({ status: res.statusCode ?? 0, body: JSON.parse(t) }));
      });
      req.on('error', fail);
      req.end(text);
    });
  }
  const report = (body: unknown, k = key) => post('/api/report', JSON.stringify(body), { 'X-HM-Key': k });

  it('takes a player report (202), keeps it in the outbox, and files it as a generic, encoded issue', async () => {
    const game = { app: 'hollowmarch', v: '9.9.9', kind: 'bug', note: 'the secret cave boss hits too hard' };
    const r = await report({ kind: 'player-report', data: block(game) });
    expect(r.status).toBe(202);
    expect(r.body.id).toMatch(/^r_[0-9a-f]{12}$/);
    const outDir = join(config.dataDir, 'reports', 'outbox');
    expect(readdirSync(outDir).length).toBe(1);
    expect(readFileSync(join(outDir, readdirSync(outDir)[0]), 'utf8')).not.toContain('secret cave'); // only the encoded block
    const before = hits.length;
    expect(await app.reports.pump()).toBe('sent');
    const hit = hits[before];
    expect(hit.method).toBe('POST');
    expect(hit.url).toBe('/repos/owner/repo/issues');
    expect(hit.auth).toBe(`Bearer ${TOKEN}`);
    expect(hit.body.title).toBe('Player report');
    expect(hit.body.labels).toEqual(['player-report']);
    expect(hit.body.body).toMatch(/^Filed by the home server\.\n\n---\nVersion \d+\.\d+\.\d+ · player-report · /);
    expect(hit.body.body).not.toContain('secret cave');
    expect(decodeBlock(hit.body.body)).toEqual(game);
    expect(readdirSync(outDir).length).toBe(0);
    expect(app.reports.stats()).toMatchObject({ queued: 0, sentToday: 1 });
    // the token never reaches a log line
    expect(logs.join('\n')).not.toContain(TOKEN);
  });

  it('refuses bad reports: unknown kind, data not encoded, extra keys, a bad key; limits each player to 6 an hour', async () => {
    expect((await report({ kind: 'nope', data: block({}) })).status).toBe(400);
    expect((await report({ kind: 'player-report', data: 'plain words' })).status).toBe(400);
    expect((await report({ kind: 'player-report', data: block({}), note: 'clear text' })).status).toBe(400);
    expect((await report({ kind: 'player-report', data: block({}) }, 'hm1_' + 'x'.repeat(43))).status).toBe(401);
    clock += 3_600_000;
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await report({ kind: 'play-data', data: block({ i }) })).status);
    expect(statuses).toEqual([202, 202, 202, 202, 202, 202, 429]);
    // the same data twice is one report
    clock += 3_600_000;
    const a = await report({ kind: 'play-data', data: block({ i: 0 }) });
    expect(a.status).toBe(202);
  });
});

describe('the GitHub forwarder (S1.4)', () => {
  it('retries network errors, 5xx, 429 and a refused token with backoff; other 4xx go to reports/failed', async () => {
    const { reports, dataDir, outbox } = await fresh('retry');
    await reports.enqueue('player-report', block({ n: 1 }));
    script.push({ status: 502 });
    expect(await reports.pump()).toBe('retry');
    expect(await reports.pump()).toBe('idle'); // not before the backoff (1 min)
    clock += 60_000;
    script.push({ status: 429, headers: { 'Retry-After': '600' } });
    expect(await reports.pump()).toBe('retry');
    clock += 120_000; // the backoff would be 2 min, Retry-After says 10
    expect(await reports.pump()).toBe('idle');
    clock += 480_000;
    script.push({ status: 401 });
    expect(await reports.pump()).toBe('retry');
    clock += 3_600_000;
    expect(await reports.pump()).toBe('sent');
    expect(outbox()).toEqual([]);
    await reports.enqueue('player-report', block({ n: 2 }));
    script.push({ status: 422 });
    expect(await reports.pump()).toBe('failed');
    expect(readdirSync(join(dataDir, 'reports', 'failed')).length).toBe(1);
    expect(reports.stats().failed).toBe(1);
    // the GitHub endpoint down: no answer at all
    const down = await openReports({ dataDir: join(tmp, 'down'), version: '1', now: () => clock, github: githubClient({ repo: 'o/r', token: async () => TOKEN, apiBase: 'http://127.0.0.1:9' }), autoStart: false });
    await down.enqueue('play-data', block({}));
    expect(await down.pump()).toBe('retry');
  });

  it('files at most 5 issues a day, drops duplicates, and sends nothing without a token', async () => {
    const none = await fresh('no-token', { token: false });
    await none.reports.enqueue('player-report', block({ x: 1 }));
    const before = hits.length;
    expect(await none.reports.pump()).toBe('no-token');
    expect(hits.length).toBe(before);
    expect(none.outbox().length).toBe(1); // kept for when the token comes

    clock = Date.UTC(2026, 11, 20, 1, 0, 0);
    const { reports, outbox } = await fresh('caps');
    const ids = [];
    for (let i = 0; i < 7; i++) ids.push(await reports.enqueue('player-report', block({ i })));
    expect(await reports.enqueue('player-report', block({ i: 3 }))).toBe(ids[3]); // a duplicate
    expect(outbox().length).toBe(7);
    const n = hits.length;
    expect(await pumpAll(reports)).toEqual([...Array(ISSUES_PER_DAY).fill('sent'), 'capped']);
    expect(hits.length - n).toBe(ISSUES_PER_DAY);
    expect(outbox().length).toBe(2);
    // the same data again the same day is not filed twice
    await reports.enqueue('player-report', block({ i: 0 }));
    expect(outbox().length).toBe(2);
    clock += 86_400_000;
    expect(await pumpAll(reports)).toEqual(['sent', 'sent', 'idle']);
    // the day's count survives a restart (a crash loop must not file more)
    const again = await openReports({ dataDir: join(tmp, 'caps'), version: '1', now: () => clock, github: fakeGitHub(join(tmp, 'caps')), autoStart: false });
    expect(again.stats().sentToday).toBe(2);
  });

  it('files server errors without machine paths, deduplicated by stack per day, under the same caps', async () => {
    clock = Date.UTC(2026, 11, 22, 1, 0, 0);
    const { reports, outbox } = await fresh('errors');
    const err = new Error("ENOENT: open 'C:\\Users\\someone\\hollowmarch-server\\data\\x.json'");
    err.stack = `${err.message}\n    at read (C:\\Users\\someone\\app\\dist-server\\main.js:10:5)\n    at file:///home/someone/app/dist-server/main.js:3:1\n    at process.processTicksAndRejections (node:internal/process/task_queues:95:5)`;
    reports.serverError(err);
    reports.serverError(err);
    reports.serverErrorSync(err);
    await new Promise((r) => setTimeout(r, 50));
    expect(outbox().length).toBe(1);
    const n = hits.length;
    expect(await reports.pump()).toBe('sent');
    const hit = hits[n];
    expect(hit.body.title).toBe('Server report');
    expect(hit.body.labels).toEqual(['server-report']);
    const r = decodeBlock(hit.body.body);
    expect(isServerReport(r)).toBe(true);
    expect(r).toMatchObject({ v: '9.9.9', count: 3 });
    const stack = (r as { stack: string }).stack;
    expect(stack).not.toMatch(/someone|Users|home\//);
    expect(stack).toContain('main.js:10:5');
    expect(stack).toContain('node:internal/process/task_queues:95:5');
    // filed today: the same error again is dropped; another one is queued
    reports.serverError(err);
    expect(outbox().length).toBe(0);
    reports.serverError(new Error('another'));
    await new Promise((r) => setTimeout(r, 50));
    expect(outbox().length).toBe(1);
    expect(cleanStack('plain')).toContain('plain');
  });

  it('continues a block too long for one issue body in comments, which the decoder reads back', async () => {
    const { reports } = await fresh('long');
    const big = { app: 'hollowmarch', noise: randomBytes(110_000).toString('hex') };
    await reports.enqueue('play-data', block(big));
    const n = hits.length;
    script.push({ status: 201 }, { status: 201 }, { status: 503 });
    expect(await reports.pump()).toBe('retry'); // the issue and one comment went, the next comment failed
    clock += 60_000;
    expect(await reports.pump()).toBe('sent'); // resumes with the missing comments, the issue is not filed again
    const mine = hits.slice(n);
    expect(mine.filter((h) => h.url.endsWith('/issues')).length).toBe(1);
    const comments = mine.filter((h) => h.url.includes('/comments')).map((h) => h.body.body);
    expect(comments.length).toBeGreaterThanOrEqual(2);
    for (const h of mine) expect(h.body.body.length).toBeLessThanOrEqual(65_536);
    const delivered = [mine[0].body.body, ...comments.filter((_, i) => i !== 1)]; // the failed (503) comment did not land
    expect(decodeBlock(delivered.join('\n'))).toEqual(big);
  });

  it('bounds the outbox: the oldest reports are dropped beyond the cap', async () => {
    const { reports, outbox } = await fresh('bounded', { token: false, outboxMax: 3 });
    for (let i = 0; i < 5; i++) {
      clock += 1;
      await reports.enqueue('play-data', block({ i }));
    }
    expect(outbox().length).toBe(3);
  });
});
