/**
 * For tests whose pins were recorded before ML4 (the works that take fittings: the mill-race and the warren fence), which
 * move the sim on purpose. Import it FIRST: the two works leave the lists before any game module reads them, so no plank
 * or bar is carried anywhere and nobody's blocks go to them. The old pins must then hold as recorded: they still catch
 * every other change to the sim, and nobody has to record them again.
 */
import { WORK, WORKS } from '../src/data/works';

for (const w of WORKS.filter((d) => d.fitting)) {
  WORKS.splice(WORKS.indexOf(w), 1);
  delete WORK[w.id];
}
