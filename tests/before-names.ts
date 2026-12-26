/**
 * For tests whose pins hold spoken lines recorded before the naming pass (a Need is a Need, the Contract Board its own
 * name; only words changed), or before "smoulderfoxes" and the first page of the beast notes telling where they are: the line as it was worded then. The old pins still catch every other change.
 */
export const oldWords = (line: string): string =>
  line
    .replaceAll('smoulderfoxes', 'smoulderfoxs')
    .replace(' Read it in the Marchbook.', '')
    .replace(/(nobody has answered .+?)'s Need for /, "$1's notice for ")
    .replace(', the Need is up at ', ', notice is up at ')
    .replace('does anyone actually read the contract board?', 'does anyone actually read the notice board?')
    .replace(/my Need for (.+) is still up\. fine/, 'board notice for $1 is still up. fine')
    .replace(/^Coming, (.+), right on your heels\.$/, 'Right behind you, $1.')
    .replace(/(\d+ .+) in there after all\. I never doubted it\. I doubted it/, 'there were $1 in there after all. I never doubted it. I doubted it');

/**
 * Before the places' words named no land the realm lacks (v0.270.2: "the woods" was "the Greenwood"): the lookout, the den and what is
 * told from them, as they were worded in the solo world.
 */
export const oldLand = (line: string): string =>
  line
    .replace('you can see the woods for miles. Their hidden', 'you can see the Greenwood for miles. Its hidden')
    .replace('and the woods feel a little bigger', 'and the Greenwood feels a little bigger')
    .replace('adventurers are out in the woods.', 'adventurers are out in the Greenwood.')
    .replace('The woods are quiet. Wind', 'The Greenwood is quiet. Wind')
    .replace('the bee tree in the woods.', 'the bee tree in the Greenwood.')
    .replace('Travellers on that road call you', 'Travellers on the Greenwood road call you')
    .replace('Every crown in the woods is', 'Every crown in the Greenwood is');

/** Sums of gold as the Chronicle wrote them before every digit was said ("26,012g" was "26.0Kg", "1.25M gold" was "1.25Mg"). */
export const oldGold = (text: string): string =>
  text
    .replace(/(\d{1,3}(?:,\d{3})+)g\b/g, (all, sum: string) => {
      const n = Number(sum.replaceAll(',', ''));
      return n >= 1e4 ? (n / 1e3).toFixed(1) + 'Kg' : all;
    })
    .replace(/(\d+\.\d\d[MB]) gold\b/g, '$1g');
