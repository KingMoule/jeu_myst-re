/**
 * For tests whose pins were recorded when a reward chest named what it might hold and gave the odds (changed on purpose,
 * 2026-12-24: nothing not found is named, docs/design/wiki.md §2.3). Puts the pinned phrase ("13% chance of ...") back
 * where the new text says "it may hold a unique", in the order met: the whole of the old pin still holds every other word.
 */
export function oldOdds<T>(got: T, want: unknown): T {
  const was = JSON.stringify(want).match(/\d+% chance of [^)]*(?=\))/g) ?? [];
  let i = 0;
  return JSON.parse(JSON.stringify(got).replace(/it may hold a unique(?: owed to you)?/g, () => was[i++] ?? 'MORE CHESTS THAN PINNED'));
}
