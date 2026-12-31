import RAPIER from '@dimforge/rapier3d-compat';
import { EventBus, type GameEvents } from '../core/events';
import { approach, clamp } from '../core/math';
import { gaitFor } from './gait';
import { clipToWall, cut, projectShadowEdge } from './shadow';
import { TUNING as T } from './tuning';
import type { BodyState, Box, LevelDef, LightKind, ShadowPlatform, SimInput, SimState, Vec3 } from './types';

export const initPhysics = () => RAPIER.init();

interface Caster extends Box { id: string; casts?: LightKind; reach?: number }
interface Ledge { id: string; x0: number; x1: number; top: number }

/**
 * The whole game, with no rendering, audio or DOM. Feed it input, read `state`,
 * listen to `events`. Runs unchanged in Node, which is how the tests play each level.
 */
export class GameSim {
  readonly state: SimState;
  private world: RAPIER.World;
  private controller: RAPIER.KinematicCharacterController;
  private body: RAPIER.RigidBody;
  private capsule: RAPIER.Collider;
  private blocks: RAPIER.RigidBody[] = [];
  private gates: RAPIER.Collider[] = [];
  private slabs = new Map<string, RAPIER.Collider>();
  private slabHandles = new Map<number, ShadowPlatform>();
  private sinceGround = 0;
  private sinceJumpPress = 9;
  private jumping = false;
  private dashLeft = 0;
  private dashWait = 0;
  private airDashed = false;
  private deadFor = 0;
  private noGrab = 0;
  private crumbles: RAPIER.Collider[] = [];
  private fixedLedges: Ledge[] = [];
  /** Bodies of fallen rocks, by trap id. */
  private fallen = new Map<string, RAPIER.Collider>();

  constructor(readonly level: LevelDef, readonly events: EventBus<GameEvents>, checkpoint = 0, embers?: boolean[]) {
    this.world = new RAPIER.World({ x: 0, y: -T.gravity, z: 0 });
    this.world.timestep = 1 / 60;

    for (const g of level.ground) this.addFixed({ x: (g.x0 + g.x1) / 2, y: g.top - 7, w: g.x1 - g.x0, h: 14, d: 8 });
    for (const s of level.solids) if (s.kind !== 'hung') this.addFixed(s);
    for (const c of level.crumbles ?? []) this.crumbles.push(this.addFixed({ x: (c.x0 + c.x1) / 2, y: c.top - 0.3, w: c.x1 - c.x0, h: 0.6, d: 4 }));
    this.fixedLedges = [
      ...level.ground.map((g, i) => ({ id: `ground${i}`, x0: g.x0, x1: g.x1, top: g.top })),
      ...level.solids.filter((s) => !['hung', 'curb', 'cliff'].includes(s.kind)).map((s) => ({ id: s.id, x0: s.x - s.w / 2, x1: s.x + s.w / 2, top: s.y + s.h / 2 })),
    ];
    for (const g of level.gates ?? []) this.gates.push(this.addFixed({ x: g.x, y: g.y + g.h / 2, w: g.w, h: g.h, d: 4 }));

    for (const def of level.movables ?? []) {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(def.x, def.y + 0.01, 0)
          .enabledTranslations(true, true, false)
          .lockRotations()
          .setCanSleep(false),
      );
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(def.w / 2, def.h / 2, def.d / 2).setFriction(0.9).setDensity(3), body);
      this.blocks.push(body);
    }

    const at = level.checkpoints[checkpoint] ?? level.checkpoints[0];
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y + T.height / 2 + 0.02, 0),
    );
    this.capsule = this.world.createCollider(RAPIER.ColliderDesc.capsule(T.height / 2 - T.radius, T.radius), this.body);
    this.controller = this.world.createCharacterController(0.02);
    this.controller.setMaxSlopeClimbAngle(Math.PI / 4);

    const body = (b: Box & { id: string }): BodyState => ({ ...b, prevX: b.x, prevY: b.y, speed: 0, clock: 0, running: !level.stopped?.includes(b.id) });
    const start = checkpoint ? undefined : level.lanternStart;
    this.state = {
      player: { x: at.x, y: at.y, prevX: at.x, prevY: at.y, vx: 0, vy: 0, facing: 1, grounded: true, anim: 'idle', gait: 0, prevGait: 0, climb: null, action: null, pushing: null, dashing: false },
      lantern: start ? { placed: true, pos: { x: start.x, y: start.y + T.lanternY, z: T.lanternZ }, age: 9 } : { placed: false, pos: { x: at.x, y: at.y, z: 0 }, age: 0 },
      shadows: [],
      previews: [],
      movables: (level.movables ?? []).map(body),
      movers: (level.movers ?? []).map(body),
      lamps: (level.lamps ?? []).map((l) => ({ ...l, on: !!l.always || (l.at !== undefined && at.x >= l.at) })),
      plates: (level.plates ?? []).map((p) => ({ id: p.id, down: false, left: 0 })),
      gates: (level.gates ?? []).map((g) => ({ id: g.id, open: 0 })),
      shades: (level.shades ?? []).map((s) => ({ id: s.id, x: s.x, y: s.y, prevX: s.x, dir: 1, lit: false, hunting: false, kind: s.kind ?? 'shade' })),
      traps: (level.traps ?? []).map((d) => ({ id: d.id, kind: d.kind, t: 0, lift: d.kind === 'rock' ? T.rockHeight : 0 })),
      levers: (level.levers ?? []).map((l) => ({ id: l.id, on: false })),
      crumbles: (level.crumbles ?? []).map((c) => ({ id: c.id, t: 0, fallen: false, y: c.top })),
      ending: null,
      chase: { active: false, x: -1e3 },
      embers: level.embers.map((_, i) => embers?.[i] ?? false),
      checkpoint,
      dead: false,
      finished: false,
      needsLantern: false,
      time: 0,
    };
    this.world.step();
  }

  dispose() { this.world.free(); }

  private addFixed(b: Box) {
    return this.world.createCollider(RAPIER.ColliderDesc.cuboid(b.w / 2, b.h / 2, b.d / 2).setTranslation(b.x, b.y, 0));
  }

  step(dt: number, input: SimInput) {
    const s = this.state;
    s.time += dt;
    if (s.dead) {
      s.player.prevX = s.player.x;
      s.player.prevY = s.player.y;
      this.deadFor += dt;
      if (this.deadFor > T.respawnDelay) this.respawn();
      this.world.step();
      return;
    }
    if (s.ending) input = this.directEnding(dt);
    else if (s.finished) input = { move: 0.7, run: false, jump: false, jumpPressed: false, interactPressed: false, dashPressed: false };

    if (input.interactPressed && !s.player.action && !s.player.climb) this.interact();
    input = this.updateAction(dt, input);
    this.updateMovers(dt);
    this.updateSwitches(dt);
    this.updateCrumbles(dt);
    const pushing = this.pushBlocks(input);
    this.noGrab -= dt;
    if (!s.player.climb) this.tryGrab(input);
    if (s.player.climb) this.updateClimb(dt, input);
    else this.movePlayer(dt, input, pushing);
    this.updateShadows(dt);
    this.world.step();
    this.syncBlocks();
    this.updateShades(dt);
    this.updateTraps(dt);
    this.updateChase(dt);
    this.checkTriggers();
  }

  // --- Player ---------------------------------------------------------------

  private movePlayer(dt: number, input: SimInput, pushing: boolean) {
    const p = this.state.player;
    const move = clamp(input.move, -1, 1);
    const target = move * (pushing ? T.push : input.run ? T.run : T.walk);
    const rate = p.grounded ? (move ? T.groundAccel : T.friction) : T.airAccel;
    p.vx = approach(p.vx, target, rate * dt);
    if (move && !p.dashing) p.facing = move > 0 ? 1 : -1;

    // Dash: a short level burst, once per jump. A second jump press in the air does it too.
    this.dashWait -= dt;
    if (p.grounded) this.airDashed = false;
    const airJump = input.jumpPressed && !p.grounded && (this.jumping || this.sinceGround >= T.coyote);
    if ((input.dashPressed || airJump) && this.dashWait <= 0 && !this.airDashed && !pushing) {
      this.dashLeft = T.dashTime;
      this.dashWait = T.dashCooldown;
      this.airDashed = !p.grounded;
      this.events.emit('dash');
    }
    const wasDashing = p.dashing;
    p.dashing = this.dashLeft > 0;
    this.dashLeft -= dt;
    if (p.dashing) p.vx = p.facing * T.dash;
    else if (wasDashing) p.vx = p.facing * T.run;

    this.sinceGround = p.grounded ? 0 : this.sinceGround + dt;
    this.sinceJumpPress = input.jumpPressed ? 0 : this.sinceJumpPress + dt;
    if (this.sinceJumpPress < T.jumpBuffer && this.sinceGround < T.coyote && !this.jumping) {
      p.vy = T.jumpSpeed;
      this.jumping = true;
      this.sinceJumpPress = 9;
      p.grounded = false;
      this.events.emit('jump');
    } else {
      if (this.jumping && !input.jump && p.vy > 2) p.vy *= T.jumpCut;
      p.vy = p.dashing && !p.grounded ? 0 : p.grounded ? 0 : Math.max(p.vy - T.gravity * dt, -T.maxFall);
    }

    if (p.vy <= 0) this.controller.enableSnapToGround(0.15);
    else this.controller.disableSnapToGround();

    const want = { x: p.vx * dt, y: p.vy * dt, z: 0 };
    this.controller.computeColliderMovement(this.capsule, want, undefined, undefined, (c) => {
      // Solid shadows are one-way: jump up through them, land on top.
      const slab = this.slabHandles.get(c.handle);
      return !slab || (slab.solid && p.vy <= 0 && p.y >= slab.y - 0.06);
    });
    const got = this.controller.computedMovement();
    const wasGrounded = p.grounded;
    // The controller sometimes catches on the flat floor it is standing on and
    // stops for a frame. If nothing is really in the way, keep the full stride.
    if (wasGrounded && p.vy <= 0 && Math.abs(got.x) < Math.abs(want.x) * 0.95 && this.pathClear(want.x)) got.x = want.x;
    const fallSpeed = -p.vy;
    p.grounded = p.vy <= 0 && this.controller.computedGrounded();
    if (p.vy > 0 && got.y < want.y * 0.5) p.vy = 0;
    if (Math.abs(got.x) < Math.abs(want.x) * 0.3) p.vx = got.x / dt;

    p.prevX = p.x;
    p.prevY = p.y;
    p.prevGait = p.gait;
    this.place(p.x + got.x, p.y + got.y);

    if (p.grounded) {
      this.jumping = false;
      if (!wasGrounded && fallSpeed > 2) this.events.emit('land', { impact: clamp(fallSpeed / 14, 0, 1) });
      const before = Math.floor(p.gait * 2);
      p.gait += Math.abs(got.x) / gaitFor(Math.abs(got.x) / dt, pushing).cycle;
      if (Math.floor(p.gait * 2) !== before) this.events.emit('step', { running: Math.abs(got.x) / dt > 4.6, pushing });
    }

    if (Math.abs(got.x) < Math.abs(want.x) * 0.3) this.dashLeft = 0;
    const speed = Math.abs(got.x) / dt;
    p.anim = p.action ? p.action.kind : !p.grounded && this.sinceGround > 0.05
      ? (p.vy > 0 ? 'jump' : 'fall')
      : pushing ? 'push' : speed < 0.2 ? 'idle' : speed > 4.6 ? 'run' : 'walk';
  }

  private place(x: number, y: number) {
    const p = this.state.player;
    p.x = x;
    p.y = y;
    this.body.setNextKinematicTranslation({ x, y: y + T.height / 2, z: 0 });
  }

  /** Sweeps the capsule sideways, lifted just off the floor. */
  private pathClear(dx: number): boolean {
    if (!dx) return true;
    const p = this.state.player;
    const hit = this.world.castShape(
      { x: p.x, y: p.y + T.height / 2 + 0.05, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, { x: dx + Math.sign(dx) * 0.02, y: 0, z: 0 },
      this.capsule.shape, 0, 1, true, undefined, undefined, this.capsule, undefined,
      (c) => !this.slabHandles.has(c.handle),
    );
    return !hit;
  }

  // --- Moving things --------------------------------------------------------

  private pushBlocks(input: SimInput): boolean {
    const p = this.state.player;
    let pushing = false;
    p.pushing = null;
    this.state.movables.forEach((b, i) => {
      const body = this.blocks[i];
      const dx = b.x - p.x;
      const gap = Math.abs(dx) - b.w / 2 - T.radius;
      const beside = p.grounded && p.y < b.y + b.h / 2 - 0.3 && p.y > b.y - b.h && !p.climb;
      const push = beside && gap < 0.08 && input.move !== 0 && Math.sign(input.move) === Math.sign(dx);
      const v = body.linvel();
      body.setLinvel({ x: push ? Math.sign(dx) * T.push : 0, y: v.y, z: 0 }, true);
      if (push) p.pushing = b.id;
      pushing ||= push;
    });
    return pushing;
  }

  private syncBlocks() {
    this.state.movables.forEach((b, i) => {
      const t = this.blocks[i].translation();
      b.prevX = b.x;
      b.prevY = b.y;
      b.x = t.x;
      b.y = t.y;
      b.speed = Math.abs(b.x - b.prevX) * 60;
    });
  }

  private updateMovers(dt: number) {
    this.state.movers.forEach((m, i) => {
      const def = this.level.movers![i];
      if (m.running) m.clock += dt;
      const a = Math.sin((m.clock / def.period + (def.phase ?? 0)) * Math.PI * 2);
      m.prevX = m.x;
      m.prevY = m.y;
      m.x = def.x + def.dx * a;
      m.y = def.y + def.dy * a;
    });
  }

  private updateSwitches(dt: number) {
    const s = this.state, p = s.player;
    s.lamps.forEach((lamp, i) => {
      const def = this.level.lamps![i];
      if (def.dx) lamp.x = def.x + def.dx * Math.sin((s.time / (def.period ?? 6)) * Math.PI * 2);
    });
    for (const lamp of s.lamps) if (lamp.at !== undefined && !lamp.on && p.x >= lamp.at) this.setLamp(lamp.id, true);
    this.level.plates?.forEach((def, i) => {
      const plate = s.plates[i];
      const over = (x: number, y: number, r: number) => Math.abs(x - def.x) < def.w / 2 + r && Math.abs(y - def.y) < 0.2;
      const pressed = (p.grounded && over(p.x, p.y, 0.1)) || s.movables.some((b) => over(b.x, b.y - b.h / 2, 0.2)) || s.shades.some((h) => h.kind === 'mourner' && over(h.x, h.y, 0.15));
      if (pressed) plate.left = def.hold ?? 0;
      else plate.left -= dt;
      const down = pressed || plate.left > 0;
      if (down !== plate.down) {
        plate.down = down;
        this.events.emit('plate', { down });
        def.lamps?.forEach((id) => this.setLamp(id, down));
      }
    });
    this.level.gates?.forEach((def, i) => {
      const gate = s.gates[i];
      const open = this.level.plates?.some((pl, k) => s.plates[k].down && pl.gates?.includes(def.id)) || this.level.levers?.some((l, k) => s.levers[k].on && l.gates?.includes(def.id));
      const next = approach(gate.open, open ? 1 : 0, dt * (open ? 1.4 : 0.7));
      if (next === gate.open) return;
      gate.open = next;
      this.gates[i].setTranslation({ x: def.x, y: def.y + def.h / 2 + def.h * 0.92 * next, z: 0 });
    });
  }

  private setLamp(id: string, on: boolean) {
    const lamp = this.state.lamps.find((l) => l.id === id);
    if (!lamp || lamp.on === on) return;
    lamp.on = on;
    this.events.emit('lamp', { on });
  }

  // --- Lantern and solid shadows --------------------------------------------

  /** The interact key: a lever in reach, then the lantern. */
  private interact() {
    const { lantern, player: p } = this.state;
    const lever = p.grounded ? this.level.levers?.find((l) => Math.abs(l.x - p.x) < 0.95 && Math.abs(l.y - p.y) < 0.4) : undefined;
    if (lever) {
      p.action = { kind: 'lever', t: 0, x: lever.x, done: false };
      p.facing = lever.x >= p.x ? 1 : -1;
      return;
    }
    if (lantern.placed && p.grounded && Math.abs(lantern.pos.x - p.x) < 0.9 && Math.abs(lantern.pos.y - T.lanternY - p.y) < 0.3) {
      p.action = { kind: 'pick', t: 0, x: lantern.pos.x, done: false };
      this.events.emit('reach');
      return;
    }
    if (lantern.placed) {
      this.recallLantern();
      this.events.emit('lanternRecall');
      return;
    }
    const top = this.groundBelow(p.x, p.y);
    if (!p.grounded || top === null) {
      this.events.emit('lanternDenied');
      return;
    }
    p.action = { kind: 'place', t: 0, x: p.x, done: false };
    this.events.emit('reach');
  }

  /** Runs a hand action. The lantern or lever changes at the moment the hand gets there. */
  private updateAction(dt: number, input: SimInput): SimInput {
    const s = this.state, { player: p, lantern } = s, a = p.action;
    if (!a) return input;
    a.t += dt;
    const [touch, end] = a.kind === 'place' ? [T.placeTouch, T.placeEnd] : a.kind === 'pick' ? [T.pickTouch, T.pickEnd] : [T.leverPull, T.leverEnd];
    if (!a.done && a.t >= touch) {
      a.done = true;
      if (a.kind === 'place') {
        const top = this.groundBelow(a.x, p.y);
        if (top !== null) {
          lantern.placed = true;
          lantern.age = 0;
          lantern.pos = { x: a.x, y: top + T.lanternY, z: T.lanternZ };
          this.events.emit('lanternPlace');
        }
      } else if (a.kind === 'pick') {
        this.recallLantern();
        this.events.emit('lanternRecall');
      } else this.pullLever(a.x);
    }
    // Once the hand is free, any movement cancels the rest.
    if (a.t >= end || !p.grounded || (a.done && (input.move || input.jumpPressed || input.dashPressed))) {
      p.action = null;
      return input;
    }
    return { move: 0, run: false, jump: false, jumpPressed: false, interactPressed: false, dashPressed: false };
  }

  private pullLever(x: number) {
    const i = this.level.levers!.findIndex((l) => l.x === x), def = this.level.levers![i], state = this.state.levers[i];
    if (def.gates && state.on) return;
    state.on = !state.on;
    for (const m of this.state.movers) if (def.movers?.includes(m.id)) m.running = !m.running;
    for (const l of this.state.lamps) if (def.lamps?.includes(l.id)) this.setLamp(l.id, !l.on);
    this.events.emit('lever', { on: state.on });
  }

  private recallLantern() {
    this.state.lantern.placed = false;
    this.state.lantern.age = 0;
  }

  /** Height of the floor in front of the path, where the lantern is set down. */
  private groundBelow(x: number, y: number): number | null {
    let best: number | null = null;
    for (const g of this.level.ground) if (x > g.x0 + 0.1 && x < g.x1 - 0.1 && g.top <= y + 0.1) best = Math.max(best ?? -Infinity, g.top);
    return best;
  }

  private updateShadows(dt: number) {
    const s = this.state, { lantern, shadows, player: p } = s;
    lantern.age += dt;
    const casters: Caster[] = [
      ...this.level.solids,
      ...s.movables.map((b, i) => ({ ...b, casts: this.level.movables![i].casts })),
      ...s.movers.map((m, i) => ({ ...m, casts: this.level.movers![i].casts, reach: this.level.movers![i].reach })),
    ];
    const lights: { id: string; kind: LightKind; pos: Vec3 }[] = s.lamps.filter((l) => l.on).map((l) => ({ id: l.id, kind: 'lamp', pos: l }));
    if (lantern.placed) lights.push({ id: 'lantern', kind: 'lantern', pos: lantern.pos });

    const reach = (c: Caster, light: Vec3) => {
      if (Math.abs(c.x - light.x) > (c.reach ?? T.lanternReach) || Math.abs(c.y - light.y) > 7) return null;
      const cast = projectShadowEdge(light, c, T.wallZ);
      let edge = cast && clipToWall(cast, this.level.walls);
      // A brighter lamp erases the part of the shadow it falls on.
      for (const l of s.lamps) if (edge && l.on && l.wash && l !== light && Math.abs(edge.y - l.y) < l.wash) edge = cut(edge, l.x - l.wash, l.x + l.wash);
      return edge;
    };

    // What he stood on, so a moving shadow can carry him.
    const ride = p.grounded && !p.climb ? shadows.find((h) => h.solid && Math.abs(p.y - h.y) < 0.12 && p.x > h.x0 - T.radius && p.x < h.x1 + T.radius) : undefined;
    const live = new Set<string>();

    for (const light of lights) for (const c of casters) {
      if (c.casts !== light.kind) continue;
      const edge = reach(c, light.pos);
      if (!edge) continue;
      const id = `${light.id}:${c.id}`;
      live.add(id);
      let h = shadows.find((x) => x.id === id);
      if (!h) {
        shadows.push((h = { id, kind: light.kind, ...edge, solid: false, age: 0 }));
        this.events.emit('shadowStart', { id, size: edge.x1 - edge.x0, x: (edge.x0 + edge.x1) / 2 });
      }
      h.age += dt;
      const dy = edge.y - h.y;
      const dx = Math.abs(edge.x0 - h.x0) < Math.abs(edge.x1 - h.x1) ? edge.x0 - h.x0 : edge.x1 - h.x1;
      const moved = Math.abs(dy) + Math.abs(edge.x0 - h.x0) + Math.abs(edge.x1 - h.x1) > 1e-6;
      Object.assign(h, edge);
      if (!h.solid && h.age >= T.shadowDelay) {
        h.solid = true;
        this.addSlab(h);
        this.events.emit('shadowForm', { id, size: edge.x1 - edge.x0, x: (edge.x0 + edge.x1) / 2 });
      } else if (h.solid && moved) {
        this.moveSlab(h);
        if (h === ride) this.place(p.x + (this.pathClear(dx) ? dx : 0), p.y + dy);
      }
    }
    for (let i = shadows.length - 1; i >= 0; i--) {
      if (live.has(shadows[i].id)) continue;
      const { id, x0, x1 } = shadows[i];
      this.removeSlab(id);
      shadows.splice(i, 1);
      this.events.emit('shadowBreak', { id, size: x1 - x0, x: (x0 + x1) / 2 });
    }

    // In the air, keep showing the last preview.
    if (lantern.placed) s.previews = [];
    else if (p.grounded) {
      const floor = this.groundBelow(p.x, p.y);
      s.previews = [];
      if (floor !== null) {
        const from = { x: p.x, y: floor + T.lanternY, z: T.lanternZ };
        for (const c of casters) {
          const edge = c.casts === 'lantern' ? reach(c, from) : null;
          if (edge) s.previews.push({ id: c.id, from, ...edge });
        }
      }
    }
  }

  private addSlab(s: ShadowPlatform) {
    const h = T.slabThickness;
    const c = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid((s.x1 - s.x0) / 2, h / 2, 1).setTranslation((s.x0 + s.x1) / 2, s.y - h / 2, 0),
    );
    this.slabs.set(s.id, c);
    this.slabHandles.set(c.handle, s);
  }

  private moveSlab(s: ShadowPlatform) {
    const c = this.slabs.get(s.id)!;
    c.setHalfExtents({ x: (s.x1 - s.x0) / 2, y: T.slabThickness / 2, z: 1 });
    c.setTranslation({ x: (s.x0 + s.x1) / 2, y: s.y - T.slabThickness / 2, z: 0 });
  }

  private removeSlab(id: string) {
    const c = this.slabs.get(id);
    if (!c) return;
    this.slabHandles.delete(c.handle);
    this.slabs.delete(id);
    this.world.removeCollider(c, false);
  }

  // --- Dangers --------------------------------------------------------------

  private lightCircles() {
    const { lantern, player: p, lamps } = this.state;
    return [
      lantern.placed ? { x: lantern.pos.x, y: lantern.pos.y, r: T.placedLight } : { x: p.x, y: p.y, r: T.heldLight },
      ...lamps.filter((l) => l.on).map((l) => ({ x: l.x, y: l.y, r: T.lampLight })),
    ];
  }

  private updateShades(dt: number) {
    const s = this.state, p = s.player;
    if (!s.shades.length) return;
    const lights = this.lightCircles();
    const safe = lights.some((l) => Math.abs(p.x - l.x) < l.r && Math.abs(p.y - l.y) < 4);
    s.shades.forEach((h, i) => {
      const def = this.level.shades![i];
      h.prevX = h.x;
      const dx = p.x - h.x, level = p.y - h.y;
      if (h.kind === 'mourner') { this.moveMourner(h, def, dt); return; }
      const light = lights.find((l) => Math.abs(l.x - h.x) < l.r + 0.3 && Math.abs(l.y - h.y) < 4);
      const near = Math.abs(dx) < 10 && level > -1 && level < 2.6;
      let v = 0;
      h.lit = !!light;
      const hunting = !light && near && !safe;
      if (hunting && !h.hunting) this.events.emit('hunt');
      h.hunting = hunting;
      if (light) v = (Math.sign(h.x - light.x) || 1) * T.shadeFlee;
      else if (hunting) v = Math.sign(dx) * T.shadeHunt;
      else if (near) {
        // Waits just outside the light.
        const edge = lights.find((l) => Math.abs(l.x - h.x) < l.r + 1.1);
        v = edge ? 0 : Math.sign(dx) * T.shadeRoam * 2;
      } else {
        if (h.x <= def.x0 + 0.1) h.dir = 1;
        if (h.x >= def.x1 - 0.1) h.dir = -1;
        v = h.dir * T.shadeRoam;
      }
      if (v) h.dir = Math.sign(v);
      h.x = clamp(h.x + v * dt, def.x0, def.x1);
      if (!safe && !h.lit && Math.abs(dx) < 0.55 && level > -1 && level < 0.9) this.die();
    });
  }

  /** Light does not stop it. It walks to the lantern and stands over it, or to whoever carries it. */
  private moveMourner(h: SimState['shades'][number], def: { x0: number; x1: number }, dt: number) {
    const { lantern, player: p } = this.state;
    const placed = lantern.placed && Math.abs(lantern.pos.x - h.x) < 14 && Math.abs(lantern.pos.y - h.y) < 3;
    const seen = !lantern.placed && Math.abs(p.x - h.x) < 14 && p.y - h.y < 3.2 && p.y - h.y > -1;
    let v = 0;
    h.lit = placed;
    if (placed) {
      const d = lantern.pos.x - h.x;
      v = Math.abs(d) > 0.75 ? Math.sign(d) * T.mourner : 0;
      if (!v) h.dir = Math.sign(d) || 1;
    } else if (seen && Math.abs(p.x - h.x) > 0.1) v = Math.sign(p.x - h.x) * T.mourner;
    if (seen && !h.hunting) this.events.emit('hunt');
    h.hunting = seen;
    if (v) h.dir = Math.sign(v);
    h.x = clamp(h.x + v * dt, def.x0, def.x1);
    if (Math.abs(p.x - h.x) < 0.6 && p.y - h.y < 1.5 && p.y - h.y > -1) this.die();
  }

  private updateCrumbles(dt: number) {
    const s = this.state, p = s.player;
    this.level.crumbles?.forEach((def, i) => {
      const c = s.crumbles[i];
      if (!c.t && p.grounded && Math.abs(p.y - def.top) < 0.12 && p.x > def.x0 - T.radius && p.x < def.x1 + T.radius) {
        c.t = 1e-3;
        this.events.emit('crumble', { x: (def.x0 + def.x1) / 2 });
      } else if (c.t) c.t += dt;
      if (!c.fallen && c.t > def.delay) {
        c.fallen = true;
        this.crumbles[i].setEnabled(false);
      }
      if (c.fallen) c.y = def.top - 11 * (c.t - def.delay) ** 2;
    });
  }

  private updateTraps(dt: number) {
    const s = this.state, p = s.player;
    this.level.traps?.forEach((def, i) => {
      const trap = s.traps[i], dx = p.x - def.x, up = p.y - def.y;
      if (def.kind === 'jaws') {
        if (trap.t) trap.t += dt;
        else if (Math.abs(dx) < 0.45 && up > -0.2 && up < 0.2) {
          trap.t = 1e-3;
          this.events.emit('trap', { kind: 'jaws', x: def.x });
          this.die();
        }
      } else if (def.kind === 'saw') {
        // Out for a little over half of each cycle, sunk for the rest.
        const wave = Math.sin((s.time / T.sawPeriod) * Math.PI * 2);
        const was = trap.lift;
        trap.lift = clamp(wave * 2 + 0.3, 0, 1) * T.sawLift;
        if (!was && trap.lift && Math.abs(dx) < 9) this.events.emit('trap', { kind: 'saw', x: def.x });
        if (trap.lift > 0.2 && Math.abs(dx) < 0.55 && up > -0.6 && up < trap.lift + 0.15) this.die();
      } else {
        if (!trap.t) {
          if (dx > -T.rockReach && dx < 0 && Math.abs(up) < 2.5) {
            trap.t = 1e-3;
            this.events.emit('trap', { kind: 'rock', x: def.x });
          }
          return;
        }
        trap.t += dt;
        if (trap.lift <= 0) return;
        const fallen = Math.max(0, trap.t - T.rockWarn);
        trap.lift = Math.max(0, T.rockHeight - 0.5 * T.gravity * fallen * fallen);
        if (fallen && Math.abs(dx) < T.rockW / 2 + T.radius && up > -0.5 && trap.lift < up + T.height) this.die();
        if (!trap.lift) {
          this.fallen.set(def.id, this.addFixed({ x: def.x, y: def.y + T.rockH / 2, w: T.rockW, h: T.rockH, d: 2 }));
          this.events.emit('trapLand', { x: def.x });
        }
      }
    });
  }

  private updateChase(dt: number) {
    const def = this.level.chase, { chase, player: p } = this.state;
    if (!def) return;
    if (!chase.active) {
      if (p.x >= def.from && p.x < def.to && Math.abs(p.vx) > 0.5) {
        chase.active = true;
        chase.x = p.x - def.gap;
        this.events.emit('chase', { active: true });
      } else chase.x -= dt * 9;
      return;
    }
    // Never falls so far behind that it stops being a threat.
    chase.x += (def.speed + Math.max(0, p.x - chase.x - def.gap - 1) * 1.2) * dt;
    if (p.x >= def.to) {
      chase.active = false;
      this.events.emit('chase', { active: false });
    } else if (chase.x > p.x - 0.4) this.die();
  }

  private die() {
    if (this.state.dead || this.state.finished || this.state.ending) return;
    this.state.player.climb = this.state.player.action = null;
    this.state.dead = true;
    this.deadFor = 0;
    this.events.emit('death');
  }

  // --- Triggers -------------------------------------------------------------

  private checkTriggers() {
    const s = this.state, p = s.player, points = this.level.checkpoints;
    for (let i = points.length - 1; i > s.checkpoint; i--) {
      if (p.grounded && p.x >= points[i].x && Math.abs(p.y - points[i].y) < 0.6) {
        s.checkpoint = i;
        this.events.emit('checkpoint', { index: i });
        break;
      }
    }
    this.level.embers.forEach((e, i) => {
      if (s.embers[i] || Math.abs(e.x - p.x) > 0.65 || Math.abs(e.y - p.y - 0.65) > 1) return;
      s.embers[i] = true;
      this.events.emit('ember', { index: i });
    });
    if (p.y < this.level.killY) this.die();
    s.needsLantern = p.x > this.level.finishX && s.lantern.placed;
    if (this.level.ending) {
      if (!s.ending && !s.dead && p.grounded && p.x > this.level.finishX && !s.lantern.placed) {
        s.ending = { t: 0, lit: -1 };
        this.events.emit('ending', { beat: 'start' });
      }
      if (s.ending) s.needsLantern = false;
    } else if (!s.finished && !s.dead && p.x > this.level.finishX && !s.lantern.placed && !p.climb) {
      s.finished = true;
      this.events.emit('finish');
    }
  }

  /** Walks him to the ring, sets the lantern in it, waits for the Night, and walks on without it. */
  private directEnding(dt: number): SimInput {
    const s = this.state, e = s.ending!, p = s.player, ring = this.level.ending!.ring;
    const input = { move: 0, run: false, jump: false, jumpPressed: false, interactPressed: false, dashPressed: false };
    const was = e.t;
    e.t += dt;
    const beat = (at: number, name: 'night' | 'part' | 'walk') => { if (e.lit >= 0 && was - e.lit < at && e.t - e.lit >= at) this.events.emit('ending', { beat: name }); };
    if (e.lit < 0) {
      if (s.lantern.placed) e.lit = e.t;
      else if (p.x < ring - 0.05) input.move = 0.4;
      else if (e.t > 1 && !p.action && Math.abs(p.vx) < 0.1) input.interactPressed = true;
      return input;
    }
    beat(1.6, 'night'); beat(7, 'part'); beat(14.5, 'walk');
    const since = e.t - e.lit;
    if (since > 15.5 && since < 22) input.move = 0.34;
    if (since > 23.5 && !s.finished) {
      s.finished = true;
      this.events.emit('finish');
    }
    return input;
  }

  // --- Climbing -------------------------------------------------------------

  private ledges(): Ledge[] {
    const s = this.state;
    return [
      ...this.fixedLedges,
      ...(this.level.traps ?? []).filter((d) => this.fallen.has(d.id)).map((d) => ({ id: d.id, x0: d.x - T.rockW / 2, x1: d.x + T.rockW / 2, top: d.y + T.rockH })),
      ...(this.level.crumbles ?? []).filter((_, i) => !s.crumbles[i].fallen),
      ...s.movables.map((b) => ({ id: b.id, x0: b.x - b.w / 2, x1: b.x + b.w / 2, top: b.y + b.h / 2 })),
      ...s.shadows.filter((h) => h.solid).map((h) => ({ id: h.id, x0: h.x0, x1: h.x1, top: h.y })),
    ];
  }

  /** Catches an edge he is moving toward, if his hands can reach it and he would fit on top. */
  private tryGrab(input: SimInput) {
    const p = this.state.player, dir = Math.sign(input.move) as 1 | -1;
    if (!dir || p.grounded || p.vy > 1.5 || this.noGrab > 0) return;
    for (const l of this.ledges()) {
      const edge = dir > 0 ? l.x0 : l.x1, gap = (edge - p.x) * dir - T.radius, up = l.top - p.y;
      if (gap < -0.3 || gap > 0.2 || up < 0.25 || up > T.grabReach) continue;
      const blocked = this.world.intersectionWithShape(
        { x: edge + dir * (T.radius + 0.06), y: l.top + T.height / 2 + 0.06, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, this.capsule.shape,
        undefined, undefined, this.capsule, undefined, (c) => !this.slabHandles.has(c.handle),
      );
      if (blocked) continue;
      const low = up < 0.5;
      p.climb = { id: l.id, phase: low ? 'pull' : 'hang', low, t: 0, dir, x: edge, top: l.top, fromX: p.x - edge, fromY: p.y - l.top };
      p.vx = p.vy = 0;
      p.facing = dir;
      p.dashing = false;
      this.dashLeft = 0;
      if (!low) this.events.emit('grab', { shadow: this.slabs.has(l.id) });
      return;
    }
  }

  private updateClimb(dt: number, input: SimInput) {
    const p = this.state.player, c = p.climb!;
    p.prevX = p.x;
    p.prevY = p.y;
    p.prevGait = p.gait;
    const ledge = this.ledges().find((l) => l.id === c.id);
    const drop = !ledge || (c.phase === 'hang' && input.move === -c.dir);
    if (drop) {
      p.climb = null;
      this.noGrab = 0.35;
      this.sinceGround = 9;
      p.anim = 'fall';
      return;
    }
    c.x = c.dir > 0 ? ledge.x0 : ledge.x1;
    c.top = ledge.top;
    c.t += dt;
    const hangX = -c.dir * (T.radius + 0.02);
    if (c.phase === 'hang') {
      const k = clamp(c.t / 0.09, 0, 1);
      this.place(c.x + c.fromX + (hangX - c.fromX) * k, c.top + c.fromY + (-T.hangDrop - c.fromY) * k);
      p.anim = 'hang';
      if (c.t >= T.hangTime && (input.move === c.dir || input.jump)) {
        Object.assign(c, { phase: 'pull', t: 0, fromX: hangX, fromY: -T.hangDrop });
        this.events.emit('climb', { low: false });
      }
      return;
    }
    // Up beside the edge first, then over it: never through the corner.
    const u = clamp(c.t / (c.low ? T.mantleTime : T.pullTime), 0, 1), ease = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    this.place(c.x + c.fromX + (c.dir * 0.3 - c.fromX) * ease((u - 0.5) / 0.5), c.top + c.fromY + (0.02 - c.fromY) * ease(u / 0.62));
    p.anim = c.low ? 'mantle' : 'climb';
    if (u < 1) return;
    p.climb = null;
    p.grounded = true;
    this.jumping = this.airDashed = false;
    this.sinceGround = 0;
    p.vy = 0;
    p.vx = input.move === c.dir ? c.dir * T.walk * 0.7 : 0;
    p.anim = 'idle';
    if (c.low) this.events.emit('climb', { low: true });
  }

  private respawn() {
    const s = this.state;
    const at = this.level.checkpoints[s.checkpoint];
    this.body.setTranslation({ x: at.x, y: at.y + T.height / 2 + 0.02, z: 0 }, true);
    Object.assign(s.player, { x: at.x, y: at.y, prevX: at.x, prevY: at.y, vx: 0, vy: 0, facing: 1, grounded: true, anim: 'idle', dashing: false, climb: null, action: null, pushing: null });
    s.crumbles.forEach((c, i) => { Object.assign(c, { t: 0, fallen: false, y: this.level.crumbles![i].top }); this.crumbles[i].setEnabled(true); });
    this.jumping = false;
    this.dashLeft = 0;
    this.recallLantern();
    s.lamps.forEach((l) => { if (l.at !== undefined) l.on = at.x >= l.at; });
    s.shades.forEach((h, i) => { h.x = h.prevX = this.level.shades![i].x; h.hunting = false; });
    s.chase = { active: false, x: at.x - 60 };
    this.fallen.forEach((c) => this.world.removeCollider(c, false));
    this.fallen.clear();
    s.traps.forEach((t) => { t.t = 0; t.lift = t.kind === 'rock' ? T.rockHeight : 0; });
    s.dead = false;
    this.events.emit('respawn');
  }
}
