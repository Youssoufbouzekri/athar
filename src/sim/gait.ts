import { clamp, lerp } from '../core/math';

/**
 * How far one full cycle (two steps) carries him, and the share of it each foot spends planted.
 * The simulation times footsteps with this and the animation plants feet with it, so they cannot disagree.
 */
export function gaitFor(speed: number, pushing: boolean): { cycle: number; planted: number } {
  if (pushing) return { cycle: 0.78, planted: 0.62 };
  const k = clamp((speed - 3.9) / 2.7, 0, 1);
  return { cycle: lerp(1.2, 1.86, k), planted: lerp(0.4, 0.27, k) };
}
