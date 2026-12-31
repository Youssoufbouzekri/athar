import * as THREE from 'three/webgpu';
import { float, instanceIndex, positionGeometry, positionLocal, sin, texture, time, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/math';
import type { LevelDef } from '../sim/types';
import { cloud, glow, painted } from './textures';
import type { Theme } from './themes';

const matrix = (x: number, y: number, z: number, turn: number, sx: number, sy = sx, sz = sx, lean = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, lean)), new THREE.Vector3(sx, sy, sz));

function limb(from: THREE.Vector3, dir: THREE.Vector3, len: number, r0: number, r1: number, bend: number, sides: number, r: () => number, steps = 12) {
  const pts = [from.clone()];
  const d = dir.clone(), p = from.clone(), segs = 6;
  for (let i = 0; i < segs; i++) {
    d.x += (r() - 0.5) * bend; d.y += (r() - 0.4) * bend * 0.5; d.z += (r() - 0.5) * bend;
    d.normalize();
    p.addScaledVector(d, len / segs);
    pts.push(p.clone());
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(curve, steps, 1, sides, false);
  const pos = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    curve.getPointAt(t, c);
    const rad = r0 + (r1 - r0) * Math.pow(t, 0.8);
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j;
      v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(rad * (1 + Math.sin(j * 2.4) * 0.12)).add(c);
      pos.setXYZ(k, v.x, v.y, v.z);
    }
  }
  return { g, curve };
}

/** A bare tree: root flare, twisting trunk, two levels of branches. `far` trees use a fraction of the triangles. */
function tree(seed: number, far = false, broken = false) {
  const r = rng(seed), parts: THREE.BufferGeometry[] = [], v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const h = broken ? 6 + r() * 5 : 15 + r() * 6, rad = 0.34 + r() * 0.24, st = far ? 7 : 12;
  const trunk = limb(v(0, -0.6, 0), v((r() - 0.5) * 0.2, 1, 0), h, rad, broken ? rad * 0.4 : 0.05, 0.2, far ? 5 : 9, r, st);
  parts.push(trunk.g);
  for (let i = 0; i < (far ? 3 : 5); i++) {
    const a = (i / (far ? 3 : 5)) * Math.PI * 2 + r();
    parts.push(limb(v(Math.cos(a) * rad * 0.4, 0.75, Math.sin(a) * rad * 0.4), v(Math.cos(a), -0.75, Math.sin(a)), 1.5 + r() * 0.6, rad * 0.5, 0.03, 0.3, far ? 3 : 5, r, 6).g);
  }
  const n = (broken ? 4 : 9) + Math.floor(r() * 5);
  for (let i = 0; i < n; i++) {
    const t = 0.2 + (i / n) * 0.75, a = r() * Math.PI * 2, at = trunk.curve.getPointAt(t);
    const len = (1 - t) * (broken ? 2.6 : 5.5) + 1.2;
    const b = limb(at, v(Math.cos(a), 0.25 + r() * 0.5, Math.sin(a) * 0.6), len, rad * (1 - t) * 0.45 + 0.03, 0.012, 0.7, far ? 3 : 5, r, far ? 6 : 10);
    parts.push(b.g);
    for (let k = 0; k < (far ? 1 : 3); k++) {
      const a2 = a + (r() - 0.5) * 2.2;
      parts.push(limb(b.curve.getPointAt(0.35 + k * 0.2), v(Math.cos(a2), 0.3 + r() * 0.6, Math.sin(a2) * 0.5), len * 0.45, 0.035, 0.008, 0.8, 3, r, 6).g);
    }
  }
  return mergeGeometries(parts)!;
}

const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** Everything behind and in front of the path. Depth is real, so parallax comes from the camera. */
export class World {
  readonly group = new THREE.Group();
  private x0: number;
  private x1: number;

  constructor(private readonly level: LevelDef, private readonly t: Theme) {
    this.x0 = level.ground[0].x0 - 18;
    this.x1 = level.ground.at(-1)!.x1 + 14;
    const bark = painted(21, 150, 130, 3);
    bark.repeat.set(1, 6);
    const wood = new THREE.MeshStandardMaterial({ color: t.bark, map: bark, roughness: 1 });
    const build = { trees: () => this.trees(wood), quarry: () => this.quarry(wood), halls: () => this.halls(), hollow: () => this.hollow(wood), burnt: () => this.trees(wood, true) };
    build[t.backdrop]();
    if (t.sun) this.sun(t.sun);
    if (t.backdrop === 'trees' || t.backdrop === 'quarry') this.birds();
    this.floor();
    if (t.grass !== null) this.grass(t.grass);
    this.mist();
    this.shafts();
    this.weather();
  }

  private scatter(geo: THREE.BufferGeometry, mat: THREE.Material, spots: THREE.Matrix4[]) {
    if (!spots.length) return;
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
    spots.forEach((m, k) => mesh.setMatrixAt(k, m));
    mesh.computeBoundingSphere();
    this.group.add(mesh);
  }

  private overWall(x: number) { return this.level.walls.some((w) => x > w.x0 - 1 && x < w.x1 + 1); }

  private trees(mat: THREE.Material, burnt = false, density = 1) {
    const r = rng(77), span = this.x1 - this.x0;
    const layers = [
      { z: [-6, -9], n: 0.1, s: 0.95, far: false }, { z: [-12, -19], n: 0.19, s: 1.05, far: false },
      { z: [-22, -34], n: 0.28, s: 1.2, far: true }, { z: [-36, -46], n: 0.28, s: 1.4, far: true },
    ];
    const spots: THREE.Matrix4[][] = [[], [], [], []];
    layers.forEach((l, li) => {
      const n = Math.round(l.n * span * density * (burnt ? 0.8 : 1));
      for (let i = 0; i < n; i++) {
        const x = this.x0 + ((i + r() * 0.85) / n) * span, z = l.z[0] + r() * (l.z[1] - l.z[0]);
        // Keep the wall mostly clear, so shadows read cleanly against it.
        if (li === 0 && this.overWall(x) && r() < 0.6) continue;
        const s = l.s * (0.8 + r() * 0.45);
        spots[(l.far ? 2 : 0) + (i % 2)].push(matrix(x, -0.3, z, r() * 6.3, s, s, s, burnt ? (r() - 0.35) * 0.5 : 0));
      }
    });
    // Each layer mixes a straight tree, a forked pair and a snapped trunk.
    const forked = (seed: number, far: boolean) => mergeGeometries([tree(seed, far).rotateZ(0.17), tree(seed + 5, far).scale(0.8, 0.86, 0.8).rotateZ(-0.24)])!;
    spots.forEach((list, i) => {
      const far = i > 1, seed = 100 + i * 13, a = list.filter((_, k) => k % 5 < 3), b = list.filter((_, k) => k % 5 === 3), c = list.filter((_, k) => k % 5 === 4);
      this.scatter(tree(seed, far, burnt && i % 2 === 1), mat, a);
      this.scatter(forked(seed + 40, far), mat, b);
      this.scatter(tree(seed + 60, far, true), mat, c);
    });

    // A few near trunks, out of the light, sliding quickly past the camera. Never over a pit or puzzle.
    const near = [-10];
    this.foreground();
    this.scatter(tree(300), new THREE.MeshBasicMaterial({ color: 0x080707 }), near.map((x, i) => matrix(x, -2, 6, i * 1.7, 0.7, 1.35, 0.7)));
  }

  /** Dark shapes right in front of the lens, low in the frame, so the eye looks past them. */
  private foreground() {
    const r = rng(91), black = new THREE.MeshBasicMaterial({ color: 0x070606, side: THREE.DoubleSide }), ferns: THREE.Matrix4[] = [], stumps: THREE.Matrix4[] = [];
    const frond = mergeGeometries(Array.from({ length: 9 }, (_, i) => {
      const a = (i / 8 - 0.5) * 2.3, g = new THREE.PlaneGeometry(0.1, 1.15, 1, 7).translate(0, 0.575, 0), p = g.attributes.position;
      for (let k = 0; k < p.count; k++) { const y = p.getY(k) / 1.15; p.setX(k, p.getX(k) * (1 - y) * (Math.round(y * 7) % 2 ? 1.6 : 0.8)); p.setZ(k, 0); p.setY(k, p.getY(k) - y * y * 0.35 * Math.abs(a)); p.setX(k, p.getX(k) + y * y * a * 0.35); }
      return g.rotateZ(-a * 0.55);
    }))!;
    for (let x = this.x0 + 18; x < this.x1 - 14; x += 2.5 + r() * 6) {
      const g = this.level.ground.find((o) => x > o.x0 + 1 && x < o.x1 - 1);
      if (g) ferns.push(matrix(x, g.top - 1.25, 5.2 + r() * 1.6, r() * 0.6 - 0.3, 0.8 + r() * 0.75));
    }
    this.scatter(frond, black, ferns);
    // Broken stumps between the standing trees.
    for (let i = 0; i < 16; i++) stumps.push(matrix(this.x0 + r() * (this.x1 - this.x0), -0.3, -5.6 - r() * 5, r() * 6, 0.9 + r() * 0.8, 0.13 + r() * 0.13, 0.9 + r() * 0.8));
    this.scatter(tree(410, true, true), new THREE.MeshStandardMaterial({ color: this.t.bark, roughness: 1 }), stumps);
  }

  /** Birds that cross the sky now and then. Moved on the GPU. */
  private birds() {
    const geo = new THREE.BufferGeometry(), n = 14, r = rng(17);
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.42, 0, 0.1, -0.1, 0, -0.16, 0, 0, 0, 0.42, 0, 0.1, 0.1, 0, -0.16], 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(Array(6).fill([0, 1, 0]).flat(), 3));
    const mat = new THREE.MeshBasicNodeMaterial({ color: 0x0d0c0c, side: THREE.DoubleSide, fog: false }), id = float(instanceIndex), span = this.x1 - this.x0 + 60;
    const flap = positionGeometry.x.abs().mul(sin(time.mul(9).add(id.mul(1.7)))).mul(0.75);
    const travel = positionLocal.x.add(time.mul(3.1)).sub(this.x0).mod(span).add(this.x0 - 30);
    mat.positionNode = vec3(travel, positionLocal.y.add(flap).add(sin(time.mul(0.5).add(id)).mul(0.4)), positionLocal.z);
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    for (let i = 0; i < n; i++) mesh.setMatrixAt(i, new THREE.Matrix4().setPosition(this.x0 + (i < 8 ? 20 : 75) + r() * 9, 9 + r() * 3.4, -15 - r() * 6));
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  /** Cut cliffs in steps, with idle cranes and hanging chains. */
  private quarry(wood: THREE.Material) {
    const r = rng(12), tex = painted(33, 150, 120, 0.15);
    tex.repeat.set(2, 2);
    const rock = new THREE.MeshStandardMaterial({ color: this.t.stone, map: tex, roughness: 1 });
    const spots: THREE.Matrix4[] = [], shelves: THREE.Matrix4[] = [], props: THREE.Matrix4[] = [];
    for (const [z, h, step] of [[-9, 2.6, 13], [-13, 6, 11], [-22, 11, 13], [-33, 19, 15], [-45, 30, 19]] as const) {
      for (let x = this.x0 - 10; x < this.x1 + 20; x += step * (0.55 + r() * 0.4)) {
        const hh = h * (0.55 + r() * 0.75), w = step * (0.6 + r() * 0.6);
        spots.push(matrix(x, hh / 2 - 1, z - r() * 3, (r() - 0.5) * 0.25, w, hh, 7));
        if (r() < 0.6) spots.push(matrix(x + w * 0.2, hh * 0.3 - 1, z + 3, (r() - 0.5) * 0.3, w * 0.8, hh * 0.6, 5));
        // Shelves left by the cutting, and timber props leaning on them.
        for (let y = 1.4 + r(); y < hh - 1; y += 1.5 + r() * 1.6) {
          const sw = w * (0.35 + r() * 0.75);
          shelves.push(matrix(x + (r() - 0.5) * w * 0.4, y, z + 3.4, 0, sw, 0.34 + r() * 0.3, 1.6));
          if (z > -24 && r() < 0.7) for (let k = 0; k < 3; k++) props.push(matrix(x + (k - 1) * sw * 0.4, (y - 0.6) / 2, z + 4.1, 0, 0.13, y + 0.6, 0.13));
        }
      }
    }
    const cube = new THREE.BoxGeometry(1, 1, 1);
    this.scatter(cube, rock, spots);
    this.scatter(cube, wood, shelves);
    this.scatter(cube, wood, props);
    const crane = mergeGeometries([
      box(0.5, 17, 0.5, 0, 8.5), box(12, 0.45, 0.45, 3, 16.4), box(0.3, 7.4, 0.3, 0, 0).rotateZ(-0.95).translate(3, 14.3, 0),
      box(0.07, 7, 0.07, 8.2, 12.9), box(1.7, 1.2, 1.3, 8.2, 8.9), box(0.07, 3, 0.07, -2.4, 14.9), box(1.2, 1.2, 1.2, -2.4, 13.1),
    ])!;
    const cranes: THREE.Matrix4[] = [];
    for (let x = this.x0 + 14; x < this.x1; x += 19) cranes.push(matrix(x + r() * 6, -0.5, r() < 0.5 ? -8.5 : -17, r() < 0.5 ? 0.3 : Math.PI - 0.3, 0.9 + r() * 0.35));
    this.scatter(crane, wood, cranes);
    // Loads still swinging on their chains.
    const load = mergeGeometries([box(0.06, 9, 0.06, 0, -4.5), box(1.9, 1.3, 1.4, 0, -9.6)])!;
    for (let x = this.x0 + 24; x < this.x1; x += 23) {
      const m = new THREE.Mesh(load, wood);
      m.position.set(x + r() * 5, 17 + r() * 3, -7.5 - r() * 6);
      m.userData.swing = r() * 6;
      this.group.add(m);
    }
  }

  /** A drowned city: colonnades, arches and a few windows still lit. */
  private halls() {
    const r = rng(19), tex = painted(35, 150, 90, 2);
    tex.repeat.set(1, 3);
    const mat = new THREE.MeshStandardMaterial({ color: this.t.stone, map: tex, roughness: 0.8 });
    const column = mergeGeometries([new THREE.CylinderGeometry(0.62, 0.74, 9, 12), new THREE.CylinderGeometry(1.05, 0.65, 0.8, 12).translate(0, 4.8, 0), new THREE.CylinderGeometry(0.95, 1.05, 0.7, 12).translate(0, -4.4, 0)])!.translate(0, 4.4, 0);
    const arch = new THREE.TorusGeometry(2.75, 0.5, 6, 18, Math.PI).translate(0, 9.4, 0);
    const lintel = box(6.4, 1.3, 1.5, 0, 13.1);
    const cols: THREE.Matrix4[] = [], arches: THREE.Matrix4[] = [], beams: THREE.Matrix4[] = [], towers: THREE.Matrix4[] = [], lit: THREE.Vector3[] = [];
    for (const [z, gap, s] of [[-9, 5.6, 1], [-18, 6.8, 1.22], [-29, 8.4, 1.5]] as const) {
      let whole = false;
      for (let x = this.x0; x < this.x1; x += gap) {
        const fallen = r() < 0.24, next = r() > 0.28;
        if (z === -9 && this.overWall(x) && r() < 0.7) { whole = false; continue; }
        cols.push(matrix(x, -0.5, z, r(), s, s * (fallen ? 0.3 + r() * 0.4 : 1), s));
        if (!fallen && whole) { arches.push(matrix(x - gap / 2, -0.5, z, 0, s * (gap / 5.6 / s), s, s)); beams.push(matrix(x - gap / 2, -0.5, z, 0, gap / 5.6, s, s)); }
        whole = !fallen && next;
      }
    }
    for (let x = this.x0 - 8; x < this.x1 + 10; x += 7 + r() * 7) {
      const h = 14 + r() * 20, w = 4 + r() * 5, z = -38 - r() * 8;
      towers.push(matrix(x, h / 2 - 1, z, 0, w, h, 4), matrix(x + w * 0.2, h - 0.5, z, 0, w * 0.4, 5, 3));
      for (let k = 0; k < 3; k++) if (r() < 0.55) lit.push(new THREE.Vector3(x + (r() - 0.5) * w * 0.7, 4 + r() * (h - 6), z + 2.1));
    }
    this.scatter(column, mat, cols);
    this.scatter(arch, mat, arches);
    this.scatter(lintel, mat, beams);
    this.scatter(new THREE.BoxGeometry(1, 1, 1), mat, towers);
    this.scatter(new THREE.PlaneGeometry(0.34, 0.8), new THREE.MeshBasicMaterial({ color: 0xc59a5e, fog: false, transparent: true, opacity: 0.7 }), lit.map((p) => matrix(p.x, p.y, p.z, 0, 1)));
  }

  /** The ribs of something very large, grown over with reeds. */
  private hollow(wood: THREE.Material) {
    const r = rng(23), bone = new THREE.MeshStandardMaterial({ color: this.t.stone, map: painted(37, 160, 90, 3), roughness: 1 });
    const rib = new THREE.TorusGeometry(7, 0.5, 7, 26, Math.PI * 1.05), p = rib.attributes.position;
    for (let i = 0; i < p.count; i++) {
      // Taper toward the tips.
      const a = Math.atan2(p.getY(i), p.getX(i)), k = 0.35 + 0.9 * Math.sin(Math.min(Math.PI, Math.max(0, a)));
      const cx = Math.cos(a) * 7, cy = Math.sin(a) * 7;
      p.setXYZ(i, cx + (p.getX(i) - cx) * k, (cy + (p.getY(i) - cy) * k) * 1.35, p.getZ(i) * k);
    }
    rib.computeVertexNormals();
    const ribs: THREE.Matrix4[] = [];
    for (const [z, s, gap] of [[-11, 0.8, 21], [-20, 1.2, 17], [-33, 1.8, 20]] as const) {
      for (let x = this.x0; x < this.x1; x += gap * (0.8 + r() * 0.5)) for (let k = 0; k < 4; k++) ribs.push(matrix(x + k * 3 * s, -1.4, z - k * 0.8, 1.05 + k * 0.05, s * (1 - Math.abs(k - 1.5) * 0.09), s * (1 - Math.abs(k - 1.5) * 0.12), s, (r() - 0.5) * 0.1));
    }
    this.scatter(rib, bone, ribs);
    this.trees(wood, false, 0.45);
    const reed = mergeGeometries(Array.from({ length: 7 }, (_, i) => {
      const h = 1.6 + r() * 2.4;
      return new THREE.CylinderGeometry(0.012, 0.035, h, 3).translate(0, h / 2, 0).rotateZ((r() - 0.5) * 0.35).translate((i - 3) * 0.16, 0, (r() - 0.5) * 0.5);
    }))!;
    const reeds: THREE.Matrix4[] = [];
    for (let i = 0; i < (this.x1 - this.x0) * 3; i++) reeds.push(matrix(this.x0 + r() * (this.x1 - this.x0), -0.4, -5.4 - r() * r() * 22, r() * 6, 0.8 + r() * 0.7));
    this.scatter(reed, wood, reeds);
  }

  private sun(s: NonNullable<Theme['sun']>) {
    const halo = glow(), add = (size: number, opacity: number, color: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: halo, color, transparent: true, opacity, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.position.set(0, s.y, -60);
      m.userData.follow = s;
      this.group.add(m);
    };
    add(s.size * 5, 0.45, 0xff7a45);
    add(s.size * 1.7, 0.7, s.color);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(s.size * 0.32, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(s.color).multiplyScalar(1.5), fog: false }));
    disc.position.set(0, s.y, -61);
    disc.userData.follow = s;
    this.group.add(disc);
  }

  private floor() {
    const mat = new THREE.MeshStandardMaterial({ color: this.t.earth, roughness: 1 });
    const w = this.x1 - this.x0 + 40, cx = (this.x0 + this.x1) / 2;
    const g = new THREE.PlaneGeometry(w, 60, 90, 24).rotateX(-Math.PI / 2);
    const p = g.attributes.position, r = rng(5);
    for (let i = 0; i < p.count; i++) p.setY(i, p.getZ(i) > 29.9 ? 0 : (r() - 0.5) * 0.55); // A level near edge, so no crack shows above the pits.
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.position.set(cx, -0.3, -34.5);
    // Closes the view through the pits.
    const deep = new THREE.Mesh(new THREE.PlaneGeometry(w, 18), new THREE.MeshBasicMaterial({ color: new THREE.Color(this.t.hazeHigh).multiplyScalar(0.35), fog: false }));
    deep.position.set(cx, -9.3, -4.5);
    this.group.add(m, deep);
  }

  private grass(color: number) {
    const r = rng(31), blades: number[] = [];
    for (let i = 0; i < 9; i++) {
      const x = (r() - 0.5) * 0.4, z = (r() - 0.5) * 0.2, h = 0.14 + r() * 0.34, w = 0.012 + r() * 0.012, lean = (r() - 0.5) * 0.3;
      blades.push(x - w, 0, z, x + w, 0, z, x + lean, h, z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(blades.map((_, i) => (i % 3 === 1 ? 0.8 : i % 3 === 2 ? 0.6 : 0)), 3));
    const mat = new THREE.MeshStandardNodeMaterial({ color, roughness: 1, side: THREE.DoubleSide });
    const sway = sin(time.mul(1.3).add(positionLocal.x.mul(0.6)).add(float(instanceIndex).mul(0.35))).mul(positionGeometry.y).mul(0.22);
    mat.positionNode = positionLocal.add(vec3(sway, 0, 0));
    const spots: THREE.Matrix4[] = [], quarry = this.t.backdrop === 'quarry';
    for (const s of this.level.ground) {
      for (let i = 0; i < (s.x1 - s.x0) * (quarry ? 4 : 13); i++) {
        const k = 0.6 + r() * 0.9;
        spots.push(matrix(s.x0 + 0.2 + r() * (s.x1 - s.x0 - 0.4), s.top, r() < 0.45 ? 2.9 - r() * 0.7 : -2 + r() * 1.3, r() * 0.8 - 0.4, k));
      }
    }
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
    spots.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  private mist() {
    const tex = cloud(), width = this.x1 - this.x0 + 40;
    const sheets = [
      { z: -4, y: 0.9, h: 4, o: 0.2, v: 0.006 }, { z: -10.5, y: 2, h: 7, o: 0.42, v: 0.004 },
      { z: -20, y: 3, h: 11, o: 0.5, v: -0.003 }, { z: -35, y: 5, h: 17, o: 0.5, v: 0.002 },
      { z: 3.4, y: -0.9, h: 2.6, o: 0.13, v: 0.012 },
    ];
    for (const s of sheets) {
      const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
      mat.color.set(this.t.hazeLow);
      if (s.z > 0) mat.color.multiplyScalar(0.5);
      const u = uv().mul(vec2(width / (s.h * 3.2), 1));
      const a = texture(tex, u.add(vec2(time.mul(s.v), 0))).r;
      const b = texture(tex, u.mul(vec2(0.61, 1)).sub(vec2(time.mul(s.v * 1.6), 0))).r;
      const fade = uv().y.oneMinus().mul(uv().y).mul(4).clamp(0, 1);
      mat.opacityNode = a.mul(0.6).add(b.mul(0.6)).mul(fade).mul(s.o);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(width, s.h), mat);
      m.position.set((this.x0 + this.x1) / 2, s.y, s.z);
      this.group.add(m);
    }
  }

  /** Slanting beams between the trunks. */
  private shafts() {
    const r = rng(61), geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicNodeMaterial({ color: this.t.sun?.color ?? this.t.hazeLow, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const id = float(instanceIndex), across = uv().x.mul(uv().x.oneMinus()).mul(4).pow(1.6), along = uv().y.pow(1.3).mul(uv().y.oneMinus().mul(9).clamp(0, 1));
    mat.opacityNode = across.mul(along).mul(sin(time.mul(0.35).add(id.mul(2.1))).mul(0.3).add(0.7)).mul(this.t.shafts);
    const spots: THREE.Matrix4[] = [];
    for (let x = this.x0; x < this.x1; x += 5 + r() * 9) spots.push(matrix(x, 6.5, -5.2 - r() * 11, 0, 1.4 + r() * 3.4, 21, 1, -0.42 - r() * 0.08));
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
    spots.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  /** Falling or rising specks, moved entirely on the GPU. */
  private weather() {
    const W = {
      ash: { n: 6, w: 0.05, h: 0.05, v: 0.4, sway: 0.5, color: 0xb4aca0, o: 0.8 },
      leaves: { n: 2.2, w: 0.13, h: 0.085, v: 0.75, sway: 1.3, color: 0x8f6a48, o: 1 },
      dust: { n: 7, w: 0.045, h: 0.045, v: 0.14, sway: 1.4, color: 0xf0d6a4, o: 0.7 },
      rain: { n: 13, w: 0.014, h: 0.62, v: 15, sway: 0, color: 0xbfd2de, o: 0.42 },
      motes: { n: 6, w: 0.075, h: 0.075, v: -0.12, sway: 1.1, color: 0xd6eda0, o: 0.95 },
      embers: { n: 9, w: 0.06, h: 0.06, v: -0.9, sway: 0.9, color: 0xffa050, o: 1 },
    }[this.t.weather];
    const span = this.x1 - this.x0, n = Math.round(W.n * span), r = rng(8);
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    mat.color.set(W.color);
    if (this.t.weather === 'embers' || this.t.weather === 'motes') { mat.color.multiplyScalar(1.7); mat.blending = THREE.AdditiveBlending; }
    const id = float(instanceIndex), rnd = id.mul(0.37).fract();
    const fall = time.mul(rnd.mul(0.6).add(0.7)).mul(W.v);
    const y = positionLocal.y.sub(fall).add(4000).mod(18).sub(3);
    const slant = this.t.weather === 'rain' ? positionGeometry.y.mul(0.12) : float(0);
    mat.positionNode = vec3(positionLocal.x.add(sin(time.mul(0.6).add(id)).mul(W.sway)).add(slant), this.t.weather === 'rain' ? y.sub(positionGeometry.y).add(positionGeometry.y) : y, positionLocal.z);
    const flicker = this.t.weather === 'motes' || this.t.weather === 'embers' ? sin(time.mul(2).add(id.mul(3.7))).mul(0.4).add(0.6) : float(1);
    mat.opacityNode = texture(glow(), uv()).a.mul(id.mul(0.71).fract().mul(0.6).add(0.3)).mul(flicker).mul(W.o);
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(W.w, W.h), mat, n);
    for (let i = 0; i < n; i++) mesh.setMatrixAt(i, new THREE.Matrix4().setPosition(this.x0 + r() * span, r() * 18, -8 + r() * 13));
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  update(camera: THREE.Camera, time: number) {
    for (const o of this.group.children) if (o.userData.swing !== undefined) o.rotation.z = Math.sin(time * 0.75 + o.userData.swing) * 0.11;
    // The sun sits at the horizon and never gets closer.
    for (const o of this.group.children) if (o.userData.follow) o.position.x = camera.position.x + 11 - camera.position.x * 0.05;
  }
}
