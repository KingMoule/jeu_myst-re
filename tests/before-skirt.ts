/**
 * For tests whose pins were recorded before beasts went round what stops them (src/game/skirt.ts), which on purpose moves where a
 * beast stands and so when it bites. Import it AFTER the other `before-*`, which must run before most of the game is loaded (this
 * one may load it): beasts press on straight, as they did, and the old pins must hold as recorded.
 */
import { SKIRT } from '../src/game/skirt';

SKIRT.on = false;
