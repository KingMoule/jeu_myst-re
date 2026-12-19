import { describe, expect, it } from 'vitest';
import { CHAT } from '../src/data/names';
import { BANK, BANK_BY_PERSONALITY, CHAT_RECENT, CHAT_SLOTS, PARTY_LINES, PARTY_SLOTS, REFUSE_REASONS, THREADS, chatPool, pickChatLine, type ChatKind } from '../src/data/chatbank';

const slotsOf = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
const kinds = Object.keys(CHAT) as ChatKind[];

describe('chat bank 1', () => {
  it('every kind has a slot map and at least 8 templates', () => {
    for (const k of kinds) {
      expect(CHAT_SLOTS[k], k).toBeDefined();
      expect(chatPool(k).length, k).toBeGreaterThanOrEqual(8);
    }
  });
  it('slots are the ones the call site fills, lines are short', () => {
    const check = (text: string, allowed: string[], where: string) => {
      expect(text.length, `${where}: ${text}`).toBeLessThanOrEqual(120);
      for (const s of slotsOf(text)) expect(allowed, `${where}: ${text}`).toContain(s);
    };
    for (const k of kinds) {
      for (const t of CHAT[k]) check(t, CHAT_SLOTS[k], k);
      for (const t of BANK[k] ?? []) check(t, CHAT_SLOTS[k], k);
      for (const arr of Object.values(BANK_BY_PERSONALITY[k] ?? {})) for (const t of arr) check(t, CHAT_SLOTS[k], k);
    }
    for (const [i, ls] of Object.entries(PARTY_LINES)) for (const t of ls) check(t, PARTY_SLOTS[i as keyof typeof PARTY_SLOTS], i);
    for (const ls of Object.values(REFUSE_REASONS)) for (const t of ls) check(t, ['p'], 'refuse');
    for (const [c, v] of Object.entries(THREADS)) for (const th of v.threads) { expect(th.length).toBeGreaterThanOrEqual(2); expect(th.length).toBeLessThanOrEqual(3); for (const t of th) check(t, v.slots, c); }
  });
  it('the bank lines for the nester kinds keep naming the mob', () => {
    for (const k of ['swooped', 'webbed', 'rooted', 'dragged', 'smoked', 'splitwisp'] as ChatKind[]) for (const t of BANK[k]!) expect(t).toContain('{mob}');
  });
  it('the repetition guard keeps recent templates out of the draw', () => {
    const recent: string[] = [];
    const pool = chatPool('greet');
    const seen: string[] = [];
    for (let i = 0; i < pool.length - 1; i++) seen.push(pickChatLine('greet', undefined, (a) => a[0], recent));
    expect(new Set(seen).size).toBe(seen.length);
    for (let i = 0; i < 200; i++) pickChatLine('idle', 'casual', (a) => a[a.length - 1], recent);
    expect(recent.length).toBeLessThanOrEqual(CHAT_RECENT);
    // an exhausted pool falls back instead of failing
    const all = chatPool('greet');
    expect(pickChatLine('greet', undefined, (a) => a[0], [...all])).toBe(all[0]);
  });
});
