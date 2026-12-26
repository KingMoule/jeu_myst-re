/**
 * For tests whose pins were recorded before the posted hunt (docs/design/wild2.md "Release 2, slice 1"), which adds a posting to a
 * realm's board on purpose. Import it FIRST: nothing is posted, and the old pins must hold as recorded.
 */
import { WILD_HUNT } from '../src/data/wildlands';

WILD_HUNT.on = false;
