import * as THREE from 'three/webgpu';
import { clamp, damp, lerp, rng, smooth } from '../../core/math';
import { gaitFor } from '../../sim/gait';
import { TUNING as T } from '../../sim/tuning';
import { painted } from '../textures';
import { PALETTE } from '../themes';
import { Cape } from './cape';
import type { CharacterFrame, CharacterView } from './characterView';
import { aim, solveJoint } from './ik';
import { Ribbon } from './ribbon';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const THIGH = 0.205, SHIN = 0.2, UPPER = 0.165, FORE = 0.165, HIP = 0.45, ANKLE = 0.085;

/** Body targets in his own space: x to his left, y up, z forward. Index 0 is his right side. */
class Pose {
  hipY = HIP; hipZ = 0;
  /** Forward lean, twist and sideways tilt of the upper body. */
  lean = 0; twist = 0; tilt = 0;
  headX = 0; headY = 0;
  hands = [V(), V()];
  feet = [V(), V()];
  toes = [0, 0];
}
type State = 'idle' | 'move' | 'jump' | 'fall' | 'push' | 'hang' | 'climb' | 'mantle' | 'place' | 'pick' | 'lever' | 'dash';
/** Seconds to blend into each state. Urgent moves blend faster. */
const BLEND: Record<State, number> = { idle: 0.15, move: 0.1, jump: 0.05, fall: 0.16, push: 0.12, hang: 0.06, climb: 0.08, mantle: 0.06, place: 0.1, pick: 0.1, lever: 0.1, dash: 0.04 };

/**
 * Athar's body. Every pose is a set of targets for hips, chest, hands and feet; two-bone IK fills in
 * elbows and knees. Hands and feet that touch the world are pinned to it, whatever the blend is doing.
 */
export class AtharRig implements CharacterView {
  readonly root = new THREE.Group();
  readonly loose: THREE.Object3D[];
  private hips = new THREE.Group();
  private torso = new THREE.Group();
  private skirt: THREE.Mesh;
  private head = new THREE.Group();
  private limbs: Record<'thigh' | 'shin' | 'foot' | 'upper' | 'fore' | 'palm', THREE.Group[]> = { thigh: [], shin: [], foot: [], upper: [], fore: [], palm: [] };
  private eyes: THREE.Mesh[] = [];
  private nape = new THREE.Object3D();
  private ribbons: Ribbon[];
  private cape: Cape;

  private state: State = 'idle';
  private stateTime = 0;
  private pose = new Pose();
  private goal = new Pose();
  private from = new Pose();
  private blend = 1;
  /** How firmly each hand and foot is held by something in the world. */
  private handHold = [0, 0];
  private footHold = [0, 0];
  private handAt = [V(), V()];
  private footAt = [V(), V()];
  private turn = 1;
  private depth = 0;
  private dip = 0;
  private dipSpeed = 0;
  private stretch = 0;
  private crouchTouch = 0;
  private callFor = 0;
  private belt = 0;
  private v = V();
  private wasPlaced = false;
  private wasGrounded = true;
  private lastFall = 0;
  private side = 0;
  private casting = true;
  private a = V(); private b = V(); private c = V(); private e = V();

  constructor() {
    const weave = painted(14, 165, 110, 2);
    weave.repeat.set(2, 2);
    const std = (color: number, bump = 0.8) => new THREE.MeshStandardMaterial({ color, map: weave, bumpMap: weave, bumpScale: bump, roughness: 0.95, side: THREE.DoubleSide });
    const cloth = std(PALETTE.cloth, 1.4), dark = std(PALETTE.clothDark, 1.2), scarf = std(PALETTE.scarf, 1.6), wrap = std(PALETTE.bandage, 1.8), leather = std(PALETTE.leather, 0.5);
    leather.roughness = 0.7;
    const skin = new THREE.MeshStandardMaterial({ color: PALETTE.skin, roughness: 0.8 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x6a5a45, roughness: 0.45, metalness: 0.7 });
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      parent.add(o);
      return o;
    };
    const tube = (r0: number, r1: number, len: number, seg = 9) => new THREE.CylinderGeometry(r0, r1, len, seg).translate(0, -len / 2, 0);
    const limb = (list: THREE.Group[]) => { const g = new THREE.Group(); list.push(g); this.root.add(g); return g; };

    for (let i = 0; i < 2; i++) {
      const thigh = limb(this.limbs.thigh);
      mesh(tube(0.062, 0.05, THIGH), dark, thigh);
      mesh(new THREE.SphereGeometry(0.05, 8, 7), dark, thigh, 0, -THIGH, 0);
      const shin = limb(this.limbs.shin);
      mesh(tube(0.049, 0.045, SHIN * 0.55), dark, shin);
      for (let k = 0; k < 4; k++) mesh(new THREE.TorusGeometry(0.045, 0.011, 5, 12).rotateX(Math.PI / 2 + (k % 2 ? 0.16 : -0.12)), wrap, shin, 0, -SHIN * (0.42 + k * 0.1));
      const foot = limb(this.limbs.foot);
      mesh(new THREE.CylinderGeometry(0.07, 0.064, 0.1, 10), leather, foot, 0, 0.015);
      mesh(new THREE.TorusGeometry(0.068, 0.017, 6, 14).rotateX(Math.PI / 2), leather, foot, 0, 0.06);
      mesh(new THREE.SphereGeometry(0.076, 12, 9).scale(0.95, 0.66, 1.5), leather, foot, 0, -0.038, 0.042);
      mesh(new THREE.BoxGeometry(0.13, 0.022, 0.225), dark, foot, 0, -0.077, 0.04);
      for (const y of [-0.005, 0.03]) mesh(new THREE.TorusGeometry(0.069, 0.007, 4, 12).rotateX(Math.PI / 2 + 0.25), wrap, foot, 0, y, 0.008);

      const upper = limb(this.limbs.upper);
      mesh(tube(0.05, 0.057, UPPER), cloth, upper);
      mesh(new THREE.SphereGeometry(0.05, 9, 8), cloth, upper);
      mesh(new THREE.TorusGeometry(0.055, 0.012, 5, 12).rotateX(Math.PI / 2), cloth, upper, 0, -UPPER + 0.01);
      const fore = limb(this.limbs.fore);
      mesh(tube(0.04, 0.034, FORE - 0.03), wrap, fore);
      for (let k = 0; k < 4; k++) mesh(new THREE.TorusGeometry(0.037 - k * 0.0012, 0.008, 5, 11).rotateX(Math.PI / 2 + (k % 2 ? 0.2 : -0.15)), wrap, fore, 0, -0.03 - k * 0.026);
      const palm = limb(this.limbs.palm);
      mesh(new THREE.SphereGeometry(0.036, 9, 8).scale(1, 1.05, 0.62), leather, palm, 0, -0.02);
      for (let k = 0; k < 4; k++) mesh(new THREE.CapsuleGeometry(0.0092, 0.028, 3, 6), skin, palm, -0.024 + k * 0.016, -0.063 - (k === 1 || k === 2 ? 0.006 : 0), 0.002);
      mesh(new THREE.CapsuleGeometry(0.01, 0.022, 3, 6), skin, palm, i ? -0.036 : 0.036, -0.036, 0.008).rotation.z = i ? -0.6 : 0.6;
    }

    const torn = (r0: number, r1: number, h: number, rip: number, seed: number) => {
      const g = new THREE.CylinderGeometry(r0, r1, h, 30, 5, true), p = g.attributes.position, r = rng(seed);
      const cut = Array.from({ length: 31 }, () => r());
      cut[30] = cut[0];
      for (let i = 0; i < 31; i++) p.setY(5 * 31 + i, -h / 2 - cut[i] * rip + rip * 0.4);
      for (let i = 0; i < p.count; i++) {
        // Folds that deepen toward the hem.
        const a = Math.atan2(p.getX(i), p.getZ(i)), low = clamp(0.5 - p.getY(i) / h, 0, 1), k = 1 + Math.sin(a * 9 + seed) * 0.06 * low;
        p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k * 0.86);
      }
      g.computeVertexNormals();
      return g;
    };
    this.root.add(this.hips, this.torso);
    this.skirt = mesh(torn(0.125, 0.215, 0.3, 0.1, 3), cloth, this.hips, 0, -0.06);
    mesh(torn(0.12, 0.135, 0.36, 0.02, 5), cloth, this.torso, 0, 0.2);
    mesh(new THREE.TorusGeometry(0.133, 0.016, 6, 26).rotateX(Math.PI / 2).scale(1, 1.5, 0.88), leather, this.torso, 0, 0.09);
    mesh(new THREE.TorusGeometry(0.026, 0.007, 5, 10), metal, this.torso, 0, 0.09, 0.128);
    mesh(new THREE.TorusGeometry(0.17, 0.012, 5, 28).scale(0.85, 1.05, 0.8), leather, this.torso, 0, 0.23, 0.015).rotation.set(0.1, 0.5, 0.68);
    mesh(new THREE.BoxGeometry(0.075, 0.07, 0.035), leather, this.torso, -0.115, 0.05, 0.075).rotation.y = -0.7;
    const shawl = mesh(torn(0.095, 0.235, 0.25, 0.13, 8), cloth, this.torso, 0, 0.325);
    shawl.rotation.x = 0.04;

    // Head: a hood open at the front, darkness inside, two eyes.
    this.head.position.y = 0.45;
    mesh(new THREE.TorusGeometry(0.112, 0.05, 9, 24).rotateX(Math.PI / 2).scale(1.1, 1.05, 1), scarf, this.head);
    mesh(new THREE.TorusGeometry(0.105, 0.042, 9, 24).rotateX(Math.PI / 2 + 0.14), scarf, this.head, 0, 0.055);
    mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 22).rotateX(Math.PI / 2 - 0.2), scarf, this.head, 0.01, 0.09);
    const open = 1.55, hood = new THREE.SphereGeometry(0.255, 34, 22, Math.PI / 2 + open / 2, Math.PI * 2 - open), hp = hood.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
      const up = clamp(y / 0.255, 0, 1);
      if (y > 0) { x *= 1 - up * up * 0.35; y *= 1 + up * 0.34; z -= up * up * 0.1; }
      else { const low = clamp(-y / 0.255, 0, 1); x *= 1.08 + low * 0.25; z *= 1 + low * 0.2; y = Math.max(y, -0.19 + Math.sin(i * 2.7) * 0.012); }
      if (z > 0.1) z += 0.05 + 0.05 * up + Math.sin(y * 70) * 0.009;
      x += Math.sin(y * 31 + z * 20) * 0.006;
      if (z < 0) z += Math.sin(y * 24 + x * 9) * 0.009;
      hp.setXYZ(i, x, y, z);
    }
    hood.computeVertexNormals();
    mesh(hood, cloth, this.head, 0, 0.23);
    mesh(hood.clone().scale(0.965, 0.97, 0.965), new THREE.MeshBasicMaterial({ color: 0x050405, fog: false, side: THREE.DoubleSide }), this.head, 0, 0.232, 0.004);
    // Stitches down the back seam.
    for (let k = 0; k < 7; k++) {
      const a = 0.5 + k * 0.27;
      mesh(new THREE.BoxGeometry(0.034, 0.007, 0.007), wrap, this.head, 0, 0.23 + Math.cos(a) * 0.3, -Math.sin(a) * 0.262 - Math.max(0, Math.cos(a)) * 0.055).rotation.z = (k % 2 ? 1 : -1) * 0.25;
    }
    mesh(new THREE.SphereGeometry(0.205, 20, 16), new THREE.MeshBasicMaterial({ color: 0x030303, fog: false }), this.head, 0, 0.215, 0.005);
    const hair = new THREE.MeshBasicMaterial({ color: 0x0e0c0c, fog: false });
    for (let k = 0; k < 5; k++) mesh(new THREE.ConeGeometry(0.032, 0.1 + (k % 2) * 0.03, 5), hair, this.head, -0.085 + k * 0.042, 0.33 - Math.abs(k - 2) * 0.012, 0.172).rotation.set(Math.PI - 0.12, 0, (k - 2) * 0.16);
    const eye = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.75, 0.6), fog: false });
    for (const x of [-0.07, 0.07]) this.eyes.push(mesh(new THREE.SphereGeometry(0.021, 10, 8).scale(1, 1.15, 0.5), eye, this.head, x, 0.215, 0.198));
    this.nape.position.set(0, 0.03, -0.12);
    this.head.add(this.nape);
    this.torso.add(this.head);

    this.cape = new Cape(dark);
    this.ribbons = [new Ribbon(10, 0.075, 0.105, 0, scarf), new Ribbon(8, 0.072, 0.09, 2.2, scarf)];
    this.loose = [this.cape.mesh, ...this.ribbons.map((r) => r.mesh)];
  }

  reset() {
    this.ribbons.forEach((r) => r.reset());
    this.cape.reset();
    this.depth = this.dip = this.dipSpeed = 0;
    this.handHold = [0, 0];
    this.footHold = [0, 0];
  }

  /** The lantern hangs from his hand, or from his belt while both hands are busy. */
  hand(out: THREE.Vector3) {
    this.limbs.palm[this.side].localToWorld(out.set(0, -0.05, 0));
    return out.lerp(this.torso.localToWorld(this.v.set(this.side ? 0.19 : -0.19, 0.06, 0.06)), smooth(this.belt));
  }

  /** For tests: where a palm is, and what it is holding on to. */
  probe(i: number) { return { palm: this.limbs.palm[i].getWorldPosition(V()), target: this.handAt[i].clone(), hold: this.handHold[i], foot: this.limbs.foot[i].getWorldPosition(V()), state: this.state }; }

  // --- Poses ----------------------------------------------------------------

  private stand(g: Pose, time: number) {
    const breath = Math.sin(time * 1.9);
    g.hipY = HIP - 0.012 + breath * 0.003; g.hipZ = 0;
    g.lean = 0.03 + breath * 0.012; g.twist = 0; g.tilt = Math.sin(time * 0.6) * 0.012;
    g.headX = Math.sin(time * 0.7) * 0.03; g.headY = Math.sin(time * 0.31) * 0.12;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      g.feet[i].set(s * 0.092, 0, i ? -0.035 : 0.035);
      g.toes[i] = 0;
      g.hands[i].set(s * 0.205, 0.44 + breath * 0.004, 0.05);
    }
  }

  /** One foot through its cycle: planted and carried back, then lifted and swung forward. */
  private step(g: Pose, i: number, gait: number, speed: number, pushing: boolean, along: THREE.Vector3) {
    const { cycle, planted } = gaitFor(speed, pushing), reach = planted * cycle, run = pushing ? 0 : clamp((speed - 3.2) / 3.4, 0, 1);
    const u = (((gait + i * 0.5) % 1) + 1) % 1;
    let at: number, lift = 0, toe: number;
    if (u < planted) {
      const t = u / planted;
      at = reach * (0.5 - t);
      toe = t < 0.2 ? -0.3 * (1 - t / 0.2) : Math.max(0, t - 0.6) * 1.5;
      lift = Math.max(0, t - 0.6) * 0.06;
    } else {
      const v = (u - planted) / (1 - planted);
      at = reach * (-0.5 + smooth(v)) - Math.sin(Math.PI * v) * (1 - v) * 0.22 * run;
      lift = Math.sin(Math.PI * Math.pow(v, 0.8)) * lerp(pushing ? 0.07 : 0.12, 0.25, run) + 0.024 * (1 - v);
      toe = lerp(0.6 + run * 0.7, -0.3, smooth(v));
    }
    g.feet[i].set((i ? 1 : -1) * 0.07 + along.x * at, lift, along.z * at + 0.02);
    g.toes[i] = toe;
  }

  private shape(f: CharacterFrame, along: THREE.Vector3) {
    const g = this.goal, p = f.player, t = this.stateTime, speed = Math.abs(p.vx), fwd = this.side, free = 1 - fwd;
    const s = (i: number) => (i ? 1 : -1);
    this.stand(g, f.time);
    switch (this.state) {
      case 'move': {
        const run = clamp((speed - 3.4) / 3, 0, 1), go = clamp(speed / 2.5, 0.25, 1), w = f.gait * Math.PI * 2;
        for (let i = 0; i < 2; i++) this.step(g, i, f.gait, Math.max(speed, 1.6), false, along);
        g.hipY = HIP - lerp(0.028, 0.05, run) + Math.abs(Math.sin(w + 0.9)) * lerp(0.03, 0.06, run);
        g.lean = lerp(0.1, 0.36, run) * go;
        g.twist = Math.sin(w) * lerp(0.14, 0.26, run);
        g.tilt = Math.cos(w) * 0.035;
        g.headX = -g.lean * 0.55; g.headY = -g.twist * 0.8;
        for (let i = 0; i < 2; i++) {
          // Each arm swings against its own leg, elbows bent more as he speeds up.
          const k = -Math.cos(w + i * Math.PI + 0.3) * go;
          g.hands[i].set(s(i) * lerp(0.21, 0.18, run), lerp(0.47, 0.6, run) + Math.max(0, k) * lerp(0.05, 0.16, run), 0.06 + k * lerp(0.16, 0.24, run));
        }
        break;
      }
      case 'push': {
        for (let i = 0; i < 2; i++) this.step(g, i, f.gait, speed, true, along);
        const w = f.gait * Math.PI * 4;
        g.feet.forEach((v) => (v.z -= 0.17));
        g.hipY = HIP - 0.085 + Math.sin(w) * 0.012; g.hipZ = -0.13;
        g.lean = 0.56 + Math.sin(w + 1) * 0.05; g.twist = Math.sin(w / 2) * 0.1;
        g.headX = -0.28;
        break;
      }
      case 'jump': {
        // Takeoff drives off one leg; then the knees come up.
        const k = smooth(t / 0.2);
        g.hipY = HIP + 0.02; g.lean = lerp(0.24, 0.1, k); g.headX = -0.2;
        g.feet[free].set(s(free) * 0.08, lerp(-0.02, 0.05, k), lerp(-0.2, -0.13, k)); g.toes[free] = lerp(1.1, 0.7, k);
        g.feet[fwd].set(s(fwd) * 0.08, lerp(0.08, 0.2, k), lerp(0.06, 0.15, k)); g.toes[fwd] = 0.2;
        g.hands[free].set(s(free) * 0.27, lerp(0.6, 0.86, k), 0.1);
        g.hands[fwd].set(s(fwd) * 0.25, 0.7, 0.16);
        break;
      }
      case 'fall': {
        const k = clamp(-p.vy / 12, 0, 1), wave = Math.sin(f.time * 15) * 0.03 * k;
        g.hipY = HIP; g.lean = lerp(0.06, 0.2, k); g.headX = 0.12 + k * 0.2;
        g.feet[free].set(s(free) * 0.1, lerp(0.1, 0.03, k), -0.09 + wave); g.toes[free] = 0.45;
        g.feet[fwd].set(s(fwd) * 0.1, lerp(0.12, 0.02, k), 0.1 - wave); g.toes[fwd] = 0.1;
        g.hands[free].set(s(free) * 0.31, lerp(0.75, 1.02, k) + wave, -0.02);
        g.hands[fwd].set(s(fwd) * 0.28, lerp(0.7, 0.9, k) - wave, 0.1);
        break;
      }
      case 'dash': {
        g.hipY = HIP - 0.05; g.lean = 0.92; g.headX = -0.6;
        g.feet[free].set(s(free) * 0.07, 0.14, -0.33); g.toes[free] = 1.2;
        g.feet[fwd].set(s(fwd) * 0.07, 0.05, 0.16); g.toes[fwd] = -0.1;
        g.hands[free].set(s(free) * 0.2, 0.55, -0.25); g.hands[fwd].set(s(fwd) * 0.2, 0.62, 0.2);
        break;
      }
      case 'hang': {
        const sway = Math.sin(t * 5) * 0.05 * Math.exp(-t * 1.2);
        g.hipY = HIP + 0.05; g.hipZ = -0.05 + sway; g.lean = 0.02; g.headX = -0.45;
        g.feet[0].set(-0.08, -0.03, -0.07 + sway * 2.4); g.feet[1].set(0.08, 0.03, 0.05 + sway * 2);
        g.toes[0] = 0.8; g.toes[1] = 0.6;
        break;
      }
      case 'climb': case 'mantle': {
        const u = clamp((p.climb?.t ?? 1) / (this.state === 'climb' ? T.pullTime : T.mantleTime), 0, 1);
        // Elbows over, chest over, knee up, stand.
        g.lean = Math.sin(clamp(u * 1.15, 0, 1) * Math.PI) * 0.95; g.headX = -g.lean * 0.5;
        g.hipY = HIP - Math.sin(u * Math.PI) * 0.14; g.hipZ = -0.09 * (1 - u);
        g.feet[0].set(-0.08, lerp(-0.02, 0, u) + Math.sin(u * Math.PI) * 0.1, lerp(-0.1, 0.03, u)); g.toes[0] = lerp(1, 0, u);
        g.feet[1].set(0.09, Math.sin(u * Math.PI) * 0.27, lerp(0, 0.05, u) + Math.sin(u * Math.PI) * 0.12); g.toes[1] = lerp(0.4, 0, u);
        break;
      }
      case 'place': case 'pick': {
        const touch = this.state === 'place' ? T.placeTouch : T.pickTouch, a = p.action?.t ?? touch;
        const k = a < touch ? smooth((a - touch * 0.3) / (touch * 0.7)) : 1 - smooth((a - touch - 0.03) / 0.2) * 0.85;
        const walk = clamp(a / (touch * 0.55), 0, 1), stride = Math.sin(walk * Math.PI);
        g.hipY = HIP - 0.17 * k; g.hipZ = -0.08 * k; g.lean = 0.06 + 0.98 * k; g.headX = -0.25 * k + 0.1;
        g.feet[fwd].set(s(fwd) * 0.09, stride * 0.09, lerp(0, 0.13, k) + stride * 0.12); g.toes[fwd] = 0;
        g.feet[free].set(s(free) * 0.09, 0.02 * k, lerp(-0.04, -0.17, k)); g.toes[free] = 0.75 * k;
        g.hands[free].set(s(free) * 0.17, lerp(0.45, 0.42, k), lerp(0.05, 0.17, k));
        g.hands[fwd].set(s(fwd) * 0.17, lerp(0.58, 0.32, k), lerp(0.2, 0.4, k));
        break;
      }
      case 'lever': {
        const k = smooth((p.action?.t ?? 1) / T.leverPull);
        g.lean = lerp(0.3, -0.12, k); g.hipZ = lerp(0.03, -0.06, k); g.hipY = HIP - 0.04;
        g.feet[0].z = 0.1; g.feet[1].z = -0.1;
        break;
      }
    }
    // The lantern arm is steady: held forward, a little away from the cloak.
    if (!f.lanternPlaced && !['push', 'hang', 'climb', 'mantle', 'place', 'pick', 'lever'].includes(this.state)) {
      const h = g.hands[fwd], sway = h.z - 0.06;
      h.set(s(fwd) * 0.23, lerp(0.63, h.y, 0.18), 0.2 + sway * 0.16);
    }
    if (this.callFor > 0) g.hands[fwd].set(s(fwd) * 0.2, 0.98, 0.17);
    // A hard landing: a hand goes to the ground.
    if (this.crouchTouch > 0 && p.grounded) { g.hands[free].lerp(this.e.set(s(free) * 0.2, 0.06, 0.2), this.crouchTouch); g.lean += 0.45 * this.crouchTouch; }
  }

  // --- Contacts -------------------------------------------------------------

  /** Pins a hand or foot to a point in the world, or lets it go. */
  private hold(list: number[], at: THREE.Vector3[], i: number, dt: number, target: THREE.Vector3 | null, rate = 26) {
    list[i] = damp(list[i], target ? 1 : 0, rate, dt);
    if (target) at[i].copy(target);
  }

  private contacts(dt: number, f: CharacterFrame) {
    const p = f.player, c = p.climb, d = p.facing, { handHold: hh, handAt: ha, footHold: fh, footAt: fa } = this;
    const lateral = (i: number, w: number) => -(i ? 1 : -1) * w * d;
    for (let i = 0; i < 2; i++) {
      let hand: THREE.Vector3 | null = null, foot: THREE.Vector3 | null = null;
      if (this.state === 'push' && f.blockFace !== null) hand = this.c.set(f.blockFace - d * 0.022, f.y + 0.7 + (i ? 0.03 : -0.02), lateral(i, 0.15));
      else if (c) {
        const u = c.phase === 'pull' ? c.t / (c.low ? T.mantleTime : T.pullTime) : 0;
        if (u < 0.78) hand = this.c.set(c.x + c.dir * 0.045, c.top + 0.012, lateral(i, 0.14));
        if (i === 1 && u > 0.42) foot = this.e.set(c.x + c.dir * 0.24, c.top, lateral(i, 0.08));
      } else if ((this.state === 'place' || this.state === 'pick') && i === this.side) {
        const a = p.action?.t ?? 9, near = this.state === 'place' ? a > T.placeTouch - 0.13 && a < T.placeTouch + 0.03 : a > T.pickTouch - 0.12 && a < T.pickTouch + 0.02;
        if (near && p.action) hand = this.c.set(p.action.x, f.y + 0.31, T.lanternZ - 0.02);
      } else if (this.state === 'lever' && i === this.side && p.action) {
        const k = smooth(p.action.t / T.leverPull);
        hand = this.c.set(p.action.x + d * lerp(-0.22, 0.22, k), f.y + 0.68 + (0.5 - Math.abs(k - 0.5)) * 0.08, 0.27);
      }
      this.hold(hh, ha, i, dt, hand, hand ? 34 : 15);
      this.hold(fh, fa, i, dt, foot, 22);
    }
  }

  // --- Frame ----------------------------------------------------------------

  private choose(f: CharacterFrame): State {
    const p = f.player;
    if (p.climb) return p.anim === 'hang' ? 'hang' : p.climb.low ? 'mantle' : 'climb';
    if (p.action) return p.action.kind;
    if (p.dashing) return 'dash';
    if (p.anim === 'jump' || p.anim === 'fall' || p.anim === 'push' || p.anim === 'idle') return p.anim;
    return 'move';
  }

  private animate(dt: number, f: CharacterFrame) {
    const p = f.player, next = this.choose(f);
    if (next !== this.state) {
      const { from, pose } = this;
      from.feet.forEach((v, i) => v.copy(pose.feet[i]));
      from.toes = [...pose.toes];
      this.state = next;
      this.stateTime = this.blend = 0;
      if (next === 'jump') this.stretch = -0.13;
    }
    this.stateTime += dt;
    this.blend = Math.min(1, this.blend + dt / BLEND[next]);

    // Landing: a spring in the knees, deeper for a longer fall.
    if (p.grounded && !this.wasGrounded) {
      const hit = clamp(this.lastFall / 15, 0, 1);
      this.dipSpeed -= hit * 2.6;
      this.crouchTouch = this.lastFall > 14.2 && Math.abs(p.vx) < 5 ? 1 : 0;
    }
    this.wasGrounded = p.grounded;
    this.lastFall = p.grounded ? 0 : Math.max(-p.vy, 0);
    this.crouchTouch = Math.max(0, this.crouchTouch - dt * 2.6);
    this.dipSpeed += (-this.dip * 260 - this.dipSpeed * 21) * dt;
    this.dip = clamp(this.dip + this.dipSpeed * dt, -0.2, 0.05);
    this.stretch = damp(this.stretch, p.grounded ? 0 : clamp(Math.abs(p.vy) * 0.006, 0, 0.07), 14, dt);

    if (this.wasPlaced && !f.lanternPlaced && this.state !== 'pick') this.callFor = 0.42;
    this.wasPlaced = f.lanternPlaced;
    this.callFor -= dt;
  }

  update(dt: number, f: CharacterFrame) {
    const p = f.player, busy = p.action && p.action.kind !== 'lever';
    dt = Math.min(dt, 0.05);
    // His own shadow would hide the wall while he carries the light, so it waits until the lantern is down.
    if (this.casting !== f.lanternPlaced) {
      this.casting = f.lanternPlaced;
      for (const o of [this.root, ...this.loose]) o.traverse((n) => { if ((n as THREE.Mesh).isMesh) n.castShadow = this.casting; });
    }
    this.animate(dt, f);
    this.belt = damp(this.belt, ['push', 'hang', 'climb', 'mantle', 'lever'].includes(this.state) && !f.lanternPlaced ? 1 : 0, 16, dt);
    this.side = p.facing > 0 ? 0 : 1;

    // Side-on when working, three-quarters when idle, and toward us to set the lantern down.
    const facing: Record<State, number> = { idle: 0.98, move: 1.22, jump: 1.15, fall: 1.1, push: 1.44, hang: 1.5, climb: 1.44, mantle: 1.4, place: 0, pick: 0, lever: 0.75, dash: 1.35 };
    this.turn = damp(this.turn, p.facing * facing[this.state], busy ? 17 : 14, dt);
    const was = this.depth, want = busy ? 1.33 : 0;
    this.depth = busy ? damp(was, want, 15, dt) : damp(was, 0, 5.5, dt);
    this.root.position.set(f.x, f.y, this.depth);
    this.root.rotation.y = this.turn;
    this.root.scale.set(1 - this.stretch * 0.5, 1 + this.stretch, 1 - this.stretch * 0.5);

    // World travel direction in his own space, so planted feet stay planted while he is half turned.
    const along = this.b.set(Math.sign(p.vx || p.facing) * Math.cos(this.turn), 0, Math.sign(p.vx || p.facing) * Math.sin(this.turn));
    this.shape(f, along);
    this.contacts(dt, f);

    // Blend: the body eases, the feet cross-fade so a planted foot never drifts.
    const { pose, goal, from } = this, e = 1 - Math.exp(-(this.state === 'dash' || this.state === 'jump' ? 30 : 19) * dt), k = smooth(this.blend);
    for (const key of ['hipY', 'hipZ', 'lean', 'twist', 'tilt', 'headX', 'headY'] as const) pose[key] = lerp(pose[key], goal[key], e);
    for (let i = 0; i < 2; i++) {
      pose.hands[i].lerp(goal.hands[i], e);
      pose.feet[i].lerpVectors(from.feet[i], goal.feet[i], k);
      pose.toes[i] = lerp(from.toes[i], goal.toes[i], k);
    }
    // Small steps while he comes back to the path.
    if (!busy && this.depth > 0.12 && this.state === 'idle') pose.feet.forEach((v, i) => (v.y += Math.max(0, Math.sin(this.depth * 9 + i * Math.PI)) * 0.07));
    this.solve(f);

    const blink = Math.sin(f.time * 0.9) > 0.992 || Math.sin(f.time * 0.37 + 2) > 0.9985 ? 0.1 : 1;
    this.eyes.forEach((o) => (o.scale.y = blink));
    this.root.updateMatrixWorld(true);
    const hips = this.hips.getWorldPosition(this.a), neck = this.head.getWorldPosition(this.c);
    this.cape.update(dt, this.torso, hips, neck, this.e.set(-Math.sin(this.turn), 0, -Math.cos(this.turn)), f.time);
    this.ribbons.forEach((r, i) => {
      const n = this.nape.getWorldPosition(this.a);
      n.z += i ? 0.07 : -0.05;
      r.update(dt, n, p.facing, f.time);
    });
  }

  /** Turns targets into joints. */
  private solve(f: CharacterFrame) {
    const { pose, limbs, a, b, c, e } = this, dip = f.player.grounded ? this.dip : 0;
    const local = (v: THREE.Vector3) => this.root.worldToLocal(v);
    this.root.updateMatrixWorld(true);
    this.hips.position.set(0, pose.hipY + dip, pose.hipZ);
    this.hips.rotation.set(pose.lean * 0.35, pose.twist * -0.5, 0);
    this.torso.position.set(0, pose.hipY + dip - 0.02, pose.hipZ);
    this.torso.rotation.set(pose.lean - dip * 1.6, pose.twist, pose.tilt, 'YXZ');
    this.head.rotation.set(pose.headX + dip * 0.8, pose.headY, -pose.tilt);
    this.torso.updateMatrix();
    const spread = Math.abs(pose.feet[0].z - pose.feet[1].z);
    this.skirt.scale.set(1, 1, 1 + spread * 0.75);

    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      // Leg.
      const foot = b.copy(pose.feet[i]);
      if (this.footHold[i] > 0.01) foot.lerp(local(e.copy(this.footAt[i])), this.footHold[i]);
      const toe = pose.toes[i] * (1 - this.footHold[i]);
      // The ankle sits above the sole and rises as he rolls onto his toes.
      foot.y += ANKLE + Math.max(0, Math.sin(toe)) * 0.09;
      foot.z -= Math.max(0, Math.sin(toe)) * 0.02;
      a.set(s * 0.075, pose.hipY + dip - 0.015, pose.hipZ);
      solveJoint(a, foot, THIGH, SHIN, e.set(s * 0.12, 0.1, 1), c);
      aim(limbs.thigh[i], a, c);
      aim(limbs.shin[i], c, foot);
      limbs.foot[i].position.copy(foot);
      limbs.foot[i].rotation.set(toe, s * 0.1, 0);
      // Arm.
      a.set(s * 0.128, 0.335, 0).applyMatrix4(this.torso.matrix);
      const hand = b.copy(pose.hands[i]);
      if (this.handHold[i] > 0.01) hand.lerp(local(e.copy(this.handAt[i])), this.handHold[i]);
      solveJoint(a, hand, UPPER, FORE, e.set(s * 0.55, -0.7, -0.75), c);
      aim(limbs.upper[i], a, c);
      aim(limbs.fore[i], c, hand);
      const palm = limbs.palm[i];
      aim(palm, hand, e.copy(hand).multiplyScalar(2).sub(c));
      // Flat against a block, or curled over an edge.
      if (this.handHold[i] > 0.01 && this.state !== 'place' && this.state !== 'pick') {
        this.flat.setFromEuler(this.angles.set(this.state === 'push' ? Math.PI - 0.12 : -Math.PI / 2, 0, 0));
        palm.quaternion.slerp(this.flat, this.handHold[i]);
      }
    }
  }
  private flat = new THREE.Quaternion();
  private angles = new THREE.Euler();
}
