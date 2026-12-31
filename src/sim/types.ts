export interface SimInput {
  move: number;
  run: boolean;
  jump: boolean;
  jumpPressed: boolean;
  interactPressed: boolean;
  dashPressed: boolean;
}

export interface Vec3 { x: number; y: number; z: number }

/** A box centred on (x, y). `z` is 0 on the path and negative behind it. */
export interface Box { x: number; y: number; w: number; h: number; d: number; z?: number }

/** Which light turns a stone's shadow solid: Athar's lantern (amber ring) or a lamp (pale ring). */
export type LightKind = 'lantern' | 'lamp';

export type SolidKind = 'log' | 'rock' | 'curb' | 'monolith' | 'cliff' | 'hung' | 'ruin' | 'plank';

/** Fixed scenery. `hung` stones hang behind the path and never block it. */
export interface SolidDef extends Box { id: string; kind: SolidKind; casts?: LightKind; reach?: number }

export interface MovableDef extends Box { id: string; casts?: LightKind }

/** A stone that swings behind the path. Its shadow carries whoever stands on it. */
export interface MoverDef extends Box { id: string; casts: LightKind; dx: number; dy: number; period: number; phase?: number; reach?: number }

/** A fixed light. Lit always, by a plate, or when Athar passes `at`. */
export interface LampDef extends Vec3 {
  id: string; at?: number; always?: boolean;
  /** Bright enough to erase other lights' shadows this far to each side. */
  wash?: number;
  /** Swings from side to side. */
  dx?: number; period?: number;
}

/** Pulled with the interact key. Starts and stops stones, switches lamps, or opens gates for good. */
export interface LeverDef { id: string; x: number; y: number; movers?: string[]; lamps?: string[]; gates?: string[] }

/** Ground that gives way shortly after someone steps on it. */
export interface CrumbleDef { id: string; x0: number; x1: number; top: number; delay: number }

/**
 * Sudden dangers. `jaws` snap when trodden on. A `saw` rises and sinks through a slot.
 * A `rock` hangs overhead and drops once Athar comes close from the left.
 */
export type TrapKind = 'jaws' | 'saw' | 'rock';
export interface TrapDef { id: string; kind: TrapKind; x: number; y: number }
/** `t` counts from the moment it was set off. `lift` is a saw's or a rock's height above the floor. */
export interface TrapState { id: string; kind: TrapKind; t: number; lift: number }
export type PropKind = 'hook' | 'bed' | 'coat' | 'cart' | 'statue' | 'deadLantern' | 'footprints' | 'fallenTree' | 'bones' | 'pillar' | 'carve-light' | 'carve-climb' | 'carve-two' | 'carve-stone' | 'carve-lamp' | 'carve-night' | 'carve-lost' | 'carve-ring';
/** Scenery that tells the story. Never solid. */
export interface PropDef { kind: PropKind; x: number; y: number; z?: number; s?: number; flip?: boolean }

export interface PlateDef { id: string; x: number; y: number; w: number; lamps?: string[]; gates?: string[]; /** Seconds it stays down after release. */ hold?: number }

export interface GateDef { id: string; x: number; y: number; w: number; h: number }

/** `shade` hunts anyone standing in the dark. `mourner` is slow, heavy, and follows the lantern itself. */
export interface ShadeDef { id: string; kind?: 'shade' | 'mourner'; x: number; y: number; x0: number; x1: number }

export type ThemeName = 'forest' | 'wood' | 'quarry' | 'lamps' | 'hollow' | 'ember';

export interface LevelDef {
  name: string;
  theme: ThemeName;
  intro: string;
  killY: number;
  ground: { x0: number; x1: number; top: number }[];
  solids: SolidDef[];
  movables?: MovableDef[];
  movers?: MoverDef[];
  /** Movers that wait for a lever. */
  stopped?: string[];
  levers?: LeverDef[];
  crumbles?: CrumbleDef[];
  props?: PropDef[];
  traps?: TrapDef[];
  /** The lantern begins on the ground here. */
  lanternStart?: { x: number; y: number };
  /** The last level closes with a scene at this ring. */
  ending?: { ring: number };
  lamps?: LampDef[];
  plates?: PlateDef[];
  gates?: GateDef[];
  shades?: ShadeDef[];
  /** A wall of darkness that starts at `from` and stops when Athar reaches `to`. */
  chase?: { from: number; to: number; speed: number; gap: number };
  /** Optional sparks to collect. */
  embers: { x: number; y: number }[];
  /** Walls behind the path that can receive solid shadows. */
  walls: { x0: number; x1: number; top: number }[];
  checkpoints: { x: number; y: number }[];
  /** `when` limits a hint to the lantern being carried or set down. The last match wins. Keys go in [brackets]. */
  hints: { x0: number; x1: number; text: string; touch?: string; delay?: number; when?: 'held' | 'placed' }[];
  /** Full solutions, shown on request. */
  help: { x0: number; x1: number; text: string }[];
  /** Marks on the ground that suggest where to set the lantern down. */
  marks?: { x: number; y: number }[];
  camera: { x0: number; x1: number; distance: number; lift: number; anchorY?: number }[];
  finishX: number;
}

export type PlayerAnim = 'idle' | 'walk' | 'run' | 'jump' | 'fall' | 'push' | 'hang' | 'climb' | 'mantle' | 'place' | 'pick' | 'lever';

/** Holding an edge. `x` and `top` follow the edge if it moves. */
export interface ClimbState { id: string; phase: 'hang' | 'pull'; low: boolean; t: number; dir: 1 | -1; x: number; top: number; fromX: number; fromY: number }
export interface ActionState { kind: 'place' | 'pick' | 'lever'; t: number; x: number; done: boolean }

export interface PlayerState {
  /** Feet position. */
  x: number; y: number;
  prevX: number; prevY: number;
  vx: number; vy: number;
  facing: 1 | -1;
  grounded: boolean;
  anim: PlayerAnim;
  /** Stride position. A foot lands at every half. */
  gait: number; prevGait: number;
  climb: ClimbState | null;
  action: ActionState | null;
  /** The block his hands are on. */
  pushing: string | null;
  dashing: boolean;
}

export interface LanternState { placed: boolean; pos: Vec3; age: number }
/** The solid top edge of a cast shadow. */
export interface ShadowPlatform { id: string; kind: LightKind; x0: number; x1: number; y: number; solid: boolean; age: number }
/** Where a ledge would appear if the lantern were set down right now. */
export interface ShadowPreview { id: string; from: Vec3; x0: number; x1: number; y: number }
export interface BodyState extends Box { id: string; prevX: number; prevY: number; speed: number; /** A mover's own time. */ clock: number; running: boolean }
export interface LampState extends LampDef { on: boolean }
export interface PlateState { id: string; down: boolean; left: number }
export interface GateState { id: string; open: number }
export interface ShadeState { id: string; x: number; y: number; prevX: number; dir: number; lit: boolean; hunting: boolean; kind: 'shade' | 'mourner' }

export interface SimState {
  player: PlayerState;
  lantern: LanternState;
  shadows: ShadowPlatform[];
  previews: ShadowPreview[];
  movables: BodyState[];
  movers: BodyState[];
  lamps: LampState[];
  plates: PlateState[];
  gates: GateState[];
  shades: ShadeState[];
  traps: TrapState[];
  chase: { active: boolean; x: number };
  embers: boolean[];
  checkpoint: number;
  dead: boolean;
  finished: boolean;
  /** At the exit without the lantern. */
  needsLantern: boolean;
  levers: { id: string; on: boolean }[];
  crumbles: { id: string; t: number; fallen: boolean; y: number }[];
  /** The closing scene. `lit` is when the lantern went down. */
  ending: { t: number; lit: number } | null;
  time: number;
}
