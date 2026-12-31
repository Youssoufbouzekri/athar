import * as THREE from 'three/webgpu';
import { clamp, damp, smooth } from '../core/math';
import { TUNING as T } from '../sim/tuning';
import type { Box, LevelDef, LightKind, SimState, Vec3 } from '../sim/types';
import type { Particles } from './particles';

const PARTS = 12;
interface Slab {
  parts: THREE.Mesh[]; rim: THREE.Mesh; rays: THREE.Mesh[]; frame: THREE.Mesh[];
  /** 0 to 1 while it builds, tied to the simulation's own clock. */
  built: number; gone: number; flash: number; kind: LightKind;
  x0: number; x1: number; y: number; from: Vec3; toRight: boolean; stone?: Box;
}

const tint = (r: number, g: number, b: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), fog: false });
/** Overshoots a little before it settles. */
const settle = (t: number) => { t = clamp(t, 0, 1) - 1; return 1 + 2.2 * t * t * t + 1.2 * t * t; };

/**
 * Shadows becoming solid. The order is: light runs from the flame across the stone to the wall, the edge is
 * drawn, dust is pulled in, the ledge is laid piece by piece, and it locks. It locks on the same
 * simulation step that makes it solid, so it is never finished before it can hold him.
 */
export class ShadowView {
  readonly group = new THREE.Group();
  private slabs = new Map<string, Slab>();
  private black = tint(0.012, 0.011, 0.012);
  private rims: Record<LightKind, THREE.Color> = { lantern: new THREE.Color(1.1, 0.36, 0.06), lamp: new THREE.Color(0.62, 0.86, 1.05) };
  private ghosts = new Map<string, { root: THREE.Group; dots: THREE.Mesh[]; rays: THREE.Mesh[] }>();
  private ghost = new THREE.MeshBasicMaterial({ color: 0xffa53c, fog: false, transparent: true });
  private ray = new THREE.MeshBasicMaterial({ color: 0xffa53c, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  private box = new THREE.BoxGeometry(1, 1, 1);
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();

  constructor(private readonly level: LevelDef, private readonly fx: Particles) {}

  /** Stretches a thin beam from `a` part of the way to `b`. */
  private beam(m: THREE.Mesh, from: Vec3, x: number, y: number, z: number, reach: number, width: number) {
    this.a.set(from.x, from.y, from.z);
    this.b.set(x, y, z).sub(this.a).multiplyScalar(Math.max(0.001, reach)).add(this.a);
    m.position.copy(this.a).add(this.b).multiplyScalar(0.5);
    m.scale.set(width, width, this.a.distanceTo(this.b));
    m.lookAt(this.b);
  }

  /** A dotted line where the ledge would form, and the two rays of light that draw it. */
  private preview(state: SimState) {
    this.ghost.opacity = 0.65 + Math.sin(state.time * 4) * 0.25;
    this.ray.opacity = 0.11 + Math.sin(state.time * 4) * 0.03;
    for (const g of this.ghosts.values()) g.root.visible = false;
    if (state.player.action || state.ending) return;
    for (const s of state.previews) {
      let g = this.ghosts.get(s.id);
      if (!g) {
        const root = new THREE.Group();
        const make = (m: THREE.Material) => { const o = new THREE.Mesh(this.box, m); root.add(o); return o; };
        g = { root, dots: Array.from({ length: 9 }, () => make(this.ghost)), rays: [make(this.ray), make(this.ray)] };
        this.ghosts.set(s.id, g);
        this.group.add(root);
      }
      g.root.visible = true;
      const step = (s.x1 - s.x0) / 9;
      // Drawn at the depth where the ledge's front edge will be.
      g.dots.forEach((d, i) => { d.position.set(s.x0 + step * (i + 0.5), s.y, 0.55); d.scale.set(step * 0.5, 0.05, 0.02); });
      g.rays.forEach((r, i) => this.beam(r, s.from, i ? s.x1 : s.x0, s.y, T.wallZ + 0.03, 1, 0.018));
    }
  }

  private create(id: string, kind: LightKind): Slab {
    const add = (m: THREE.Material) => { const o = new THREE.Mesh(this.box, m); this.group.add(o); return o; };
    const glow = () => new THREE.MeshBasicMaterial({ color: this.rims[kind], fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const rayMat = glow(), frameMat = glow();
    const v: Slab = {
      parts: Array.from({ length: PARTS }, () => add(this.black)), rim: add(new THREE.MeshBasicMaterial({ color: this.rims[kind].clone(), fog: false })),
      rays: [add(rayMat), add(rayMat)], frame: Array.from({ length: 4 }, () => add(frameMat)),
      built: 0, gone: 0, flash: 0, kind, x0: 0, x1: 0, y: 0, from: { x: 0, y: 0, z: 0 }, toRight: true,
    };
    this.slabs.set(id, v);
    return v;
  }

  private remove(id: string, v: Slab) {
    for (const m of [...v.parts, v.rim, ...v.rays, ...v.frame]) this.group.remove(m);
    for (const m of [v.rim, v.rays[0], v.frame[0]]) (m.material as THREE.Material).dispose();
    this.slabs.delete(id);
  }

  update(dt: number, state: SimState) {
    this.preview(state);
    const near = (x: number) => Math.abs(x - state.player.x) < 26;
    for (const s of state.shadows) {
      const [light, caster] = s.id.split(':');
      const v = this.slabs.get(s.id) ?? this.create(s.id, s.kind);
      const lamp = state.lamps.find((l) => l.id === light);
      v.from = lamp ? { x: lamp.x, y: lamp.y, z: lamp.z } : { ...state.lantern.pos };
      v.stone = [...state.movables, ...state.movers, ...this.level.solids].find((o) => o.id === caster);
      v.x0 = s.x0; v.x1 = s.x1; v.y = s.y;
      v.toRight = (s.x0 + s.x1) / 2 >= v.from.x;
      const was = v.built;
      v.built = clamp(s.age / T.shadowDelay, 0, 1);
      v.gone = 0;
      if (was < 1 && v.built >= 1) {
        v.flash = 1;
        if (near(s.x0)) for (let i = 0; i < 9; i++) this.fx.puff(s.x0 + ((s.x1 - s.x0) * (i + 0.5)) / 9, s.y - 0.1, 1, 0.5);
      } else if (v.built < 0.85 && near(s.x0)) for (let i = 0; i < 3; i++) this.fx.gather(s.x0 + Math.random() * (s.x1 - s.x0), s.y - 0.08, T.wallZ + 0.4 + Math.random() * 2, 0.32);
    }
    for (const [id, v] of this.slabs) {
      if (!state.shadows.some((s) => s.id === id)) {
        if (!v.gone && near(v.x0)) for (let i = 0; i < 16; i++) this.fx.scatter(v.x0 + Math.random() * (v.x1 - v.x0), v.y - 0.08, 0.3);
        v.gone += dt / 0.3;
        if (v.gone >= 1) { this.remove(id, v); continue; }
      }
      this.draw(dt, v);
    }
  }

  private draw(dt: number, v: Slab) {
    const k = v.built, w = v.x1 - v.x0, step = w / PARTS, h = T.slabThickness, front = 0.55;
    v.flash = damp(v.flash, 0, 7, dt);
    const drop = Math.sin(Math.min(1, 1 - v.flash) * Math.PI) * -0.045 * (v.flash > 0.02 ? 1 : 0);
    v.parts.forEach((m, n) => {
      const i = v.toRight ? n : PARTS - 1 - n;
      const out = v.gone ? 1 - smooth(clamp(v.gone * 1.7 - ((n * 7) % PARTS) / PARTS * 0.7, 0, 1)) : settle((k - 0.3 - 0.46 * (n / PARTS)) / 0.23);
      m.visible = out > 0.01;
      const z = T.wallZ + (front - T.wallZ) * out, sink = v.gone * v.gone * 0.7 * ((n * 5) % 3 + 1) * 0.4;
      m.position.set(v.x0 + step * (i + 0.5), v.y - h / 2 + drop - (1 - Math.min(1, out)) * 0.35 * (v.gone ? 0 : 1) - sink, (T.wallZ + z) / 2);
      m.scale.set(step * (v.gone ? out : 1) + 0.002, h, Math.max(0.01, z - T.wallZ));
    });
    // The edge is drawn on the wall first, then rides out on the front of the ledge.
    const drawn = v.gone ? 1 - v.gone : smooth((k - 0.12) / 0.3), z = T.wallZ + 0.03 + (front - T.wallZ - 0.02) * (v.gone ? 1 : smooth((k - 0.5) / 0.45));
    v.rim.visible = drawn > 0.01;
    v.rim.scale.set(w * drawn, 0.028 + v.flash * 0.05, 0.012);
    v.rim.position.set(v.toRight ? v.x0 + (w * drawn) / 2 : v.x1 - (w * drawn) / 2, v.y - 0.014 + drop, z);
    (v.rim.material as THREE.MeshBasicMaterial).color.copy(this.rims[v.kind]).multiplyScalar(1 + v.flash * 3.2);
    // Light running from the flame, over the stone, to the wall.
    const run = smooth(k / 0.34), fade = v.gone ? 0 : 1 - smooth((k - 0.4) / 0.5);
    v.rays.forEach((r, i) => { r.visible = fade > 0.01; this.beam(r, v.from, i ? v.x1 : v.x0, v.y, T.wallZ + 0.03, run, 0.03); });
    (v.rays[0].material as THREE.MeshBasicMaterial).opacity = fade * 0.55;
    const s = v.stone;
    v.frame.forEach((m, i) => {
      m.visible = !!s && fade > 0.01;
      if (!s) return;
      const side = i % 2 ? 1 : -1, flat = i < 2, zz = (s.z ?? 0) + s.d / 2 + 0.02, g = smooth((k - 0.04) / 0.26);
      if (flat) { m.scale.set(s.w * g, 0.03, 0.02); m.position.set(s.x, s.y + (side * s.h) / 2, zz); }
      else { m.scale.set(0.03, s.h * g, 0.02); m.position.set(s.x + (side * s.w) / 2, s.y, zz); }
    });
    (v.frame[0].material as THREE.MeshBasicMaterial).opacity = fade;
  }
}
