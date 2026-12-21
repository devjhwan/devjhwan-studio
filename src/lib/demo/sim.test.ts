import { describe, expect, it } from 'vitest';
import { createDemo, STORAGE_KEY, type DemoStorage } from './demo';
import {
  AUTOPILOT_DELAY,
  autopilotScenario,
  realOf,
  TEMPLATES,
  virtualOf,
  worldAt,
  type DemoState,
  type TemplateId,
} from './sim';

const START = Date.parse('2026-12-17T10:00:00Z');
const SECOND = 1_000;

/** A clock the test moves by hand. */
function clock(at = START) {
  const c = { at, now: () => c.at, tick: (ms: number) => void (c.at += ms) };
  return c;
}

function memoryStorage(): DemoStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}

/** A demo with a fixed seed, autopilot off unless asked. */
function demoAt(c = clock(), { autopilot = false, storage = null as DemoStorage | null } = {}) {
  const demo = createDemo({ storage, now: c.now, seed: () => 7 });
  if (!autopilot) demo.setAutopilot(false);
  return demo;
}

const ACTIVE = ['queued', 'running', 'checking', 'failed'];
const working = (states: string[]) => states.filter((s) => ['queued', 'running', 'checking'].includes(s)).length;

/** The moves (state, stage) of the job a template registers, watched second by second until it is released. */
function runTemplate(template: TemplateId) {
  const c = clock();
  const demo = demoAt(c);
  const before = demo.world().jobs.length;
  demo.startTemplate(template);
  c.tick(SECOND);
  const job = () => demo.world().jobs.find((j) => j.id === before + 1)!;
  const seen: string[] = [];
  let seconds = 1;
  while (job().state !== 'released' && seconds < 600) {
    const { state, stage } = job();
    if (seen.at(-1) !== `${state} ${stage}`) seen.push(`${state} ${stage}`);
    c.tick(SECOND);
    seconds++;
  }
  seen.push('released done');
  return { seen, seconds, job: job(), world: demo.world() };
}

describe('templates', () => {
  it('Bug fix runs clean: queued, implement, CI, QA, staged, released, in 1–2 minutes', () => {
    const { seen, seconds, job } = runTemplate('bugfix');
    expect(seen).toEqual(['queued implement', 'running implement', 'checking ci', 'checking qa', 'staged release', 'released done']);
    expect(seconds).toBeGreaterThanOrEqual(50);
    expect(seconds).toBeLessThanOrEqual(120);
    expect(job.events.map((e) => e.action)).toEqual(['queued', 'running', 'checking', 'checking', 'staged', 'released']);
    expect(job.runs.map((r) => r.kind)).toEqual(['implement', 'qa']);
    expect(job.runs.every((r) => r.cost_usd !== null && r.pr !== null)).toBe(true);
    expect(job.release_pr).not.toBeNull();
  });

  it('New feature fails QA once, then a fix session, CI and QA again', () => {
    const { seen, job } = runTemplate('feature');
    expect(seen).toEqual([
      'queued implement', 'running implement', 'checking ci', 'checking qa', 'failed qa',
      'running implement', 'checking ci', 'checking qa', 'staged release', 'released done',
    ]);
    expect(job.events.find((e) => e.action === 'failed')?.detail).toMatch(/^the QA tests failed/);
    expect(job.events.map((e) => e.action)).toContain('resumed');
    expect(job.runs.map((r) => r.kind)).toEqual(['implement', 'qa', 'implement', 'qa']);
  });

  it('Security patch fails CI on gitleaks, then a fix session, CI and QA', () => {
    const { seen, job } = runTemplate('security');
    expect(seen).toEqual([
      'queued implement', 'running implement', 'checking ci', 'failed ci',
      'running implement', 'checking ci', 'checking qa', 'staged release', 'released done',
    ]);
    expect(job.events.find((e) => e.action === 'failed')?.detail).toContain('gitleaks');
  });

  it('Fail then retry fails QA twice before it is staged', () => {
    const { seen } = runTemplate('retry');
    expect(seen.filter((s) => s === 'failed qa')).toHaveLength(2);
    expect(seen.slice(-2)).toEqual(['staged release', 'released done']);
  });

  it('opens an issue for the job and closes it once the job is released', () => {
    const c = clock();
    const demo = demoAt(c);
    const issues = demo.world().issues.length;
    demo.startTemplate('bugfix');
    c.tick(SECOND);
    const issue = demo.world().issues[issues];
    const job = demo.world().jobs.at(-1)!;
    expect(job.issue_id).toBe(issue.id);
    expect(issue.state).toBe('open');
    c.tick(5 * 60 * SECOND);
    const closed = demo.world().issues[issues];
    expect(closed.state).toBe('closed');
    expect(closed.close_reason).toBe('done');
    expect(closed.events.map((e) => `${e.item_type} ${e.action}`)).toEqual([
      'issue created', 'job queued', 'job staged', 'job released', 'issue closed',
    ]);
  });

  it('are the four templates, each with a name and a description', () => {
    expect(TEMPLATES.map((t) => t.name)).toEqual(['Bug fix', 'New feature', 'Security patch', 'Fail then retry']);
    expect(TEMPLATES.every((t) => t.description.length > 0)).toBe(true);
  });
});

describe('seed data', () => {
  const world = worldAt({ seed: 7, start: START, actions: [] }, 0);

  it('has the three sample projects with QA on', () => {
    expect(world.projects.map((p) => p.id)).toEqual(['shop-api', 'notes-web', 'auth-service']);
    expect(world.projects.every((p) => p.qa && p.description)).toBe(true);
  });

  it('has 8 issues, 5 open and some with a parent', () => {
    expect(world.issues).toHaveLength(8);
    expect(world.issues.filter((i) => i.state === 'open')).toHaveLength(5);
    expect(world.issues.some((i) => i.parent_id !== null)).toBe(true);
  });

  it('has finished jobs, mostly released, with events, runs and costs, and 2 jobs in progress', () => {
    const finished = world.jobs.filter((j) => !ACTIVE.includes(j.state) || (j.state === 'failed' && j.detail.startsWith('not ready')));
    expect(finished.length).toBeGreaterThanOrEqual(12);
    expect(finished.filter((j) => j.state === 'released').length).toBeGreaterThanOrEqual(8);
    expect(finished.some((j) => j.state === 'cancelled')).toBe(true);
    expect(finished.every((j) => j.events.length > 0 && j.runs.length > 0)).toBe(true);
    expect(working(world.jobs.map((j) => j.state))).toBe(2);
  });
});

describe('autopilot', () => {
  it('picks QA failure for 30%, CI failure for 10% and a clean run otherwise', () => {
    expect([0, 0.29, 0.3, 0.39, 0.4, 0.99].map(autopilotScenario)).toEqual(['qa-fail', 'qa-fail', 'ci-fail', 'ci-fail', 'clean', 'clean']);
  });

  it(`brings the jobs in progress back to 2 within ${(2 * AUTOPILOT_DELAY) / SECOND} s of a drop`, () => {
    const c = clock();
    const demo = demoAt(c, { autopilot: true });
    const counts: number[] = [];
    for (let s = 0; s < 600; s++) {
      counts.push(working(demo.world().jobs.map((j) => j.state)));
      c.tick(SECOND);
    }
    const window = (2 * AUTOPILOT_DELAY) / SECOND + 1;
    counts.forEach((count, s) => {
      if (count < 2 && s + window < counts.length) expect(Math.max(...counts.slice(s, s + window + 1))).toBeGreaterThanOrEqual(2);
    });
    expect(demo.world().jobs.filter((j) => j.events[0].actor === 'autopilot').length).toBeGreaterThan(3);
  });

  it('opens nothing while it is off, and starts again when turned back on', () => {
    const c = clock();
    const demo = demoAt(c);
    const seeded = demo.world().jobs.length;
    c.tick(5 * 60 * SECOND);
    expect(demo.world().jobs).toHaveLength(seeded);
    expect(working(demo.world().jobs.map((j) => j.state))).toBe(0);
    demo.setAutopilot(true);
    c.tick(AUTOPILOT_DELAY + SECOND);
    expect(demo.world().jobs).toHaveLength(seeded + 1);
    c.tick(AUTOPILOT_DELAY);
    expect(working(demo.world().jobs.map((j) => j.state))).toBe(2);
  });
});

describe('time and speed', () => {
  it('runs 4 times as fast after 4x, and realOf undoes virtualOf', () => {
    const state: DemoState = { seed: 1, start: START, actions: [{ at: START + 10 * SECOND, kind: 'speed', speed: 4 }] };
    expect(virtualOf(state, START + 10 * SECOND)).toBe(10 * SECOND);
    expect(virtualOf(state, START + 20 * SECOND)).toBe(50 * SECOND);
    for (const v of [0, 5 * SECOND, 10 * SECOND, 50 * SECOND]) expect(virtualOf(state, realOf(state, v))).toBe(v);
    expect(realOf(state, -SECOND)).toBe(START - SECOND);
    expect(realOf(state, 50 * SECOND)).toBe(START + 20 * SECOND);
  });

  it('finishes a template job about 4 times sooner at 4x', () => {
    const c = clock();
    const demo = demoAt(c);
    demo.setSpeed(4);
    demo.startTemplate('bugfix');
    c.tick(30 * SECOND);
    expect(demo.world().jobs.at(-1)!.state).toBe('released');
    expect(demo.controls()).toEqual({ autopilot: false, speed: 4 });
  });

  it('gives the same world for the same seed, start and actions', () => {
    const a = demoAt(clock());
    const b = demoAt(clock());
    expect(JSON.stringify(b.world())).toBe(JSON.stringify(a.world()));
  });
});

describe('persistence', () => {
  it('saves to the storage and a new demo on it goes on where the first is, at the same moment', () => {
    const c = clock();
    const storage = memoryStorage();
    const first = demoAt(c, { storage, autopilot: true });
    first.setSpeed(4);
    first.startTemplate('feature');
    c.tick(20 * SECOND);
    const again = createDemo({ storage, now: c.now, seed: () => 99 });
    expect(again.controls()).toEqual({ autopilot: true, speed: 4 });
    expect(JSON.stringify(again.world())).toBe(JSON.stringify(first.world()));
    expect(JSON.parse(storage.data.get(STORAGE_KEY)!).seed).toBe(7);
  });

  it('starts fresh from a stored value it did not write, or without storage', () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, '{"seed":"x"}');
    const demo = createDemo({ storage, now: () => START, seed: () => 3 });
    expect(JSON.parse(storage.data.get(STORAGE_KEY)!)).toEqual({ seed: 3, start: START, actions: [] });
    const broken: DemoStorage = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(createDemo({ storage: broken, now: () => START }).world().jobs.length).toBe(demo.world().jobs.length);
  });

  it('Reset starts over: new start and seed, no actions, the seed data only', () => {
    const c = clock();
    const storage = memoryStorage();
    let seed = 7;
    const demo = createDemo({ storage, now: c.now, seed: () => seed });
    const seeded = demo.world().jobs.length;
    demo.setAutopilot(false);
    demo.setSpeed(4);
    demo.startTemplate('bugfix');
    c.tick(60 * SECOND);
    seed = 8;
    let told = 0;
    demo.subscribe(() => told++);
    demo.reset();
    expect(told).toBe(1);
    expect(JSON.parse(storage.data.get(STORAGE_KEY)!)).toEqual({ seed: 8, start: c.at, actions: [] });
    expect(demo.controls()).toEqual({ autopilot: true, speed: 1 });
    expect(demo.world().jobs).toHaveLength(seeded);
  });
});
