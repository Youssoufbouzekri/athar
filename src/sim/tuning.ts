/** All gameplay numbers in one place. Units are metres and seconds. */
export const TUNING = {
  radius: 0.28,
  height: 1.3,
  walk: 3.9,
  run: 6.6,
  push: 2.2,
  dash: 13,
  dashTime: 0.16,
  dashCooldown: 0.5,
  groundAccel: 55,
  airAccel: 34,
  friction: 60,
  gravity: 22,
  jumpSpeed: 9.15,
  jumpCut: 0.5,
  maxFall: 17,
  coyote: 0.11,
  jumpBuffer: 0.13,
  respawnDelay: 0.9,

  /** How far above his feet he can catch an edge, and where he hangs from it. */
  grabReach: 1.05,
  hangDrop: 1.02,
  hangTime: 0.13,
  pullTime: 0.44,
  mantleTime: 0.3,
  /** Setting the lantern down: it touches the ground at `placeTouch`. */
  placeTouch: 0.4,
  placeEnd: 0.52,
  pickTouch: 0.28,
  pickEnd: 0.42,
  leverPull: 0.26,
  leverEnd: 0.48,

  /** Front face of the wall that shadows land on. */
  wallZ: -2.2,
  /** Hung stones sit here, between the path and the wall. */
  hungZ: -1.2,
  /** The lantern is set down in front of the path, low, so shadows rise behind it. */
  lanternZ: 1.8,
  lanternY: 0.4,
  lanternReach: 4.3,
  /** Time a shadow takes to build. The picture and the collision finish together. */
  shadowDelay: 0.5,
  slabThickness: 0.16,

  /** Light that keeps shades away. */
  heldLight: 3.2,
  placedLight: 3.9,
  lampLight: 4.2,
  shadeHunt: 5.8,
  shadeFlee: 5.6,
  shadeRoam: 2.1,
  /** Mourners are slow and drawn to the lantern. */
  mourner: 1.55,
  /** A saw's full cycle, in seconds, and how high it comes out. */
  sawPeriod: 2.6,
  sawLift: 0.45,
  /** A rock is set off this far ahead, trembles, then falls from this height. */
  rockReach: 3.8,
  rockWarn: 0.5,
  rockHeight: 5,
  /** Once it has landed it is solid, and low enough to jump onto. */
  rockW: 1.1,
  rockH: 0.95,
} as const;
