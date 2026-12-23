/**
 * Many different voxel models in one draw call (a THREE.BatchedMesh). World3D instances each sprite model in its own
 * batch, one draw call each (and one more for its shadow). That suits trees and rocks, drawn by the hundred, but most
 * models in a busy town show up only once or twice per frame: every adventurer wears their own colours, and so does
 * the tool in their hand. Those few-of-a-kind models are drawn here instead, all of them in one call per pass.
 *
 * Models are copied into the shared buffers the first time they are drawn and stay while in use; models unused for
 * a while make room when the buffers fill up, which grow when that is not enough.
 */
import * as THREE from 'three';

/** A model drawn at most this many times in a frame goes in the mixed batch rather than its own instanced call. */
export const FEW = 4;
/** Frames a model must have gone unused before it can be dropped to make room. */
export const KEEP = 300;

export class MixedBatch {
  readonly mesh: THREE.BatchedMesh;
  /** The models copied in: batch geometry id, frame last drawn. */
  private ids = new Map<THREE.BufferGeometry, { id: number; used: number }>();
  /** Batch geometry ids of models let go of (`forget`): their room is taken back at the next packing. */
  private dead: number[] = [];
  /** Instance ids, one per slot: the first `n` are drawn this frame, the rest are spares (hidden at end()). */
  private slots: number[] = [];
  private n = 0;
  private frame = 0;
  /** Vertex room of the shared buffers. */
  private room: number;
  /** Instances drawn last frame (for tests and the perf probe). */
  drawn = 0;
  private m4 = new THREE.Matrix4();
  private col = new THREE.Color();

  constructor(mat: THREE.Material, verts = 1 << 16, instances = 128) {
    this.room = verts;
    this.mesh = new THREE.BatchedMesh(instances, verts, verts * 2, mat);
    // only what is in view is ever added (Renderer's lists), and opaque models need no order: no work per instance and
    // pass in three.js (measured: a busy square asked for the bounds of 300 of them twice a frame)
    this.mesh.frustumCulled = this.mesh.perObjectFrustumCulled = this.mesh.sortObjects = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.visible = false;
  }

  /** Models held (for tests and the perf probe). */
  get models() {
    return this.ids.size;
  }

  /**
   * Draw `geo` once this frame, with the matrix at `mats[i * 16]` and the tint at `cols[i * 3]` (the layout of an
   * InstancedMesh's instanceMatrix and instanceColor arrays).
   */
  add(geo: THREE.BufferGeometry, mats: ArrayLike<number>, cols: ArrayLike<number>, i: number) {
    const e = this.ids.get(geo) ?? this.copyIn(geo);
    if (!e) return; // nothing to draw
    e.used = this.frame;
    const m = this.mesh;
    const k = this.n++;
    let id = this.slots[k];
    if (id === undefined) {
      if (m.instanceCount >= m.maxInstanceCount) m.setInstanceCount(m.maxInstanceCount * 2);
      this.slots.push((id = m.addInstance(e.id)));
    } else if (m.getGeometryIdAt(id) !== e.id) m.setGeometryIdAt(id, e.id);
    m.setMatrixAt(id, this.m4.fromArray(mats, i * 16));
    m.setColorAt(id, this.col.fromArray(cols, i * 3));
    m.setVisibleAt(id, true);
  }

  /** After the frame's add() calls: hide the spare slots. */
  end() {
    const m = this.mesh;
    for (let k = this.n; k < this.slots.length; k++) m.setVisibleAt(this.slots[k], false);
    m.visible = this.n > 0;
    this.drawn = this.n;
    this.n = 0;
    this.frame++;
  }

  /** Let go of a model that will not be drawn again (between frames). Its slots and its room are left as they are until `makeRoom`. */
  forget(geo: THREE.BufferGeometry) {
    const e = this.ids.get(geo);
    if (!e) return;
    this.ids.delete(geo);
    this.dead.push(e.id);
  }

  private copyIn(geo: THREE.BufferGeometry): { id: number; used: number } | null {
    const verts = geo.getAttribute('position')?.count ?? 0;
    if (!verts) return null;
    if (this.mesh.unusedVertexCount < verts) this.makeRoom(verts);
    const e = { id: this.mesh.addGeometry(geo), used: this.frame };
    this.ids.set(geo, e);
    return e;
  }

  /**
   * Drop the models unused for a while and pack the rest; grow the buffers when that leaves less than a quarter of
   * them free (so packing, which moves every model, stays rare).
   */
  private makeRoom(verts: number) {
    const m = this.mesh;
    const stale = [...this.ids].filter(([, e]) => this.frame - e.used > KEEP);
    if (stale.length || this.dead.length) {
      // a spare slot may still point at a stale model, and deleting a model deletes its instances: free the spares
      for (let k = this.n; k < this.slots.length; k++) m.deleteInstance(this.slots[k]);
      this.slots.length = this.n;
      for (const [geo, e] of stale) {
        m.deleteGeometry(e.id);
        this.ids.delete(geo);
      }
      for (const id of this.dead) m.deleteGeometry(id);
      this.dead.length = 0;
      m.optimize();
    }
    const used = this.room - m.unusedVertexCount;
    if (this.room - used >= verts + this.room / 4) return;
    while (this.room - used < verts + this.room / 4) this.room *= 2;
    m.setGeometrySize(this.room, this.room * 2);
  }
}
