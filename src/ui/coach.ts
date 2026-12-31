import type { EventBus, GameEvents } from '../core/events';
import type { SimState } from '../sim/types';

interface Step { text: string; touch: string; done(s: SimState, seen: Set<keyof GameEvents>): boolean }

export const STEPS: Step[] = [
  { text: 'Walk with [A] [D] or the arrow keys', touch: 'Tap or hold an arrow to walk', done: (s) => s.player.x > 3 },
  { text: 'Hold [Shift] while walking to run', touch: 'Keep holding an arrow to run', done: (s) => Math.abs(s.player.vx) > 5.5 },
  { text: 'Press [Space] to jump over the log', touch: 'Tap [Jump] to get over the log', done: (s, seen) => seen.has('jump') && s.player.x > 12 && s.player.grounded },
  { text: 'Press [Space] twice to dash', touch: 'Tap [Jump] twice to dash', done: (_s, seen) => seen.has('dash') },
  { text: 'Stand on the glowing mark and press [E]', touch: 'Stand on the glowing mark and tap [Lantern]', done: (s) => s.shadows.some((h) => h.solid) },
  { text: 'The shadow is solid. Jump up: stone, shadow, ledge.', touch: 'The shadow is solid. Jump up: stone, shadow, ledge.', done: (s) => s.player.grounded && s.player.y > 3.8 },
  { text: 'Press [E] to call your light back, then walk into the glow', touch: 'Tap [Lantern] to call your light back, then walk right', done: () => false },
];

/** Walks a new player through the controls, moving on as soon as each one has been tried. */
export class Coach {
  private at = 0;
  private seen = new Set<keyof GameEvents>();
  private shown = -1;
  private el = document.getElementById('coach')!;

  constructor(events: EventBus<GameEvents>, private readonly write: (el: HTMLElement, text: string) => void, private readonly touch: boolean) {
    for (const name of ['jump', 'dash'] as const) events.on(name, () => this.seen.add(name));
  }

  get step() { return this.at; }

  reset(active: boolean) {
    this.at = 0;
    this.shown = -1;
    this.seen.clear();
    this.el.hidden = !active;
  }

  update(s: SimState) {
    if (this.el.hidden) return;
    // Each step only counts what is done while it is showing.
    if (this.at < STEPS.length - 1 && STEPS[this.at].done(s, this.seen)) { this.at++; this.seen.clear(); }
    if (this.shown === this.at) return;
    this.shown = this.at;
    this.el.querySelector('small')!.textContent = `${this.at + 1} of ${STEPS.length}`;
    this.write(this.el.querySelector('p')!, this.touch ? STEPS[this.at].touch : STEPS[this.at].text);
  }
}
