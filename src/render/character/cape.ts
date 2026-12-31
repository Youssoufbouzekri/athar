import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';

const COLS = 13, ROWS = 8;

/** The cloak: a small cloth pinned to the shoulders, simulated in world space and kept off the body. */
export class Cape {
  readonly mesh: THREE.Mesh;
  private p = Array.from({ length: COLS * ROWS }, () => new THREE.Vector3());
  private q = Array.from({ length: COLS * ROWS }, () => new THREE.Vector3());
  private rest: number[] = [];
  private pin = new THREE.Vector3();
  private v = new THREE.Vector3();
  private pos: THREE.BufferAttribute;
  private fresh = true;
  private acc = 0;

  constructor(material: THREE.Material) {
    const r = rng(12), g = new THREE.BufferGeometry(), index: number[] = [], uv: number[] = [];
    this.pos = new THREE.BufferAttribute(new Float32Array(COLS * ROWS * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      uv.push(i / 5, j / 5);
      // Rows get longer toward the back; the hem is torn.
      const back = 1 - Math.abs(i / (COLS - 1) - 0.5) * 0.9;
      this.rest.push(j < ROWS - 1 ? 0.082 * back : (0.025 + r() * 0.11) * back);
      if (i < COLS - 1 && j < ROWS - 1) { const a = j * COLS + i; index.push(a, a + COLS, a + 1, a + 1, a + COLS, a + COLS + 1); }
    }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }

  reset() { this.fresh = true; }

  private pinAt(i: number, torso: THREE.Object3D) {
    const a = (i / (COLS - 1) - 0.5) * 3.9;
    return torso.localToWorld(this.pin.set(Math.sin(a) * 0.125, 0.415, -Math.cos(a) * 0.105 - 0.005));
  }

  update(dt: number, torso: THREE.Object3D, hips: THREE.Vector3, neck: THREE.Vector3, back: THREE.Vector3, time: number) {
    const { p, q, v } = this, h = 1 / 60;
    if (!this.fresh && p[0].distanceTo(this.pinAt(0, torso)) > 1.2) this.fresh = true;
    if (this.fresh) {
      this.fresh = false;
      for (let i = 0; i < COLS; i++) {
        const at = this.pinAt(i, torso).clone();
        for (let j = 0; j < ROWS; j++) { p[j * COLS + i].copy(at).addScaledVector(back, j * 0.018); p[j * COLS + i].y -= j * 0.08; q[j * COLS + i].copy(p[j * COLS + i]); }
      }
    }
    this.acc = Math.min(this.acc + dt, 0.05);
    while (this.acc >= h) {
      this.acc -= h;
      for (let k = COLS; k < p.length; k++) {
        v.subVectors(p[k], q[k]).multiplyScalar(0.945);
        const len = v.length();
        if (len > 0.13) v.multiplyScalar(0.13 / len);
        q[k].copy(p[k]);
        p[k].add(v);
        const j = (k / COLS) | 0, gust = Math.sin(time * 1.7 + p[k].x * 2) * 0.5 + Math.sin(time * 4.3 + j) * 0.25;
        p[k].y -= 11 * h * h;
        p[k].x -= (0.7 + gust) * h * h;
        p[k].addScaledVector(back, 0.9 * h * h);
      }
      for (let it = 0; it < 4; it++) {
        for (let i = 0; i < COLS; i++) p[i].copy(this.pinAt(i, torso));
        for (let j = 1; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
          const k = j * COLS + i;
          this.link(k - COLS, k, this.rest[k], j === 1);
          if (i) this.link(k - 1, k, 0.037 + j * 0.0095, false);
        }
        for (let k = COLS; k < p.length; k++) this.collide(p[k], hips, neck);
      }
    }
    for (let i = 0; i < COLS; i++) p[i].copy(this.pinAt(i, torso));
    p.forEach((a, k) => this.pos.setXYZ(k, a.x, a.y, a.z));
    this.pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }

  private link(a: number, b: number, rest: number, pinned: boolean) {
    const { p, v } = this;
    v.subVectors(p[b], p[a]);
    const len = v.length() || 1e-5, f = (len - rest) / len;
    if (pinned) { p[b].addScaledVector(v, -f); return; }
    p[a].addScaledVector(v, f * 0.5);
    p[b].addScaledVector(v, -f * 0.5);
  }

  /** Keeps cloth outside a capsule around the body. */
  private collide(c: THREE.Vector3, hips: THREE.Vector3, neck: THREE.Vector3) {
    const { v, pin } = this;
    v.subVectors(neck, hips);
    const t = Math.min(1, Math.max(-0.7, pin.subVectors(c, hips).dot(v) / v.lengthSq()));
    pin.copy(hips).addScaledVector(v, t);
    const r = 0.215 - Math.max(0, t) * 0.1;
    v.subVectors(c, pin);
    const len = v.length();
    if (len < r && len > 1e-5) c.copy(pin).addScaledVector(v, r / len);
  }
}
