/** Fixed-step simulation with interpolated rendering. */
export const STEP = 1 / 60;

export class FixedLoop {
  private acc = 0;
  private last = -1;

  constructor(
    private readonly simulate: (dt: number) => void,
    private readonly render: (alpha: number, frameDt: number) => void,
  ) {}

  /** Call once per display frame with a timestamp in milliseconds. */
  tick(now: number, running: boolean): void {
    if (this.last < 0) this.last = now;
    const frame = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    if (running) {
      this.acc += frame;
      while (this.acc >= STEP) {
        this.simulate(STEP);
        this.acc -= STEP;
      }
    }
    this.render(this.acc / STEP, frame);
  }
}
