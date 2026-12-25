/**
 * For tests whose pins were recorded before the record of a kind held the XP of its kills (spoils.ts `noteXp`), which adds two numbers
 * to a row of `felled` and nothing else. Import it FIRST: no XP is noted. The old pins must then hold as recorded.
 */
import { vi } from 'vitest';

vi.mock('../src/game/spoils', async (real) => ({ ...(await real<object>()), noteXp() {} }));
