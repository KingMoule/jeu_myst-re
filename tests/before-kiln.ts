/**
 * For tests whose pins were recorded before Kilncraft and the gathering aims (docs/design/skills-next.md), which move the
 * sim on purpose. Import it FIRST: the one switch (src/data/kilnopen.ts) is off before any game module reads it, so the
 * skill, its goods, rows, station, goal and aims are in no list and no hook does anything. The old pins must then hold as
 * recorded: they still catch every other change to the sim, and nobody has to record them again.
 */
import { vi } from 'vitest';

vi.mock('../src/data/kilnopen', () => ({ KILN_OPEN: false, whenKiln: () => [], KILN_MORE: false, whenMore: () => [] }));
