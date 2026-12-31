import type { EventBus, GameEvents } from '../core/events';
import { clamp, lerp, rng } from '../core/math';
import type { LevelDef, SimState, ThemeName } from '../sim/types';

/** What each place sounds like. All of it is temporary procedural sound: see docs/ASSETS.md. */
interface Place {
  /** Root of the drone and the music. */
  root: number;
  scale: number[];
  /** Seconds between phrases, and the voice that plays them. */
  pace: number; voice: OscillatorType; bright: number;
  wind: number; rain: number; fire: number; machine: number; low: number;
  /** Footsteps: filter, length and wetness of the ground. */
  step: { freq: number; dur: number; gain: number; splash?: boolean };
}
const PLACES: Record<ThemeName, Place> = {
  forest: { root: 55, scale: [0, 3, 7, 10, 12, 15], pace: 5.5, voice: 'sine', bright: 1500, wind: 1, rain: 0, fire: 0, machine: 0, low: 1, step: { freq: 420, dur: 0.08, gain: 0.12 } },
  wood: { root: 58.3, scale: [0, 2, 3, 7, 9, 14], pace: 6.5, voice: 'triangle', bright: 1100, wind: 1.25, rain: 0, fire: 0, machine: 0, low: 0.9, step: { freq: 900, dur: 0.1, gain: 0.11 } },
  quarry: { root: 49, scale: [0, 5, 7, 10, 12, 17], pace: 7, voice: 'sine', bright: 2100, wind: 0.8, rain: 0, fire: 0, machine: 1, low: 1.1, step: { freq: 1500, dur: 0.06, gain: 0.1 } },
  lamps: { root: 46.2, scale: [0, 3, 5, 8, 12, 15], pace: 4.5, voice: 'sine', bright: 2600, wind: 0.4, rain: 1, fire: 0, machine: 0, low: 0.9, step: { freq: 1900, dur: 0.07, gain: 0.09, splash: true } },
  hollow: { root: 41.2, scale: [0, 1, 6, 7, 12, 13], pace: 8.5, voice: 'triangle', bright: 700, wind: 0.5, rain: 0, fire: 0, machine: 0, low: 1.5, step: { freq: 260, dur: 0.12, gain: 0.15 } },
  ember: { root: 51.9, scale: [0, 3, 7, 8, 12, 15], pace: 3.6, voice: 'triangle', bright: 1300, wind: 1, rain: 0, fire: 1, machine: 0, low: 1.3, step: { freq: 600, dur: 0.09, gain: 0.13 } },
};

export class GameAudio {
  private ctx?: AudioContext;
  private master!: GainNode;
  private wet!: GainNode;
  private noise!: AudioBuffer;
  private place = PLACES.forest;
  private drones: OscillatorNode[] = [];
  /** Continuous sounds, each on its own level. */
  private beds!: Record<'wind' | 'rain' | 'fire' | 'low' | 'scrape' | 'drag' | 'dread' | 'chain' | 'hum', GainNode>;
  private ear = 0;
  private nextNote = 3;
  private nextDetail = 5;
  private phrase = rng(7);
  private moverWay = new Map<string, number>();
  private slabAt = new Map<string, number>();
  private pulse = 0;
  muted = false;

  constructor(events: EventBus<GameEvents>) {
    const on = events.on.bind(events) as EventBus<GameEvents>['on'];
    on('step', ({ running, pushing }) => this.footstep(running ? 1.45 : pushing ? 1.1 : 0.85));
    on('jump', () => { this.hit(0.09, 0.2, 700, 'bandpass', 1700); this.footstep(0.9); });
    on('dash', () => { this.hit(0.22, 0.28, 2600, 'bandpass', 380); this.tone(150, 0.06, 0.2, 'sine', 70); });
    on('land', ({ impact }) => { this.footstep(1 + impact); this.hit(0.08 + impact * 0.34, 0.16, 240, 'lowpass'); this.tone(74, 0.24 * impact, 0.18, 'sine', 40); if (impact > 0.9) this.cloth(0.16); });
    on('grab', ({ shadow }) => { this.hit(0.2, 0.05, shadow ? 420 : 1300, 'bandpass'); this.hit(0.12, 0.13, 300, 'lowpass'); this.cloth(0.12); });
    on('climb', ({ low }) => { this.cloth(low ? 0.1 : 0.17); this.later(low ? 0.02 : 0.2, () => this.footstep(1)); });
    on('reach', () => this.cloth(0.1));
    on('lanternPlace', () => { this.hit(0.16, 0.05, 2400, 'bandpass'); this.tone(880, 0.03, 0.5, 'triangle', 870); this.hit(0.13, 0.5, 260, 'lowpass', 900); });
    on('lanternRecall', () => { this.tone(620, 0.045, 0.5, 'sine', 940); this.hit(0.08, 0.3, 900, 'bandpass', 2600); this.tone(1240, 0.02, 0.4, 'triangle', 1250, 0.22); });
    on('lanternDenied', () => this.tone(150, 0.08, 0.16, 'triangle', 110));
    on('shadowStart', ({ size, x }) => this.build(size, x));
    on('shadowForm', ({ size, x }) => this.lock(size, x));
    on('shadowBreak', ({ size, x }) => this.collapse(size, x));
    on('checkpoint', () => [0, 7, 12, 15].forEach((n, i) => this.tone(this.place.root * 8 * 2 ** (n / 12), 0.045, 1.9, 'sine', undefined, i * 0.13)));
    on('lamp', ({ on: lit }) => { this.tone(lit ? 660 : 330, 0.05, lit ? 1.4 : 0.6, 'sine', lit ? 664 : 220); this.hit(0.1, 0.08, 3200, 'bandpass'); });
    on('plate', ({ down }) => { this.hit(0.24, 0.12, down ? 240 : 380, 'lowpass'); this.tone(down ? 88 : 120, 0.14, 0.2, 'sine', 60); });
    on('lever', () => { this.hit(0.2, 0.05, 1900, 'bandpass'); this.later(0.07, () => { this.hit(0.3, 0.13, 420, 'bandpass'); this.tone(98, 0.2, 0.3, 'triangle', 70); }); });
    on('trap', ({ kind, x }) => {
      const near = clamp(1.2 - Math.abs(x - this.ear) / 12, 0, 1);
      if (!near) return;
      if (kind === 'jaws') { this.hit(0.5 * near, 0.09, 2600, 'bandpass'); this.tone(520, 0.12 * near, 0.35, 'sawtooth', 130); this.hit(0.3 * near, 0.2, 260, 'lowpass'); }
      else if (kind === 'saw') { this.tone(170, 0.05 * near, 1, 'sawtooth', 240); this.hit(0.09 * near, 0.9, 3400, 'bandpass', 4200); }
      else { this.hit(0.3 * near, 0.7, 300, 'lowpass', 120); this.tone(70, 0.14 * near, 0.6, 'triangle', 55); }
    });
    on('trapLand', ({ x }) => {
      const near = clamp(1.2 - Math.abs(x - this.ear) / 14, 0, 1);
      if (near) { this.hit(0.6 * near, 0.6, 320, 'lowpass', 70); this.tone(52, 0.35 * near, 0.7, 'sine', 30); }
    });
    on('crumble', () => { this.hit(0.3, 0.5, 520, 'lowpass', 130); for (let i = 0; i < 7; i++) this.later(0.1 + Math.random() * 0.6, () => this.hit(0.1, 0.05, 700 + Math.random() * 1400, 'bandpass')); });
    on('ember', () => [0, 5, 12].forEach((n, i) => this.tone(this.place.root * 16 * 2 ** (n / 12), 0.045, 1.1, 'sine', undefined, i * 0.07)));
    on('hunt', () => { this.hit(0.2, 0.5, 2600, 'bandpass', 900); this.tone(190, 0.07, 0.6, 'sawtooth', 90); });
    on('chase', ({ active }) => { if (active) { this.tone(44, 0.5, 2.6, 'sine', 33); this.hit(0.3, 2, 300, 'lowpass', 90); } else this.tone(this.place.root * 2, 0.1, 4, 'sine'); });
    on('death', () => { this.tone(110, 0.3, 1.3, 'sine', 32); this.hit(0.14, 1, 500, 'lowpass', 80); });
    on('finish', () => [0, 7, 12, 15, 19, 24].forEach((n, i) => this.tone(this.place.root * 4 * 2 ** (n / 12), 0.06, 5, 'sine', undefined, i * 0.42)));
    on('ending', ({ beat }) => this.closing(beat));
  }

  /** Must be called from a click or key press. */
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -14; limit.ratio.value = 5;
    this.master.connect(limit).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // A long, dark reverb gives the places their size.
    const conv = ctx.createConvolver(), ir = ctx.createBuffer(2, ctx.sampleRate * 2.8, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c);
      let low = 0;
      for (let i = 0; i < ch.length; i++) { low += (Math.random() * 2 - 1 - low) * 0.35; ch[i] = low * Math.pow(1 - i / ch.length, 3); }
    }
    conv.buffer = ir;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.55;
    this.wet.connect(conv).connect(this.master);

    const bed = (...parts: [number, number, number, number?][]) => {
      const out = ctx.createGain();
      out.gain.value = 0;
      for (const [freq, q, gain, rate] of parts) {
        const g = ctx.createGain();
        g.gain.value = gain;
        if (rate) { const lfo = ctx.createOscillator(), depth = ctx.createGain(); lfo.frequency.value = rate; depth.gain.value = gain * 0.65; lfo.connect(depth).connect(g.gain); lfo.start(); }
        this.loop(freq, q).connect(g).connect(out);
      }
      out.connect(this.master);
      return out;
    };
    this.beds = {
      wind: bed([320, 0.6, 0.085, 0.07], [900, 0.6, 0.022, 0.13]), rain: bed([5200, 0.4, 0.05], [1400, 0.5, 0.02, 0.11]), fire: bed([140, 0.7, 0.16, 0.3], [700, 0.8, 0.02, 1.7]),
      low: ctx.createGain(), scrape: bed([210, 1.2, 0.34], [1100, 2, 0.05]), drag: bed([88, 1.4, 0.7], [2400, 1.2, 0.03, 3.1]), dread: bed([95, 0.8, 1.1]), chain: bed([2900, 7, 0.09, 1.9], [170, 2, 0.16]), hum: bed([120, 30, 0.5]),
    };
    this.beds.low.connect(this.master);
    for (const [k, g] of [[1, 0.05], [1.006, 0.05], [1.5, 0.022]]) {
      const o = ctx.createOscillator(), v = ctx.createGain();
      o.frequency.value = this.place.root * k; v.gain.value = g;
      this.drones.push(o);
      o.connect(v).connect(this.beds.low); o.start();
    }
    this.mix(0.4);
  }

  setPlace(level: LevelDef) {
    this.place = PLACES[level.theme];
    this.phrase = rng(level.name.length * 31);
    this.nextNote = 3; this.nextDetail = 5;
    this.moverWay.clear(); this.slabAt.clear();
    if (this.ctx) this.mix(0.8);
  }

  private mix(over: number) {
    const t = this.ctx!.currentTime, p = this.place;
    this.drones.forEach((o, i) => o.frequency.setTargetAtTime(p.root * [1, 1.006, 1.5][i], t, over));
    for (const k of ['wind', 'rain', 'fire', 'low'] as const) this.beds[k].gain.setTargetAtTime(p[k], t, over);
  }

  suspend() { void this.ctx?.suspend(); }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  thunder() { this.later(0.5 + Math.random() * 0.9, () => { this.hit(0.4, 2.4, 190, 'lowpass', 60); this.hit(0.12, 0.35, 900, 'lowpass', 200); this.tone(46, 0.22, 2, 'sine', 30); }); }

  update(s: SimState, dt: number) {
    if (!this.ctx) return;
    this.ear = s.player.x;
    const t = this.ctx.currentTime, set = (k: keyof GameAudio['beds'], v: number, over = 0.06) => this.beds[k].gain.setTargetAtTime(v, t, over), near = (x: number, r = 16) => clamp(1 - Math.abs(x - this.ear) / r, 0, 1);
    set('scrape', Math.max(0, ...s.movables.map((m) => clamp(m.speed / 2, 0, 1) * near(m.x))));

    // Solid shadows on the move: a low grind that follows their speed.
    let drag = 0;
    for (const h of s.shadows) {
      const at = h.x0 + h.y * 3, was = this.slabAt.get(h.id) ?? at;
      if (h.solid && dt > 0) drag = Math.max(drag, clamp(Math.abs(at - was) / dt / 7, 0, 1) * near((h.x0 + h.x1) / 2));
      this.slabAt.set(h.id, at);
    }
    set('drag', drag * 0.3, 0.12);

    // Chains and cranes keep time with the stones they carry.
    let chain = 0;
    // The wind rises and falls, never quite the same twice.
    set('wind', this.place.wind * (1 + 0.45 * Math.sin(s.time * 0.37) + 0.25 * Math.sin(s.time * 0.91)), 0.5);
    s.movers.forEach((m) => {
      const v = m.x - m.prevX + (m.y - m.prevY), way = Math.sign(v);
      if (way && way !== this.moverWay.get(m.id)) { if (this.moverWay.has(m.id) && near(m.x) > 0.1) { this.hit(0.13 * near(m.x), 0.16, 1500, 'bandpass', 700); this.tone(196, 0.035 * near(m.x), 0.7, 'triangle', 188); } this.moverWay.set(m.id, way); }
      if (m.running) chain = Math.max(chain, clamp((Math.abs(v) * 60) / 4, 0, 1) * near(m.x));
    });
    set('chain', chain * 0.8, 0.1);
    set('hum', Math.max(0, ...s.lamps.map((l) => (l.on ? near(l.x, 9) : 0))) * 0.5);

    // Danger is a heartbeat, faster as it gets close.
    const threat = Math.max(0, ...s.shades.map((h) => (h.hunting ? near(h.x, 10) : 0)));
    this.pulse -= dt;
    if (threat > 0.05 && this.pulse <= 0) { this.pulse = lerp(1.05, 0.42, threat); this.tone(58, 0.16 + threat * 0.2, 0.12, 'sine', 42); this.tone(52, 0.1 + threat * 0.14, 0.14, 'sine', 38, 0.16); }
    const close = s.chase.active ? clamp(1 - (s.player.x - s.chase.x - 3) / 10, 0.25, 1) : 0;
    set('dread', Math.max(close, s.ending && s.ending.lit >= 0 && s.ending.t - s.ending.lit > 1.6 && s.ending.t - s.ending.lit < 7 ? 0.5 : 0), 0.3);

    this.nextNote -= dt * (s.chase.active ? 3 : 1);
    if (this.nextNote <= 0 && !s.ending) this.music();
    this.nextDetail -= dt;
    if (this.nextDetail <= 0) { this.nextDetail = 4 + Math.random() * 8; this.detail(); }
  }

  // --- Music and place --------------------------------------------------------

  /** Short phrases from one scale, with long silences. */
  private music() {
    const p = this.place, r = this.phrase, n = 1 + Math.floor(r() * 4), gap = 0.34 + r() * 0.5;
    this.nextNote = p.pace * (0.7 + r() * 0.9) + n * gap;
    let at = Math.floor(r() * p.scale.length);
    for (let i = 0; i < n; i++) {
      at = clamp(at + Math.floor(r() * 5) - 2, 0, p.scale.length - 1);
      const f = p.root * 4 * 2 ** (p.scale[at] / 12);
      this.tone(f, 0.042, 2.6, p.voice, f, i * gap, p.bright);
      this.tone(f * 2.003, 0.012, 1.6, 'sine', f * 2, i * gap);
      if (!i && r() < 0.5) this.tone(f / 2, 0.05, 3.4, 'sine', f / 2, 0);
    }
  }

  private detail() {
    const p = this.place, f = lerp(120, 260, Math.random());
    if (p.rain) { for (let i = 0; i < 3; i++) this.tone(900 + Math.random() * 900, 0.02, 0.12, 'sine', 700, i * 0.3 * Math.random()); return; }
    if (p.fire) { for (let i = 0; i < 6; i++) this.later(Math.random(), () => this.hit(0.05, 0.02, 1800 + Math.random() * 2600, 'bandpass')); return; }
    if (p.machine) { this.tone(f * 3, 0.016, 1.5, 'triangle', f * 2.4); this.hit(0.03, 0.2, 2400, 'bandpass', 1500); return; }
    // Somewhere a branch strains.
    this.tone(f, 0.02, 1.3, 'sawtooth', f * 0.72);
    for (let i = 0; i < 4; i++) this.later(0.2 + i * 0.09 * Math.random(), () => this.hit(0.025, 0.03, 500 + Math.random() * 500, 'bandpass'));
  }

  private closing(beat: 'start' | 'night' | 'part' | 'walk') {
    const chord = (notes: number[], gain: number, dur: number, gap: number) => notes.forEach((n, i) => { this.tone(this.place.root * 2 * 2 ** (n / 12), gain, dur, 'triangle', undefined, i * gap, 900); });
    if (beat === 'start') chord([0, 7], 0.06, 6, 0.8);
    if (beat === 'night') { this.tone(40, 0.45, 5, 'sine', 30); this.hit(0.22, 4.5, 160, 'lowpass', 420); }
    if (beat === 'part') { this.build(6, this.ear); chord([0, 7, 12, 16, 19, 24, 28], 0.06, 8, 0.55); }
    if (beat === 'walk') chord([5, 12, 16, 21, 24, 28, 33], 0.055, 9, 0.7);
  }

  // --- Shadow construction ------------------------------------------------------

  private where(x: number) { return { gain: clamp(1.15 - Math.abs(x - this.ear) / 20, 0, 1), pan: clamp((x - this.ear) / 9, -0.8, 0.8) }; }

  /** Half a second: resonance underneath, air pulled in, grains gathering, a tone climbing to the lock. */
  private build(size: number, x: number) {
    if (!this.ctx) return;
    const { gain, pan } = this.where(x);
    if (gain < 0.04) return;
    const t = this.ctx.currentTime, big = clamp(size / 4.5, 0.4, 1.5), out = this.bus(gain, pan), D = 0.5;
    const sub = this.osc('sine', 46 / big, 62 / big, t, D + 0.2, out, 0.5 * big);
    sub.gain.exponentialRampToValueAtTime(0.5 * big, t + D);
    const rise = this.osc('triangle', this.place.root * 2, this.place.root * 4, t, D, out, 0.09), fifth = this.osc('sine', this.place.root * 3, this.place.root * 6, t, D, out, 0.06);
    for (const g of [rise, fifth]) g.gain.exponentialRampToValueAtTime(0.09, t + D * 0.96);
    // Reversed air: it swells and stops dead.
    const air = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    air.buffer = this.noise; f.type = 'bandpass'; f.Q.value = 1.1;
    f.frequency.setValueAtTime(240, t); f.frequency.exponentialRampToValueAtTime(2300, t + D);
    g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.32, t + D * 0.97); g.gain.linearRampToValueAtTime(0, t + D);
    air.connect(f).connect(g).connect(out); air.start(t, Math.random()); air.stop(t + D + 0.02);
    for (let i = 0; i < 16; i++) this.grain(t + D * Math.sqrt(i / 16), 1700 + Math.random() * 3800, 0.03 + 0.05 * (i / 16), out);
  }

  private lock(size: number, x: number) {
    if (!this.ctx) return;
    const { gain, pan } = this.where(x);
    if (gain < 0.04) return;
    const t = this.ctx.currentTime, big = clamp(size / 4.5, 0.4, 1.5), out = this.bus(gain, pan);
    const thump = this.osc('sine', 118 / big, 33 / big, t, 0.42 * big + 0.1, out, 0.7);
    thump.gain.setValueAtTime(0.75, t + 0.004); thump.gain.exponentialRampToValueAtTime(0.001, t + 0.4 * big + 0.08);
    for (const [k, v] of [[1, 0.06], [2.76, 0.035], [5.4, 0.016]]) { const g = this.osc('sine', (260 / big) * k, (258 / big) * k, t, 0.9, out, v); g.gain.setValueAtTime(v, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.85); }
    this.grain(t, 900, 0.5, out, 0.07);
    this.grain(t + 0.018, 2600, 0.16, out, 0.03);
  }

  private collapse(size: number, x: number) {
    if (!this.ctx) return;
    const { gain, pan } = this.where(x);
    if (gain < 0.04) return;
    const t = this.ctx.currentTime, big = clamp(size / 4.5, 0.4, 1.5), out = this.bus(gain * 0.8, pan);
    const fall = this.osc('triangle', this.place.root * 4, this.place.root, t, 0.42, out, 0.09);
    fall.gain.setValueAtTime(0.09, t + 0.005); fall.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    const air = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    air.buffer = this.noise; f.type = 'lowpass';
    f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(110, t + 0.4);
    g.gain.setValueAtTime(0.24, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    air.connect(f).connect(g).connect(out); air.start(t, Math.random()); air.stop(t + 0.45);
    for (let i = 0; i < 12; i++) this.grain(t + 0.5 * (i / 12) ** 2, 1200 + Math.random() * 2200, 0.07 * (1 - i / 12), out);
    const sub = this.osc('sine', 66 / big, 30, t, 0.5, out, 0.3);
    sub.gain.setValueAtTime(0.3, t + 0.01); sub.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
  }

  // --- Small parts ------------------------------------------------------------

  private footstep(power: number) {
    const s = this.place.step, v = 0.88 + Math.random() * 0.24;
    this.hit(s.gain * power, s.dur, s.freq * v, 'bandpass');
    this.hit(s.gain * power * 0.7, 0.05, 130, 'lowpass');
    if (s.splash) this.hit(0.05 * power, 0.12, 4200 * v, 'bandpass', 2600);
  }
  private cloth(gain: number) { this.hit(gain, 0.16, 1500, 'bandpass', 700); }
  private later(s: number, f: () => void) { if (this.ctx) setTimeout(f, s * 1000); }

  private bus(gain: number, pan: number) {
    const g = this.ctx!.createGain(), p = this.ctx!.createStereoPanner();
    g.gain.value = gain; p.pan.value = pan;
    g.connect(p); p.connect(this.master); p.connect(this.wet);
    return g;
  }
  private osc(type: OscillatorType, from: number, to: number, t: number, dur: number, out: AudioNode, peak: number) {
    const o = this.ctx!.createOscillator(), g = this.ctx!.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(Math.min(0.001, peak), t); g.gain.setTargetAtTime(0, t + dur, 0.03);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.2);
    return g;
  }
  private grain(t: number, freq: number, gain: number, out: AudioNode, dur = 0.018) {
    const src = this.ctx!.createBufferSource(), f = this.ctx!.createBiquadFilter(), g = this.ctx!.createGain();
    src.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 3;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    src.connect(f).connect(g).connect(out); src.start(t, Math.random() * 2); src.stop(t + dur + 0.01);
  }

  private loop(freq: number, q: number) {
    const src = this.ctx!.createBufferSource(), f = this.ctx!.createBiquadFilter();
    src.buffer = this.noise; src.loop = true;
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    src.connect(f); src.start(0, Math.random() * 2);
    return f;
  }

  private envelope(gain: number, dur: number, delay: number, attack: number) {
    const ctx = this.ctx!, t = ctx.currentTime + delay, g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(gain, 0.0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
    g.connect(this.master); g.connect(this.wet);
    return { g, t, end: t + attack + dur + 0.05 };
  }

  private hit(gain: number, dur: number, freq: number, type: BiquadFilterType, to = freq) {
    if (!this.ctx) return;
    const { g, t, end } = this.envelope(gain, dur, 0, 0.008), src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter();
    src.buffer = this.noise;
    f.type = type; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(to, end);
    src.connect(f).connect(g); src.start(t, Math.random() * 1.5); src.stop(end);
  }

  private tone(freq: number, gain: number, dur: number, type: OscillatorType = 'sine', to = freq, delay = 0, cut = type === 'sawtooth' ? 480 : 0) {
    if (!this.ctx) return;
    const { g, t, end } = this.envelope(gain, dur, delay, 0.02), o = this.ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, end);
    if (cut) { const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; o.connect(f).connect(g); } else o.connect(g);
    o.start(t); o.stop(end);
  }
}
