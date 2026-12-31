import * as THREE from 'three/webgpu';
import { clamp, lerp, rng, smooth } from '../core/math';
import type { SimState } from '../sim/types';
import { keeper } from './textures';

interface Figure { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; start: number; speed: number; x: number; h: number; phase: number }

/**
 * The closing scene. The lantern stays in the first ring; the Night reaches it and separates into the
 * keepers it was made of; they walk on, and Athar has a shadow of his own.
 */
export class Ending {
  readonly group = new THREE.Group();
  private figures: Figure[] = [];
  private own: THREE.Mesh;

  constructor(private readonly ring: number, private readonly floor: number) {
    const r = rng(3);
    for (let i = 0; i < 13; i++) {
      const h = 1.75 + r() * 0.5, mat = new THREE.MeshBasicMaterial({ map: keeper(i), color: 0x050405, transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(h / 2, h), mat);
      mesh.renderOrder = 14 + i;
      this.group.add(mesh);
      this.figures.push({ mesh, mat, start: ring - 1 - i * 0.95 - r() * 0.7, speed: 0.75 + r() * 0.35, x: 0, h, phase: r() * 6 });
      mesh.position.z = -0.7 - r() * 2.8;
    }
    // Hinged at his feet, lying on the ground toward us.
    this.own = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 2.1).translate(0, 1.05, 0).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ map: keeper(1), color: 0x050403, transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    this.group.add(this.own);
    this.group.visible = false;
  }

  /** 0 before the light changes, 1 when the scene is white-gold. */
  dawn(s: SimState) { return s.ending && s.ending.lit >= 0 ? smooth((s.ending.t - s.ending.lit - 6.5) / 11) : 0; }

  update(s: SimState, x: number) {
    const e = s.ending, since = e && e.lit >= 0 ? e.t - e.lit : -1;
    this.group.visible = since > 6;
    if (!this.group.visible) return;
    this.figures.forEach((f, i) => {
      const t = Math.max(0, since - 7.2 - i * 0.22), walk = Math.max(0, t - 1.6), rise = smooth(t / 1.5);
      f.mesh.position.x = f.start + walk * f.speed;
      f.mesh.position.y = this.floor + (f.h / 2) * rise + Math.abs(Math.sin(walk * 3.1 + f.phase)) * 0.035;
      f.mesh.scale.set(lerp(1.7, 1, rise), Math.max(0.02, rise), 1);
      f.mesh.rotation.z = Math.sin(walk * 3.1 + f.phase) * 0.02;
      // Black at first, then they take the colour of the light they walk into.
      const near = clamp((f.mesh.position.x - this.ring + 1.5) / 5, 0, 1);
      f.mat.color.setRGB(lerp(0.004, 1, near), lerp(0.003, 0.8, near), lerp(0.004, 0.5, near));
      f.mat.opacity = rise * 0.94 * (1 - smooth((near - 0.35) / 0.65));
    });
    const own = smooth((since - 12) / 4);
    this.own.position.set(x + 0.05, this.floor + 0.03, 0.12);
    this.own.rotation.y = -0.5;
    this.own.scale.set(1, 1, 0.4 + own * 0.85);
    (this.own.material as THREE.MeshBasicMaterial).opacity = own * 0.88;
  }
}
