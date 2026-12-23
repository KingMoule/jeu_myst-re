/**
 * For tests whose pins were recorded before Bounties 4 (the fourth notice band, the pay by affix, the claimers' tales)
 * and Chat 8 (the seller's answer), which move the sim's saves and lines on purpose. Import it FIRST: the board is the
 * one of before, and no seller answers. The old pins must then hold as recorded: they still catch every other change.
 */
import { vi } from 'vitest';
import { ChatDirector } from '../src/game/chatdirector';

vi.mock('../src/data/questboard', async (original) => {
  const m = await original<typeof import('../src/data/questboard')>();
  const each = <T>(v: () => T) => Object.fromEntries(m.BOUNTY_MODS.map((k) => [k, v()]));
  const bands = m.BOUNTY_BANDS.filter((b) => b.id !== 't4');
  return { ...m, BOUNTY_BANDS: bands, BOUNTY_BAND: Object.fromEntries(bands.map((b) => [b.id, b])), BOUNTY_LOG: 9, BOUNTY_AFFIX: each(() => ({ gold: 1, loot: 1 })), BOUNTY_TALES: each(() => []) };
});

ChatDirector.prototype.sellerAnswer = () => false;
