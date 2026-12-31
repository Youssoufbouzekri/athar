import * as THREE from 'three/webgpu';

/** A torn strip of cloth, simulated as a short Verlet chain. */
export class Ribbon {
  readonly mesh: THREE.Mesh;
  private p: THREE.Vector3[] = [];
  private q: THREE.Vector3[] = [];
  private pos: THREE.BufferAttribute;
  private fresh = true;
  private acc = 0;
  private tmp = new THREE.Vector3();

  constructor(private n: number, private seg: number, private width: number, private phase: number, material: THREE.Material) {
    const g = new THREE.BufferGeometry(), index: number[] = [];
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 6), 3);
    this.pos.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 6).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 2 ? (i >> 2) / n : ((i >> 1) % 2) * 0.3)), 2));
    for (let i = 0; i < n - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < n; i++) { this.p.push(new THREE.Vector3()); this.q.push(new THREE.Vector3()); }
  }

  reset() { this.fresh = true; }

  update(dt: number, anchor: THREE.Vector3, facing: number, time: number) {
    const { p, q } = this;
    if (this.fresh) {
      this.fresh = false;
      p.forEach((v, i) => { v.copy(anchor).add(this.tmp.set(-facing * i * this.seg * 0.4, -i * this.seg * 0.9, 0)); q[i].copy(v); });
    }
    this.acc = Math.min(this.acc + dt, 0.05);
    const h = 1 / 60;
    while (this.acc >= h) {
      this.acc -= h;
      for (let i = 1; i < this.n; i++) {
        const v = this.tmp.copy(p[i]).sub(q[i]).multiplyScalar(0.93);
        q[i].copy(p[i]);
        p[i].add(v);
        const gust = 1 + Math.sin(time * 2.1 + this.phase) * 0.6 + Math.sin(time * 5.3 + i * 0.9 + this.phase) * 0.5;
        p[i].x += (-0.9 * gust - facing * 1.3) * h * h * 2.4;
        p[i].y -= 5.2 * h * h - Math.sin(time * 6 + i + this.phase) * 1.4 * h * h;
      }
      for (let k = 0; k < 5; k++) {
        p[0].copy(anchor);
        for (let i = 1; i < this.n; i++) {
          const d = this.tmp.copy(p[i]).sub(p[i - 1]);
          const len = d.length() || 1e-5;
          p[i].addScaledVector(d, (this.seg - len) / len);
        }
      }
    }
    p[0].copy(anchor);
    for (let i = 0; i < this.n; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(this.n - 1, i + 1)];
      const t = this.tmp.copy(b).sub(a).normalize();
      const torn = i === this.n - 1 ? 0.25 : 1 + (i % 2) * 0.16;
      const w = (this.width / 2) * torn, z = anchor.z + Math.sin(time * 3 + i * 0.8 + this.phase) * 0.02 * i;
      this.pos.setXYZ(i * 2, p[i].x - t.y * w, p[i].y + t.x * w, z + 0.03);
      this.pos.setXYZ(i * 2 + 1, p[i].x + t.y * w, p[i].y - t.x * w, z - 0.03);
    }
    this.pos.needsUpdate = true;
  }
}
