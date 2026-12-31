import { RenderTarget } from 'three/webgpu';
import { GameAudio } from './audio/audio';
import { EventBus, type GameEvents } from './core/events';
import { FixedLoop } from './core/loop';
import { loadProgress, saveProgress } from './core/progress';
import { Input } from './input/input';
import { LEVELS } from './levels';
import { PRACTICE } from './levels/practice';
import { GameView } from './render/view';
import { GameSim, initPhysics } from './sim/sim';
import { UI } from './ui/ui';

type Hot = { data?: { level?: number; checkpoint?: number }; snapshot?(f: () => unknown): void };

async function boot() {
  const events = new EventBus<GameEvents>();
  const input = new Input(window);
  const audio = new GameAudio(events);
  const progress = loadProgress();
  const hot = (window as unknown as { claude?: { hot?: Hot } }).claude?.hot;
  let sim: GameSim;
  /** Below zero is the quick start, which is not a chapter. */
  let index = 0;
  const levelAt = (i: number) => (i < 0 ? PRACTICE : LEVELS[i]);
  let playing = false;

  const ui = new UI(LEVELS, {
    play: (i) => {
      // A new player tries the controls before the first chapter.
      if (i === 0 && !progress.trained && !Object.keys(progress.done).length) i = -1;
      if (index !== i || sim.state.time > 0) open(i);
      play();
      ui.card();
    },
    practice: () => { open(-1); play(); ui.card(); },
    skip: () => { trained(); go(0); },
    look: (i) => { ui.fade(true); setTimeout(() => { if (ui.chosen === i && document.body.dataset.screen === 'title') open(i); else ui.fade(false); }, 200); },
    openAll: () => { progress.all = true; saveProgress(progress); },
    resume: () => play(),
    pause: () => pause(),
    retry: () => { reset(sim.state.checkpoint); play(); },
    restart: () => { reset(0); play(); ui.card(); },
    next: () => go(index + 1),
    menu: () => { open(progress.last); ui.white(false); ui.menu(progress, true); ui.show('title'); },
    mute: () => { audio.setMuted(!audio.muted); return audio.muted; },
    help: () => { ui.help(sim.state.player.x); play(); },
  }, events);
  ui.menu(progress, false);
  ui.show('title');

  await initPhysics();
  const view = new GameView(document.getElementById('stage')!, events, location.hash === '#debug-webgl');
  await view.init();

  function open(i: number, checkpoint = 0) {
    index = i;
    sim?.dispose();
    const level = levelAt(i);
    sim = new GameSim(level, events, checkpoint);
    view.load(level);
    ui.setLevel(level, i);
    ui.caption('');
    audio.setPlace(level);
    ui.fade(false);
  }
  function trained() {
    progress.trained = true;
    saveProgress(progress);
  }

  /** Changes level behind a fade. */
  function go(i: number) {
    ui.fade(true);
    setTimeout(() => { open(i); play(); ui.card(); }, 600);
  }
  function play() { playing = input.enabled = true; input.clear(); audio.start(); ui.show('play'); }
  function pause() {
    if (!playing || sim.state.finished || sim.state.ending) return;
    playing = input.enabled = false;
    input.clear();
    audio.suspend();
    ui.show('pause');
  }
  function reset(checkpoint: number) {
    const embers = checkpoint ? sim.state.embers : undefined;
    sim.dispose();
    sim = new GameSim(levelAt(index), events, checkpoint, embers);
    ui.fade(false);
    view.cut();
  }

  const keep = hot?.data;
  open(Math.min(keep?.level ?? progress.last, LEVELS.length - 1), keep?.checkpoint ?? 0);
  hot?.snapshot?.(() => ({ level: index, checkpoint: sim.state.checkpoint }));

  events.on('death', () => setTimeout(() => { if (sim.state.dead) ui.fade(true); }, 260));
  events.on('respawn', () => { view.cut(); ui.fade(false); });
  const lines = { start: 'Someone waited here once, and there was no light left to bring.', night: '', part: 'They were never the dark. They were only the shadows no one came back for.', walk: 'He left his light behind. And for the first time, something followed him.' };
  events.on('ending', ({ beat }) => {
    ui.caption(lines[beat]);
    const now = sim;
    if (beat === 'walk') setTimeout(() => { if (sim === now) ui.white(true); }, 6300);
  });
  view.onFlash = () => { if (playing) audio.thunder(); };
  events.on('finish', () => {
    const done = sim, i = index, last = !!levelAt(i).ending;
    setTimeout(() => {
      if (sim !== done) return;
      if (i < 0) { trained(); go(0); return; }
      playing = input.enabled = false;
      const embers = done.state.embers.filter(Boolean).length, before = progress.done[i];
      progress.done[i] = { embers: Math.max(embers, before?.embers ?? 0), time: Math.min(done.state.time, before?.time ?? Infinity) };
      progress.last = Math.min(i + 1, LEVELS.length - 1);
      saveProgress(progress);
      if (last) ui.finale(progress);
      else ui.end(done.state);
    }, last ? 900 : 2600);
  });

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.code === 'KeyH' && playing) ui.help(sim.state.player.x);
    if (e.code === 'KeyR' && playing) reset(sim.state.checkpoint);
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (playing) pause();
      else if (document.body.dataset.screen === 'pause') play();
    }
  });
  window.addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  const el = (id: string) => document.getElementById(id)!;
  input.bindPad(el('pad'), el('tLeft'), el('tRight'));
  input.bindButton(el('tJump'), 'jump');
  input.bindButton(el('tUse'), 'interact');
  // A phone held upright is too narrow for the puzzles: wait until it is turned.
  const upright = matchMedia('(orientation: portrait) and (pointer: coarse)');
  upright.addEventListener('change', () => { if (upright.matches) pause(); });

  const loop = new FixedLoop(
    (dt) => sim.step(dt, input.read()),
    (alpha, dt) => {
      if (playing) { ui.update(sim.state, dt); audio.update(sim.state, dt); }
      view.render(sim.state, alpha, dt);
    },
  );
  await view.stage.renderer.setAnimationLoop((now: number) => loop.tick(now, playing));
  document.body.dataset.backend = view.stage.backend;
  ui.menu(progress, true);
  ui.show('title');
  if (location.hash.startsWith('#debug')) Object.assign(window, { athar: { get sim() { return sim; }, view, reset, open, play, RenderTarget } });
}

boot().catch((e) => {
  console.error(e);
  document.getElementById('start')!.textContent = 'Could not start';
  document.getElementById('note')!.textContent = 'This browser could not start 3D graphics. Try the latest Chrome, Edge, Firefox or Safari.';
});
