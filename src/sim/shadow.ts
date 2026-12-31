import type { Box, LevelDef, Vec3 } from './types';

export interface ShadowEdge { x0: number; x1: number; y: number }

/**
 * Projects the front top edge of a box from a point light onto the wall plane.
 * That edge is nearest the light, so it always forms the top of the shadow.
 * This is the same geometry the renderer's shadow map uses, so the platform
 * sits exactly on the shadow the player sees.
 */
export function projectShadowEdge(light: Vec3, box: Box, wallZ: number): ShadowEdge | null {
  const front = (box.z ?? 0) + box.d / 2;
  const top = box.y + box.h / 2;
  if (light.z <= front || light.y >= top) return null;
  const k = (wallZ - light.z) / (front - light.z);
  return {
    x0: light.x + (box.x - box.w / 2 - light.x) * k,
    x1: light.x + (box.x + box.w / 2 - light.x) * k,
    y: light.y + (top - light.y) * k,
  };
}

/** Another light washes out part of a shadow. The larger piece that is left stays solid. */
export function cut(edge: ShadowEdge, x0: number, x1: number): ShadowEdge | null {
  if (x1 <= edge.x0 || x0 >= edge.x1) return edge;
  const left = { ...edge, x1: x0 }, right = { ...edge, x0: x1 };
  const best = left.x1 - left.x0 > right.x1 - right.x0 ? left : right;
  return best.x1 - best.x0 > 0.4 ? best : null;
}

/** Keeps only the part of the edge that lands on a wall. Walls that touch count as one. */
export function clipToWall(edge: ShadowEdge, walls: LevelDef['walls']): ShadowEdge | null {
  let run: { x0: number; x1: number } | null = null;
  const test = () => {
    if (!run) return null;
    const x0 = Math.max(edge.x0, run.x0), x1 = Math.min(edge.x1, run.x1);
    return x1 - x0 > 0.3 ? { x0, x1, y: edge.y } : null;
  };
  for (const w of [...walls].sort((a, b) => a.x0 - b.x0)) {
    if (w.top < edge.y) continue;
    if (run && w.x0 <= run.x1 + 0.01) { run.x1 = Math.max(run.x1, w.x1); continue; }
    const hit = test();
    if (hit) return hit;
    run = { x0: w.x0, x1: w.x1 };
  }
  return test();
}
