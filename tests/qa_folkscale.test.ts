// QA of a realm of many (docs/design/r2-live.md §13): the save in words, `folk` from a config file, a smaller realm opened with more.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../server/config';
import { openStorage } from '../server/storage';
import { saveJson } from '../src/game/save';
import { doc, open } from './s36-kit';

const dirs: string[] = [];
const dir = () => (dirs.push(mkdtempSync(join(tmpdir(), 'hm-qafolk-'))), dirs[dirs.length - 1]);
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

describe('QA: a realm of many', () => {
  it('a config file sets folk, the environment comes before it, 1001 there is refused', () => {
    const home = dir();
    const file = join(home, 'c.json');
    const load = (folk: unknown, env: Record<string, string> = {}) => {
      writeFileSync(file, JSON.stringify({ folk }));
      return loadConfig({ env, argv: ['--config', file], home, appRoot: join(home, 'app'), cwd: home }).config.folk;
    };
    expect(load(320)).toBe(320);
    expect(load(320, { HM_FOLK: '50' })).toBe(50);
    expect(() => load(1001)).toThrow(/folk/i);
  });

  it('what is on the disk is what the realm held, its carried characters with it; opened with more, nobody and nothing changes', async () => {
    const d = dir();
    const a = await open(d, { folk: 30 });
    await a.host.join('p_qafolkaaaa', 'Orla');
    for (let i = 0; i < 200; i++) a.host.tick();
    await a.host.save('qa');
    const held = JSON.parse(saveJson(a.host.game.s));
    await a.storage.close();
    const st = await openStorage({ dataDir: d, saveVersionsKeep: 2 });
    const got = (await st.readDoc<any>(doc('state')))!.doc;
    await st.close();
    expect(got.world.agents).toEqual(held.agents);
    expect(got.world.market).toEqual(held.market);
    expect(got.world).not.toHaveProperty('player');
    expect(got.world).not.toHaveProperty('camps');
    expect(got.carry.p_qafolkaaaa.character.name).toBe('Orla');
    expect(got.seq).toBeGreaterThan(0);
    const b = await open(d, { folk: 80 });
    const now = JSON.parse(saveJson(b.host.game.s));
    const still = (l: any[]) => l.map(({ x: _x, y: _y, hp: _h, task: _t, ...rest }) => rest);
    expect(still(now.agents)).toEqual(still(held.agents));
    expect(now.market.orders).toEqual(held.market.orders);
    expect(b.errors).toEqual([]);
    await b.close();
  });
});
