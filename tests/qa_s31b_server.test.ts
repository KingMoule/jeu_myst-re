// QA gate for S3.1b on the S2 server path: one player at a time (swapPlayer), join/leave/join of two characters,
// ticks between, `/status` reports `strayP`; nothing throws out of the host's tick.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer, type ServerApp } from '../server/app';
import { defaultConfig, type ServerConfig } from '../server/config';
import { oneActs } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-qa31b-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const configFor = (): ServerConfig => {
  const home = join(root, 'home');
  return { ...defaultConfig(home, join(root, 'app')), port: 0, folk: 0, buildDir: join(root, 'no-build'), dataDir: join(home, 'data'), realm: true };
};
const status = async (app: ServerApp) => (await (await fetch(`${app.url}/status`)).json()) as Record<string, any>;

describe('QA S3.1b: the S2 realm host', () => {
  let app: ServerApp;
  beforeAll(async () => {
    app = await startServer(configFor(), { log: () => {} });
    await app.realmReady;
  }, 120_000);
  afterAll(() => app?.close());

  it('join, leave, join again: ticks never throw and /status shows strayP', async () => {
    const host = oneActs(app.realm!);
    const ticks = (n: number) => {
      for (let k = 0; k < n; k++) host.tick();
    };
    ticks(40);
    const s0 = (await status(app)).realm.strayP;
    expect(typeof s0).toBe('number');
    for (const [pid, name] of [['qa1', 'Quill'], ['qa2', 'Rook'], ['qa1', undefined]] as const) {
      const ch = await host.join(pid, name);
      expect(host.game.p).toBe(ch);
      expect(() => ticks(60)).not.toThrow();
      await host.leave(pid);
      expect(() => ticks(20)).not.toThrow();
    }
    const s1 = (await status(app)).realm.strayP;
    expect(s1).toBeGreaterThan(s0); // the realm phases still read "the player" (the S3 sweeps' remaining work)
    expect(host.game.strayP).toBeGreaterThanOrEqual(s1);
  }, 60_000);
});
