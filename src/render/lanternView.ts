import * as THREE from 'three/webgpu';
import { clamp, damp, smooth } from '../core/math';
import type { SimState } from '../sim/types';
import { PALETTE } from './themes';
import { glow } from './textures';

/** The lantern model and the one light that casts real shadows. */
export class LanternView {
  readonly group = new THREE.Group();
  readonly light = new THREE.PointLight(PALETTE.amber, 12, 26, 1);
  /** Keeps Athar readable when he walks away from the lantern. */
  private fill = new THREE.PointLight(0xcfd6e4, 9, 6, 1.5);
  private model = new THREE.Group();
  private halo: THREE.Sprite;
  private away = 0;
  private swing = 0;
  private from = new THREE.Vector3();
  private exact = new THREE.Vector3();
  private wasPlaced = true;
  private pulse = 0;
  private power = 0;

  constructor() {
    const metal = new THREE.MeshStandardMaterial({ color: 0x3a3028, roughness: 0.6, metalness: 0.5 });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, y: number) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.y = y;
      this.model.add(mesh);
      return mesh;
    };
    add(new THREE.CylinderGeometry(0.075, 0.085, 0.03, 8), metal, -0.23);
    add(new THREE.CylinderGeometry(0.052, 0.058, 0.13, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.7, 0.5), fog: false }), -0.15);
    add(new THREE.ConeGeometry(0.09, 0.06, 8), metal, -0.055);
    add(new THREE.TorusGeometry(0.035, 0.008, 5, 12), metal, 0);
    for (let i = 0; i < 4; i++) {
      const bar = add(new THREE.BoxGeometry(0.01, 0.14, 0.01), metal, -0.15), a = (i / 4) * Math.PI * 2 + 0.4;
      bar.position.x = Math.cos(a) * 0.066;
      bar.position.z = Math.sin(a) * 0.066;
    }
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: PALETTE.amber, transparent: true, opacity: 0.22, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    this.halo.position.y = -0.14;
    this.model.add(this.halo);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(1024, 1024);
    this.light.shadow.camera.near = 0.12;
    this.light.shadow.camera.far = 26;
    this.light.shadow.bias = -0.004;
    this.light.shadow.radius = 2;
    this.group.add(this.model, this.light, this.fill);
  }

  update(dt: number, s: SimState, hand: THREE.Vector3) {
    const { lantern, player } = s;
    // Standing on the ground, its base touches the floor.
    if (lantern.placed) this.from.set(lantern.pos.x, lantern.pos.y - 0.4 + 0.245 * 1.2, lantern.pos.z);
    // Set down or picked up by hand it changes hands at once; called from afar it flies.
    const near = hand.distanceTo(this.from) < 0.75;
    this.away = clamp(this.away + (lantern.placed ? dt / (near ? 0.05 : 0.3) : -dt / (near ? 0.06 : 0.42)), 0, 1);
    const k = smooth(this.away);
    if (lantern.placed && !this.wasPlaced) this.pulse = 1;
    this.wasPlaced = lantern.placed;
    this.pulse = Math.max(0, this.pulse - dt / 0.5);
    const beat = Math.sin(this.pulse * Math.PI) * 0.4;
    // The flame opens up over half a second, so the change of hands never flashes.
    this.power = damp(this.power, lantern.placed ? 1 : 0, 5.5, dt);
    const p = this.model.position.copy(hand).lerp(this.from, k);
    if (!near) p.y += Math.sin(k * Math.PI) * 0.6;
    this.swing = damp(this.swing, -clamp(player.vx, -5, 5) * 0.08 + Math.sin(player.gait * Math.PI * 4) * Math.min(Math.abs(player.vx), 3) * 0.05, 7, dt);
    this.model.rotation.z = this.swing * (1 - k);
    this.model.scale.setScalar(1 + k * 0.2);

    this.fill.position.set(hand.x - player.facing * 1.1, hand.y + 1, 1.7);

    const t = s.time;
    const flicker = 1 + Math.sin(t * 11) * 0.025 + Math.sin(t * 17.3 + 1) * 0.02 + Math.sin(t * 4.1) * 0.03;
    this.light.intensity = (12 + this.power * 18) * flicker * (1 + beat);
    this.halo.scale.setScalar((1.1 + k * 0.7) * flicker * (1 + beat * 0.9));
    // When set down, the light sits exactly where the simulation projects from.
    this.light.position.copy(p).lerp(this.exact.set(lantern.pos.x, lantern.pos.y, lantern.pos.z), lantern.placed ? k : 0);
    this.light.position.y -= 0.14 * (1 - k);
    // In the hand, keep the light off his clothes.
    this.light.position.z += 1.35 * (1 - k);
    this.light.position.x += player.facing * 0.25 * (1 - k);
    this.light.position.y += 0.25 * (1 - k);
  }
}
