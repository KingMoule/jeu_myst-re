/**
 * For tests whose pins were recorded before the season's work (docs/design/works2.md), which moves the sim on purpose. Import it
 * FIRST: the switch is off before any game module asks it, so nobody gives, pays or is called. The old pins must then hold as
 * recorded: they still catch every other change to the sim, and nobody has to record them again.
 */
import { SEASON_WORK } from '../src/data/seasonwork';

SEASON_WORK.solo = false;
SEASON_WORK.realm = false;
