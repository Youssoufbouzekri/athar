import * as THREE from 'three/webgpu';
import { TUNING as T } from '../sim/tuning';
import type { SimState, TrapDef } from '../sim/types';

/** Black iron and stone, with just enough pale edge to be read against the ground. */
export class TrapView {
  readonly group = new THREE.Group();
  private parts: ((s: SimState, dt: number) => void)[] = [];
  private iron = new THREE.MeshStandardMaterial({ color: 0x17161a, roughness: 0.55, metalness: 0.6 });
  private edge = new THREE.MeshStandardMaterial({ color: 0x9a9da3, roughness: 0.35, metalness: 0.7, emissive: 0x2b2d31 });
  private rock = new THREE.MeshStandardMaterial({ color: 0x3a3836, roughness: 1, flatShading: true });

  constructor(traps: TrapDef[]) {
    traps.forEach((def, i) => {
      if (def.kind === 'jaws') this.jaws(def, i);
      else if (def.kind === 'saw') this.saw(def, i);
      else this.boulder(def, i);
    });
  }

  private add(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private jaws(def: TrapDef, i: number) {
    const root = new THREE.Group();
    root.position.set(def.x, def.y + 0.05, 0);
    const tooth = new THREE.ConeGeometry(0.055, 0.24, 4);
    const halves = [-1, 1].map((side) => {
      const half = new THREE.Group();
      this.add(half, new THREE.TorusGeometry(0.46, 0.045, 5, 18, Math.PI), this.iron).rotation.x = (side * Math.PI) / 2;
      for (let k = 1; k < 7; k++) {
        const a = (k / 7) * Math.PI;
        this.add(half, tooth, this.edge, Math.cos(a) * 0.46, 0.12, side * Math.sin(a) * 0.46);
      }
      root.add(half);
      return half;
    });
    this.add(root, new THREE.CylinderGeometry(0.16, 0.19, 0.05, 10), this.iron);
    this.group.add(root);
    let shut = 0;
    this.parts.push((s, dt) => {
      shut = s.traps[i].t ? Math.min(1, shut + dt * 14) : 0;
      halves.forEach((h, k) => (h.rotation.x = (k ? -1 : 1) * shut * 1.35));
    });
  }

  private saw(def: TrapDef, i: number) {
    const r = 0.55, disc = new THREE.Group();
    this.add(disc, new THREE.CylinderGeometry(r - 0.08, r - 0.08, 0.08, 24), this.iron).rotation.x = Math.PI / 2;
    const tooth = new THREE.ConeGeometry(0.08, 0.17, 3);
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      this.add(disc, tooth, this.edge, Math.cos(a) * (r - 0.05), Math.sin(a) * (r - 0.05)).rotation.z = a - Math.PI / 2 - 0.5;
    }
    disc.position.set(def.x, def.y - r, 0);
    this.group.add(disc);
    // The slot it comes out of, so it can be seen before it rises.
    this.add(this.group, new THREE.BoxGeometry(r * 2.4, 0.04, 0.5), this.iron, def.x, def.y + 0.02, 0);
    for (const side of [-1, 1]) this.add(this.group, new THREE.BoxGeometry(0.1, 0.1, 0.6), this.edge, def.x + side * r * 1.25, def.y + 0.04, 0);
    this.parts.push((s, dt) => {
      const lift = s.traps[i].lift;
      disc.position.y = def.y - r + lift * 1.15;
      disc.rotation.z -= dt * (lift ? 13 : 2);
    });
  }

  private boulder(def: TrapDef, i: number) {
    const r = 0.6, stone = new THREE.Group();
    // Lumpy all round, but cut flat where he stands on it and where it meets the ground.
    const g = new THREE.IcosahedronGeometry(r, 2), p = g.attributes.position, half = T.rockH / 2;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
      // Depends only on position, so corners shared between faces stay joined.
      const lump = 1.08 + 0.13 * Math.sin(x * 9 + i) * Math.sin(y * 11 + 2) + 0.09 * Math.sin(z * 14 + x * 6);
      p.setXYZ(k, x * lump * 0.96, Math.max(-half, Math.min(half, y * lump)), z * lump);
    }
    g.computeVertexNormals();
    this.add(stone, g, this.rock);
    this.group.add(stone);
    const rope = this.add(this.group, new THREE.CylinderGeometry(0.025, 0.025, 8, 5), this.iron, def.x, def.y + T.rockHeight + r * 2 + 4, 0);
    this.parts.push((s) => {
      const trap = s.traps[i], waiting = trap.t > 0 && trap.t < T.rockWarn;
      stone.position.set(def.x + (waiting ? Math.sin(trap.t * 70) * 0.05 : 0), def.y + trap.lift + T.rockH / 2, 0);
      rope.visible = trap.t < T.rockWarn;
    });
  }

  update(s: SimState, dt: number) {
    for (const part of this.parts) part(s, dt);
  }
}
