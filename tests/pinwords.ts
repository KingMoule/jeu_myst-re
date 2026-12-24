// For the quest pins (questpin3a, questpin3b): a card's html down to what it says and what can be pressed, so that a new
// dress (the interface kit, docs/design/look2-ui.md B7) does not read as a change. The fixtures are never written again.
// Left out: the pictures' cells, the chips of a step's goods (new, tests/questbook.test.ts), the "·" between words, and
// where a button stands in its line.

const card = (html: string) => {
  const buttons = [...html.matchAll(/<button\b([^>]*)>([^]*?)<\/button>/g)].map(([, attrs, label]) => `${label} ${(attrs.match(/(data-[a-z]+|title)="[^"]*"/g) ?? []).join(' ')}`).sort();
  const rest = html
    .replace(/<button\b[^]*?<\/button>/g, ' ')
    .replace(/<div class="cell[^"]*"[^>]*>[^]*?<\/div>/g, ' ')
    .replace(/<div class="k-chips">[^]*?<\/div>/g, ' ');
  const states = [...rest.matchAll(/class="([^"]*\bq-card\b[^"]*)"/g)].map(([, c]) => c.split(' ').filter((x) => ['folded', 'ready', 'pinned'].includes(x)).join(' '));
  const marks = rest.match(/(data-qcard|data-qfold|title|aria-label)="[^"]*"/g) ?? [];
  const words = rest.replace(/<[^>]*>/g, ' ').replace(/·/g, ' ').split(/\s+/).filter(Boolean).join(' ');
  return { words, buttons, states, marks };
};

/** Every card's html inside `x`, as what it says; everything else as it was. */
export function said(x: unknown): unknown {
  if (typeof x === 'string') return /<\/(div|span|ol)>/.test(x) ? card(x) : x;
  if (Array.isArray(x)) return x.map(said);
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, said(v)]));
  return x;
}
