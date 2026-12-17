/** Keeps /work's lists current: loads now, then every minute while the tab is visible. */

import type { WorkData } from './load';

export const REFRESH_MS = 60_000;

export interface WorkState {
  /** The last lists loaded; null until the first load succeeds. */
  data: WorkData | null;
  /** When a load last succeeded; null before the first success. */
  lastSuccess: Date | null;
  /** True while the latest load failed. */
  failed: boolean;
}

export interface VisibilitySource {
  readonly visibilityState: DocumentVisibilityState;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

/**
 * Starts refreshing and returns a function that stops it. `onChange` is called
 * only when something on screen changes: new lists, or the banner appearing or
 * disappearing. A load that resolves to null (all 304) changes nothing.
 */
export function startRefresh(
  load: () => Promise<WorkData | null>,
  onChange: (state: WorkState) => void,
  doc: VisibilitySource,
  now: () => Date = () => new Date(),
): () => void {
  let state: WorkState = { data: null, lastSuccess: null, failed: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let latest = 0; // the most recent load started
  let applied = 0; // the most recent load whose result is on screen
  let stopped = false;

  async function tick() {
    clearTimeout(timer);
    const id = ++latest;
    let data: WorkData | null | undefined;
    try {
      data = await load();
    } catch {
      data = undefined;
    }
    if (stopped || id < applied) return;
    applied = id;
    if (data === undefined) {
      if (!state.failed) {
        state = { ...state, failed: true };
        onChange(state);
      }
    } else {
      const redraw = data !== null || state.failed;
      state = { data: data ?? state.data, lastSuccess: now(), failed: false };
      if (redraw) onChange(state);
    }
    if (id === latest && doc.visibilityState === 'visible') timer = setTimeout(tick, REFRESH_MS);
  }

  function onVisibility() {
    if (doc.visibilityState === 'visible') void tick();
    else clearTimeout(timer);
  }

  doc.addEventListener('visibilitychange', onVisibility);
  if (doc.visibilityState === 'visible') void tick();
  return () => {
    stopped = true;
    clearTimeout(timer);
    doc.removeEventListener('visibilitychange', onVisibility);
  };
}
