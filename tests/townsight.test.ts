// Where the residents of a drawn town stand, seen from the default camera (north up, 50 degrees down) through the real
// roofs, awnings, gates and lamps: townplan.test.ts counts what lies behind a roof, this also what an awning, a lamp or
// the tower beside them covers while the camera is a few tiles to one side.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BRINDLEHOLLOW as plan } from '../src/data/towns/brindlehollow';
import type { XY } from '../src/data/towns/types';
import { PITCH, TS, VS } from '../src/render/three/consts';
import { dressTown } from '../src/render/three/kit/dress';
import { buildKit } from '../src/render/three/kit/kit';

const skin = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const solid = [
  ...dressTown(plan).bodies.map((b) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(buildKit(b.spec, b.w, b.h).pos, 3));
    geo.translate(-b.w / 2, 0, -b.h / 2);
    const m = new THREE.Mesh(geo, skin);
    m.name = b.id;
    m.rotation.y = b.rot ?? 0;
    m.position.set(b.x + b.w / 2, 0, b.y + b.h / 2);
    return m;
  }),
  // (a lamp is a sprite of the game's own, 22 pixels high: its lantern and its post)
  ...plan.lamps.map(([x, y]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.44, (22 / TS) * VS, 0.1), skin);
    m.name = `lamp ${x},${y}`;
    m.position.set(x + 0.5, (11 / TS) * VS, y + 1);
    return m;
  }),
];
for (const m of solid) m.updateMatrixWorld();

/** How far the camera stands from what it looks at: a window 900 high, the zoom a new page has. */
const FAR = 900 / (2 * Math.tan(Math.PI / 12) * TS * 2.5);
/** The player, whom the camera follows, against the resident: on their spot, and to every side of it. */
const FROM: readonly XY[] = [[0, 0], [-6, 3], [6, 3], [-6, -4], [6, -4]];

/** What covers a body standing on a tile (its feet, middle and head, left and right), and from where. */
function covered([x, y]: XY): string[] {
  const out = new Set<string>(), ray = new THREE.Raycaster();
  for (const [dx, dy] of FROM) {
    const eye = new THREE.Vector3(x + 0.5 + dx, Math.sin(PITCH) * FAR, y + 0.5 + dy + Math.cos(PITCH) * FAR);
    for (const u of [-0.25, 0, 0.25]) for (const h of [0.12, 0.5, 0.9]) {
      const p = new THREE.Vector3(x + 0.5 + u, h * VS, y + 0.55), way = eye.clone().sub(p);
      ray.set(p, way.clone().normalize());
      ray.far = way.length();
      for (const hit of ray.intersectObjects(solid, false)) out.add(`${hit.object.name} from ${dx},${dy}`);
    }
  }
  return [...out];
}

describe('the residents, from the default camera', () => {
  it('stand where their whole body is seen', () => {
    const bad: string[] = [];
    for (const [id, s] of Object.entries(plan.seats))
      for (const at of [...s.work, s.rain, ...s.dusk, ...(s.night ? [s.night] : [])]) for (const c of covered(at)) bad.push(`${id} ${at}: ${c}`);
    expect(bad).toEqual([]);
  });

  it('(the check sees a tower beside, an awning above and a lamp in front)', () => {
    const names = (at: XY) => covered(at).join();
    expect(names([44, 2])).toContain('bridge_tower');
    expect(names([-3, -3])).toContain('general_goods');
    expect(names([44, 3])).toContain('lamp 44,3');
  });
});
