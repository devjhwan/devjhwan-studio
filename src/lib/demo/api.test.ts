import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createLoader,
  issueLoader,
  issueListQuery,
  jobListQuery,
  jobLoader,
  listLoader,
  MISSING,
  projectLoader,
  revisionLoader,
  statsLoader,
  type IssueData,
  type JobData,
  type ProjectData,
  type RevisionData,
} from '../work/load';
import type { Issue, Job } from '../work/board';
import { bucketStart, bucketStarts } from './api';
import { createDemo } from './demo';

const START = Date.parse('2026-12-17T10:00:00Z');
let at: number;
let demo: ReturnType<typeof createDemo>;
const network = vi.fn();

beforeEach(() => {
  at = START;
  demo = createDemo({ storage: null, now: () => at, seed: () => 7 });
  // Anything that reached the network would fail the test.
  vi.stubGlobal('fetch', network);
});

afterEach(() => {
  expect(network).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

describe('the existing loaders on the simulated /api/work', () => {
  it('createLoader: the active and staged jobs, the open issues and the projects; null while nothing changed', async () => {
    const load = createLoader(demo.fetch);
    const data = (await load())!;
    expect(data.projects.map((p) => p.id)).toEqual(['shop-api', 'notes-web', 'auth-service']);
    expect(data.issues).toHaveLength(5);
    expect(data.jobs.filter((j) => j.state === 'running' || j.state === 'checking')).toHaveLength(2);
    expect(await load()).toBeNull();
    at += 30_000;
    expect(await load()).not.toBeNull();
  });

  it('jobLoader: a job with its runs and events, MISSING for an unknown id', async () => {
    const data = (await jobLoader(demo.fetch, '3')()) as JobData;
    expect(data.job.title).toBe('Fix cart total rounding with discounts');
    expect(data.job.state).toBe('released');
    expect(data.job.runs.length).toBeGreaterThan(0);
    expect(data.job.events[0].action).toBe('queued');
    expect(await jobLoader(demo.fetch, '999')()).toBe(MISSING);
  });

  it('issueLoader: an issue with its children, jobs and revisions', async () => {
    const parent = (await issueLoader(demo.fetch, '1')()) as IssueData;
    expect(parent.children.map((i) => i.id).sort()).toEqual([2, 3]);
    const issue = (await issueLoader(demo.fetch, '3')()) as IssueData;
    expect(issue.jobs.map((j) => j.state).sort()).toEqual(['cancelled', 'running']);
    expect(issue.revisions).toHaveLength(1);
    expect(await issueLoader(demo.fetch, '999')()).toBe(MISSING);
  });

  it('revisionLoader: an edited issue revision with the one before it', async () => {
    const edited = (await issueLoader(demo.fetch, '8')()) as IssueData;
    const rev = edited.issue.events.find((e) => e.action === 'edited')!.detail.replace('revision ', '');
    const data = (await revisionLoader(demo.fetch, '8', rev)()) as RevisionData;
    expect(data.position).toEqual({ k: 2, total: 2, previous: edited.revisions![0].id });
    expect(data.previous?.body).not.toBe(data.revision.body);
    expect(await revisionLoader(demo.fetch, '8', '1')()).toBe(MISSING);
  });

  it('projectLoader: a project with its jobs, issues and 12 weeks of stats', async () => {
    const data = (await projectLoader(demo.fetch, 'shop-api')()) as ProjectData;
    expect(data.project.name).toBe('Shop API');
    expect(data.finished.length).toBeGreaterThan(0);
    expect(data.issues.length).toBeGreaterThan(0);
    expect(data.stats?.buckets).toHaveLength(12);
    expect(await projectLoader(demo.fetch, 'nope')()).toBe(MISSING);
  });

  it('listLoader: pages of jobs and issues with filters and search', async () => {
    const jobs = (await listLoader<Job>(demo.fetch, 'jobs', jobListQuery({ project: '', state: '', q: '', page: 1 }))())!;
    expect(jobs.items).toHaveLength(15);
    expect(jobs.items.map((j) => j.id)).toEqual([...jobs.items.map((j) => j.id)].sort((a, b) => b - a));
    const released = (await listLoader<Job>(demo.fetch, 'jobs', jobListQuery({ project: 'notes-web', state: 'released', q: '', page: 1 }))())!;
    expect(released.items.every((j) => j.project_id === 'notes-web' && j.state === 'released')).toBe(true);
    const searched = (await listLoader<Job>(demo.fetch, 'jobs', jobListQuery({ project: '', state: '', q: 'CSV', page: 1 }))())!;
    expect(searched.items.map((j) => j.id).sort()).toEqual([14, 6]);
    const top = (await listLoader<Issue>(demo.fetch, 'issues', issueListQuery({ project: '', state: '', topLevel: true, q: '', page: 1 }))())!;
    expect(top.items.every((i) => i.parent_id === null)).toBe(true);
    expect(top.items).toHaveLength(6);
  });

  it('statsLoader: buckets for each unit, with history before the start and the jobs on top', async () => {
    for (const [unit, length] of [['day', 30], ['week', 12], ['month', 12]] as const) {
      const { stats } = (await statsLoader(demo.fetch, unit, '')())!;
      expect(stats.buckets).toHaveLength(length);
      expect(stats.buckets.at(-1)!.start).toBe(bucketStart(unit, '2026-12-17'));
    }
    const weeks = (await statsLoader(demo.fetch, 'week', '')())!.stats;
    expect(weeks.buckets.every((b) => b.jobs.registered > 0 && b.usage.implement.cost_usd > 0)).toBe(true);
    const one = (await statsLoader(demo.fetch, 'week', 'auth-service')())!.stats;
    expect(one.project_id).toBe('auth-service');
    expect(one.buckets.at(-1)!.jobs.registered).toBeLessThan(weeks.buckets.at(-1)!.jobs.registered);
  });

  it('answers 404 for paths MAO does not have', async () => {
    expect((await demo.fetch('/api/work/secrets')).status).toBe(404);
    expect((await demo.fetch('https://elsewhere.example/x')).status).toBe(404);
  });
});

describe('buckets', () => {
  it('start on the day, the Monday or the first of the month, the last holding today', () => {
    expect(bucketStart('week', '2026-12-17')).toBe('2026-12-14');
    expect(bucketStarts('day', '2026-12-17')).toHaveLength(30);
    expect(bucketStarts('week', '2026-12-17').at(0)).toBe('2026-09-28');
    expect(bucketStarts('month', '2026-02-10')).toEqual([
      '2025-03-01', '2025-04-01', '2025-05-01', '2025-06-01', '2025-07-01', '2025-08-01',
      '2025-09-01', '2025-10-01', '2025-11-01', '2025-12-01', '2026-01-01', '2026-02-01',
    ]);
  });
});
