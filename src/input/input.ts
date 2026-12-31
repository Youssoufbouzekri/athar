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

/** Turns keys and touch buttons into actions. Presses are kept until the simulation reads them. */
export class Input {
  private held = new Set<Action>();
  private pressed = new Set<Action>();
  enabled = false;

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
  clear() { this.held.clear(); this.pressed.clear(); }

  bindButton(el: HTMLElement, action: Action) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      if (this.enabled) this.press(action);
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, () => this.release(action));
  }

  read(): SimInput {
    const out: SimInput = {
      move: (this.held.has('right') ? 1 : 0) - (this.held.has('left') ? 1 : 0),
      run: this.held.has('run'),
      jump: this.held.has('jump'),
      jumpPressed: this.pressed.has('jump'),
      interactPressed: this.pressed.has('interact'),
      dashPressed: this.pressed.has('dash'),
    };
    this.pressed.clear();
    return out;
  }
}
