import { afterEach, describe, expect, it, vi } from 'vitest';
import { SAVE_KEY, loadGame, newGame, packSave, saveGame, unpackSave } from '../src/game/save';

/** A local storage with a per-site cap counted in UTF-16 units, like browsers. */
function quotaStorage(cap: number) {
  const m = new Map<string, string>();
  const used = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    map: m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem(k: string, v: string) {
      const before = m.get(k);
      m.set(k, v);
      if (used() > cap) {
        if (before === undefined) m.delete(k);
        else m.set(k, before);
        throw new DOMException('full', 'QuotaExceededError');
      }
    },
    removeItem: (k: string) => void m.delete(k),
  };
}

function bigState() {
  const s = newGame('Keeper');
  (s as any).pad = 'Ledger of the realm — ⚒ 🌾 '.repeat(200) + 'x'.repeat(200_001);
  return s;
}

afterEach(() => vi.unstubAllGlobals());

describe('save space', () => {
  it('packs a save to about half its length and unpacks it exactly', () => {
    const json = JSON.stringify({ a: 'quotes " and \\ backslashes', b: '— dash, 🌾 emoji, é', c: [1, 2.5, null], d: 'odd' });
    for (const j of [json, json + ' ']) {
      const packed = packSave(j);
      expect(JSON.parse(unpackSave(packed))).toEqual(JSON.parse(j));
      expect(packed.length).toBeLessThan(j.length * 0.6 + 40);
    }
    const s = bigState();
    const raw = JSON.stringify(s);
    expect(packSave(raw).length).toBeLessThan(raw.length * 0.6);
    expect(JSON.parse(unpackSave(packSave(raw)))).toEqual(JSON.parse(raw));
  });

  it('still reads saves written raw by older versions', () => {
    const raw = JSON.stringify(newGame('Old'));
    expect(unpackSave(raw)).toBe(raw);
    const st = quotaStorage(1e9);
    st.setItem(SAVE_KEY, raw);
    vi.stubGlobal('localStorage', st);
    expect(loadGame()?.player.name).toBe('Old');
  });

  it('keeps saving when two copies no longer fit: the backup gives way', () => {
    const s = bigState();
    const raw = JSON.stringify(s);
    // the situation that froze saves: a raw save and its raw backup fill the storage
    const st = quotaStorage(Math.floor(raw.length * 2.05));
    st.setItem(SAVE_KEY, raw);
    st.setItem(SAVE_KEY + '.backup', raw);
    vi.stubGlobal('localStorage', st);
    s.player.gold = 4242;
    expect(saveGame(s)).toBe(true);
    expect(loadGame()?.player.gold).toBe(4242);
    // a tighter storage: the save still goes in, without a backup
    const tight = quotaStorage(Math.floor(raw.length * 0.9));
    tight.setItem(SAVE_KEY, packSave(raw));
    vi.stubGlobal('localStorage', tight);
    s.player.gold = 77;
    expect(saveGame(s)).toBe(true);
    expect(loadGame()?.player.gold).toBe(77);
  });

  it('reports a save that cannot be stored instead of failing silently', () => {
    const s = bigState();
    const st = quotaStorage(1000);
    vi.stubGlobal('localStorage', st);
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(saveGame(s)).toBe(false);
    expect(st.map.size).toBe(0);
    err.mockRestore();
  });
});
