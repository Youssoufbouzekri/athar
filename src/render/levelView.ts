import * as THREE from 'three/webgpu';
import { damp, lerp, rng, smooth } from '../core/math';
import { TUNING as T } from '../sim/tuning';
import type { Box, LampDef, LevelDef, LightKind, SimState, SolidDef } from '../sim/types';
import { Props } from './props';
import { cracks, fieldstone, glow, masonry, painted, plaster, roots, strata } from './textures';
import { PALETTE, type Theme } from './themes';

/** Box with slightly uneven edges and world-scaled UVs. The top stays flat, so feet always meet the ground. */
export function rough(w: number, h: number, d: number, amount: number, seed: number, uvScale = 0.3) {
  const seg = (n: number) => Math.max(1, Math.min(60, Math.round(n / 0.4)));
  const g = new THREE.BoxGeometry(w, h, d, seg(w), Math.min(20, seg(h)), seg(d));
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  const wob = (a: number, b: number, c: number) => Math.sin(a * 5.1 + seed) * Math.sin(b * 4.3 + seed * 2) + Math.sin(c * 6.7 + a * 3.1);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, x * uvScale, z * uvScale);
    else if (Math.abs(n.getX(i)) > 0.5) uv.setXY(i, z * uvScale, y * uvScale);
    else uv.setXY(i, x * uvScale, y * uvScale);
    const cut = Math.min(1, Math.max(0, wob(x, y, z) * 0.5 + 0.5)) * amount * 2;
    const ex = w / 2 - Math.abs(x) < 0.01, ez = d / 2 - Math.abs(z) < 0.01;
    p.setXYZ(i, ex ? x - Math.sign(x) * cut : x, y, ez ? z - Math.sign(z) * cut : z);
  }
  g.computeVertexNormals();
  return g;
}

/** The solid parts of a level: ground, walls, stones, and everything that moves on rails. */
export class LevelView {
  readonly group = new THREE.Group();
  private blocks: THREE.Object3D[] = [];
  private movers: THREE.Object3D[] = [];
  private gates: THREE.Object3D[] = [];
  private plates: { top: THREE.Object3D; line: THREE.MeshBasicMaterial; level: number }[] = [];
  private lamps: { root: THREE.Group; light: THREE.PointLight; glass: THREE.MeshBasicMaterial; halo: THREE.Sprite; level: number }[] = [];
  private cairns: { flame: THREE.MeshBasicMaterial; halo: THREE.Sprite; level: number }[] = [];
  private embers: THREE.Group[] = [];
  private marks = new THREE.Group();
  private markMat = new THREE.MeshBasicMaterial({ color: 0xff9a30, transparent: true, fog: false, depthWrite: false });
  private blob: THREE.Mesh;
  private gateHalo!: THREE.Sprite;
  private halo = glow();
  private style: Theme['wall'] = 'brick';
  private levers: { arm: THREE.Group; level: number }[] = [];
  private crumbles: THREE.Group[] = [];
  private props: Props;
  private sheen: THREE.Mesh[] = [];
  private stone: THREE.MeshStandardMaterial;
  private smooth: THREE.MeshStandardMaterial;
  private earth: THREE.MeshStandardMaterial;
  private metal = new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.6, metalness: 0.4 });
  private rings: Record<LightKind, THREE.MeshBasicMaterial> = {
    lantern: new THREE.MeshBasicMaterial({ color: 0xe07c28 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xb9d6e8 }),
  };

  constructor(private readonly level: LevelDef, t: Theme) {
    const bricks = { brick: () => masonry(3, t.courses), fieldstone, strata, plaster, roots, charred: () => masonry(9, t.courses) }[t.wall]();
    this.stone = new THREE.MeshStandardMaterial({ color: t.stone, map: bricks, bumpMap: bricks, bumpScale: t.wall === 'roots' ? 4 : 2.5, roughness: 0.95 });
    if (t.wall === 'charred') Object.assign(this.stone, { emissive: new THREE.Color(0.55, 0.11, 0.015), emissiveMap: cracks() });
    this.style = t.wall;
    const plain = painted(4, 150, 110);
    this.smooth = new THREE.MeshStandardMaterial({ color: t.stone, map: plain, bumpMap: plain, bumpScale: 1.5, roughness: 0.95 });
    const soil = painted(11, 140, 130);
    this.earth = new THREE.MeshStandardMaterial({ color: t.earth, map: soil, bumpMap: soil, bumpScale: t.wet ? 0.7 : 2, roughness: t.wet ? 0.3 : 1 });
    if (t.wet) this.shine();

    for (const g of level.ground) {
      const m = this.add(rough(g.x1 - g.x0, 14, 7.6, 0.12, g.x0), g.top > 2 ? this.stone : this.earth, (g.x0 + g.x1) / 2, g.top - 7, -0.8);
      m.receiveShadow = true;
      // Raised ground is masonry with earth on top.
      if (g.top > 2) this.add(rough(g.x1 - g.x0 + 0.06, 0.16, 7.7, 0.05, g.x0 + 1), this.earth, (g.x0 + g.x1) / 2, g.top - 0.075, -0.8).receiveShadow = true;
    }
    this.props = new Props(level.props ?? [], t);
    this.group.add(this.props.group);
    for (const l of level.levers ?? []) this.lever(l.x, l.y);
    for (const c of level.crumbles ?? []) this.crumble(c.x0, c.x1, c.top);
    level.walls.forEach((w, i) => this.wall(w, i));
    level.solids.forEach((s, i) => this.solid(s, i));
    for (const b of level.movables ?? []) {
      const m = this.add(rough(b.w, b.h, b.d, 0.02, 2, 0.6), this.smooth, b.x, b.y, 0);
      m.castShadow = m.receiveShadow = true;
      if (b.casts) this.ring(m, b, b.casts);
      else this.bands(m, b);
      this.blocks.push(m);
    }
    for (const b of level.movers ?? []) this.movers.push(this.hanging(b, b.casts, 5));
    level.checkpoints.slice(1).forEach((c) => this.cairn(c.x, c.y));
    for (const g of level.gates ?? []) {
      const m = this.add(rough(g.w, g.h, 3.6, 0.02, 5, 0.3), this.smooth, g.x, g.y + g.h / 2, 0);
      m.receiveShadow = m.castShadow = true;
      this.gates.push(m);
      for (const z of [-2, 2]) this.add(rough(1, g.h * 2 + 0.3, 0.5, 0.05, z, 0.3), this.stone, g.x, g.y + g.h, z);
      this.add(rough(1.3, 0.7, 4.8, 0.05, 9, 0.3), this.stone, g.x, g.y + g.h * 2 + 0.45, 0);
    }
    for (const p of level.plates ?? []) {
      this.add(rough(p.w + 0.35, 0.1, 1.7, 0.02, 1, 0.6), this.metal, p.x, p.y + 0.005, 0);
      const top = this.add(new THREE.BoxGeometry(p.w, 0.09, 1.3), this.smooth, p.x, p.y + 0.09, 0);
      const line = new THREE.MeshBasicMaterial({ color: 0xb9d6e8 });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(p.w * 0.8, 0.025, 0.02), line);
      strip.position.z = 0.66;
      top.add(strip);
      this.plates.push({ top, line, level: 0 });
    }
    for (const l of level.lamps ?? []) this.lamp(l);
    for (const e of level.embers) this.ember(e.x, e.y);
    for (const k of level.marks ?? []) {
      const ring = this.add(new THREE.RingGeometry(0.51, 0.63, 36).rotateX(-Math.PI / 2), this.markMat, k.x, k.y + 0.03, 0.35);
      const dot = this.add(new THREE.CircleGeometry(0.1, 20).rotateX(-Math.PI / 2), this.markMat, k.x, k.y + 0.03, 0.35);
      this.marks.add(ring, dot);
    }
    this.pebbles();
    const last = level.ground.at(-1)!;
    this.exit(level.ending?.ring ?? level.finishX + 3.2, last.top, t);
    this.blob = this.add(new THREE.PlaneGeometry(1.1, 0.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, map: this.halo, transparent: true, opacity: 0.9, depthWrite: false, fog: false }), 0, 0, 0);
    this.group.add(this.marks);
  }

  private add(g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    return mesh;
  }

  private sprite(color: number, scale: number, opacity: number) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.halo, color, transparent: true, opacity, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    s.scale.setScalar(scale);
    return s;
  }

  private wall(w: LevelDef['walls'][number], seed: number) {
    const touches = (x: number) => this.level.walls.some((o) => o !== w && (Math.abs(o.x0 - x) < 0.01 || Math.abs(o.x1 - x) < 0.01));
    const openL = !touches(w.x0), openR = !touches(w.x1);
    const r = rng(seed + 40), shape = new THREE.Shape();
    shape.moveTo(w.x0, -13);
    let x = w.x0;
    while (x < w.x1) {
      // Ragged at open ends, always above the height a shadow can reach in between.
      const end = Math.min(1, openL ? (x - w.x0) / 4 : 1, openR ? (w.x1 - x) / 4 : 1);
      const base = lerp(w.top - 5.6, w.top + 0.1, end);
      if (this.style === 'roots') {
        // Grown, not built: a soft uneven crest.
        shape.lineTo(x, base + 0.5 + Math.sin(x * 1.9) * 0.3 + Math.sin(x * 4.7 + 1) * 0.16 + r() * 0.12);
        x += 0.22;
        continue;
      }
      const chunk = this.style === 'strata' ? 2.4 : this.style === 'fieldstone' ? 0.45 : 1, y = base + r() * 1.1;
      const step = (0.7 + r() * 1.5) * chunk;
      shape.lineTo(x, y);
      x = Math.min(w.x1, x + step);
      shape.lineTo(x, y - r() * (this.style === 'fieldstone' ? 0.4 : 0.15));
    }
    shape.lineTo(w.x1, -13);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.9, bevelEnabled: false });
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.2, uv.getY(i) * 0.2);
    this.add(g, this.stone, 0, 0, T.wallZ - 0.9).receiveShadow = true;
  }

  private solid(s: SolidDef, i: number) {
    if (s.kind === 'hung') { this.hanging(s, s.casts!, 4); return; }
    if (s.kind === 'plank') { this.walkway(s); return; }
    let mesh: THREE.Mesh;
    if (s.kind === 'log') {
      const g = new THREE.CylinderGeometry(s.h / 2, s.h / 2 + 0.05, s.d, 14, 6).rotateX(Math.PI / 2).scale(1.2, 1, 1);
      mesh = this.add(g, new THREE.MeshStandardMaterial({ color: 0x55493e, map: painted(6, 140, 150, 3), roughness: 1 }), s.x, s.y, 0);
      // The collider is a flat box: fill the corners with packed earth.
      this.add(rough(s.w, s.h * 0.55, s.d * 0.9, 0.015, 7), this.earth, s.x, s.y - s.h * 0.23, 0).receiveShadow = true;
    } else {
      const big = s.kind === 'cliff' || s.kind === 'ruin';
      if (s.kind === 'ruin') this.lip(s.x - s.w / 2, s.x + s.w / 2, s.y + s.h / 2, s.d);
      mesh = this.add(rough(s.w, s.h, s.d, s.kind === 'rock' ? 0.16 : big ? 0.1 : 0.02, i, big ? 0.2 : 0.6), big ? this.stone : this.smooth, s.x, s.y, 0);
      if (s.casts) this.ring(mesh, s, s.casts);
    }
    mesh.receiveShadow = true;
    mesh.castShadow = s.kind !== 'cliff';
  }

  /** A worn, pale edge: hands have been here before. */
  private lip(x0: number, x1: number, top: number, d: number) {
    const m = new THREE.MeshStandardMaterial({ color: 0xc9bfae, roughness: 0.9 });
    for (const x of [x0 + 0.05, x1 - 0.05]) this.add(rough(0.16, 0.07, d * 0.96, 0.012, x, 0.6), m, x, top - 0.025, 0);
  }

  /** Boards on ropes. */
  private walkway(s: SolidDef) {
    const grain = painted(6, 140, 150, 3), wood = new THREE.MeshStandardMaterial({ color: 0x5b4e41, map: grain, bumpMap: grain, bumpScale: 1.5, roughness: 1 }), n = Math.round(s.w / 0.42), r = rng(s.x);
    for (let i = 0; i < n; i++) {
      const b = this.add(new THREE.BoxGeometry(0.38, 0.1, s.d * (0.9 + r() * 0.16)), wood, s.x - s.w / 2 + (i + 0.5) * (s.w / n), s.y + s.h / 2 - 0.055, 0);
      b.rotation.set((r() - 0.5) * 0.03, (r() - 0.5) * 0.05, 0);
      b.castShadow = b.receiveShadow = true;
    }
    for (const z of [-s.d * 0.36, s.d * 0.36]) this.add(new THREE.BoxGeometry(s.w, 0.15, 0.13), wood, s.x, s.y - 0.06, z).castShadow = true;
    for (const x of [-s.w * 0.42, s.w * 0.42]) for (const z of [-s.d * 0.4, s.d * 0.4]) this.add(new THREE.CylinderGeometry(0.028, 0.028, 16, 5), this.metal, s.x + x, s.y + 8, z);
    this.lip(s.x - s.w / 2, s.x + s.w / 2, s.y + s.h / 2 + 0.01, s.d * 0.9);
  }

  private lever(x: number, y: number) {
    this.add(rough(0.62, 0.3, 0.32, 0.02, 3, 0.6), this.smooth, x, y + 0.15, 0.36);
    this.add(new THREE.CylinderGeometry(0.17, 0.17, 0.13, 14).rotateX(Math.PI / 2), this.metal, x, y + 0.32, 0.36);
    const arm = new THREE.Group(), brass = new THREE.MeshStandardMaterial({ color: 0xa9824d, roughness: 0.4, metalness: 0.6 });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.4, 8).translate(0, 0.2, 0), this.metal), grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.1, 4, 9), brass);
    grip.position.y = 0.4;
    arm.add(bar, grip);
    arm.position.set(x, y + 0.32, 0.27);
    this.group.add(arm);
    this.levers.push({ arm, level: 0 });
  }

  private crumble(x0: number, x1: number, top: number) {
    const g = new THREE.Group(), n = 4, w = (x1 - x0) / n;
    for (let i = 0; i < n; i++) for (const z of [-0.85, 0.85]) {
      const m = new THREE.Mesh(rough(w - 0.03, 0.5, 1.66, 0.04, i + z, 0.6), this.smooth);
      m.position.set(-((x1 - x0) / 2) + (i + 0.5) * w, -0.25, z);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    g.position.set((x0 + x1) / 2, top, 0);
    this.group.add(g);
    this.crumbles.push(g);
  }

  /** Streaks of light on wet ground, under every light. */
  private shine() {
    const n = 1 + (this.level.lamps?.length ?? 0);
    for (let i = 0; i < n; i++) {
      const m = this.add(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.halo, color: i ? PALETTE.pale : PALETTE.amber, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), 0, 0, 1.4);
      m.scale.set(0.8, 1, 5);
      this.sheen.push(m);
    }
  }

  /** A stone on two chains, behind the path. */
  private hanging(b: Box, casts: LightKind, chain: number) {
    const m = this.add(rough(b.w, b.h, b.d, 0.03, b.x, 0.6), this.smooth, b.x, b.y, b.z ?? 0);
    m.castShadow = m.receiveShadow = true;
    this.ring(m, b, casts);
    const len = chain * 3, link = new THREE.CylinderGeometry(0.025, 0.025, len, 5).translate(0, len / 2 + b.h / 2, 0);
    for (const x of [-b.w * 0.38, b.w * 0.38]) {
      const c = new THREE.Mesh(link, this.metal);
      c.position.x = x;
      m.add(c);
    }
    return m;
  }

  /** A ring marks every stone whose shadow can turn solid, in the colour of the light it answers to. */
  private ring(parent: THREE.Mesh, b: Box, kind: LightKind) {
    const mat = this.rings[kind], r = Math.min(b.h, b.w) * 0.24;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.02, 6, 28, Math.PI * 1.55), mat);
    ring.position.z = b.d / 2 + 0.005;
    ring.rotation.z = -0.7;
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.045, 12), mat);
    dot.position.z = b.d / 2 + 0.012;
    parent.add(ring, dot);
  }

  /** Plain weights wear iron bands instead of a ring. */
  private bands(parent: THREE.Mesh, b: Box) {
    for (const x of [-0.36, 0.36]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.13, b.h + 0.03, b.d + 0.03), this.metal);
      m.position.x = x;
      parent.add(m);
    }
  }

  private lamp(l: LampDef) {
    const root = new THREE.Group(), put = (g: THREE.BufferGeometry, m: THREE.Material, dy: number) => { const o = new THREE.Mesh(g, m); o.position.y = dy; root.add(o); return o; };
    root.position.set(l.x, l.y, l.z);
    if (l.dx) {
      // Swings on a long chain.
      put(new THREE.CylinderGeometry(0.02, 0.02, 16, 5).translate(0, 8, 0), this.metal, 0.25);
    } else {
      // The post reaches down to whatever is below.
      put(new THREE.CylinderGeometry(0.05, 0.09, 9, 7), this.metal, -4.68);
      put(new THREE.CylinderGeometry(0.17, 0.09, 0.09, 8), this.metal, -0.16);
    }
    const size = l.wash ? 1.9 : 1;
    put(new THREE.ConeGeometry(0.2 * size, 0.15 * size, 8), this.metal, 0.2 * size);
    const glass = new THREE.MeshBasicMaterial({ color: 0x20262a, fog: false });
    put(new THREE.SphereGeometry(0.115 * size, 12, 10), glass, 0);
    const halo = this.sprite(PALETTE.pale, 2.6 * size, 0), light = new THREE.PointLight(PALETTE.pale, 0, 26, 1.15);
    light.castShadow = true;
    light.shadow.mapSize.set(512, 512);
    light.shadow.camera.near = 0.2;
    light.shadow.camera.far = 26;
    light.shadow.bias = -0.005;
    light.shadow.radius = 2;
    root.add(halo, light);
    this.group.add(root);
    this.lamps.push({ root, light, glass, halo, level: 0 });
  }

  private cairn(x: number, y: number) {
    const g = new THREE.Group(), r = rng(x);
    let h = 0;
    for (let i = 0; i < 4; i++) {
      const s = 0.3 - i * 0.055, t = 0.17 - i * 0.015;
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 1).scale(s, t * 0.62, s * 0.85), this.smooth);
      m.position.set((r() - 0.5) * 0.06, h + t / 2, 0);
      m.rotation.y = r() * 3;
      h += t;
      g.add(m);
    }
    const flame = new THREE.MeshBasicMaterial({ color: 0x1c1712 });
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8).scale(1, 1.5, 1), flame);
    f.position.y = h + 0.07;
    const halo = this.sprite(PALETTE.amber, 2.2, 0);
    halo.position.y = h + 0.08;
    g.add(f, halo);
    g.position.set(x, y, -1.3);
    this.cairns.push({ flame, halo, level: 0 });
    this.group.add(g);
  }

  private ember(x: number, y: number) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0).scale(0.8, 1.35, 0.8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.5, 0.4), fog: false })), this.sprite(PALETTE.amber, 1.5, 0.55));
    g.position.set(x, y, 0);
    this.embers.push(g);
    this.group.add(g);
  }

  private pebbles() {
    const r = rng(55), spots: THREE.Matrix4[] = [], q = new THREE.Quaternion();
    for (const g of this.level.ground) {
      for (let i = 0; i < (g.x1 - g.x0) * 2.2; i++) {
        const front = r() < 0.5, s = 0.05 + r() * r() * 0.24;
        const x = r() < 0.12 ? (r() < 0.5 ? g.x0 + 0.2 : g.x1 - 0.2) : g.x0 + r() * (g.x1 - g.x0);
        q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3));
        spots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, g.top + s * 0.2, front ? 2.0 + r() * 0.6 : -1.9 + r() * 0.8), q, new THREE.Vector3(s * 1.3, s * 0.8, s)));
      }
    }
    const mesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), this.smooth, spots.length);
    spots.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  /** The way out: a broken ring of stone with light behind it. */
  private exit(x: number, y: number, t: Theme) {
    const g = new THREE.Group();
    for (let i = 0; i < 13; i++) {
      if (i === 4) continue;
      const a = -0.25 + (i / 12) * (Math.PI + 0.5);
      const m = new THREE.Mesh(rough(0.95, 0.72, 1, 0.05, i, 0.6), this.smooth);
      m.position.set(Math.cos(a) * 2.9, 1.9 + Math.sin(a) * 2.9, 0);
      m.rotation.z = a;
      g.add(m);
    }
    this.gateHalo = this.sprite(t.sun ? 0xffd2a0 : 0xffb765, 13, 0.75);
    this.gateHalo.position.set(0, 1.9, -1.4);
    g.add(this.gateHalo);
    g.position.set(x, y, -1.2);
    this.group.add(g);
  }

  update(dt: number, s: SimState, alpha: number) {
    const p = s.player;
    this.blob.visible = p.grounded;
    this.blob.position.set(lerp(p.prevX, p.x, alpha), lerp(p.prevY, p.y, alpha) + 0.012, 0);
    this.blob.position.z = p.action && p.action.kind !== 'lever' ? 0.6 : 0;
    this.props.update(s.time);
    this.marks.visible = !s.lantern.placed;
    this.markMat.opacity = 0.65 + Math.sin(s.time * 3.4) * 0.3;
    this.gateHalo.material.opacity = damp(this.gateHalo.material.opacity, s.needsLantern ? 0.2 : 0.75, 3, dt);
    s.movables.forEach((m, i) => this.blocks[i].position.set(lerp(m.prevX, m.x, alpha), lerp(m.prevY, m.y, alpha), 0));
    s.movers.forEach((m, i) => this.movers[i].position.set(lerp(m.prevX, m.x, alpha), lerp(m.prevY, m.y, alpha), m.z ?? 0));
    s.gates.forEach((g, i) => { const d = this.level.gates![i]; this.gates[i].position.y = d.y + d.h / 2 + d.h * 0.92 * smooth(g.open); });
    s.plates.forEach((pl, i) => {
      const v = this.plates[i], d = this.level.plates![i];
      v.level = damp(v.level, pl.down ? 1 : 0, 14, dt);
      v.top.position.y = d.y + 0.09 - v.level * 0.075;
      // A timed plate blinks faster as it runs out.
      const blink = pl.down && pl.left > 0 && pl.left < (d.hold ?? 0) - 0.1 ? 0.55 + 0.45 * Math.sin(20 / (pl.left + 0.8) * 3) : 1;
      v.line.color.setHex(0x3c474e).lerp(new THREE.Color(1.5, 2, 2.4), v.level * blink);
    });
    s.levers.forEach((l, i) => { const v = this.levers[i]; v.level = damp(v.level, l.on ? 1 : 0, 13, dt); v.arm.rotation.z = lerp(0.62, -0.62, v.level); });
    s.crumbles.forEach((c, i) => {
      const g = this.crumbles[i], def = this.level.crumbles![i], shake = c.t && !c.fallen ? 0.035 : 0;
      g.visible = c.y > def.top - 14;
      g.children.forEach((m, k) => {
        const t = Math.max(0, c.t - def.delay);
        m.position.y = -0.25 + (c.y - def.top) * (0.7 + ((k * 5) % 4) * 0.16) + Math.sin(s.time * 70 + k * 2) * shake;
        m.rotation.z = c.fallen ? t * (((k * 3) % 5) - 2) * 0.8 : 0;
      });
    });
    const floor = (x: number, y: number) => this.level.ground.reduce((b, g) => (x > g.x0 && x < g.x1 && g.top <= y + 0.5 ? Math.max(b, g.top) : b), -99);
    this.sheen.forEach((m, i) => {
      const l = i ? s.lamps[i - 1] : null, at = l ?? (s.lantern.placed ? s.lantern.pos : { x: p.x + p.facing * 0.2, y: p.y + 0.4 }), y = floor(at.x, at.y);
      m.position.set(at.x, y + 0.025, 1.2);
      (m.material as THREE.MeshBasicMaterial).opacity = y < -50 ? 0 : (l ? this.lamps[i - 1].level : 1) * (0.33 + Math.sin(s.time * 9 + i) * 0.03);
    });
    s.lamps.forEach((l, i) => {
      const v = this.lamps[i], near = Math.abs(l.x - p.x) < 24;
      v.root.position.x = l.x;
      v.level = damp(v.level, l.on ? 1 : 0, l.on ? 9 : 5, dt);
      v.light.intensity = near ? v.level * (l.wash ? 62 : 27) * (1 + Math.sin(s.time * 13 + i) * 0.02) : 0;
      v.light.shadow.autoUpdate = near && v.level > 0.01;
      v.glass.color.setHex(0x20262a).lerp(new THREE.Color(2.4, 2.9, 3.2), v.level);
      v.halo.material.opacity = v.level * 0.6;
    });
    this.cairns.forEach((c, i) => {
      c.level = damp(c.level, s.checkpoint > i ? 1 : 0, 3, dt);
      c.flame.color.setHex(0x1c1712).lerp(new THREE.Color(3, 1.6, 0.5), c.level);
      c.halo.material.opacity = c.level * (0.42 + Math.sin(s.time * 7 + i) * 0.04);
    });
    this.embers.forEach((e, i) => {
      const def = this.level.embers[i];
      const k = damp(e.scale.x, s.embers[i] ? 0 : 1, 10, dt);
      e.scale.setScalar(Math.max(k, 0.0001));
      e.visible = k > 0.02;
      e.position.y = def.y + Math.sin(s.time * 2 + i) * 0.09 + (1 - k) * 0.7;
      e.children[0].rotation.y = s.time * 1.6;
    });
  }
}
