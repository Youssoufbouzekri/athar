import type { SimInput } from '../sim/types';

export type Action = 'left' | 'right' | 'jump' | 'run' | 'interact' | 'dash';

const KEYS: Record<string, Action> = {
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', KeyW: 'jump', ArrowUp: 'jump',
  ShiftLeft: 'run', ShiftRight: 'run',
  KeyE: 'interact',
  KeyF: 'dash', KeyQ: 'dash',
};

/** How long a touch arrow is held, in milliseconds, before walking becomes running. */
const RUN_AFTER = 200;

/** Turns keys and touch buttons into actions. Presses are kept until the simulation reads them. */
export class Input {
  private held = new Set<Action>();
  private pressed = new Set<Action>();
  enabled = false;
  /** When each touch arrow went down. Holding one breaks into a run. */
  private touched = new Map<Action, number>();

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      const action = KEYS[e.code];
      if (!action || !this.enabled) return;
      e.preventDefault();
      if (!e.repeat) this.press(action);
    });
    target.addEventListener('keyup', (e) => {
      const action = KEYS[e.code];
      if (action) this.release(action);
    });
    target.addEventListener('blur', () => this.clear());
  }

  press(a: Action) { this.held.add(a); this.pressed.add(a); }
  release(a: Action) { this.held.delete(a); }
  clear() { this.held.clear(); this.pressed.clear(); this.touched.clear(); }

  bindButton(el: HTMLElement, action: Action) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      if (this.enabled) this.press(action);
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, () => this.release(action));
  }

  /** Two arrows as one pad, so a thumb can slide across to turn without lifting. */
  bindPad(pad: HTMLElement, left: HTMLElement, right: HTMLElement) {
    let finger = -1, held: Action | null = null;
    const set = (next: Action | null) => {
      if (next === held) return;
      if (held) { this.release(held); this.touched.delete(held); }
      held = next;
      left.classList.toggle('on', next === 'left');
      right.classList.toggle('on', next === 'right');
      if (next && this.enabled) { this.press(next); this.touched.set(next, performance.now()); }
    };
    const side = (x: number): Action => (x < (left.getBoundingClientRect().right + right.getBoundingClientRect().left) / 2 ? 'left' : 'right');
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); finger = e.pointerId; pad.setPointerCapture(finger); held = null; set(side(e.clientX)); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === finger) set(side(e.clientX)); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(t, (e) => { if ((e as PointerEvent).pointerId === finger) { set(null); finger = -1; } });
    pad.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  read(): SimInput {
    const out: SimInput = {
      move: (this.held.has('right') ? 1 : 0) - (this.held.has('left') ? 1 : 0),
      run: this.held.has('run') || [...this.touched.values()].some((t) => performance.now() - t > RUN_AFTER),
      jump: this.held.has('jump'),
      jumpPressed: this.pressed.has('jump'),
      interactPressed: this.pressed.has('interact'),
      dashPressed: this.pressed.has('dash'),
    };
    this.pressed.clear();
    return out;
  }
}
