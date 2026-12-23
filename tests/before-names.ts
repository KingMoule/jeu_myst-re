/**
 * For tests whose pins hold spoken lines recorded before the naming pass (a Need is a Need, the Contract Board its own
 * name; only words changed): the line as it was worded then. The old pins still catch every other change.
 */
export const oldWords = (line: string): string =>
  line
    .replace(/(nobody has answered .+?)'s Need for /, "$1's notice for ")
    .replace(', the Need is up at ', ', notice is up at ')
    .replace('does anyone actually read the contract board?', 'does anyone actually read the notice board?')
    .replace(/my Need for (.+) is still up\. fine/, 'board notice for $1 is still up. fine');
