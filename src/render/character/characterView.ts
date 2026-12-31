import type * as THREE from 'three/webgpu';
import type { PlayerState, Vec3 } from '../../sim/types';

export interface CharacterFrame {
  player: PlayerState;
  x: number; y: number;
  /** Stride position between simulation steps. */
  gait: number;
  /** The face of the block he is pushing, if any. */
  blockFace: number | null;
  lanternPlaced: boolean;
  lantern: Vec3;
  time: number;
}

/** Any body Athar can wear. The built-in rig and a GLB model both implement this. */
export interface CharacterView {
  readonly root: THREE.Object3D;
  /** Parts simulated in world space, added to the scene beside the root. */
  readonly loose: THREE.Object3D[];
  update(dt: number, frame: CharacterFrame): void;
  /** World position of the hand that carries the lantern. */
  hand(out: THREE.Vector3): THREE.Vector3;
  /** Called after a respawn so cloth does not stretch across the level. */
  reset(): void;
}
