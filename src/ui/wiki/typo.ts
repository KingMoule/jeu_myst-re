/**
 * A word with a slip of the finger in it (docs/design/wiki2.md §2.4): a letter wrong, left out, one too many, or two the wrong way round.
 * The search asks here only when nothing goes by what was typed, and only about the words of known pages. Pure.
 */

/** Slips a word of so many letters may hold: none in a short one, where another word is always near. */
export const slips = (letters: number): number => (letters < 4 ? 0 : letters < 8 ? 1 : 2);

/** How far `typed` is from `word` or from its beginning, up to `max`; `max + 1` for farther. */
export function slipsTo(typed: string, word: string, max: number): number {
  const far = max + 1;
  if (word.length < typed.length - max) return far;
  // (one row for each letter of `word` is enough as far as the beginning can reach)
  const n = typed.length, m = Math.min(word.length, n + max);
  let before: number[] = [], last = Array.from({ length: n + 1 }, (_, i) => i);
  // the whole of `typed` against the first j letters of `word`; the first letters must be reached for a beginning to count
  let best = last[n];
  for (let j = 1; j <= m; j++) {
    const row = [j];
    let low = j;
    for (let i = 1; i <= n; i++) {
      let d = Math.min(last[i] + 1, row[i - 1] + 1, last[i - 1] + (typed[i - 1] === word[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1]) d = Math.min(d, before[i - 2] + 1);
      row.push(d);
      low = Math.min(low, d);
    }
    if (row[n] < best) best = row[n];
    if (low > max) break;
    [before, last] = [last, row];
  }
  return Math.min(best, far);
}

/** The slips in all that was typed, each word of it against the nearest of `names`; null when one of them is near none. */
export function near(typed: readonly string[], names: readonly string[]): number | null {
  let all = 0;
  for (const w of typed) {
    const max = slips(w.length);
    let best = max + 1;
    for (const x of names) {
      best = Math.min(best, slipsTo(w, x, max));
      if (!best) break;
    }
    if (best > max) return null;
    all += best;
  }
  return all;
}
