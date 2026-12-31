import * as THREE from 'three/webgpu';
import { texture, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import { damp, lerp, rng, smooth } from '../core/math';
import type { ShadeDef, SimState } from '../sim/types';
import { cloud, glow, keeper, painted } from './textures';

interface Mourner { root: THREE.Group; body: THREE.Group; head: THREE.Group; arms: THREE.Mesh[]; staff: THREE.Group; turn: number; gait: number }
interface Shade { ghost: THREE.Sprite; root: THREE.Group; body: THREE.Group; legs: THREE.Mesh[]; eyes: THREE.Sprite[]; size: number; turn: number; gait: number }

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

  /** A low, many-legged shape with two white eyes. */
  private shade(seed: number): Shade {
    const r = rng(seed + 90), black = new THREE.MeshStandardMaterial({ color: 0x060607, roughness: 0.55 });
    const root = new THREE.Group(), body = new THREE.Group();
    const g = new THREE.SphereGeometry(0.4, 18, 14), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + Math.sin(x * 21 + seed) * Math.sin(z * 19) * 0.1 + (y > 0 ? Math.max(0, Math.sin(x * 14)) * 0.22 : 0);
      p.setXYZ(i, x * 1.35 * n, y * 0.78 * n, z * n);
    }
    g.computeVertexNormals();
    body.add(new THREE.Mesh(g, black));
    for (let i = 0; i < 7; i++) {
      const s = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.4 + r() * 0.3, 5), black);
      s.position.set(-0.4 + i * 0.12, 0.3, (r() - 0.5) * 0.3);
      s.rotation.z = 0.5 + r() * 0.5;
      body.add(s);
    }
    const eyes = [0.12, -0.12].map((z) => {
      const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.halo, color: new THREE.Color(2.4, 2.6, 2.6), transparent: true, depthWrite: false, fog: false }));
      e.scale.setScalar(0.17);
      e.position.set(0.5, 0.06, z + 0.12);
      body.add(e);
      return e;
    });
    const legs = Array.from({ length: 8 }, (_, i) => {
      const geo = new THREE.CylinderGeometry(0.035, 0.01, 0.75, 4).translate(0, -0.34, 0);
      const l = new THREE.Mesh(geo, black);
      l.position.set(-0.36 + (i % 4) * 0.24, 0.42, i < 4 ? 0.2 : -0.2);
      root.add(l);
      return l;
    });
    body.position.y = 0.48;
    root.add(body);
    // What it used to be, seen for a moment when the light touches it.
    const ghost = new THREE.Sprite(new THREE.SpriteMaterial({ map: keeper(seed), color: 0xd8dcc8, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    ghost.scale.set(0.95, 1.9, 1);
    this.group.add(root, ghost);
    return { ghost, root, body, legs, eyes, size: 1, turn: 1, gait: r() * 6 };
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
      v.size = damp(v.size, h.lit ? 0.62 : h.hunting ? 1.18 : 1, 6, dt);
      v.turn = damp(v.turn, (s.player.x > h.x ? 1 : -1) * (h.lit ? -1 : 1), 9, dt);
      v.gait += speed * dt * 5;
      v.root.position.set(x, h.y, -0.15 + (i % 2) * 0.3);
      v.root.scale.set(v.size * (v.turn < 0 ? -1 : 1) * Math.max(0.3, Math.abs(v.turn)), v.size, v.size);
      v.body.position.y = 0.48 + Math.sin(v.gait * 2) * 0.05 + Math.sin(s.time * 2 + i) * 0.02;
      v.body.rotation.z = h.hunting ? -0.16 : 0.03;
      v.legs.forEach((l, k) => { l.rotation.set(k < 4 ? -0.5 : 0.5, 0, Math.sin(v.gait + k * 1.9) * 0.55 + ((k % 4) - 1.5) * 0.3); });
      const blink = Math.sin(s.time * 1.1 + i * 2) > 0.985 ? 0.02 : h.lit ? 0.09 : h.hunting ? 0.25 : 0.17;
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
