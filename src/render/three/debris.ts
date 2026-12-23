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
  /** Size grows by this factor over its life (smoke puffs). */
  grow?: number;
  /** Random drift strength (fireflies), units/s². */
  wob?: number;
  /** Blink speed: size pulses (fireflies). */
  blink?: number;
  /** A firefly (counted to keep a steady swarm). */
  fly?: boolean;
  /** Pull toward a home point (hx, hy, hz), per second²: moths circling a lamp. */
  pull?: number;
  hx?: number;
  hy?: number;
  hz?: number;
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
    if (p.wob) {
      // a lazy wander: steer along a slowly turning heading, damped so it never runs off
      const a = p.t * 1.3 + p.spin * 3;
      p.vx = p.vx * (1 - dt) + Math.cos(a) * p.wob * dt;
      p.vz = p.vz * (1 - dt) + Math.sin(a * 0.8) * p.wob * dt;
      p.vy = p.vy * (1 - dt) + Math.sin(a * 1.7) * p.wob * 0.4 * dt;
    }
    if (p.pull) {
      // drawn back toward home, damped: a flutter that keeps circling it
      p.vx += ((p.hx ?? p.x) - p.x) * p.pull * dt - p.vx * 0.6 * dt;
      p.vy += ((p.hy ?? p.y) - p.y) * p.pull * dt - p.vy * 0.6 * dt;
      p.vz += ((p.hz ?? p.z) - p.z) * p.pull * dt - p.vz * 0.6 * dt;
    }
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
  let s = k < 0.6 ? p.size : p.size * Math.max(0, 1 - (k - 0.6) / 0.4);
  if (p.grow) s *= 1 + p.grow * Math.min(k, 0.6);
  if (p.blink) s *= 0.55 + 0.45 * Math.sin(p.t * p.blink + p.spin * 5);
  if (k < 0.08 && (p.grow || p.blink)) s *= k / 0.08; // puffs and fireflies fade in
  return s;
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

  /** `unlit` particles ignore the light (sparks and fireflies stay bright at night). */
  constructor(unlit = false) {
    const mat = unlit ? new THREE.MeshBasicMaterial({ fog: false }) : new THREE.MeshLambertMaterial();
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, MAX_PARTICLES);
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

  /** Add one particle as given (emitters: smoke, fireflies). */
  emit(p: Particle) {
    if (this.ps.length >= MAX_PARTICLES) return;
    this.ps.push(p);
  }

  /** How many fireflies are alive. */
  /** Particles drawn toward a home point (moths). */
  homed(): number {
    let n = 0;
    for (const p of this.ps) if (p.pull) n++;
    return n;
  }

  flies(): number {
    let n = 0;
    for (const p of this.ps) if (p.fly) n++;
    return n;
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

  /** A cube of size `s` at (x, y, z) in the frame of `at`, this frame only, after the particles (call it after `update`). */
  still(at: THREE.Matrix4, x: number, y: number, z: number, s: number, c: THREE.Color) {
    const n = this.mesh.count;
    if (n >= MAX_PARTICLES) return;
    this.m4.makeScale(s, s, s).setPosition(x, y, z).premultiply(at);
    this.mesh.setMatrixAt(n, this.m4);
    this.mesh.setColorAt(n, c);
    this.mesh.count = n + 1;
    this.mesh.visible = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}
