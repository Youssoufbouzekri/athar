import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { damp } from '../../core/math';
import type { PlayerAnim } from '../../sim/types';
import type { CharacterFrame, CharacterView } from './characterView';

export interface GltfOptions {
  url: string;
  /** Model height in metres. The file is scaled to match. */
  height: number;
  /** Bone that carries the lantern. */
  handBone: string;
  /** Clip name for each state. Missing clips fall back to idle. */
  clips: Partial<Record<PlayerAnim, string>>;
}

/** The final rigged Athar. The model must face +Z with its feet at the origin. */
export class GltfCharacter implements CharacterView {
  readonly root = new THREE.Group();
  readonly loose: THREE.Object3D[] = [];
  private mixer: THREE.AnimationMixer;
  private actions = new Map<PlayerAnim, THREE.AnimationAction>();
  private current?: THREE.AnimationAction;
  private bone?: THREE.Object3D;
  private turn = 1;

  private constructor(model: THREE.Object3D, clips: THREE.AnimationClip[], o: GltfOptions) {
    const box = new THREE.Box3().setFromObject(model);
    model.scale.multiplyScalar(o.height / Math.max(0.01, box.max.y - box.min.y));
    model.traverse((n) => { if ((n as THREE.Mesh).isMesh) { n.castShadow = true; n.frustumCulled = false; } });
    this.root.add(model);
    this.bone = model.getObjectByName(o.handBone);
    this.mixer = new THREE.AnimationMixer(model);
    for (const [state, name] of Object.entries(o.clips)) {
      const clip = THREE.AnimationClip.findByName(clips, name!);
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      if (state === 'jump') { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
      this.actions.set(state as PlayerAnim, action);
    }
  }

  static async load(o: GltfOptions) {
    const gltf = await new GLTFLoader().loadAsync(o.url);
    return new GltfCharacter(gltf.scene, gltf.animations, o);
  }

  update(dt: number, f: CharacterFrame) {
    const next = this.actions.get(f.player.anim) ?? this.actions.get('idle');
    if (next && next !== this.current) {
      next.reset().fadeIn(0.14).play();
      this.current?.fadeOut(0.14);
      this.current = next;
    }
    this.root.position.set(f.x, f.y, 0);
    this.turn = damp(this.turn, f.player.facing * 1.1, 13, dt);
    this.root.rotation.y = this.turn;
    this.mixer.update(dt);
    this.root.updateMatrixWorld(true);
  }

  hand(out: THREE.Vector3) {
    return this.bone ? this.bone.getWorldPosition(out) : out.copy(this.root.position).add(new THREE.Vector3(Math.sign(this.turn) * 0.3, 0.6, 0.3));
  }

  reset() {}
}
