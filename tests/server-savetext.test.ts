// The realm's state goes to disk as one text made in one pass (realm.ts `realmText`, storage.ts `JsonDoc`): the document
// read back is the one the copy-then-write way gave, field for field and in the same order.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { saveJson } from '../src/game/save';
import { JsonDoc, openStorage } from '../server/storage';
import { doc, layOut, open, v1 } from './s36-kit';

const dirs: string[] = [];
const folder = () => (dirs.push(mkdtempSync(join(tmpdir(), 'hm-savetext-'))), dirs[dirs.length - 1]);
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

it('a document given as JSON is stored like any other', async () => {
  const st = await openStorage({ dataDir: folder(), saveVersionsKeep: 2 });
  const d = { a: [1, 'é"\\', null], b: { doc: '},"doc":' } };
  await st.writeDoc('x/plain', d);
  await st.writeDoc('x/text', new JsonDoc(JSON.stringify(d)));
  expect((await st.readDoc('x/text'))!.doc).toEqual(d);
  expect(JSON.stringify((await st.readDoc('x/text'))!.doc)).toBe(JSON.stringify((await st.readDoc('x/plain'))!.doc));
  await st.close();
});

it('the saved realm is the old way\'s, byte for byte', async () => {
  const dir = folder();
  await layOut(dir, v1());
  const h = await open(dir);
  const g = h.host.game;
  const world = JSON.parse(saveJson(g.s));
  delete world.player;
  delete world.camps;
  await h.host.save('test');
  const { doc: saved } = (await h.storage.readDoc<Record<string, any>>(doc('state')))!;
  expect(JSON.stringify(saved.world)).toBe(JSON.stringify(world));
  expect(Object.keys(saved)).toEqual(['v', 'id', 'seed', 'genVersion', 'next', 'plan', 'timers', 'rng', 'world', 'seq', 'carry']);
  const { seq, carry, ...realm } = saved;
  expect(seq).toBeGreaterThan(0);
  expect(carry).toBeTypeOf('object');
  expect(JSON.stringify(h.host.realmDoc())).toBe(JSON.stringify(realm));
  await h.close();
});
