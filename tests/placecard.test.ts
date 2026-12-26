// The rows of a place's card (ui/waysidecard.ts) and the pictures of its acts (ui/placesigns.ts).
import { describe, expect, it, vi } from 'vitest';
import { KEEPSAKE } from '../src/data/homestead';
import { MATERIALS } from '../src/data/items';
import { LANDS } from '../src/data/lands';
import { landCard, type LandCard } from '../src/game/firstlands';
import { thornTakes } from '../src/game/firstlands/thorn';
import { signIcon } from '../src/ui/kit/signs';
import { actSign, costSign, hasSign } from '../src/ui/placesigns';
import { placeRowsHtml } from '../src/ui/waysidecard';
import { peopled } from './r2live-kit';

vi.mock('../src/ui/leafcard', () => ({ onLeaf: () => {}, overChat: () => {} }));

const count = (html: string, what: string) => html.split(what).length - 1;
const act = (id: string, cost = '', why?: string) => ({ act: id, label: `Do ${id}`, cost, gain: `Gain ${id}`, ...(why && { why }) });
const card = (id: string, acts: LandCard['acts']): LandCard => ({ id, name: 'A place', line: 'A line.', acts });

describe('a place card', () => {
  it('every act of every place that opens a card has a picture, and none of one place share it', () => {
    const g = peopled(0);
    let seen = 0;
    for (const def of LANDS.filter((l) => l.opens === 'card')) {
      const acts = landCard(g, def.id)!.acts;
      expect(acts.filter((a) => !hasSign(def.kind, a.act)).map((a) => `${def.kind}.${a.act}`)).toEqual([]);
      expect(new Set(acts.map((a) => actSign(def.kind, a.act))).size, def.id).toBe(acts.length);
      seen += acts.length;
    }
    expect(seen).toBeGreaterThan(15);
    expect(hasSign('hut', 'taper')).toBe(true);
  });

  it('whatever may hang on the thorn has a picture there, no two the same, and none hides what is given for it', () => {
    const acts = ['taper', ...MATERIALS.filter((m) => thornTakes(m.id)).map((m) => `swap:${m.id}`)];
    expect(acts.length).toBeGreaterThan(10);
    expect(acts.filter((a) => !hasSign('thorn', a))).toEqual([]);
    const pictures = new Map<string, string[]>();
    for (const a of acts) pictures.set(actSign('thorn', a), [...(pictures.get(actSign('thorn', a)) ?? []), a]);
    expect([...pictures.values()].filter((l) => l.length > 1)).toEqual([]);
    expect(hasSign('thorn', 'swap:nothing')).toBe(false);
    // (a row's cost picture is left out where some row shows the very same one: here the two are an exchange)
    expect(placeRowsHtml(card('fl_thorn', [act('swap:log_pine', '1 Hide'), act('swap:hide', '1 Pine Log')]))).toContain(`${costSign('1 Pine Logs')}Takes 1 Pine Log`);
  });

  it('a reason shared by a run of acts is said once over them, and each button points to it', () => {
    const html = placeRowsHtml(card('wl_reeds', [act('listen'), act('low', '', 'Not yet.'), act('middle', '', 'Not yet.'), act('high', '', 'Not yet.')]));
    expect(count(html, 'Not yet.')).toBe(1);
    const id = /<div class="wp-all bad" id="([^"]+)">Not yet\./.exec(html)![1];
    expect(count(html, `aria-describedby="${id}"`)).toBe(3);
    expect(count(html, ' disabled')).toBe(3);
    expect(count(html, 'Takes nothing.')).toBe(1);
    expect(html.indexOf('Gain listen')).toBeLessThan(html.indexOf('Not yet.'));
  });

  it('a reason of its own stands on its row, with what the act takes', () => {
    const html = placeRowsHtml(card('fl_hut', [act('out', '1 gold', 'One.'), act('back', '', 'Two.')]));
    expect(html).not.toContain('wp-all');
    for (const [i, why] of ['One.', 'Two.'].entries()) {
      expect(html).toContain(`id="wc-why-fl_hut-${i}">${why}`);
      expect(html).toContain(`aria-describedby="wc-why-fl_hut-${i}"`);
    }
    expect(html).toContain('Takes 1 gold');
    expect(html).toContain('Takes nothing.');
  });

  it('while an act is away its reason is silent, and a refusal is said on its row', () => {
    const c = card('fl_hut', [act('out', '1 gold')]);
    expect(placeRowsHtml(c, { sent: { id: 'out' } })).toContain(' disabled');
    expect(placeRowsHtml(c, { note: { id: 'out', at: 0, icon: '', text: 'No & no.' } })).toContain('No &amp; no.');
  });

  it('a cost shows the good it names', () => {
    expect(costSign('10 Pine Logs')).toBe(actSign('gauge', 'load10'));
    expect(costSign('1 gold')).toContain('pl-gold');
    expect(costSign('a kind word')).toBe('');
  });

  it('no two of the blank label and the struck mark look alike', () => {
    expect(signIcon(KEEPSAKE.ks_struck_mark.icon)).not.toBe(signIcon(KEEPSAKE.ks_blank_label.icon));
  });
});
