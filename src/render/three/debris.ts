/**
 * Small voxel particles for the 3D view: monster death bursts, gathering chips, level-up sparks.
 * One InstancedMesh of cubes (a single draw call), simple physics with a bounce on the ground.
 * Coordinates are three.js space: x = world x, y = up, z = world y.
 */
import * as THREE from 'three';

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Seconds lived / total. */
  t: number;
  life: number;
  size: number;
  /** Gravity in units/s² (negative floats up). */
  grav: number;
  /** Ground height under the burst (particles bounce on it). */
  floor: number;
  spin: number;
  r: number;
  g: number;
  b: number;
}

export interface BurstOpts {
  n: number;
  /** Outward speed, units/s. */
  speed: number;
  /** Extra upward speed, units/s. */
  up: number;
  life: number;
  size: number;
  grav?: number;
  /** Color multiplier (> 1 reads as glowing). */
  glow?: number;
}

export const MAX_PARTICLES = 600;

/** Advance particles by `dt`; drops dead ones in place (order not kept). Pure, so it is unit-tested. */
export function stepParticles(ps: Particle[], dt: number): void {
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    p.t += dt;
    if (p.t >= p.life) {
      ps[i] = ps[ps.length - 1];
      ps.pop();
      continue;
    }
    p.vy -= p.grav * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    if (p.y < p.floor + p.size / 2 && p.vy < 0) {
      // bounce, losing most of the energy; friction on the ground
      p.y = p.floor + p.size / 2;
      p.vy = -p.vy * 0.3;
      p.vx *= 0.55;
      p.vz *= 0.55;
      if (Math.abs(p.vy) < 0.25) p.vy = 0;
    }
  }
}

/** Size of a particle at its age: full most of its life, then shrinks away. */
export function particleScale(p: Particle): number {
  const k = p.t / p.life;
  return k < 0.6 ? p.size : p.size * Math.max(0, 1 - (k - 0.6) / 0.4);
}

export class Debris {
  readonly ps: Particle[] = [];
  readonly mesh: THREE.InstancedMesh;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), MAX_PARTICLES);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, this.c.setRGB(1, 1, 1));
  }

  /** Throw `o.n` cubes from (x, h, z), colors picked from `colors` in turn. */
  burst(x: number, h: number, z: number, colors: string[], o: BurstOpts) {
    const glow = o.glow ?? 1;
    for (let i = 0; i < o.n; i++) {
      if (this.ps.length >= MAX_PARTICLES) this.ps.shift();
      const a = Math.random() * Math.PI * 2;
      const sp = o.speed * (0.4 + Math.random() * 0.6);
      this.c.set(colors[i % colors.length]);
      this.ps.push({
        x: x + Math.cos(a) * 0.05,
        y: h,
        z: z + Math.sin(a) * 0.05,
        vx: Math.cos(a) * sp,
        vy: o.up * (0.6 + Math.random() * 0.6),
        vz: Math.sin(a) * sp,
        t: 0,
        life: o.life * (0.7 + Math.random() * 0.5),
        size: o.size * (0.7 + Math.random() * 0.6),
        grav: o.grav ?? 9,
        floor: h - 0.6,
        spin: (Math.random() - 0.5) * 12,
        r: this.c.r * glow,
        g: this.c.g * glow,
        b: this.c.b * glow,
      });
    }
  }

  /** Set the floor height every new particle of the last burst bounces on. */
  floorLast(n: number, floor: number) {
    for (let i = Math.max(0, this.ps.length - n); i < this.ps.length; i++) this.ps[i].floor = floor;
  }

  update(dt: number) {
    stepParticles(this.ps, Math.min(dt, 0.05));
    const n = Math.min(this.ps.length, MAX_PARTICLES);
    for (let i = 0; i < n; i++) {
      const p = this.ps[i];
      const s = particleScale(p);
      this.e.set(p.t * p.spin, p.t * p.spin * 0.7, 0);
      this.q.setFromEuler(this.e);
      this.m4.compose(this.v.set(p.x, p.y, p.z), this.q, this.s.set(s, s, s));
      this.mesh.setMatrixAt(i, this.m4);
      this.mesh.setColorAt(i, this.c.setRGB(p.r, p.g, p.b));
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }
}
