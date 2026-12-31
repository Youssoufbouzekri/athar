import * as THREE from 'three/webgpu';
import { glow } from './textures';

interface Speck { x: number; y: number; z: number; vx: number; vy: number; life: number; span: number; size: number; pull: number }

/** Small bursts: footfall dust, sparks, dash trails. One draw call per kind. */
class Pool {
  readonly mesh: THREE.InstancedMesh;
  private list: Speck[] = [];
  private m = new THREE.Matrix4();

  constructor(private readonly max: number, color: THREE.ColorRepresentation, opacity: number, additive: boolean) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glow(), color, transparent: true, opacity, depthWrite: false, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
  }

  add(s: Speck) { if (this.list.length < this.max) this.list.push(s); }

  update(dt: number) {
    this.list = this.list.filter((s) => (s.life += dt) < s.span);
    for (let i = 0; i < this.max; i++) {
      const s = this.list[i];
      if (s) {
        s.x += s.vx * dt; s.y += s.vy * dt; s.vy -= s.pull * dt; s.vx *= 1 - dt * 2.4;
        const t = s.life / s.span, k = s.size * Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.2));
        this.m.makeScale(k, k, k).setPosition(s.x, s.y, s.z);
      } else this.m.makeScale(0, 0, 0);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class Particles {
  readonly group = new THREE.Group();
  private dust: Pool;
  private dark = new Pool(120, 0x050405, 0.85, false);
  private sparks = new Pool(110, new THREE.Color(2.6, 1.25, 0.35), 1, true);

  constructor(haze: number) {
    this.dust = new Pool(80, haze, 0.42, false);
    this.group.add(this.dust.mesh, this.dark.mesh, this.sparks.mesh);
  }

  puff(x: number, y: number, n: number, power: number, push = 0) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() - 0.5;
      this.dust.add({ x: x + a * 0.35, y: y + 0.06, z: 0.2 + Math.random() * 0.5, vx: a * power * 3 + push, vy: 0.3 + Math.random() * power * 0.5, life: 0, span: 0.45 + Math.random() * 0.4, size: 0.22 + Math.random() * 0.3 * power, pull: -0.2 });
    }
  }

  burst(x: number, y: number, z: number, n: number, power: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = power * (0.4 + Math.random());
      this.sparks.add({ x, y, z: z + (Math.random() - 0.5) * 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v + power * 0.5, life: 0, span: 0.5 + Math.random() * 0.8, size: 0.05 + Math.random() * 0.09, pull: 3 });
    }
  }

  /** Drawn in from all around to one point, arriving as it disappears. */
  gather(x: number, y: number, z: number, time: number) {
    const a = Math.random() * Math.PI * 2, d = 0.5 + Math.random() * 1.1, dx = Math.cos(a) * d, dy = Math.sin(a) * d * 0.7, lit = Math.random() < 0.25;
    (lit ? this.sparks : this.dark).add({ x: x + dx, y: y + dy, z, vx: (-dx / time) * 1.35, vy: -dy / time, life: 0, span: time, size: lit ? 0.05 : 0.1 + Math.random() * 0.12, pull: 0 });
  }

  /** Falls away and thins out. */
  scatter(x: number, y: number, z: number) {
    this.dark.add({ x, y, z: z + (Math.random() - 0.5), vx: (Math.random() - 0.5) * 1.6, vy: Math.random() * 1.1, life: 0, span: 0.5 + Math.random() * 0.5, size: 0.12 + Math.random() * 0.16, pull: 5 });
  }

  update(dt: number) { this.dust.update(dt); this.dark.update(dt); this.sparks.update(dt); }
}
