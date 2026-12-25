// The Boar Rub (docs/design/first-lands.md §2, §5), this first night a sign: its tusk marks pin Old Rootgrubber's wallow
// on the map. Free, no day, no goods, no boar: a plain use.
import { mine } from '../actor';
import type { LandHandler } from '../firstlands';
import { ensurePlaces, placeFound } from '../places';
import { afterQuest, markFound, plateLine } from './common';

const DEN = 'gw_den';

export const rub: LandHandler = {
  line: (g, def) => ({ text: plateLine(g, def), spent: false }),
  acts: () => [{ act: 'read', label: 'Read the marks', cost: '', gain: 'Where the tusks that made them sleep' }],
  run(g, def, _act, site) {
    markFound(g, site.id);
    const seen = ensurePlaces(mine(g)).seen;
    if (!seen.includes(DEN)) seen.push(DEN);
    g.toast(
      afterQuest(g, def) && def.after?.read
        ? def.after.read
        : placeFound(g, DEN)
        ? 'Tusk marks, the highest above your head. You know whose: you have been to his wallow.'
        : 'Tusk marks, the highest above your head. They lead off to a wallow. It is on your map now.',
      '#d8cfb0',
    );
    g.emit('sfx', 'pickup');
    return undefined;
  },
};
