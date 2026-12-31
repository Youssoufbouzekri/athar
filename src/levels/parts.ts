import type { LightKind, MovableDef, MoverDef, SolidDef, TrapDef, TrapKind } from '../sim/types';
import { TUNING as T } from '../sim/tuning';

/** Small builders, so level files read like a list of places. `y` is always the floor height. */
export const cliff = (x1: number): SolidDef => ({ id: 'cliff', kind: 'cliff', x: x1 - 1.5, y: 3, w: 3, h: 16, d: 4 });
export const log = (x: number, y = 0): SolidDef => ({ id: `log${x}`, kind: 'log', x, y: y + 0.4, w: 1.6, h: 0.8, d: 4 });
export const rock = (x: number, y = 0, w = 2.4, h = 1.1): SolidDef => ({ id: `rock${x}`, kind: 'rock', x, y: y + h / 2, w, h, d: 2.6 });
export const curb = (x: number, y = 0): SolidDef => ({ id: `curb${x}`, kind: 'curb', x, y: y + 0.2, w: 0.5, h: 0.4, d: 2 });
/** Broken masonry, tall enough to need both hands. */
export const ruin = (x: number, y: number, w: number, h: number): SolidDef => ({ id: `ruin${x}`, kind: 'ruin', x, y: y + h / 2, w, h, d: 2.4 });
/** A floating walkway. `top` is its upper face. */
export const plank = (x: number, top: number, w: number): SolidDef => ({ id: `plank${x}`, kind: 'plank', x, y: top - 0.15, w, h: 0.3, d: 2 });
/** A standing stone on the path. Climb it, or light it. */
export const stone = (x: number, y = 0, reach?: number): SolidDef => ({ id: `stone${x}`, kind: 'monolith', x, y: y + 0.6, w: 1.2, h: 1.2, d: 1, casts: 'lantern', reach });
export const block = (x: number, y = 0, casts?: LightKind): MovableDef => ({ id: `block${x}`, x, y: y + 0.6, w: 1.2, h: 1.2, d: 1, casts });
/** A stone hanging behind the path. `top` is the height of its upper face. */
export const hung = (x: number, top: number, w: number, casts: LightKind, z: number = T.hungZ): SolidDef => ({ id: `hung${x}`, kind: 'hung', x, y: top - 0.4, w, h: 0.8, d: 0.8, z, casts, reach: 9 });
/** A hanging stone that moves between two heights, or side to side. */
export const swing = (x: number, low: number, high: number, w: number, period: number, o: { dx?: number; phase?: number } = {}): MoverDef => ({
  id: `swing${x}`, x, y: (low + high) / 2 - 0.4, w, h: 0.8, d: 0.8, z: T.hungZ, casts: 'lantern', dx: o.dx ?? 0, dy: (high - low) / 2, period, phase: o.phase, reach: 13,
});

export const trap = (kind: TrapKind, x: number, y = 0): TrapDef => ({ id: `${kind}${x}`, kind, x, y });
