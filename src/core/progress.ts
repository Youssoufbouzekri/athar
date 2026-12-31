export interface Progress { done: Record<number, { embers: number; time: number }>; last: number; /** Every chapter opened by choice, finished or not. */ all?: boolean; /** The quick start has been finished or skipped. */ trained?: boolean }
const KEY = 'athar.progress.v1';

/** Remembered in this browser only. Works without storage too. */
export function loadProgress(): Progress {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (p && typeof p.done === 'object') return { done: p.done, last: Number(p.last) || 0, all: !!p.all, trained: !!p.trained };
  } catch { /* storage can be blocked */ }
  return { done: {}, last: 0 };
}

/** A chapter opens when the one before it is finished. Anything already reached stays open. */
export const isOpen = (p: Progress, i: number) => i === 0 || !!p.all || i <= p.last || !!p.done[i] || !!p.done[i - 1];

export function saveProgress(p: Progress) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage can be blocked */ }
}
