// The realm's door: with the realm on, the served page carries `hm-realm` after `hm-server`, so an invite link joins
// the realm by itself; `wantsRealm` decides from the address and the tag. Temp folders, port 0.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer, type ServerApp } from '../server/app';
import { defaultConfig } from '../server/config';
import { injectServerMeta, REALM_META, SERVER_META } from '../server/static';
import { wantsRealm } from '../src/net/server';

const tmp = mkdtempSync(join(tmpdir(), 'hm-door-'));
// one build for both servers: only the realm flag tells their pages apart
const dist = join(tmp, 'app', 'dist');
const PAGE = '<!doctype html><html><head><title>fixture</title></head><body><p>fixture-index</p></body></html>';
const SOLO_PAGE = PAGE.replace('</head>', SERVER_META + '</head>');
const REALM_PAGE = PAGE.replace('</head>', SERVER_META + REALM_META + '</head>');
let realm: ServerApp;
let plain: ServerApp;

interface Reply {
  status: number;
  length: number;
  text: string;
}

function call(app: ServerApp, path: string, method = 'GET'): Promise<Reply> {
  return new Promise((ok, fail) => {
    const req = request({ host: '127.0.0.1', port: app.port, path, method }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (text += c));
      res.on('end', () => {
        req.destroy();
        ok({ status: res.statusCode ?? 0, length: Number(res.headers['content-length']), text });
      });
    });
    req.on('error', fail);
    req.end();
  });
}

const serve = (name: string, on: boolean) => {
  const home = join(tmp, name);
  const config = { ...defaultConfig(home, join(tmp, 'app')), port: 0, folk: 0, dataDir: join(home, 'data'), buildDir: dist, realm: on };
  return startServer(config, { log: () => {}, deps: { realm: { warm: 'none', loop: false } } });
};

beforeAll(async () => {
  mkdirSync(dist, { recursive: true });
  writeFileSync(join(dist, 'index.html'), PAGE);
  realm = await serve('on', true);
  await realm.realmReady;
  plain = await serve('off', false);
});
afterAll(async () => {
  await realm?.close();
  await plain?.close();
  rmSync(tmp, { recursive: true, force: true });
});

describe('the realm tag in the served page', () => {
  it('spells the tag the client looks for', () => {
    expect(REALM_META).toBe('<meta name="hm-realm" content="1">');
  });

  it('realm on: both tags, in order; realm off: the server tag alone', async () => {
    const on = await call(realm, '/');
    expect(on.status).toBe(200);
    expect(on.text).toBe(REALM_PAGE);
    expect(on.length).toBe(Buffer.byteLength(on.text));
    const off = await call(plain, '/');
    expect(off.status).toBe(200);
    expect(off.text).toBe(SOLO_PAGE);
    expect(off.text).not.toContain('hm-realm');
  });

  it('two servers in one process never share a page', async () => {
    for (let i = 0; i < 2; i++) {
      expect((await call(realm, '/')).text).toBe(REALM_PAGE);
      expect((await call(plain, '/')).text).toBe(SOLO_PAGE);
    }
  });

  it('an app route gets the same tags as /', async () => {
    expect((await call(realm, '/anything')).text).toBe(REALM_PAGE);
    expect((await call(plain, '/anything')).text).toBe(SOLO_PAGE);
  });

  it("HEAD's Content-Length is the GET body's", async () => {
    for (const [app, page] of [[realm, REALM_PAGE], [plain, SOLO_PAGE]] as const) {
      const head = await call(app, '/', 'HEAD');
      expect(head.status).toBe(200);
      expect(head.text).toBe('');
      expect(head.length).toBe(Buffer.byteLength(page));
      expect((await call(app, '/')).text).toBe(page);
    }
  });

  it('injectServerMeta: no head, and a page already tagged is left alone', () => {
    expect(injectServerMeta('<p>no head</p>', true)).toBe(SERVER_META + REALM_META + '<p>no head</p>');
    expect(injectServerMeta(SOLO_PAGE, true)).toBe(SOLO_PAGE);
    expect(injectServerMeta(REALM_PAGE)).toBe(REALM_PAGE);
  });
});

describe('wantsRealm', () => {
  const cases: [search: string, tag: boolean, wanted: boolean][] = [
    ['', false, false],
    ['', true, true],
    ['?2d', false, false],
    ['?2d', true, true],
    ['?realm=server', false, true],
    ['?realm=server', true, true],
    ['?2d&realm=server', false, true],
    ['?realm=server&2d', false, true],
    ['?realm=off', false, false],
    ['?realm=off', true, false],
    ['?2d&realm=off', true, false],
    ['?realm=big', true, false],
    ['?realm=serverx', false, false],
    ['?realm=serverx', true, false],
    ['?realm=server-x', true, false],
    ['?realm=', true, false],
    ['?myrealm=server', false, false],
    ['?solo', false, false],
    ['?solo', true, false],
    ['?solo=1', true, false],
    ['?solo&realm=server', true, false],
    ['?realm=server&solo', false, false],
    ['?solos', true, true],
  ];
  it.each(cases)('%j with the tag %s: %s', (search, tag, wanted) => {
    expect(wantsRealm(search, tag)).toBe(wanted);
  });
});
