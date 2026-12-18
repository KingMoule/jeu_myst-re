// Saves on the server (S1.3, docs/design/server-s1.md): each player's browser realm, one document per player
// (`players/<id>`), versioned by the storage's rev. A PUT names the rev it was based on; when the current rev differs,
// another device saved in between and the answer is 409 `conflict` (the client decides what to keep). The save text is
// opaque here. The fresh start at the launch wipes these documents; S3 replaces them with the shared realm's character.
import { badRequest, HttpError, objectWith, readJson, route, spend, type Route } from './api';
import { RULES, SAVE_BODY_LIMIT } from './limits';
import type { Storage } from './storage';

export const saveDocName = (playerId: string) => `players/${playerId}`;

interface SaveDoc {
  format: 1;
  savedAt: number;
  /** The save's text as the client's `unpackSave` reads it. */
  packed: string;
}

const isRev = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1e12;
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e14;

export function saveRoutes(storage: Storage): Route[] {
  /** The current rev and savedAt per player (null: no save), read once, then kept by the writes. */
  const heads = new Map<string, { rev: number; savedAt: number } | null>();
  /** One save operation per player at a time: the rev check and the write never interleave. */
  const queues = new Map<string, Promise<unknown>>();
  const serial = <T>(id: string, fn: () => Promise<T>): Promise<T> => {
    const next = (queues.get(id) ?? Promise.resolve()).then(fn, fn);
    const tail = next.then(
      () => {},
      () => {},
    );
    queues.set(id, tail);
    void tail.then(() => queues.get(id) === tail && queues.delete(id));
    return next;
  };
  const read = async (id: string) => {
    const r = await storage.readDoc<SaveDoc>(saveDocName(id));
    const ok = r && typeof r.doc?.packed === 'string' && isTime(r.doc.savedAt);
    heads.set(id, ok ? { rev: r.rev, savedAt: r.doc.savedAt } : null);
    return ok ? r : null;
  };

  return [
    route('GET', '/api/save', 'player', ({ player }) =>
      serial(player!.id, async () => {
        const r = await read(player!.id);
        // no save yet is a normal answer, not a 404 (a browser logs every 404 as a console error)
        if (!r) return { ok: true, rev: null, savedAt: null, packed: null };
        return { ok: true, rev: r.rev, savedAt: r.doc.savedAt, packed: r.doc.packed };
      }),
    ),
    route('PUT', '/api/save', 'player', async ({ req, ctx, player }) => {
      const id = player!.id;
      // spent before reading up to 4 MB
      spend(ctx, `save:${id}`, RULES.save);
      const body = objectWith(await readJson(req, SAVE_BODY_LIMIT), ['baseRev', 'savedAt', 'packed']);
      if (body.baseRev !== null && !isRev(body.baseRev)) throw badRequest('baseRev');
      if (!isTime(body.savedAt)) throw badRequest('savedAt');
      if (typeof body.packed !== 'string' || body.packed.length < 2) throw badRequest('packed');
      const { baseRev, savedAt, packed } = body as { baseRev: number | null; savedAt: number; packed: string };
      return serial(id, async () => {
        const head = heads.has(id) ? heads.get(id)! : (await read(id), heads.get(id)!);
        const cur = head?.rev ?? null;
        if (baseRev !== cur) throw new HttpError(409, 'conflict', { rev: cur, savedAt: head?.savedAt ?? null });
        const doc: SaveDoc = { format: 1, savedAt, packed };
        const { rev } = await storage.writeDoc(saveDocName(id), doc);
        heads.set(id, { rev, savedAt });
        return { ok: true, rev };
      });
    }),
  ];
}
