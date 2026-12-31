/** Everything the simulation can announce. Rendering, audio and UI only listen. */
export interface GameEvents {
  jump: void;
  dash: void;
  land: { impact: number };
  step: { running: boolean; pushing: boolean };
  grab: { shadow: boolean };
  climb: { low: boolean };
  reach: void;
  lever: { on: boolean };
  crumble: { x: number };
  ending: { beat: 'start' | 'night' | 'part' | 'walk' };
  lanternPlace: void;
  lanternRecall: void;
  lanternDenied: void;
  /** A shadow begins to build, locks, or falls apart. `size` is its width in metres. */
  shadowStart: { id: string; size: number; x: number };
  shadowForm: { id: string; size: number; x: number };
  shadowBreak: { id: string; size: number; x: number };
  lamp: { on: boolean };
  plate: { down: boolean };
  ember: { index: number };
  chase: { active: boolean };
  hunt: void;
  /** Jaws snapping, a saw coming out, or a rock set loose. */
  trap: { kind: 'jaws' | 'saw' | 'rock'; x: number };
  trapLand: { x: number };
  checkpoint: { index: number };
  death: void;
  respawn: void;
  finish: void;
}

type Handler<T> = (payload: T) => void;

export class EventBus<E> {
  private handlers = new Map<keyof E, Set<Handler<never>>>();

  on<K extends keyof E>(type: K, handler: Handler<E[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(handler as Handler<never>);
    return () => set.delete(handler as Handler<never>);
  }

  emit<K extends keyof E>(type: K, ...args: E[K] extends void ? [] : [E[K]]): void {
    this.handlers.get(type)?.forEach((h) => (h as Handler<unknown>)(args[0]));
  }
}
