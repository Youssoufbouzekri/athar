import * as THREE from 'three/webgpu';
import { rng } from '../core/math';
import type { PropDef } from '../sim/types';
import { TUNING as T } from '../sim/tuning';
import { carving, painted } from './textures';
import type { Theme } from './themes';

/** What the keepers left. Scenery only: it never blocks the path. */
export class Props {
  readonly group = new THREE.Group();
  private sway: { o: THREE.Object3D; phase: number; amount: number }[] = [];
  private wood: THREE.MeshStandardMaterial;
  private stone: THREE.MeshStandardMaterial;
  private cloth: THREE.MeshStandardMaterial;
  private iron = new THREE.MeshStandardMaterial({ color: 0x2e2b29, roughness: 0.55, metalness: 0.5 });

  constructor(defs: PropDef[], private readonly t: Theme) {
    const grain = painted(6, 140, 150, 3), rough = painted(4, 150, 110);
    this.wood = new THREE.MeshStandardMaterial({ color: 0x51463b, map: grain, bumpMap: grain, bumpScale: 1.5, roughness: 1 });
    this.stone = new THREE.MeshStandardMaterial({ color: t.stone, map: rough, bumpMap: rough, bumpScale: 1.5, roughness: 0.95 });
    this.cloth = new THREE.MeshStandardMaterial({ color: 0x35302f, map: rough, roughness: 1, side: THREE.DoubleSide });
    for (const d of defs) {
      const g = new THREE.Group();
      if (d.kind.startsWith('carve-')) this.carve(g, d);
      else this.build[d.kind as keyof typeof this.build](g, d);
      g.position.set(d.x, d.y, d.z ?? (d.kind === 'hook' ? T.wallZ : d.kind.startsWith('carve') ? T.wallZ + 0.02 : -1.5));
      g.scale.multiplyScalar(d.s ?? 1);
      if (d.flip) g.scale.x *= -1;
      this.group.add(g);
    }
  }

  private add(g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.receiveShadow = true;
    g.add(o);
    return o;
  }

  private build = {
    hook: (g: THREE.Group, d: PropDef) => this.hook(g, d), deadLantern: (g: THREE.Group, d: PropDef) => this.deadLantern(g, d), coat: (g: THREE.Group, d: PropDef) => this.coat(g, d),
    bed: (g: THREE.Group) => this.bed(g), cart: (g: THREE.Group) => this.cart(g), statue: (g: THREE.Group) => this.statue(g), pillar: (g: THREE.Group, d: PropDef) => this.pillar(g, d),
    footprints: (g: THREE.Group) => this.footprints(g), fallenTree: (g: THREE.Group, d: PropDef) => this.fallenTree(g, d), bones: (g: THREE.Group) => this.bones(g),
  };

  private carve(g: THREE.Group, d: PropDef) {
    this.add(g, new THREE.PlaneGeometry(3.3, 2.47), new THREE.MeshStandardMaterial({ map: carving(d.kind.slice(6) as 'ring'), transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  }

  /** An empty bracket. The chain still moves. */
  private hook(g: THREE.Group, d: PropDef) {
    this.add(g, new THREE.BoxGeometry(0.13, 0.34, 0.06), this.iron, 0, 0, 0.03);
    this.add(g, new THREE.CylinderGeometry(0.022, 0.022, 0.5, 6), this.iron, 0, 0.1, 0.28, Math.PI / 2);
    const chain = new THREE.Group();
    chain.position.set(0, 0.09, 0.5);
    for (let i = 0; i < 5; i++) this.add(chain, new THREE.TorusGeometry(0.034, 0.009, 5, 9).scale(0.75, 1.3, 1), this.iron, 0, -0.05 - i * 0.075, 0, 0, i % 2 ? Math.PI / 2 : 0);
    this.add(chain, new THREE.TorusGeometry(0.06, 0.012, 5, 14, 4.4), this.iron, 0, -0.47, 0, 0, 0, 2.6);
    g.add(chain);
    this.sway.push({ o: chain, phase: d.x, amount: 0.09 });
  }

  private deadLantern(g: THREE.Group, d: PropDef) {
    const l = new THREE.Group(), glass = new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 0.25 });
    this.add(l, new THREE.CylinderGeometry(0.1, 0.115, 0.04, 8), this.iron, 0, 0.02);
    this.add(l, new THREE.CylinderGeometry(0.07, 0.078, 0.18, 8), glass, 0, 0.13);
    this.add(l, new THREE.ConeGeometry(0.12, 0.08, 8), this.iron, 0, 0.26);
    this.add(l, new THREE.TorusGeometry(0.045, 0.01, 5, 12), this.iron, 0, 0.33);
    if (Math.floor(d.x) % 2) { l.rotation.z = 1.42; l.position.y = 0.1; }
    l.rotation.y = d.x;
    g.add(l);
  }

  private coat(g: THREE.Group, d: PropDef) {
    this.add(g, new THREE.CylinderGeometry(0.045, 0.07, 2, 7), this.wood, 0, 1);
    this.add(g, new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6), this.wood, 0, 1.75, 0, 0, 0, Math.PI / 2 + 0.06);
    const robe = new THREE.CylinderGeometry(0.13, 0.42, 1.35, 18, 6, true), p = robe.attributes.position, r = rng(d.x);
    for (let i = 0; i < p.count; i++) { const low = 0.5 - p.getY(i) / 1.35, a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + Math.sin(a * 6) * 0.13 * low; p.setXYZ(i, p.getX(i) * k, p.getY(i) - (low > 0.95 ? r() * 0.2 : 0), p.getZ(i) * k * 0.6); }
    robe.computeVertexNormals();
    const hang = new THREE.Group();
    hang.position.set(0.03, 1.72, 0.06);
    this.add(hang, robe, this.cloth, 0, -0.68);
    this.add(hang, new THREE.SphereGeometry(0.2, 14, 10, 0, 6.3, 0, 1.7).scale(1, 1.25, 0.8), this.cloth, 0, -0.06, 0.02, 0.5);
    g.add(hang);
    this.sway.push({ o: hang, phase: d.x * 1.7, amount: 0.035 });
  }

  private bed(g: THREE.Group) {
    for (const [x, h] of [[-0.95, 0.95], [0.95, 0.62]]) for (const z of [-0.42, 0.42]) this.add(g, new THREE.BoxGeometry(0.1, h, 0.1), this.wood, x, h / 2, z);
    this.add(g, new THREE.BoxGeometry(0.07, 0.42, 0.84), this.wood, -0.95, 0.68, 0);
    this.add(g, new THREE.BoxGeometry(1.9, 0.12, 0.84), this.wood, 0, 0.36);
    const sheet = new THREE.BoxGeometry(1.75, 0.13, 0.86, 16, 1, 6), p = sheet.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, 0.07 + Math.sin(p.getX(i) * 7) * 0.025 + Math.sin(p.getZ(i) * 9 + p.getX(i) * 3) * 0.02);
    sheet.computeVertexNormals();
    this.add(g, sheet, this.cloth, 0.04, 0.48);
    this.add(g, new THREE.SphereGeometry(0.2, 12, 8).scale(1, 0.42, 1.5), this.cloth, -0.68, 0.58);
    this.deadLantern(g, { kind: 'deadLantern', x: 1.35, y: 0 });
    g.children.at(-1)!.position.x = 1.4;
  }

  private cart(g: THREE.Group) {
    for (const x of [-0.75, 0.75]) for (const z of [-0.62, 0.62]) {
      this.add(g, new THREE.TorusGeometry(0.42, 0.055, 6, 20), this.wood, x, 0.44, z);
      for (let k = 0; k < 3; k++) this.add(g, new THREE.BoxGeometry(0.05, 0.8, 0.045), this.wood, x, 0.44, z, 0, 0, (k * Math.PI) / 3 + 0.2);
    }
    this.add(g, new THREE.BoxGeometry(2.5, 0.1, 1.05), this.wood, 0, 0.72, 0, 0, 0, 0.05);
    for (const z of [-0.5, 0.5]) for (let k = 0; k < 2; k++) this.add(g, new THREE.BoxGeometry(2.4, 0.17, 0.05), this.wood, 0, 0.9 + k * 0.23, z, 0, 0, 0.05);
    this.add(g, new THREE.BoxGeometry(0.75, 0.62, 0.7), this.stone, 0.3, 1.1, 0, 0, 0.3, 0.05);
    for (const z of [-0.3, 0.3]) this.add(g, new THREE.CylinderGeometry(0.035, 0.035, 1.9, 6), this.wood, -2, 0.42, z, 0, 0, Math.PI / 2 - 0.32);
  }

  /** A keeper in stone, holding out a hand with nothing in it. */
  private statue(g: THREE.Group) {
    this.add(g, new THREE.BoxGeometry(1.9, 0.5, 1.5), this.stone, 0, 0.25);
    this.add(g, new THREE.BoxGeometry(1.5, 0.35, 1.2), this.stone, 0, 0.66);
    const robe = new THREE.CylinderGeometry(0.32, 0.72, 2.7, 22, 8), p = robe.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), low = 0.5 - p.getY(i) / 2.7, k = 1 + Math.sin(a * 8) * 0.07 * low; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k * 0.8); }
    robe.computeVertexNormals();
    this.add(g, robe, this.stone, 0, 2.15);
    this.add(g, new THREE.SphereGeometry(0.42, 18, 14).scale(0.95, 1.3, 1), this.stone, 0, 3.75, 0, 0.12);
    this.add(g, new THREE.SphereGeometry(0.29, 14, 12), new THREE.MeshBasicMaterial({ color: 0x050505 }), 0, 3.68, 0.21);
    this.add(g, new THREE.CylinderGeometry(0.1, 0.17, 1.05, 9), this.stone, -0.42, 2.85, 0.42, 1.15, 0, 0.35);
    this.add(g, new THREE.SphereGeometry(0.12, 9, 8), this.stone, -0.62, 2.66, 0.88);
  }

  private pillar(g: THREE.Group, d: PropDef) {
    const h = 2.2 + (Math.abs(d.x) % 3) * 0.7, c = new THREE.CylinderGeometry(0.42, 0.5, h, 14, 8), p = c.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)); if (y > h / 2 - 0.05) p.setY(i, y - (Math.sin(a * 2 + d.x) + 1) * 0.24); const k = Math.sin(a * 14) > 0.3 ? 0.95 : 1; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    c.computeVertexNormals();
    this.add(g, new THREE.BoxGeometry(1.35, 0.32, 1.35), this.stone, 0, 0.16);
    this.add(g, c, this.stone, 0, h / 2 + 0.3);
    this.add(g, new THREE.CylinderGeometry(0.42, 0.42, 1.1, 14), this.stone, 1.35, 0.4, 0.4, 0.3, 0.7, Math.PI / 2);
  }

  /** Small footprints leading the way. They glow a little when the light is near. */
  private footprints(g: THREE.Group) {
    const m = new THREE.MeshStandardMaterial({ color: 0x0b0908, roughness: 1, transparent: true, opacity: 0.62, depthWrite: false });
    for (let i = 0; i < 12; i++) this.add(g, new THREE.CircleGeometry(0.075, 12).scale(1.7, 1, 1).rotateX(-Math.PI / 2), m, i * 0.42, 0.018, 1.95 + (i % 2) * 0.2, 0, 0.1);
  }

  /** A trunk so large that the path runs through it. */
  private fallenTree(g: THREE.Group, d: PropDef) {
    const bark = painted(21, 150, 130, 3);
    bark.repeat.set(6, 3);
    const out = new THREE.MeshStandardMaterial({ color: this.t.bark, map: bark, bumpMap: bark, bumpScale: 3, roughness: 1, side: THREE.DoubleSide }), r = rng(d.x);
    const wave = (geo: THREE.BufferGeometry, amount: number) => {
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getZ(i)), x = p.getX(i), k = 1 + (Math.sin(a * 5 + x * 0.35) * 0.05 + Math.sin(a * 11 - x) * 0.025) * amount; p.setY(i, p.getY(i) * k); p.setZ(i, p.getZ(i) * k); if (Math.abs(x) > 4.9) p.setX(i, x + Math.sin(a * 9) * 0.18 + Math.sin(a * 23) * 0.1); }
      geo.computeVertexNormals();
      return geo;
    };
    // The near side is cut away, so the path stays in view.
    const shell = wave(new THREE.CylinderGeometry(2.7, 3.1, 10, 40, 14, true, 0.55, 3.75).rotateZ(Math.PI / 2), 1);
    this.add(g, shell, out, 0, 2.2, 1.5);
    this.add(g, wave(new THREE.CylinderGeometry(2.35, 2.75, 9.8, 36, 10, true, 0.6, 3.6).rotateZ(Math.PI / 2), 0.6), new THREE.MeshStandardMaterial({ color: 0x3d3229, roughness: 1, side: THREE.DoubleSide }), 0, 2.2, 1.5);
    for (let i = 0; i < 9; i++) {
      const a = 0.5 + (i / 8) * 3, len = 1.6 + r() * 2.6;
      const root = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.9, Math.sin(a) * len * 0.45, -Math.cos(a) * len * 0.35), new THREE.Vector3(1 + r(), Math.sin(a) * len, -Math.cos(a) * len * 0.8)]), 10, 0.17 - i * 0.008, 6);
      this.add(g, root, out, 4.6, 2.2 + Math.sin(a) * 2.6, 1.5 - Math.cos(a) * 2.6 - 1);
    }
    for (let i = 0; i < 4; i++) this.add(g, new THREE.ConeGeometry(0.28, 2.8 + r() * 2, 6), out, -3 + i * 1.7, 5.6, -0.4, -0.5 + r() * 0.4, 0, (r() - 0.5) * 0.9);
  }

  private bones(g: THREE.Group) {
    const m = this.stone;
    for (let i = 0; i < 5; i++) this.add(g, new THREE.TorusGeometry(1.25 - Math.abs(i - 2) * 0.16, 0.085, 7, 18, 2.5), m, i * 0.62, 0.05, 0, 0, 1.25, 0.32);
    this.add(g, new THREE.CylinderGeometry(0.12, 0.17, 3.4, 8), m, 1.3, 0.13, -1.1, 0, 0, Math.PI / 2);
    this.add(g, new THREE.SphereGeometry(0.5, 14, 10).scale(1.35, 0.9, 0.95), m, -1.2, 0.42, -0.3);
    for (const z of [0.02, 0.36]) this.add(g, new THREE.SphereGeometry(0.12, 9, 8), new THREE.MeshBasicMaterial({ color: 0x070807 }), -1.5, 0.55, z);
  }

  update(time: number) { for (const s of this.sway) s.o.rotation.z = Math.sin(time * 1.1 + s.phase) * s.amount + Math.sin(time * 2.7 + s.phase) * s.amount * 0.3; }
}
