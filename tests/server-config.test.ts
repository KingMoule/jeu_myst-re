// S1.0: the server config is defaults < JSON file < environment, with no machine-specific path in code.
import { afterAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config';

const tmp = mkdtempSync(join(tmpdir(), 'hm-config-'));
const home = join(tmp, 'home');
const appRoot = join(tmp, 'app');
mkdirSync(appRoot, { recursive: true });
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const load = (env: Record<string, string> = {}, argv: string[] = []) => loadConfig({ env, argv, home, appRoot, cwd: tmp });

describe('server config', () => {
  it('has portable defaults: port 8787, loopback, data and backups in the home folder, the build in the app', () => {
    const { config, file } = load();
    expect(file).toBeNull();
    expect(config.port).toBe(8787);
    expect(config.host).toBe('127.0.0.1');
    expect(config.dataDir).toBe(join(home, 'hollowmarch-server', 'data'));
    expect(config.backupDir).toBe(join(home, 'hollowmarch-server', 'backups'));
    expect(config.buildDir).toBe(join(appRoot, 'dist'));
    expect(config.backupKeep).toBe(14);
    expect(config.saveVersionsKeep).toBe(5);
  });

  it('reads the config file over the defaults, and the environment over the file', () => {
    const dir = join(tmp, 'cfg');
    mkdirSync(dir, { recursive: true });
    const cfgFile = join(dir, 'server.json');
    writeFileSync(cfgFile, JSON.stringify({ port: 9000, dataDir: 'realm-data', backupKeep: 7, typo: 1 }));
    const fromFile = load({ HM_CONFIG: cfgFile });
    expect(fromFile.file).toBe(cfgFile);
    expect(fromFile.config.port).toBe(9000);
    expect(fromFile.config.dataDir).toBe(join(dir, 'realm-data')); // relative to the file
    expect(fromFile.config.backupKeep).toBe(7);
    expect(fromFile.warnings.join()).toContain('typo');

    const fromEnv = load({ HM_CONFIG: cfgFile, HM_PORT: '9100', HM_DATA_DIR: 'env-data', HM_BACKUP_KEEP: '3' });
    expect(fromEnv.config.port).toBe(9100);
    expect(fromEnv.config.dataDir).toBe(join(tmp, 'env-data')); // relative to the working folder
    expect(fromEnv.config.backupKeep).toBe(3);

    // --config beats HM_CONFIG; an empty variable does not override
    const other = join(dir, 'other.json');
    writeFileSync(other, JSON.stringify({ port: 9200 }));
    expect(load({ HM_CONFIG: cfgFile, HM_PORT: '' }, ['--config', other]).config.port).toBe(9200);
  });

  it('reads <home>/hollowmarch-server/config.json when it exists', () => {
    const h = join(tmp, 'home2');
    mkdirSync(join(h, 'hollowmarch-server'), { recursive: true });
    writeFileSync(join(h, 'hollowmarch-server', 'config.json'), JSON.stringify({ port: 8899 }));
    const { config, file } = loadConfig({ env: {}, argv: [], home: h, appRoot, cwd: tmp });
    expect(config.port).toBe(8899);
    expect(file).toBe(join(h, 'hollowmarch-server', 'config.json'));
  });

  it('refuses reserved ports, bad values and a data folder inside the app', () => {
    for (const port of ['5173', '80', '443', '70000', 'abc', '87.5']) expect(() => load({ HM_PORT: port }), port).toThrow();
    expect(load({ HM_PORT: '0' }).config.port).toBe(0);
    expect(() => load({ HM_DATA_DIR: join(appRoot, 'data') })).toThrow(/outside the app/);
    expect(() => load({ HM_BACKUP_DIR: appRoot })).toThrow(/outside the app/);
    expect(() => load({ HM_PUBLIC_URL: 'ftp://x' })).toThrow(/publicUrl/);
    expect(load().config.trustProxy).toBe(false);
    expect(load({ HM_TRUST_PROXY: 'true' }).config.trustProxy).toBe(true);
    expect(() => load({ HM_TRUST_PROXY: 'yes' })).toThrow(/true or false/);
    expect(() => load({ HM_CONFIG: join(tmp, 'missing.json') })).toThrow(/config file/);
    const bad = join(tmp, 'bad.json');
    writeFileSync(bad, '[1,2]');
    expect(() => load({ HM_CONFIG: bad })).toThrow(/not a JSON object/);
    writeFileSync(bad, JSON.stringify({ port: '8790x' }));
    expect(() => load({ HM_CONFIG: bad })).toThrow(/integer/);
  });
});
