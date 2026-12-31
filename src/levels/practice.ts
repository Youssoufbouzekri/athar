import type { LevelDef } from '../sim/types';
import { log, stone } from './parts';

/** Quick start: one short yard with no way to die, to try every control once. */
export const PRACTICE: LevelDef = {
  name: 'Quick Start', theme: 'forest', intro: 'Try each move once.', killY: -7,
  ground: [{ x0: -14, x1: 30, top: 0 }, { x0: 30, x1: 52, top: 4 }],
  solids: [log(11), stone(23.5)],
  walls: [{ x0: 17.5, x1: 35.5, top: 8 }],
  embers: [],
  checkpoints: [{ x: 0, y: 0 }, { x: 32, y: 4 }],
  marks: [{ x: 21.6, y: 0 }],
  hints: [],
  help: [],
  camera: [{ x0: 17, x1: 30.5, distance: 20, lift: 3.4, anchorY: 0 }],
  finishX: 40,
};
