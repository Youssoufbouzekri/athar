import * as THREE from 'three/webgpu';
import type { EventBus, GameEvents } from '../core/events';
import { lerp } from '../core/math';
import type { LevelDef, SimState } from '../sim/types';
import { CameraRig } from './cameraRig';
import type { CharacterView } from './character/characterView';
import { GltfCharacter, type GltfOptions } from './character/gltf';
import { AtharRig } from './character/athar';
import { Dangers } from './dangers';
import { Ending } from './ending';
import { LanternView } from './lanternView';
import { LevelView } from './levelView';
import { Particles } from './particles';
import { ShadowView } from './shadowView';
import { TrapView } from './trapView';
import { Stage } from './stage';
import { THEMES, type Theme } from './themes';
import { World } from './world';

/** Set this to use a rigged GLB instead of the built-in rig. Put the file in public/models. */
export const CHARACTER_MODEL: GltfOptions | null = null;
/* Example:
{
  url: './models/athar.glb', height: 1.3, handBone: 'mixamorigRightHand',
  clips: { idle: 'Idle', walk: 'Walk', run: 'Run', jump: 'Jump', fall: 'Fall', push: 'Push', hang: 'Hang', climb: 'Climb', mantle: 'Mantle', place: 'Place', pick: 'Pick', lever: 'Lever' },
} */

/** What changes with each level. */
interface Place { root: THREE.Group; level: LevelView; world: World; dangers: Dangers; traps: TrapView; shadows: ShadowView; particles: Particles; ending?: Ending; theme: Theme }

/** Draws a SimState. Never changes it. */
export class GameView {
  readonly stage: Stage;
  private character!: CharacterView;
  private lantern = new LanternView();
  private place!: Place;
  private rig: CameraRig;
  private moon = new THREE.DirectionalLight();
  private rim = new THREE.DirectionalLight();
  private sky = new THREE.HemisphereLight();
  private state?: SimState;
  private nextFlash = 9;
  private flash = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Called when lightning strikes, so the sound can follow. */
  onFlash?: () => void;
  private v = new THREE.Vector3();

  constructor(host: HTMLElement, events: EventBus<GameEvents>, forceWebGL = false) {
    this.stage = new Stage(host, forceWebGL);
    this.rig = new CameraRig(this.stage.camera);
    this.moon.position.set(-8, 14, 7);
    this.rim.position.set(6, 8, -14);
    this.stage.scene.add(this.lantern.group, this.moon, this.rim, this.sky);
    this.react(events);
  }

  async init() {
    await this.stage.init();
    if (CHARACTER_MODEL) this.character = await GltfCharacter.load(CHARACTER_MODEL);
    else this.character = new AtharRig();
    this.stage.scene.add(this.character.root, ...this.character.loose);
  }

  /** Swaps the whole place. The character, lantern and camera stay. */
  load(level: LevelDef) {
    if (this.place) {
      this.stage.scene.remove(this.place.root);
      this.place.root.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        for (const mat of m.material ? [m.material].flat() : []) {
          const { map, bumpMap, emissiveMap } = mat as THREE.MeshStandardMaterial;
          map?.dispose(); bumpMap?.dispose(); emissiveMap?.dispose(); mat.dispose();
        }
        (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).dispose();
        (o as THREE.PointLight).isPointLight && (o as THREE.PointLight).dispose();
      });
    }
    const t = THEMES[level.theme], root = new THREE.Group();
    const particles = new Particles(t.hazeLow), last = level.ground.at(-1)!;
    this.place = { root, level: new LevelView(level, t), world: new World(level, t), dangers: new Dangers(level.shades ?? [], !!level.chase), traps: new TrapView(level.traps ?? []), shadows: new ShadowView(level, particles), particles, theme: t, ending: level.ending && new Ending(level.ending.ring, last.top) };
    if (this.place.ending) root.add(this.place.ending.group);
    root.add(this.place.level.group, this.place.world.group, this.place.dangers.group, this.place.traps.group, this.place.shadows.group, this.place.particles.group);
    this.stage.scene.add(root);
    this.stage.setTheme(t);
    this.moon.color.set(t.moon); this.moon.intensity = t.moonPower;
    this.rim.color.set(t.moon); this.rim.intensity = 1.5;
    this.sky.color.set(t.sky); this.sky.groundColor.set(t.ground); this.sky.intensity = t.ambient;
    this.rig.level = level;
    this.cut();
  }

  /** Jump cuts: respawn and restart. */
  cut() { this.rig.snap(); this.character?.reset(); }

  private react(events: EventBus<GameEvents>) {
    const at = (f: (p: SimState['player'], fx: Particles, s: SimState) => void) => () => { if (this.state) f(this.state.player, this.place.particles, this.state); };
    events.on('land', ({ impact }) => { at((p, fx) => fx.puff(p.x, p.y, 4 + Math.round(impact * 8), 0.5 + impact))(); if (impact > 0.75) this.rig.shake(0.08); });
    events.on('step', ({ running }) => { if (running) at((p, fx) => fx.puff(p.x - p.facing * 0.15, p.y, 2, 0.45, -p.facing * 0.5))(); });
    events.on('jump', at((p, fx) => fx.puff(p.x, p.y, 5, 0.6)));
    events.on('dash', at((p, fx) => { fx.puff(p.x, p.y + 0.4, 9, 0.9, -p.facing * 2.2); fx.burst(p.x, p.y + 0.6, 0.3, 7, 1.4); }));
    events.on('lanternPlace', at((_p, fx, s) => fx.burst(s.lantern.pos.x, s.lantern.pos.y, s.lantern.pos.z, 16, 1.7)));
    events.on('ember', ({ index }) => at((_p, fx) => { const e = this.rig.level!.embers[index]; fx.burst(e.x, e.y, 0, 26, 2.6); })());
    events.on('checkpoint', at((p, fx) => fx.burst(p.x, p.y + 0.7, -1.2, 14, 1.6)));
    events.on('grab', at((p, fx) => fx.puff(p.x + p.facing * 0.3, p.y + 1, 3, 0.4)));
    events.on('climb', at((p, fx) => fx.puff(p.x + p.facing * 0.4, p.y + 0.9, 3, 0.4)));
    events.on('lever', at((p, fx) => fx.burst(p.x + p.facing * 0.2, p.y + 0.5, 0.4, 5, 1)));
    events.on('crumble', ({ x }) => at((p, fx) => { for (let i = 0; i < 6; i++) fx.puff(x - 1 + i * 0.4, p.y - 0.2, 1, 1); this.rig.shake(0.12); })());
    events.on('shadowForm', ({ size, x }) => at((p) => { if (Math.abs(x - p.x) < 12) this.rig.shake(0.018 * size); })());
    events.on('ending', ({ beat }) => { if (beat === 'night') this.rig.shake(0.3); });
    events.on('death', () => this.rig.shake(0.2));
    events.on('trap', ({ kind, x }) => at((p, fx) => { if (kind === 'jaws') fx.burst(x, p.y + 0.2, 0.4, 14, 2.2); })());
    events.on('trapLand', ({ x }) => at((p, fx) => { for (let i = 0; i < 6; i++) fx.puff(x - 0.9 + i * 0.36, p.y, 2, 1.2); if (Math.abs(x - p.x) < 12) this.rig.shake(0.22); })());
    events.on('chase', ({ active }) => { if (active) this.rig.shake(0.35); });
  }

  private warm = new THREE.Color(0xffe3b4);

  /** Lightning over the Lamp House: rare, and gentle when reduced motion is set. */
  private weather(s: SimState, dt: number) {
    this.flash = Math.max(0, this.flash - dt * (this.flash > 0.6 ? 5 : 2.2));
    if (this.place.theme.weather !== 'rain' || s.time === 0) return;
    this.nextFlash -= dt;
    if (this.nextFlash > 0) return;
    this.nextFlash = Math.random() < 0.3 ? 0.18 : 11 + Math.random() * 14;
    this.flash = this.calm ? 0.25 : 0.7 + Math.random() * 0.3;
    this.onFlash?.();
  }

  render(s: SimState, alpha: number, dt: number) {
    this.state = s;
    const p = s.player, { level, world, traps, dangers, shadows, particles, ending, theme } = this.place;
    this.weather(s, dt);
    const block = p.pushing ? s.movables.find((b) => b.id === p.pushing) : undefined;
    this.character.update(dt, {
      player: p, x: lerp(p.prevX, p.x, alpha), y: lerp(p.prevY, p.y, alpha), gait: lerp(p.prevGait, p.gait, alpha), time: s.time,
      blockFace: block ? lerp(block.prevX, block.x, alpha) - p.facing * (block.w / 2) : null, lanternPlaced: s.lantern.placed, lantern: s.lantern.pos,
    });
    this.lantern.update(dt, s, this.character.hand(this.v));
    shadows.update(dt, s);
    level.update(dt, s, alpha);
    dangers.update(dt, s, alpha);
    traps.update(s, dt);
    particles.update(dt);
    this.rig.update(dt, s, alpha);
    world.update(this.stage.camera, s.time);
    const dawn = ending?.dawn(s) ?? 0;
    ending?.update(s, lerp(p.prevX, p.x, alpha));
    this.stage.light(dawn, this.flash);
    this.moon.intensity = theme.moonPower * (1 + dawn * 1.4) + this.flash * 9;
    this.sky.intensity = theme.ambient * (1 + dawn * 0.9) + this.flash * 2.5;
    this.moon.color.set(theme.moon).lerp(this.warm, dawn);
    this.stage.render(dt);
  }
}
