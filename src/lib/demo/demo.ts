/**
 * The /demo controller: the stored state (per tab, in sessionStorage), the
 * visitor's controls and the fetch the /work views use in place of /api/work.
 */

import { answer } from './api';
import { controlsAt, virtualOf, worldAt, type Action, type DemoState, type Speed, type TemplateId, type World } from './sim';

export const STORAGE_KEY = 'mao-demo';

export interface Controls {
  autopilot: boolean;
  speed: Speed;
}

/** Where the state is kept; sessionStorage in the browser. Reads and writes may throw. */
export type DemoStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface Demo {
  /** The autopilot and speed in effect now. */
  controls(): Controls;
  setAutopilot(on: boolean): void;
  setSpeed(speed: Speed): void;
  /** Opens an issue and registers a job that follows the template. */
  startTemplate(template: TemplateId): void;
  /** Starts over from the seed data, with a new start time and seed. */
  reset(): void;
  /** The world now. */
  world(): World;
  /** Answers /api/work requests from the world; never reaches the network. */
  fetch: typeof globalThis.fetch;
  /** Calls `listener` after every change of the controls or a reset; returns a function that stops it. */
  subscribe(listener: () => void): () => void;
}

const TEMPLATE_IDS: TemplateId[] = ['bugfix', 'feature', 'security', 'retry'];

function validAction(a: unknown): a is Action {
  if (typeof a !== 'object' || a === null) return false;
  const action = a as Record<string, unknown>;
  if (typeof action.at !== 'number') return false;
  switch (action.kind) {
    case 'speed':
      return action.speed === 1 || action.speed === 4;
    case 'autopilot':
      return typeof action.on === 'boolean';
    case 'template':
      return TEMPLATE_IDS.includes(action.template as TemplateId);
    default:
      return false;
  }
}

/** The stored state, or null when there is none or it is not one this demo wrote. */
export function parseState(text: string | null, now: number): DemoState | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Partial<DemoState>;
    if (
      typeof value.seed === 'number' && typeof value.start === 'number' && value.start <= now &&
      Array.isArray(value.actions) && value.actions.every(validAction)
    ) {
      return { seed: value.seed, start: value.start, actions: value.actions };
    }
  } catch {
    // Not JSON: start fresh.
  }
  return null;
}

/** How finely the world is rebuilt: the requests of one load see the same moment. */
const TICK_MS = 250;

export function createDemo({ storage, now = Date.now, seed = () => Math.floor(Math.random() * 2 ** 32) }: {
  storage: DemoStorage | null;
  now?: () => number;
  seed?: () => number;
}): Demo {
  const fresh = (): DemoState => ({ seed: seed(), start: now(), actions: [] });
  let stored: string | null = null;
  try {
    stored = storage?.getItem(STORAGE_KEY) ?? null;
  } catch {
    // Storage blocked: the demo runs for this page only.
  }
  let state = parseState(stored, now()) ?? fresh();
  const listeners = new Set<() => void>();
  let cache: { state: DemoState; tick: number; world: World } | null = null;

  function save() {
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // As above.
    }
    for (const listener of listeners) listener();
  }

  function act(action: Action) {
    state = { ...state, actions: [...state.actions, action] };
    save();
  }

  function world(): World {
    const tick = Math.floor(now() / TICK_MS) * TICK_MS;
    if (cache?.state !== state || cache.tick !== tick) {
      cache = { state, tick, world: worldAt(state, virtualOf(state, Math.max(tick, state.start))) };
    }
    return cache.world;
  }

  save();
  return {
    controls: () => controlsAt(state, now()),
    setAutopilot: (on) => act({ at: now(), kind: 'autopilot', on }),
    setSpeed: (speed) => act({ at: now(), kind: 'speed', speed }),
    startTemplate: (template) => act({ at: now(), kind: 'template', template }),
    reset() {
      state = fresh();
      save();
    },
    world,
    async fetch(input, init) {
      const url = new URL(input instanceof Request ? input.url : String(input), 'http://demo.invalid');
      const headers = new Headers(input instanceof Request ? input.headers : init?.headers);
      if (!url.pathname.startsWith('/api/work/')) return new Response(null, { status: 404 });
      return answer(state, world(), url, headers.get('if-none-match'));
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
