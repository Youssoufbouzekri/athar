import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { texture, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import { damp, lerp, rng, smooth } from '../core/math';
import type { ShadeDef, SimState } from '../sim/types';
import { cloud, glow, keeper, painted } from './textures';

interface Mourner { root: THREE.Group; body: THREE.Group; head: THREE.Group; arms: THREE.Mesh[]; staff: THREE.Group; turn: number; gait: number }
interface Shade { ghost: THREE.Sprite; root: THREE.Group; body: THREE.Group; legs: THREE.Mesh[]; jaws: THREE.Mesh[]; feelers: THREE.Mesh[]; eyes: THREE.Sprite[]; fled: number; turn: number; gait: number }
const UP = new THREE.Vector3(0, 1, 0);
/** A tapering limb through the given points, as one piece of geometry. */
function limb(points: [number, number, number][], radii: number[]) {
  const parts = points.slice(1).map((to, i) => {
    const a = new THREE.Vector3(...points[i]), d = new THREE.Vector3(...to).sub(a), len = d.length();
    const g = new THREE.CylinderGeometry(radii[i + 1], radii[i], len, 5).translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
    return g.translate(a.x, a.y, a.z);
  });
  return mergeGeometries(parts);
}
/** An ellipsoid, optionally grooved along its length like a wing case. */
function shell(x: number, y: number, rx: number, ry: number, rz: number, grooves = 0) {
  const g = new THREE.SphereGeometry(1, 32, 22), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
    const seam = py > 0 ? Math.max(0, 1 - Math.abs(pz) * 14) * 0.07 : 0;
    const n = 1 - seam - (py > -0.2 && grooves ? Math.max(0, Math.sin(Math.atan2(pz, py) * grooves)) * 0.035 : 0);
    p.setXYZ(i, px * rx * n, py * ry * n, pz * rz * n);
  }
  g.computeVertexNormals();
  return g.translate(x, y, 0);
}

/** Things that live in the dark: the shades, and the wall of night in the chase. */
export class Dangers {
  readonly group = new THREE.Group();
  private shades: (Shade | null)[] = [];
  private mourners: (Mourner | null)[] = [];
  /** How much of the Night is left. */
  readonly veil = uniform(1);
  private night?: THREE.Group;
  private halo = glow();

  constructor(defs: ShadeDef[], chase: boolean) {
    defs.forEach((d, i) => { this.shades.push(d.kind === 'mourner' ? null : this.shade(i)); this.mourners.push(d.kind === 'mourner' ? this.mourner() : null); });
    if (chase) this.group.add((this.night = this.wave()));
  }

  /** A big black beetle: wing cases, a shield, a head with pincers and feelers, six jointed legs. */
  private shade(seed: number): Shade {
    const r = rng(seed + 90);
    const black = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.24, metalness: 0.55 });
    const matt = new THREE.MeshStandardMaterial({ color: 0x070708, roughness: 0.6 });
    const root = new THREE.Group(), body = new THREE.Group();
    const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => { const o = new THREE.Mesh(g, m); o.castShadow = true; to.add(o); return o; };
    // Wing cases, shield and head are one mesh, to keep the draw count low.
    add(mergeGeometries([shell(-0.22, 0.05, 0.42, 0.25, 0.3, 11), shell(0.23, 0.02, 0.17, 0.17, 0.23), shell(0.43, -0.02, 0.12, 0.11, 0.14)]), black, body);
    const jaws = [1, -1].map((side) => {
      const j = add(limb([[0, 0, 0], [0.12, -0.01, side * 0.07], [0.21, -0.02, side * 0.01]], [0.03, 0.02, 0.004]), matt, body);
      j.position.set(0.5, -0.05, side * 0.05);
      return j;
    });
    const feelers = [1, -1].map((side) => {
      const f = add(limb([[0, 0, 0], [0.09, 0.17, side * 0.08], [0.3, 0.22, side * 0.15]], [0.014, 0.011, 0.007]), matt, body);
      f.position.set(0.47, 0.05, side * 0.07);
      return f;
    });
    const eyes = [1, -1].map((side) => {
      const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.halo, color: new THREE.Color(2.4, 2.6, 2.6), transparent: true, depthWrite: false, fog: false }));
      e.position.set(0.52, 0.02, side * 0.13);
      body.add(e);
      return e;
    });
    // Three a side: thigh up to the knee, shin down to the ground, then a small foot.
    const legs = [1, -1].flatMap((side) => [[0.27, 0.24], [0.1, 0.02], [-0.08, -0.27]].map(([hip, reach]) => {
      const l = add(limb([[0, 0, 0], [reach * 0.5, 0.13, side * 0.19], [reach, -0.31, side * 0.3], [reach + 0.09, -0.33, side * 0.33]], [0.045, 0.032, 0.014, 0.007]), matt, root);
      l.position.set(hip, 0.33, side * 0.13);
      return l;
    }));
    body.position.y = 0.4;
    root.add(body);
    // What it used to be, seen for a moment when the light touches it.
    const ghost = new THREE.Sprite(new THREE.SpriteMaterial({ map: keeper(seed), color: 0xd8dcc8, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    ghost.scale.set(0.95, 1.9, 1);
    this.group.add(root, ghost);
    return { ghost, root, body, legs, jaws, feelers, eyes, fled: 0, turn: 1, gait: r() * 6 };
  }

  /** A keeper who never stopped looking for the light. Tall, bent and slow, with an empty hook on its staff. */
  private mourner(): Mourner {
    const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), weave = painted(14, 165, 110, 2);
    const cloth = new THREE.MeshStandardMaterial({ color: 0x10120f, map: weave, bumpMap: weave, roughness: 1, side: THREE.DoubleSide }), black = new THREE.MeshBasicMaterial({ color: 0x020202 }), iron = new THREE.MeshStandardMaterial({ color: 0x3a3630, roughness: 0.6, metalness: 0.4 });
    const robe = new THREE.CylinderGeometry(0.2, 0.62, 1.75, 26, 9, true), p = robe.attributes.position, r = rng(5);
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), low = 0.5 - p.getY(i) / 1.75, k = 1 + Math.sin(a * 9) * 0.1 * low; p.setXYZ(i, p.getX(i) * k + (1 - low) * 0.14, p.getY(i) - (low > 0.98 ? r() * 0.16 - 0.12 : 0), p.getZ(i) * k * 0.8); }
    robe.computeVertexNormals();
    const put = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D, x: number, y: number, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; to.add(o); return o; };
    put(robe, cloth, body, 0, 0.9);
    put(new THREE.SphereGeometry(0.34, 18, 12).scale(1.15, 0.75, 1), cloth, body, 0.16, 1.68);
    put(new THREE.SphereGeometry(0.27, 20, 16, Math.PI + 0.75, Math.PI * 2 - 1.5).scale(1, 1.32, 0.95), cloth, head, 0, 0);
    put(new THREE.SphereGeometry(0.225, 16, 12), black, head, 0.01, -0.01);
    for (const z of [-0.075, 0.075]) { const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.halo, color: new THREE.Color(0.9, 1.1, 0.8), transparent: true, depthWrite: false, fog: false })); e.scale.setScalar(0.1); e.position.set(0.24, 0, z); head.add(e); }
    head.position.set(0.44, 1.86, 0);
    const arms = [0.24, -0.24].map((z) => { const a = put(new THREE.CylinderGeometry(0.075, 0.13, 0.95, 9).translate(0, -0.42, 0), cloth, body, 0.26, 1.62, z); return a; });
    const staff = new THREE.Group();
    put(new THREE.CylinderGeometry(0.025, 0.032, 2.5, 7), iron, staff, 0, 0.95);
    put(new THREE.TorusGeometry(0.16, 0.022, 6, 16, 4), iron, staff, 0.14, 2.2).rotation.z = -0.6;
    staff.position.set(0.68, 0.25, 0.3);
    body.add(head, staff);
    root.add(body);
    this.group.add(root);
    return { root, body, head, arms, staff, turn: -1, gait: 0 };
  }

  private drawMourner(dt: number, v: Mourner, h: SimState['shades'][number], x: number, time: number) {
    const speed = Math.abs(h.x - h.prevX) * 60;
    v.turn = damp(v.turn, h.dir, 5, dt);
    v.gait += speed * dt * 2.3;
    v.root.position.set(x, h.y, 0.1);
    v.root.rotation.y = v.turn > 0 ? (1 - v.turn) * 1.5 : Math.PI + (-1 - v.turn) * 1.5;
    v.body.position.y = Math.abs(Math.sin(v.gait)) * 0.06;
    v.body.rotation.z = -0.07 - Math.sin(v.gait * 2) * 0.035;
    // It bows over the lantern when it reaches it.
    const bow = h.lit && speed < 0.05 ? 1 : 0;
    v.head.rotation.z = damp(v.head.rotation.z, -0.2 - bow * 0.5, 3, dt) + Math.sin(time * 0.9) * 0.003;
    v.head.position.y = damp(v.head.position.y, 1.86 - bow * 0.2, 3, dt);
    v.arms.forEach((a, i) => (a.rotation.z = damp(a.rotation.z, h.hunting ? 1.25 : bow ? 0.9 : 0.35, 4, dt) + Math.sin(v.gait + i * 2) * 0.012));
    v.staff.position.y = 0.25 + Math.max(0, Math.sin(v.gait * 2)) * 0.09;
  }

  /** Layered curtains of darkness with a torn leading edge and watching eyes. */
  private wave() {
    const g = new THREE.Group(), tex = cloud(14), r = rng(44);
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
      mat.colorNode = vec3(0.004, 0.003, 0.004);
      const u = uv(), drift = time.mul(0.11 + i * 0.025);
      const n = texture(tex, u.mul(vec2(1.4, 1.1)).add(vec2(drift.negate(), i * 0.31))).r.add(texture(tex, u.mul(vec2(3.1, 2.7)).add(vec2(drift.mul(-1.7), i * 0.17))).r.mul(0.5));
      mat.opacityNode = u.x.oneMinus().mul(2.6).add(n.mul(1.5)).sub(0.75).clamp(0, 1).mul(u.x.oneMinus().mul(11).sub(n.mul(0.9)).clamp(0, 1)).mul(u.y.mul(u.y.oneMinus()).mul(14).clamp(0, 1)).mul(this.veil);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(34, 30), mat);
      m.position.set(-15.4 + i * 0.5, 4, -1.9 + i * 1.15);
      m.renderOrder = 5 + i;
      g.add(m);
    }
    for (let i = 0; i < 11; i++) for (const d of [0, 0.34]) {
      const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.halo, color: new THREE.Color(2.4, 1.1, 0.6), transparent: true, depthWrite: false, fog: false }));
      e.position.set(-0.9 - r() * 5 + d, 0.6 + i * 0.75, 3.2);
      e.scale.setScalar(0.2);
      e.renderOrder = 12;
      e.userData.blink = r() * 9;
      if (d) { const prev = g.children.at(-1)!; e.position.set(prev.position.x + d, prev.position.y, 3.2); e.userData.blink = prev.userData.blink; }
      g.add(e);
    }
    return g;
  }

  update(dt: number, s: SimState, alpha: number) {
    s.shades.forEach((h, i) => {
      const x = lerp(h.prevX, h.x, alpha), m = this.mourners[i], v = this.shades[i];
      if (m) this.drawMourner(dt, m, h, x, s.time);
      if (!v) return;
      const ghost = v.ghost.material;
      ghost.opacity = damp(ghost.opacity, h.lit ? 0.11 + Math.sin(s.time * 13 + i) * 0.03 : 0, h.lit ? 7 : 3, dt);
      v.ghost.position.set(x, h.y + 1.05, -0.5);
      const speed = Math.abs(h.x - h.prevX) * 60;
      // Face the way it runs from light; otherwise face him when close. Held briefly so it cannot flicker at the light's edge.
      v.fled = h.lit ? 0.35 : Math.max(0, v.fled - dt);
      const side = s.player.x > h.x ? 1 : -1, close = Math.abs(s.player.x - h.x) < 10;
      v.turn = damp(v.turn, v.fled > 0 ? -side : close ? side : h.dir, 14, dt);
      v.gait += speed * dt * 8;
      v.root.position.set(x, h.y, -0.15 + (i % 2) * 0.3);
      // It turns around instead of mirroring, and stays one size whatever it is doing.
      v.root.rotation.y = (1 - v.turn) * (Math.PI / 2);
      const moving = Math.min(1, speed / 1.5);
      v.body.position.y = 0.4 + Math.abs(Math.sin(v.gait)) * 0.025 * moving + Math.sin(s.time * 2 + i) * 0.008;
      v.body.rotation.z = h.hunting ? -0.1 : 0.04;
      // Two sets of three legs take turns, as insects do.
      v.legs.forEach((l, k) => {
        const step = v.gait + (((k % 3) + (k < 3 ? 0 : 1)) % 2) * Math.PI;
        l.rotation.z = Math.sin(step) * 0.38 * moving;
        l.position.y = 0.33 + Math.max(0, Math.cos(step)) * 0.09 * moving;
      });
      v.jaws.forEach((j, k) => (j.rotation.y = (k ? 1 : -1) * (h.hunting ? 0.3 + Math.sin(s.time * 14 + i) * 0.22 : 0.04)));
      v.feelers.forEach((f, k) => (f.rotation.z = Math.sin(s.time * (h.hunting ? 11 : 3) + k * 2 + i) * 0.14));
      const blink = Math.sin(s.time * 1.1 + i * 2) > 0.985 ? 0.02 : h.lit ? 0.07 : h.hunting ? 0.17 : 0.12;
      v.eyes.forEach((e) => e.scale.setScalar(blink));
    });
    if (this.night) {
      const e = s.ending, since = e && e.lit >= 0 ? e.t - e.lit : -1;
      if (e) {
        // It comes for the last light, reaches it, and comes apart.
        const x = s.lantern.placed ? s.lantern.pos.x : s.player.x;
        this.night.visible = since > 1.2 && this.veil.value > 0.01;
        this.night.position.set(x - 26 + 25 * smooth((since - 1.4) / 5.4), s.player.y * 0.5 + 3, 0);
        this.veil.value = since < 7 ? 1 : Math.max(0, 1 - (since - 7) / 3.2);
      } else {
        this.veil.value = 1;
        this.night.visible = s.chase.x > s.player.x - 40;
        this.night.position.set(s.chase.x, s.player.y * 0.5, 0);
      }
      for (const o of this.night.children) if (o.userData.blink !== undefined) o.scale.setScalar(Math.sin(s.time * 1.7 + o.userData.blink) > 0.93 ? 0.01 : 0.2 * this.veil.value);
    }
  }
}
