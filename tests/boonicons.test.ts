import { describe, expect, it } from 'vitest';
import { BOONS, MATERIALS } from '../src/data/items';
import { tonicIcon } from '../src/ui/hotbar';
import { signOf } from '../src/ui/kit/signs';

// a boon under way stands among the buffs of the hotbar: it is no good, and its icon once broke the whole bar
describe('the buffs of the hotbar', () => {
  it('have a drawn sign for every boon', () => {
    for (const b of Object.values(BOONS)) {
      expect(signOf(b.icon), b.id).toBeTruthy();
      expect(tonicIcon(b.id), b.id).not.toBe('');
    }
  });
  it('have a drawing for every tonic', () => {
    for (const m of MATERIALS.filter((x) => x.buff)) expect(tonicIcon(m.id), m.id).not.toBe('');
  });
});
