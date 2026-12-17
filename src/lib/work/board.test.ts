import { describe, expect, it } from 'vitest';
import { buildColumns, labelOf, type Issue, type Job, type Project } from './board';

let nextId = 1;
function job(fields: Partial<Job>): Job {
  return {
    id: nextId++,
    project_id: 'studio',
    title: 'A job',
    state: 'queued',
    detail: '',
    release_pr: null,
    issue_id: null,
    updated_at: '2026-12-01T00:00:00Z',
    ...fields,
  };
}

function issue(fields: Partial<Issue> & { id: number }): Issue {
  return { title: 'An issue', project_ids: ['studio'], parent_id: null, updated_at: '2026-12-01T00:00:00Z', ...fields };
}

const projects: Project[] = [
  { id: 'studio', repo: 'devjhwan/devjhwan-studio' },
  { id: 'mao', repo: 'devjhwan/mao-server' },
];

describe('labelOf', () => {
  it.each([
    [{ state: 'running' }, 'In progress'],
    [{ state: 'checking', detail: 'QA session is checking' }, 'In progress'],
    [{ state: 'checking', detail: 'needs a person: merge conflict' }, 'Blocked'],
    [{ state: 'checking', detail: 'waiting; needs a person' }, 'In progress'],
    [{ state: 'queued' }, 'Queued'],
    [{ state: 'failed', detail: 'tests failed' }, 'Blocked'],
    [{ state: 'staged' }, null],
    [{ state: 'released' }, null],
    [{ state: 'cancelled' }, null],
  ] as const)('%o is %s', (fields, label) => {
    expect(labelOf(job(fields))).toBe(label);
  });
});

describe('Release PRs', () => {
  it('lists only projects with staged jobs, longest-waiting first, with the PR link and staged jobs', () => {
    const jobs = [
      job({ id: 10, project_id: 'studio', state: 'staged', release_pr: 7, title: 'Header', updated_at: '2026-12-05T00:00:00Z' }),
      job({ id: 11, project_id: 'studio', state: 'staged', release_pr: 7, title: 'Footer', updated_at: '2026-12-06T00:00:00Z' }),
      job({ id: 20, project_id: 'mao', state: 'staged', release_pr: 40, title: 'Pages', updated_at: '2026-12-02T00:00:00Z' }),
      job({ id: 21, project_id: 'other', state: 'queued' }),
      job({ id: 22, project_id: 'other', state: 'released', release_pr: 3 }),
    ];
    const { releases } = buildColumns(jobs, [], projects);
    expect(releases.map((r) => [r.project, r.pr?.url, r.jobs.map((j) => `#${j.id} ${j.title}`)])).toEqual([
      ['mao', 'https://github.com/devjhwan/mao-server/pull/40', ['#20 Pages']],
      ['studio', 'https://github.com/devjhwan/devjhwan-studio/pull/7', ['#10 Header', '#11 Footer']],
    ]);
  });

  it('has no link while no release PR is open', () => {
    const { releases } = buildColumns([job({ state: 'staged' })], [], projects);
    expect(releases[0].pr).toBeNull();
  });

  it('is empty without staged jobs', () => {
    expect(buildColumns([job({ state: 'running' })], [], projects).releases).toEqual([]);
  });
});

describe('Open issues', () => {
  it('sorts by updated_at, newest first, and summarises linked jobs by label', () => {
    const issues = [
      issue({ id: 1, updated_at: '2026-12-01T00:00:00Z' }),
      issue({ id: 2, updated_at: '2026-12-03T00:00:00Z', parent_id: 1 }),
      issue({ id: 3, updated_at: '2026-12-02T00:00:00Z' }),
    ];
    const jobs = [
      job({ issue_id: 1, state: 'running' }),
      job({ issue_id: 1, state: 'failed' }),
      job({ issue_id: 1, state: 'checking', detail: 'needs a person' }),
      job({ issue_id: 1, state: 'staged' }),
      job({ issue_id: 2, state: 'queued' }),
    ];
    const rows = buildColumns(jobs, issues, projects).issues;
    expect(rows.map((r) => [r.issue.id, r.summary, r.issue.parent_id])).toEqual([
      [2, '1 queued', 1],
      [3, '', null],
      [1, '1 in progress, 2 blocked', null],
    ]);
  });
});

describe('Unlinked jobs', () => {
  it('lists jobs without an issue: Blocked, In progress, Queued, newest first within each', () => {
    const jobs = [
      job({ id: 1, state: 'queued', updated_at: '2026-12-01T00:00:00Z' }),
      job({ id: 2, state: 'queued', updated_at: '2026-12-04T00:00:00Z' }),
      job({ id: 3, state: 'running', updated_at: '2026-12-02T00:00:00Z' }),
      job({ id: 4, state: 'failed', detail: 'tests failed\nsee the log', updated_at: '2026-12-01T00:00:00Z' }),
      job({ id: 5, state: 'checking', detail: 'needs a person: review\nmore', updated_at: '2026-12-03T00:00:00Z' }),
      job({ id: 6, state: 'running', issue_id: 9 }),
      job({ id: 7, state: 'staged' }),
      job({ id: 8, state: 'cancelled' }),
    ];
    const rows = buildColumns(jobs, [], projects).unlinked;
    expect(rows.map((r) => [r.job.id, r.label, r.reason])).toEqual([
      [5, 'Blocked', 'needs a person: review'],
      [4, 'Blocked', 'tests failed'],
      [3, 'In progress', null],
      [2, 'Queued', null],
      [1, 'Queued', null],
    ]);
  });
});
