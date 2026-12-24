/**
 * For tests whose pins were recorded before the first walks (docs/design/first-lands.md §2d), which move a few haunts of the solo
 * Greenwood and add a goal, on purpose. Import it FIRST: the goal leaves the list (before-steel.ts), no haunt changes places, no rag
 * stands, and a named beast may rise anywhere. The old pins must then hold as recorded: they still catch every other change.
 */
import './before-steel';
import { World } from '../src/game/world';

Object.assign(World.prototype, { settleWalks() {}, calmAt: () => false });
