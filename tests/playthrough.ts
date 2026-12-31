/** Plays every level without a browser, and checks that the puzzles cannot simply be skipped. */
import assert from 'node:assert/strict';
import { EventBus, type GameEvents } from '../src/core/events';
import { LEVELS } from '../src/levels';
import { PRACTICE } from '../src/levels/practice';
import { GameSim, initPhysics } from '../src/sim/sim';
import type { SimInput } from '../src/sim/types';

const none: SimInput = { move: 0, run: false, jump: false, jumpPressed: false, interactPressed: false, dashPressed: false };
type Leap = { run?: boolean; dash?: number; recall?: number; settle?: number };

class Bot {
  events = new EventBus<GameEvents>();
  sim: GameSim;
  deaths = 0;
  constructor(readonly level: number, checkpoint = 0) {
    this.events.on('death', () => this.deaths++);
    this.sim = new GameSim(LEVELS[level], this.events, checkpoint);
  }
  get p() { return this.sim.state.player; }
  get s() { return this.sim.state; }
  shadow(id: string) { return this.s.shadows.find((h) => h.id.endsWith(id))!; }
  tick(i: Partial<SimInput> = {}, n = 1) { for (let k = 0; k < n; k++) this.sim.step(1 / 60, { ...none, ...i }); }
  go(x: number, run = false, max = 1500) {
    while (Math.abs(this.p.x - x) > 0.09 && max-- > 0) {
      const way = Math.sign(x - this.p.x), traps = LEVELS[this.level].traps ?? [];
      const ahead = (kind: string, near: number, far: number) => traps.some((t) => t.kind === kind && Math.abs(t.y - this.p.y) < 1 && (t.x - this.p.x) * way > near && (t.x - this.p.x) * way < far);
      // Runs under rocks, and jumps jaws and saws.
      const hurry = way > 0 && ahead('rock', -1.5, 4.5);
      const landed = this.s.traps.some((t, i) => t.kind === 'rock' && t.t > 0 && !t.lift && (traps[i].x - this.p.x) * way > 0.6 && (traps[i].x - this.p.x) * way < 1.5 && Math.abs(traps[i].y - this.p.y) < 0.5);
      const jump = this.p.grounded && (landed || ahead('jaws', 0.6, 1.3) || ahead('saw', 0.6, 1.3));
      this.tick({ move: way, run: hurry || (run && Math.abs(this.p.x - x) > 0.8), jump, jumpPressed: jump });
      if (jump) while (max-- > 0 && !this.s.dead) { this.tick({ move: way, run: hurry, jump: true }); if (this.p.grounded) break; }
    }
  }
  /** Moves right until `edge`, jumps, and keeps going until landing. */
  leap(edge: number, o: Leap = {}) {
    const run = o.run ?? true;
    let max = 900;
    while (this.p.x < edge && max-- > 0 && !this.s.dead) this.tick({ move: 1, run });
    this.tick({ move: 1, run, jump: true, jumpPressed: true });
    for (let f = 0; f < 200; f++) {
      this.tick({ move: 1, run, jump: true, dashPressed: f === o.dash, interactPressed: f === o.recall });
      if ((this.p.grounded && !this.p.climb) || this.s.dead) break;
    }
    this.tick({}, o.settle ?? 8);
  }
  /** Jumps at `edge` and steers to land at `to`. */
  hop(edge: number, to: number) {
    this.go(edge, false);
    this.tick({ move: Math.sign(to - this.p.x), jump: true, jumpPressed: true });
    for (let f = 0; f < 120; f++) {
      const d = to - this.p.x;
      this.tick({ move: Math.abs(d) > 0.12 ? Math.sign(d) : 0, jump: true });
      if (this.p.grounded || this.s.dead) break;
    }
    this.tick({}, 8);
  }
  until(cond: () => boolean, max = 1500) { while (!cond() && max-- > 0) this.tick(); assert.ok(max > 0, 'waited too long'); }
  /** Sets the lantern down and waits for the shadow. */
  lantern() { this.tick({ interactPressed: true }); this.tick({}, 62); }
  /** Calls it back, or picks it up if it is at his feet. */
  recall() { this.tick({ interactPressed: true }); this.tick({}, 30); assert.ok(!this.s.lantern.placed, 'lantern still down'); }
  lever() { this.tick({ interactPressed: true }); this.tick({}, 32); }
  /** Jumps at a high edge and holds toward it until he stands on top. */
  climb(edge: number, dir = 1, run = false) {
    this.go(edge, run);
    this.tick({ move: dir, run, jump: true, jumpPressed: true });
    let hung = false;
    for (let f = 0; f < 150; f++) { this.tick({ move: dir, run, jump: true }); hung ||= this.p.anim === 'climb'; if (this.p.grounded || this.s.dead) break; }
    this.tick({}, 6);
    return hung;
  }
  push(from: number, to: number) { this.go(from); let m = 900; while (this.s.movables.every((b) => Math.abs(b.x - to) > 0.07) && m-- > 0) this.tick({ move: 1 }); this.tick({}, 5); assert.ok(m > 0, 'block did not arrive'); }
  finish() { this.go(LEVELS[this.level].finishX + 1, true); assert.ok(this.s.finished, `not finished, at ${this.p.x.toFixed(1)},${this.p.y.toFixed(1)}`); }
}

const near = (a: number, b: number, e = 0.12) => assert.ok(Math.abs(a - b) < e, `expected ${b}, got ${a}`);
let failed = 0;
const only = process.argv[2];
const test = (name: string, fn: () => void) => {
  if (only && !name.includes(only)) return;
  try { fn(); console.log('ok   ', name); } catch (e) { failed++; console.log('FAIL ', name, '-', (e as Error).message.split('\n')[0], (e as Error).stack?.match(/playthrough\.ts:\d+/g)?.slice(-3).join(' ')); }
};

await initPhysics();

// --- Feel --------------------------------------------------------------------

test('feel: running on flat ground never catches', () => {
  for (let phase = 0; phase < 12; phase++) {
    const b = new Bot(0); b.tick({ move: 1 }, phase); b.tick({ move: 1, run: true }, 14);
    while (b.p.x < 6.4) { b.tick({ move: 1, run: true }); assert.ok(b.p.vx > 6.5, `caught at ${b.p.x}`); }
  }
});
test('feel: jump apex is about 2 m, and one dash per jump', () => {
  const b = new Bot(0); let top = 0, n = 0; b.events.on('dash', () => n++);
  b.tick({ jump: true, jumpPressed: true });
  for (let i = 0; i < 60; i++) { b.tick({ jump: true }); top = Math.max(top, b.p.y); }
  near(top, 2, 0.08);
  b.tick({ jump: true, jumpPressed: true }); b.tick({ jump: true }, 12); do b.tick({ jump: true, dashPressed: true }); while (!b.p.grounded);
  assert.equal(n, 1);
});

test('feel: a second jump press in the air dashes, once', () => {
  const b = new Bot(0); let n = 0; b.events.on('dash', () => n++);
  b.tick({ jump: true, jumpPressed: true }); b.tick({ jump: true }, 12);
  assert.equal(n, 0);
  b.tick({ jump: true, jumpPressed: true }); b.tick({ jump: true }, 12);
  b.tick({ jump: true, jumpPressed: true }); b.tick({ jump: true }, 60);
  assert.equal(n, 1);
});

// --- Quick start -------------------------------------------------------------

test('quick start: every step can be done, and it finishes', () => {
  LEVELS.push(PRACTICE);
  try {
    const b = new Bot(LEVELS.length - 1);
    b.go(4); b.hop(9.6, 14); b.go(21.6); b.lantern(); b.hop(22.85, 23.5); b.hop(24, 26); b.leap(29, { run: false });
    near(b.p.y, 4);
    b.recall(); b.finish(); assert.equal(b.deaths, 0);
  } finally { LEVELS.pop(); }
});

// --- Traps -------------------------------------------------------------------
const trapAt = (level: number, kind: string) => { const d = LEVELS[level].traps!.find((t) => t.kind === kind)!; return { ...d, i: LEVELS[level].traps!.indexOf(d) }; };
const beside = (level: number, kind: string, back: number) => {
  const t = trapAt(level, kind), b = new Bot(level);
  b.sim.dispose();
  const points = LEVELS[level].checkpoints.filter((c) => c.x <= t.x - back && Math.abs(c.y - t.y) < 0.1);
  b.sim = new GameSim(LEVELS[level], b.events, LEVELS[level].checkpoints.indexOf(points.at(-1)!));
  for (let i = 0; i < 900 && b.p.x < t.x - back; i++) b.tick({ move: 1 });
  assert.ok(b.p.x >= t.x - back - 0.1 && !b.deaths, 'never reached the trap');
  return { b, t };
};
test('trap: jaws kill a walker, spare a jumper, and reset', () => {
  const { b, t } = beside(1, 'jaws', 1.2);
  for (let i = 0; i < 60 && !b.s.dead; i++) b.tick({ move: 1 });
  assert.ok(b.s.dead, 'walked through');
  b.tick({}, 70);
  assert.equal(b.s.traps[t.i].t, 0);
  while (b.p.x < t.x - 1.1) b.tick({ move: 1 });
  b.tick({ move: 1, jump: true, jumpPressed: true });
  for (let i = 0; i < 60; i++) b.tick({ move: 1, jump: true });
  assert.ok(!b.s.dead && b.p.x > t.x + 1, 'did not clear');
});
test('trap: a falling rock catches a walker, not a runner or someone who waits', () => {
  const walk = beside(1, 'rock', 4), run = beside(1, 'rock', 4), wait = beside(1, 'rock', 3);
  for (let i = 0; i < 150; i++) { walk.b.tick({ move: walk.b.p.x < walk.t.x + 2 ? 1 : 0 }); run.b.tick({ move: run.b.p.x < run.t.x + 2 ? 1 : 0, run: true }); wait.b.tick(); }
  assert.ok(walk.b.deaths, 'walker survived');
  assert.ok(!run.b.deaths && run.b.p.x > run.t.x + 1.5, 'runner died');
  wait.b.go(wait.t.x + 2);
  assert.ok(!wait.b.deaths, 'waiting did not help');
});
test('trap: a fallen rock is solid, can be stood on, and clears on retry', () => {
  const { b, t } = beside(1, 'rock', 3);
  b.tick({}, 90);
  for (let i = 0; i < 90; i++) b.tick({ move: 1 });
  assert.ok(b.p.x < t.x - 0.7, `walked through it, at ${b.p.x}`);
  b.hop(b.p.x - 0.4, t.x);
  near(b.p.y, t.y + 0.95);
  (b.sim as unknown as { die(): void }).die(); b.tick({}, 70);
  assert.equal(b.s.traps[t.i].lift, 5, 'still down after a retry');
});
test('trap: a saw can be waited out', () => {
  const { b, t } = beside(3, 'saw', 1.5);
  b.until(() => b.s.traps[t.i].lift > 0.3);
  b.until(() => b.s.traps[t.i].lift === 0);
  for (let i = 0; i < 40; i++) b.tick({ move: 1, run: true });
  assert.ok(!b.s.dead && b.p.x > t.x + 1, 'caught by the saw');
});

// --- Body: what the animation relies on ---------------------------------------

test('body: he climbs a wall in stages, without jumping through space', () => {
  const b = new Bot(0, 1); b.go(30.6);
  b.tick({ move: 1, jump: true, jumpPressed: true });
  const seen: string[] = []; let far = 0, x = b.p.x, y = b.p.y;
  for (let i = 0; i < 160; i++) {
    b.tick({ move: 1, jump: true });
    if (seen.at(-1) !== b.p.anim) seen.push(b.p.anim);
    far = Math.max(far, Math.hypot(b.p.x - x, b.p.y - y)); x = b.p.x; y = b.p.y;
    if (b.p.grounded) break;
  }
  near(b.p.y, 2.6); assert.ok(far < 0.2, `moved ${far} m in one frame`);
  assert.ok(seen.join().includes('hang,climb'), seen.join());
});
test('body: he hangs until told, and drops when told', () => {
  const b = new Bot(0, 1); b.go(30.6); b.tick({ move: 1, jump: true, jumpPressed: true });
  for (let i = 0; i < 90 && !b.p.climb; i++) b.tick({ move: 1, jump: true });
  b.tick({}, 90); assert.equal(b.p.anim, 'hang'); b.tick({ move: -1 }, 40); near(b.p.y, 0);
});
test('body: hands meet the block, he never enters it, and stops when it stops', () => {
  const b = new Bot(1, 2); b.hop(47, 49.4); let anims = 0;
  for (let i = 0; i < 500; i++) { b.tick({ move: 1 }); const m = b.s.movables[0]; assert.ok(m.x - m.w / 2 - b.p.x > 0.27, 'inside the block'); if (b.p.pushing) { anims++; assert.equal(b.p.anim, 'push'); } }
  assert.ok(anims > 100); b.tick({}, 2); assert.equal(b.p.pushing, null); assert.equal(b.p.anim, 'idle');
});
test('body: the lantern lands with the hand, and the ledge holds when it looks finished', () => {
  const b = new Bot(0, 2); b.go(52.1); b.tick({ interactPressed: true }); let at = -1, solid = -1;
  for (let i = 0; i < 80; i++) { b.tick(); if (at < 0 && b.s.lantern.placed) at = i; if (solid < 0 && b.s.shadows[0]?.solid) solid = i; if (at < 0) assert.equal(b.p.anim, 'place'); }
  near(at / 60, 0.4, 0.05); near((solid - at) / 60, 0.5, 0.05);
});
test('body: a footstep for every half stride', () => {
  const b = new Bot(0); let n = 0; b.events.on('step', () => n++); b.tick({ move: 1, run: true }, 40); near(n, b.p.gait * 2, 1.01);
});

// --- 0 First Light -----------------------------------------------------------

const last = (b: Bot) => b.s.shadows.at(-1)!;
test('0: beaten from start to finish', () => {
  const b = new Bot(0);
  assert.ok(b.s.lantern.placed); b.go(2.4); b.recall();
  b.hop(6.3, 8); near(b.p.y, 0.8); b.go(10); b.hop(12, 14); near(b.p.y, 1.1);
  b.leap(21.8); near(b.p.y, 0); assert.ok(b.p.x > 26.5);
  assert.ok(b.climb(30.6), 'no climb'); near(b.p.y, 2.6); b.go(34.6); b.leap(37.6); near(b.p.y, 0); assert.ok(b.p.x > 42.4, `jump fell short ${b.p.x}`);
  b.go(52.1); const v = { ...b.s.previews[0] }; b.lantern(); near(b.s.shadows[0].x0, v.x0, 0.01); near(b.s.shadows[0].y, v.y, 0.01);
  b.hop(52.8, 54); near(b.p.y, 1.2); b.leap(54.4); near(b.p.y, 2.86); b.leap(last(b).x1 - 0.1); near(b.p.y, 4);
  b.recall(); b.go(71.4); b.lantern(); b.hop(72.8, 74); near(b.p.y, 5.2); b.leap(74.4); near(b.p.y, 6.86); b.leap(last(b).x1 - 0.1); near(b.p.y, 4); assert.ok(b.p.x > 88.6);
  b.recall(); b.go(94.1); b.lantern(); b.hop(95.4, 96.6); near(b.p.y, 5.2); b.leap(97); near(b.p.y, 6.86); assert.ok(b.climb(last(b).x1 - 0.2), 'no climb'); near(b.p.y, 9.4);
  b.go(117); assert.ok(b.s.needsLantern && !b.s.finished); b.recall(); assert.ok(b.s.finished); assert.equal(b.deaths, 0);
});
test('0: walking cannot clear either gap', () => {
  const a = new Bot(0); a.hop(6.3, 8); a.go(10); a.hop(12, 14); a.leap(21.9, { run: false }); assert.ok(a.s.dead || a.p.y < 0);
  const b = new Bot(0, 1); b.climb(30.6); b.leap(37.9, { run: false }); assert.ok(b.s.dead || b.p.y < 0, `at ${b.p.x}`);
});
test('0: dashing cannot skip the shadow pit or the last wall', () => {
  for (let f = 0; f < 60; f += 3) { const b = new Bot(0, 3); b.hop(72.8, 74); b.leap(74.5, { dash: f }); assert.ok(b.s.dead || b.p.y < 3.5 || b.p.x < 88.5, `pit skipped at ${f}`); }
  for (let f = 0; f < 60; f += 3) { const b = new Bot(0, 4); b.hop(95.4, 96.6); b.leap(97.1, { dash: f }); assert.ok(b.p.y < 9, `wall skipped at ${f}`); }
});

// --- 1 The Ash Wood ----------------------------------------------------------

const wood1 = (d: number, push = true, dash?: number) => {
  const b = new Bot(1, 2); b.hop(47, 49.4); if (push) b.push(50, 61);
  const x = b.s.movables[0].x; b.go(x - d); b.lantern(); b.hop(x - 1.25, x); b.leap(x + 0.4, { dash });
  if (b.p.y > 2) b.leap(b.shadow('block51.5').x1 - 0.1, { dash });
  return b;
};
for (const d of [2.1, 2.5, 2.9]) test(`1: block puzzle with the light ${d} m behind`, () => near(wood1(d).p.y, 5.2));
test('1: block puzzle needs the push, even with a dash', () => { for (const d of [2.5, 3.4, 4.2]) for (const f of [undefined, 10, 18, 24, 30]) assert.ok(wood1(d, false, f).p.y < 5, `${d} ${f}`); });
/** Pushes the third block left to the curb from its right side. */
const pushLeft = (b: Bot, to: number) => { const m = b.s.movables[2]; b.climb(m.x - 1.3); b.go(m.x + 1.6); let n = 900; while (m.x > to + 0.07 && n-- > 0) b.tick({ move: -1 }); b.tick({}, 5); assert.ok(n > 0, 'block did not arrive'); };
const hopLeft = (b: Bot, edge: number, to: number) => b.hop(edge, to);
test('1: beaten from start to finish', () => {
  const b = new Bot(1);
  b.hop(5.3, 7); b.go(9); b.hop(11, 13); b.leap(19.8); assert.ok(b.p.x > 24.7); b.go(35, true); b.leap(37.8); assert.ok(b.p.x > 42.7);
  b.hop(47, 49.4); b.push(50, 61); b.go(58.5); b.lantern(); b.hop(59.75, 61); b.leap(61.4); b.leap(b.shadow('block51.5').x1 - 0.1); near(b.p.y, 5.2);
  b.recall(); b.go(74); b.hop(75.3, 77); b.hop(85.6, 87.8); b.push(88.4, 96.8);
  b.go(93.6); b.lantern(); b.hop(95.6, 96.8); b.hop(96.9, 98.7); if (b.p.y < 7) near(b.p.y, 6.4);
  if (b.p.y < 7) b.leap(99.2); near(b.p.y, 8.06); b.leap(b.shadow('block90.5').x1 - 0.1); near(b.p.y, 8.06); b.leap(b.shadow('stone98.8').x1 - 0.1); near(b.p.y, 5.2); assert.ok(b.p.x > 117);
  b.recall(); b.go(150); assert.ok(b.p.x < 149.8, 'gate was open'); 
});
test('1: the backward shadow opens the gate', () => {
  const b = new Bot(1, 5); b.hop(129.6, 132); pushLeft(b, 131.5); b.go(134); b.lantern(); near(b.shadow('block141').y, 8.06);
  hopLeft(b, 132.8, 131.5); near(b.p.y, 6.4); b.climb(131.1, -1, true); near(b.p.y, 8.06);
  b.climb(b.shadow('block141').x0 + 0.2, -1, true); near(b.p.y, 9.8); b.go(119); b.lever(); b.tick({}, 60); assert.ok(b.s.gates[0].open > 0.9);
  b.go(123.4); b.recall(); b.hop(129.6, 130.6); b.climb(b.p.x, 1); b.finish(); assert.equal(b.deaths, 0);
});
test('1: the plank is out of reach until the block is moved', () => {
  for (const d of [1.5, 3, 4.2]) { const b = new Bot(1, 5); b.hop(129.6, 132); b.climb(139.5); b.go(141 + d); b.lantern(); b.hop(142.3, 141); b.climb(140.6, -1, true); if (b.p.y > 8) b.climb(b.shadow('block141').x0 + 0.2, -1, true); assert.ok(b.p.y < 9.5); }
});

// --- 2 The Hanging Quarry ----------------------------------------------------

test('2: beaten from start to finish', () => {
  const b = new Bot(2);
  b.hop(4.8, 7); b.leap(13.8); assert.ok(b.p.x > 18.7);
  b.go(27); b.lantern(); b.go(29.8); const lift = b.shadow('swing30');
  b.until(() => lift.y < 1.55); b.hop(29.8, 31); near(b.p.y, lift.y, 0.1); b.go((lift.x0 + lift.x1) / 2 + 1.2);
  b.until(() => lift.y > 5.1); near(b.p.y, lift.y, 0.05); b.leap(lift.x1 - 0.1); near(b.p.y, 6);
  b.recall(); b.hop(43.8, 48); b.go(57); b.lantern(); const ferry = b.shadow('swing63');
  b.until(() => ferry.x0 > 63); b.until(() => ferry.x0 < 57.7); b.hop(57.4, 58.6); near(b.p.y, ferry.y, 0.1);
  b.go((ferry.x0 + ferry.x1) / 2); b.until(() => ferry.x1 > 74.8); near(b.p.y, ferry.y, 0.05); assert.ok(b.p.x > ferry.x0 && b.p.x < ferry.x1, 'slid off');
  b.go(74.3, true); b.recall(); b.tick({}, 50); near(b.p.y, 6);
  b.go(88.5, true); b.lantern(); const one = b.shadow('swing92'), two = b.shadow('swing97');
  b.go(89.6); b.until(() => one.y < 7.3); b.leap(89.7, { settle: 0 }); near(b.p.y, one.y, 0.1); b.go(one.x1 - 0.5);
  b.until(() => one.y > 9.2); b.leap(one.x1 - 0.1, { settle: 0 }); near(b.p.y, two.y, 0.1); b.go(two.x1 - 0.5); b.until(() => two.y > 9); b.leap(two.x1 - 0.1); near(b.p.y, 6); assert.ok(b.p.x > 107);
  b.recall(); b.go(122.5); b.lever(); b.go(126.6); b.lantern(); b.go(122.5); const bridge = b.shadow('swing133.5');
  b.until(() => bridge.x0 > 138); b.until(() => (bridge.x0 + bridge.x1) / 2 < 136.6); b.lever(); const c = (bridge.x0 + bridge.x1) / 2; b.tick({}, 60); near((bridge.x0 + bridge.x1) / 2, c, 0.01); assert.ok(Math.abs(c - 135.5) < 1.6, `stopped at ${c}`);
  b.leap(127.8); near(b.p.y, bridge.y, 0.1); b.leap(bridge.x1 - 0.1); near(b.p.y, 6); assert.ok(b.p.x > 142.6);
  b.recall(); b.climb(147.2); near(b.p.y, 8.7); b.climb(152.2); near(b.p.y, 11.4); b.climb(157.2); near(b.p.y, 14.1); b.finish(); assert.equal(b.deaths, 0);
});
test('2: the terrace is out of reach without the light', () => { const b = new Bot(2, 1); b.climb(36, 1, true); assert.ok(b.p.y < 1); });
test('2: the crane bridge needs the lever', () => { const b = new Bot(2, 5); b.go(126.6); b.lantern(); const h = b.shadow('swing133.5'); assert.ok(h.x0 > 133, 'parked too close'); b.leap(127.8, { dash: 20 }); assert.ok(b.s.dead || b.p.y < 5); });

// --- 3 The Lamp House --------------------------------------------------------

test('3: beaten from start to finish', () => {
  const b = new Bot(3);
  b.hop(7, 9.5); b.push(10, 18); b.hop(16.7, 18); b.hop(18.2, 20.5); b.go(26.5); assert.ok(b.p.x > 26);
  b.go(30); b.tick({}, 34); assert.ok(b.s.lamps[0].on); b.leap(33.8, { settle: 0 }); near(b.p.y, 1.5); b.leap(b.shadow('hung39.05').x1 - 0.1, { settle: 0 }); near(b.p.y, 1.5); b.leap(b.shadow('hung43.28').x1 - 0.1); near(b.p.y, 0); assert.ok(b.p.x > 50);
  b.push(53.5, 61); assert.ok(b.s.lamps[1].on); b.hop(59.7, 61); b.hop(61.2, 63); b.go(63); b.lantern();
  b.hop(63.8, 65); near(b.p.y, 1.2); b.leap(65.4); near(b.p.y, 2.86); const top = b.shadow('hung68.28'); b.go((top.x0 + top.x1) / 2 - 0.4);
  b.hop(b.p.x, (top.x0 + top.x1) / 2); near(b.p.y, top.y, 0.1); b.leap(top.x1 - 0.2); near(b.p.y, 6);
  b.recall(); b.leap(80.8, { dash: 22 }); assert.ok(b.p.x > 88.2, `short ${b.p.x}`);
  b.go(95.8); b.hop(96.7, 98.3); assert.ok(b.s.lamps[2].on); b.push(98.3, 103); b.tick({}, 10); assert.ok(!b.s.lamps[2].on);
  b.hop(101.7, 103); b.hop(103.2, 105.2); b.go(105.2); b.lantern(); b.hop(106.8, 108); near(b.p.y, 7.2); b.leap(108.4); near(b.p.y, 8.86); b.leap(b.shadow('stone108').x1 - 0.1); near(b.p.y, 6); assert.ok(b.p.x > 121.6);
  b.recall(); b.go(133); const f = b.shadow('swing:hung142'); b.until(() => f.x0 > 139); b.until(() => f.x0 < 136.4); b.leap(133.8, { settle: 0 }); near(b.p.y, f.y, 0.1); b.go(b.p.x + 1);
  b.until(() => f.x1 > 147.4); near(b.p.y, f.y, 0.05); b.leap(f.x1 - 0.15); near(b.p.y, 6); assert.ok(b.p.x > 149.6); b.finish(); assert.equal(b.deaths, 0);
});
test('3: the gate closes without a weight', () => { const b = new Bot(3); b.hop(7, 9.5); b.climb(10.7); b.go(13.6); b.go(18); b.tick({}, 90); assert.ok(b.s.gates[0].open > 0.9); for (let i = 0; i < 400; i++) b.tick({ move: 1 }); assert.ok(b.p.x < 24); });
test('3: the lamp ledges fade', () => { const b = new Bot(3, 1); b.go(30); b.tick({}, 40); b.go(28); b.tick({}, 300); assert.ok(!b.s.shadows.some((h) => h.id.startsWith('mid'))); });
test('3: the high terrace needs the lamp', () => { const b = new Bot(3, 2); b.climb(54.2); b.go(57); b.hop(60.8, 63); b.go(63); b.lantern(); b.hop(63.8, 65); b.leap(65.4); assert.ok(!b.s.shadows.some((h) => h.id.startsWith('high'))); for (const e of [70.4, 70.8]) b.climb(e, 1, true); assert.ok(b.p.y < 5); });
test('3: the flood lamp erases the bridge until its plate is free', () => { const b = new Bot(3, 4); b.tick({}, 3); b.go(95.8); b.hop(96.7, 98.3); b.climb(98.3); b.go(101.5); b.hop(103, 105.2); b.go(105.2); assert.equal(b.s.previews.length, 0); b.lantern(); assert.ok(!b.s.shadows.some((h) => h.id.endsWith('stone108'))); });

// --- 4 The Hollow ------------------------------------------------------------

test('4: beaten from start to finish', () => {
  const b = new Bot(4);
  b.hop(3.8, 6); b.go(20); b.leap(23.8); assert.ok(b.p.x > 28.7); assert.equal(b.deaths, 0, 'shade 1');
  b.go(42); b.lantern(); b.hop(43.3, 44.5); near(b.p.y, 1.2); b.leap(44.9); near(b.p.y, 2.86); b.leap(last(b).x1 - 0.1, { recall: 8 }); near(b.p.y, 0); assert.ok(b.p.x > 56.6); assert.equal(b.deaths, 0, 'island');
  b.climb(59.4); b.go(71.6, true); b.lantern(); const m = b.s.shades.find((h) => h.kind === 'mourner')!; assert.ok(m.x > 73.4, `mourner too close ${m.x}`);
  b.go(62.4, true); b.hop(62.4, 60.9); near(b.p.y, 1.1); b.climb(61.3); near(b.p.y, 2.6); assert.equal(b.deaths, 0, 'mourner'); b.until(() => b.s.plates[0].down); b.tick({}, 60); assert.ok(b.s.gates[0].open > 0.9);
  b.go(75.6); b.leap(75.8); near(b.p.y, 0); b.go(86, true); assert.ok(b.p.x > 85.8, 'gate shut'); b.recall(); assert.equal(b.deaths, 0, 'gate');
  b.hop(89, 91.4); b.push(92.2, 103); b.go(100.5); b.lantern(); b.hop(101.75, 103); near(b.p.y, 1.2); b.leap(103.4); near(b.p.y, 2.86); b.leap(last(b).x1 - 0.1); near(b.p.y, 5.2);
  b.recall(); b.finish(); assert.equal(b.deaths, 0);
});
test('4: leaving the light behind is deadly', () => { const b = new Bot(4); b.hop(3.8, 6); b.go(9); b.lantern(); b.go(20, false, 400); assert.ok(b.deaths > 0); });
test('4: the mourner ignores light, and the gate cannot be jumped', () => {
  const b = new Bot(4, 2); b.climb(59.4); b.go(66); b.tick({}, 700); assert.ok(b.deaths > 0);
  for (let f = 0; f < 50; f += 4) { const c = new Bot(4, 2); c.climb(59.4); c.climb(61.3); near(c.p.y, 2.6); c.leap(75.9, { dash: f }); assert.ok(c.s.dead || c.p.x < 84.2, `gate skipped at ${f}`); }
});

// --- 5 The Last Light --------------------------------------------------------

const z = { settle: 0 };
test('5: beaten from start to finish, to the end of the closing scene', () => {
  const b = new Bot(5);
  b.leap(15, z); b.leap(21.8, z); b.leap(30, z); b.leap(37.8, z); near(b.p.y, 1.2); b.leap(44.2, z); assert.equal(b.deaths, 0, `early ${b.p.x}`); b.leap(52.6, z); near(b.p.y, 0); assert.ok(b.s.crumbles[0].t > 0); assert.equal(b.deaths, 0, `crumble ${b.p.x}`);
  b.leap(63.8, z); near(b.p.y, 1.5); b.leap(b.shadow('hung68.85').x1 - 0.1, z); near(b.p.y, 1.5); b.leap(b.shadow('hung73.28').x1 - 0.1, z); assert.ok(b.p.x > 79.6); b.leap(81.8, z); b.leap(90.8, { settle: 0, dash: 22 }); assert.ok(b.p.x > 98, `gap ${b.p.x}`); assert.equal(b.deaths, 0, 'chase');
  b.go(104); b.hop(105, 107); b.push(107.2, 115); b.go(112.7); b.lantern(); b.hop(113.75, 115); near(b.p.y, 1.2);
  b.leap(115.4); near(b.p.y, 2.86); const lift = b.shadow('swing120'); b.go(b.shadow('block109').x1 - 0.5); b.until(() => lift.y > 5); b.until(() => lift.y < 3.7); b.hop(b.p.x, 123.4); near(b.p.y, lift.y, 0.1);
  b.go((lift.x0 + lift.x1) / 2 + 1); b.until(() => lift.y > 6.9); b.leap(lift.x1 - 0.1); near(b.p.y, 8);
  b.recall(); b.go(140.5); assert.ok(b.s.ending); const beats: string[] = []; b.events.on('ending', (e) => beats.push(e.beat));
  b.until(() => b.s.finished, 2400); assert.deepEqual(beats, ['night', 'part', 'walk']); assert.ok(b.s.lantern.placed); near(b.s.lantern.pos.x, 149, 0.4); assert.ok(b.p.x > 150); assert.equal(b.deaths, 0);
});
test('5: the first slab is needed for the lift', () => { const b = new Bot(5, 3); b.hop(105, 107); b.climb(107.6); b.go(112.7); b.lantern(); const lift = b.shadow('swing120'); b.until(() => lift.y < 3.35); b.climb(lift.x0 - 0.6); assert.ok(b.p.y < 3); });
test('5: standing still in the chase is deadly, and a retry works', () => { const b = new Bot(5); b.go(13); b.tick({}, 200); assert.equal(b.deaths, 1); b.tick({}, 60); near(b.p.x, 0, 0.2); });
test('5: broken ground comes back after a retry', () => { const b = new Bot(5, 1); b.leap(44.2, z); b.go(50, true); b.until(() => b.deaths === 1); assert.ok(b.s.crumbles[0].fallen); b.tick({}, 70); assert.ok(!b.s.crumbles[0].fallen); });
test('5: every chase checkpoint gives time to move', () => { for (const c of [1, 2]) { const b = new Bot(5, c); b.tick({}, 120); assert.equal(b.deaths, 0); b.tick({ move: 1, run: true }, 24); assert.equal(b.deaths, 0); } });

test('data: checkpoints and exits stand on solid ground', () => {
  for (const l of LEVELS) for (const c of [...l.checkpoints, { x: l.finishX + 3, y: l.checkpoints.at(-1)!.y }]) assert.ok(l.ground.some((g) => c.x > g.x0 && c.x < g.x1 && g.top === c.y), `${l.name} ${c.x}`);
});
test('data: every checkpoint respawns alive', () => { LEVELS.forEach((l, i) => l.checkpoints.forEach((_, c) => { const b = new Bot(i, c); b.tick({}, 240); assert.equal(b.deaths, 0, `${l.name} ${c}`); })); });

process.exit(failed ? 1 : 0);
