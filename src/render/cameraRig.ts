import * as THREE from 'three/webgpu';
import { damp, lerp } from '../core/math';
import type { LevelDef, SimState } from '../sim/types';

/** Side-on camera that leads the player, widens for puzzles and never snaps. */
export class CameraRig {
  private x = 0; private y = 0;
  private lead = 0;
  private distance = 17;
  private lift = 2.7;
  private ready = false;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  level?: LevelDef;
  private jolt = 0;
  private air = 0;

  shake(power: number) { this.jolt = Math.max(this.jolt, power); }

  snap() { this.ready = false; }

  update(dt: number, s: SimState, alpha: number) {
    const p = s.player;
    const px = lerp(p.prevX, p.x, alpha), py = lerp(p.prevY, p.y, alpha);
    const zone = this.level?.camera.find((z) => px >= z.x0 && px <= z.x1);
    // Tall or narrow windows step back so the path stays in view.
    const fit = Math.max(1, 1.45 / this.camera.aspect);
    // Close on his hands, wide in long jumps.
    this.air = p.grounded || p.climb ? 0 : this.air + dt;
    const e = s.ending, since = e && e.lit >= 0 ? e.t - e.lit : -1;
    const mood = p.climb ? -1.6 : p.action ? -1.5 : Math.min(2.2, Math.max(0, this.air - 0.35) * 4) + (s.chase.active ? 1 : 0);
    const scene = e ? (since < 1.4 ? -2 : since < 12 ? 4.5 : -1) : 0;
    const wantD = ((zone?.distance ?? 17) + mood * (zone?.anchorY === undefined ? 1 : 0.7) + scene) * Math.min(fit, 1.7), wantL = zone?.lift ?? 2.7;
    // Puzzle zones hold their height, so the lantern and the ledge stay in frame.
    const floor = zone?.anchorY ?? Math.max(py + (p.climb ? 0.5 : 0), -1.5);
    if (!this.ready) {
      this.ready = true;
      this.x = px; this.y = floor; this.lead = 1; this.distance = wantD; this.lift = wantL;
    }
    if (s.time === 0) this.lead = -3.9; // Title: leave room for the name.
    else if (!s.dead) {
      const pull = e ? (since > 0 && since < 13 ? -1.4 - p.facing * 1.1 : 0) : s.lantern.placed ? (s.lantern.pos.x - px) * 0.2 : 0;
      this.lead = damp(this.lead, p.facing * 1.1 + p.vx * (s.chase.active ? 0.2 : 0.28) + pull, 1.6, dt);
      this.x = damp(this.x, px, 7, dt);
      this.y = damp(this.y, floor, p.climb ? 4 : p.grounded ? 3.2 : 1.6, dt);
    }
    this.distance = damp(this.distance, wantD, p.climb || p.action ? 2.4 : 1.3, dt);
    this.lift = damp(this.lift, wantL, 1.1, dt);
    const cx = this.x + this.lead, cy = this.y + this.lift + Math.sin(s.time * 0.5) * 0.03;
    // A low rumble that grows as the night gets closer.
    const threat = s.chase.active ? Math.max(0, 0.05 - (px - s.chase.x) * 0.004) : 0;
    this.jolt = damp(this.jolt, threat, 5, dt);
    const jx = Math.sin(s.time * 47) * this.jolt, jy = Math.sin(s.time * 59 + 1) * this.jolt;
    this.camera.position.set(cx + jx, cy + 1.1 + jy, this.distance);
    this.camera.lookAt(cx + jx, cy + jy, 0);
  }
}
