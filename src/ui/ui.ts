import type { EventBus, GameEvents } from '../core/events';
import { isOpen, type Progress } from '../core/progress';
import type { LevelDef, SimState } from '../sim/types';
import { Coach } from './coach';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export type Screen = 'title' | 'play' | 'pause' | 'end' | 'finale';

interface Actions {
  play(level: number): void; look(level: number): void; openAll(): void; resume(): void; pause(): void; retry(): void; restart(): void; next(): void; menu(): void; mute(): boolean; help(): void; practice(): void; skip(): void;
}

/** Menus, hints and fades. Plain DOM over the canvas. */
export class UI {
  private hint = '';
  private helpText = '';
  private helpFor = 0;
  private waited = new Map<number, number>();
  private touch = matchMedia('(pointer: coarse)').matches;
  private level!: LevelDef;

  /** The chapter the menu is standing in. */
  chosen = 0;
  private progress!: Progress;
  private isReady = false;
  private lookTimer = 0;
  private coach: Coach;

  constructor(private readonly levels: LevelDef[], private readonly on: Actions, events: EventBus<GameEvents>) {
    this.coach = new Coach(events, (el, text) => this.write(el, text), this.touch);
    $('howto').onclick = on.practice;
    $('skip').onclick = on.skip;
    document.body.classList.toggle('touch', this.touch);
    $('start').onclick = () => on.play(this.chosen);
    $('all').onclick = () => { on.openAll(); this.menu(this.progress, true, this.chosen); };
    $('resume').onclick = on.resume;
    $('retry').onclick = on.retry;
    $('restart').onclick = $('again').onclick = on.restart;
    $('next').onclick = on.next;
    $('menu').onclick = $('menu2').onclick = $('menu3').onclick = on.menu;
    $('help').onclick = on.help;
    $('pauseBtn').onclick = on.pause;
    $('mute').onclick = () => { $('mute').textContent = on.mute() ? 'Turn sound on' : 'Turn sound off'; };
    window.addEventListener('keydown', (e) => {
      const way = { ArrowRight: 1, ArrowLeft: -1, KeyD: 1, KeyA: -1 }[e.code];
      if (!way || document.body.dataset.screen !== 'title' || !this.isReady) return;
      e.preventDefault();
      let i = this.chosen + way;
      while (i >= 0 && i < this.levels.length && !isOpen(this.progress, i)) i += way;
      if (i >= 0 && i < this.levels.length) this.choose(i);
    });
    // Up and down move through the pause and end menus.
    window.addEventListener('keydown', (e) => {
      const way = { ArrowDown: 1, ArrowUp: -1, KeyS: 1, KeyW: -1 }[e.code], screen = document.body.dataset.screen;
      if (!way || (screen !== 'pause' && screen !== 'end')) return;
      e.preventDefault();
      const all = [...$(screen).querySelectorAll('button')].filter((b) => !b.hidden), at = all.indexOf(document.activeElement as HTMLButtonElement);
      all[(at + way + all.length) % all.length].focus();
    });
  }

  /** The road of chapters, from what has been finished. */
  menu(p: Progress, ready: boolean, chosen = p.last) {
    this.progress = p;
    this.isReady = ready;
    this.chosen = chosen;
    $('levels').replaceChildren(...this.levels.map((l, i) => {
      const li = document.createElement('li'), b = document.createElement('button'), orb = document.createElement('span'), name = document.createElement('b');
      const open = isOpen(p, i), done = !!p.done[i];
      orb.className = 'orb';
      orb.textContent = open ? (i ? String(i) : '\u2726') : '';
      name.textContent = l.name;
      b.append(orb, name);
      b.disabled = !ready || !open;
      b.className = `${l.theme}${done ? ' done' : ''}${open ? '' : ' locked'}`;
      b.ariaLabel = `${i ? `Chapter ${i}` : 'Tutorial'}: ${l.name}${open ? (done ? ', finished' : '') : ', locked'}`;
      // First press looks, second press plays.
      b.onclick = () => (this.chosen === i ? this.on.play(i) : this.choose(i));
      li.className = done ? 'reached' : '';
      li.append(b);
      return li;
    }));
    $('all').hidden = !ready || this.levels.every((_, i) => isOpen(p, i));
    this.describe();
  }

  private choose(i: number) {
    if (i === this.chosen) return;
    this.chosen = i;
    document.body.classList.add('turning');
    clearTimeout(this.lookTimer);
    this.lookTimer = window.setTimeout(() => {
      this.describe();
      this.on.look(i);
      document.body.classList.remove('turning');
    }, 260);
    this.mark();
  }

  private mark() {
    [...$('levels').querySelectorAll('button')].forEach((b, i) => {
      b.ariaCurrent = String(i === this.chosen);
      if (i === this.chosen) b.parentElement!.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    });
  }

  private describe() {
    const i = this.chosen, l = this.levels[i], d = this.progress.done[i];
    $('chapName').textContent = l.name;
    $('chapLine').textContent = l.intro;
    $('chapEmbers').replaceChildren(...l.embers.map((_, k) => { const e = document.createElement('i'); e.className = d && k < d.embers ? 'on' : ''; return e; }), document.createTextNode(d ? `${d.embers} of ${l.embers.length} embers` : 'Not finished yet'));
    const start = $<HTMLButtonElement>('start'), fresh = !Object.keys(this.progress.done).length && !this.progress.last;
    start.disabled = !this.isReady;
    start.textContent = !this.isReady ? 'Waking…' : fresh && !i ? 'Begin' : i === this.progress.last && !d ? 'Continue' : d ? 'Play again' : 'Play';
    $('howto').hidden = !this.isReady;
    this.mark();
  }

  /** One line over the closing scene. */
  caption(text: string) {
    const c = $('caption');
    c.classList.toggle('on', !!text);
    if (text) c.textContent = text;
  }

  finale(p: Progress) {
    const got = Object.values(p.done).reduce((n, d) => n + d.embers, 0), all = this.levels.reduce((n, l) => n + l.embers.length, 0);
    $('finaleInfo').textContent = got === all ? 'You carried every ember home.' : `You carried ${got} of ${all} embers along the road.`;
    this.caption('');
    this.show('finale');
    $('menu3').focus({ preventScroll: true });
  }

  /** `index` is below zero for the quick start. */
  setLevel(level: LevelDef, index: number) {
    this.coach.reset(index < 0);
    this.level = level;
    this.waited.clear();
    this.hint = '';
    this.helpFor = 0;
    $('hint').classList.remove('on');
    $('cardName').textContent = index > 0 ? `${index}. ${level.name}` : level.name;
    $('cardIntro').textContent = level.intro;
  }

  /** The level's name, shown for a moment as it begins. */
  card() {
    const c = $('card');
    c.classList.remove('on');
    void c.offsetWidth;
    c.classList.add('on');
  }

  end(s: SimState) {
    const n = s.embers.filter(Boolean).length;
    $('endName').textContent = `${this.level.name}, behind you`;
    $('endInfo').textContent = `${n} of ${s.embers.length} embers found in ${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')}.`;
    this.show('end');
    $('next').focus({ preventScroll: true });
  }

  show(screen: Screen) {
    document.body.dataset.screen = screen;
    const focus = { title: 'start', pause: 'resume', end: '', play: '', finale: '' }[screen];
    if (focus) $(focus).focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur();
  }

  fade(on: boolean) { document.body.classList.toggle('dark', on); }
  /** The last fade goes to light instead of dark. */
  white(on: boolean) { document.body.classList.toggle('white', on); }

  /** Shows the full solution for where the player is. */
  help(x: number) {
    this.helpText = this.level.help.find((h) => x >= h.x0 && x < h.x1)?.text ?? '';
    this.helpFor = 12;
  }

  /** Text with [keys] drawn as key caps. */
  private write(el: HTMLElement, text: string) {
    el.replaceChildren(...text.split(/(\[[^\]]+\])/).filter(Boolean).map((part) => {
      if (part[0] !== '[') return document.createTextNode(part);
      const k = document.createElement('kbd');
      k.textContent = part.slice(1, -1);
      return k;
    }));
  }

  update(s: SimState, dt: number) {
    this.coach.update(s);
    let text = '';
    this.helpFor -= dt;
    this.level.hints.forEach((h, i) => {
      if (s.player.x < h.x0 || s.player.x > h.x1 || s.dead || s.ending) return;
      if (h.when && (h.when === 'placed') !== s.lantern.placed) return;
      const t = (this.waited.get(i) ?? 0) + dt;
      this.waited.set(i, t);
      if (t >= (h.delay ?? 0)) text = (this.touch && h.touch) || h.text;
    });
    if (s.needsLantern) text = this.touch ? 'The gate needs your light. Tap [Lantern].' : 'The gate needs your light. Press [E].';
    if (this.helpFor > 0) text = this.helpText;
    if (text === this.hint) return;
    this.hint = text;
    const el = $('hint');
    el.classList.toggle('on', !!text);
    if (text) this.write(el, text);
  }
}
