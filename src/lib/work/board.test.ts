import { describe, expect, it } from 'vitest';
import {
  activeRows,
  buildColumns,
  childIssues,
  actionText,
  eventTone,
  issueEventDetail,
  issueEventText,
  issueJobRows,
  labelOf,
  latestFinished,
  pipeline,
  pipelineText,
  stepStatus,
  progressOf,
  progressText,
  projectCards,
  revisionOf,
  runKind,
  runTokens,
  stateLabel,
  totalCost,
  totals,
  workPr,
  type Issue,
  type JobEvent,
  type Job,
  type JobDetail,
  type Project,
  type Run,
} from './board';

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
    stage: 'implement',
    updated_at: '2026-12-01T00:00:00Z',
    ...fields,
  };
}

function issue(fields: Partial<Issue> & { id: number }): Issue {
  return {
    title: 'An issue', project_ids: ['studio'], parent_id: null, state: 'open', updated_at: '2026-12-01T00:00:00Z', ...fields,
  };
}

const projects: Project[] = [
  { id: 'studio', name: 'Studio', repo: 'devjhwan/devjhwan-studio', description: '', qa: false },
  { id: 'mao', name: 'MAO', repo: 'devjhwan/mao-server', description: '', qa: false },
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

describe('stateLabel', () => {
  it.each([
    [{ state: 'running' }, 'In progress'],
    [{ state: 'queued' }, 'Queued'],
    [{ state: 'failed' }, 'Blocked'],
    [{ state: 'checking', detail: 'needs a person: merge conflict' }, 'Blocked'],
    [{ state: 'staged' }, 'Staged'],
    [{ state: 'released' }, 'Released'],
    [{ state: 'cancelled' }, 'Cancelled'],
  ] as const)('%o is %s', (fields, label) => {
    expect(stateLabel(job(fields))).toBe(label);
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

describe('Active jobs', () => {
  it('lists every In progress, Queued or Blocked job, linked or not: Blocked, In progress, Queued, each by id', () => {
    const jobs = [
      job({ id: 1, state: 'queued', updated_at: '2026-12-01T00:00:00Z' }),
      job({ id: 2, state: 'queued', updated_at: '2026-12-04T00:00:00Z' }),
      job({ id: 3, state: 'running', updated_at: '2026-12-02T00:00:00Z' }),
      job({ id: 4, state: 'failed', detail: 'tests failed\nsee the log', updated_at: '2026-12-01T00:00:00Z' }),
      job({ id: 5, state: 'checking', detail: 'needs a person: review\nmore', updated_at: '2026-12-03T00:00:00Z' }),
      job({ id: 6, state: 'running', issue_id: 9, updated_at: '2026-12-01T00:00:00Z' }),
      job({ id: 7, state: 'staged' }),
      job({ id: 8, state: 'cancelled' }),
      job({ id: 9, state: 'released' }),
    ];
    const rows = buildColumns(jobs, [], projects).active;
    expect(rows.map((r) => [r.job.id, r.label, r.reason])).toEqual([
      [4, 'Blocked', 'tests failed'],
      [5, 'Blocked', 'needs a person: review'],
      [3, 'In progress', null],
      [6, 'In progress', null],
      [1, 'Queued', null],
      [2, 'Queued', null],
    ]);
  });

  it('keeps the order when jobs are updated', () => {
    const jobs = (newest: number) =>
      [11, 12, 13].map((id) => job({ id, state: 'running', updated_at: id === newest ? '2026-12-05T00:00:00Z' : '2026-12-01T00:00:00Z' }));
    expect(activeRows(jobs(13)).map((r) => r.job.id)).toEqual([11, 12, 13]);
    expect(activeRows(jobs(11)).map((r) => r.job.id)).toEqual([11, 12, 13]);
  });

  it('lists queued jobs MAO can start (depends all staged or released) before those still waiting for a dependency, each by id', () => {
    const jobs = [
      job({ id: 20, state: 'staged' }),
      job({ id: 21, state: 'released' }),
      job({ id: 22, state: 'running' }),
      job({ id: 30, state: 'queued', depends: [22] }),
      job({ id: 31, state: 'queued', depends: [20, 21] }),
      job({ id: 32, state: 'queued', depends: [99] }),
      job({ id: 33, state: 'queued', depends: [] }),
      job({ id: 34, state: 'queued' }),
      job({ id: 35, state: 'queued', depends: [20, 22] }),
    ];
    expect(activeRows(jobs).map((r) => r.job.id)).toEqual([22, 31, 33, 34, 30, 32, 35]);
  });

  it('looks dependencies up in `known`, not only in the listed jobs', () => {
    const staged = job({ id: 40, state: 'staged' });
    const waiting = job({ id: 41, state: 'queued', depends: [40] });
    const ready = job({ id: 42, state: 'queued' });
    expect(activeRows([waiting, ready]).map((r) => r.job.id)).toEqual([42, 41]);
    expect(activeRows([waiting, ready], [waiting, ready, staged]).map((r) => r.job.id)).toEqual([41, 42]);
  });
});

describe('summary tiles', () => {
  it('counts open release PRs, Blocked, In progress and Queued jobs', () => {
    const jobs = [
      job({ project_id: 'studio', state: 'staged', release_pr: 7 }),
      job({ project_id: 'mao', state: 'staged' }),
      job({ state: 'failed' }),
      job({ state: 'checking', detail: 'needs a person to merge' }),
      job({ state: 'running' }),
      job({ state: 'checking' }),
      job({ state: 'checking' }),
      job({ state: 'queued' }),
      job({ state: 'released' }),
    ];
    expect(totals(buildColumns(jobs, [], projects))).toEqual({ readyToMerge: 1, blocked: 2, inProgress: 3, queued: 1 });
  });
});

describe('pipeline', () => {
  const marks = (fields: Partial<Job>, qa = true) => pipeline(job(fields), qa).map(({ mark }) => mark);
  const D = 'done', P = 'in progress', F = 'failed', N = 'not started', W = 'waiting', Y = 'needs you';

  it('names the steps, with QA only for projects that have it', () => {
    expect(pipeline(job({}), true).map(({ name }) => name)).toEqual(['Implement', 'CI', 'QA', 'Staged', 'Released']);
    expect(pipeline(job({}), false).map(({ name }) => name)).toEqual(['Implement', 'CI', 'Staged', 'Released']);
  });

  it.each([
    ['queued', 'implement', '', [W, N, N, N, N], [W, N, N, N]],
    ['queued', 'implement', 'waiting for job 3', [W, N, N, N, N], [W, N, N, N]],
    ['running', 'implement', '', [P, N, N, N, N], [P, N, N, N]],
    ['checking', 'ci', '', [D, P, N, N, N], [D, P, N, N]],
    ['checking', 'qa', '', [D, D, P, N, N], null],
    ['checking', 'merge', 'merging', [D, D, D, P, N], [D, D, P, N]],
    ['checking', 'merge', 'needs a person to merge: conflict', [D, D, D, Y, N], [D, D, Y, N]],
    ['checking', 'qa', 'needs a person: QA unclear', [D, D, F, N, N], null],
    ['running', 'implement', 'needs a person to merge', [P, N, N, N, N], [P, N, N, N]],
    ['failed', 'implement', '', [F, N, N, N, N], [F, N, N, N]],
    ['failed', 'ci', '', [D, F, N, N, N], [D, F, N, N]],
    ['failed', 'qa', '', [D, D, F, N, N], null],
    ['failed', 'merge', '', [D, D, D, F, N], [D, D, F, N]],
    ['cancelled', 'implement', '', [N, N, N, N, N], [N, N, N, N]],
    ['cancelled', 'ci', '', [D, N, N, N, N], [D, N, N, N]],
    ['cancelled', 'merge', '', [D, D, D, N, N], [D, D, N, N]],
    ['staged', 'release', '', [D, D, D, D, W], [D, D, D, W]],
    ['released', 'done', '', [D, D, D, D, D], [D, D, D, D]],
  ] as const)('%s at %s (%s)', (state, stage, detail, withQa, withoutQa) => {
    expect(marks({ state, stage, detail })).toEqual(withQa);
    if (withoutQa) expect(marks({ state, stage, detail }, false)).toEqual(withoutQa);
  });

  it('describes each step and its mark as text', () => {
    expect(pipelineText(pipeline(job({ state: 'failed', stage: 'ci' }), false))).toBe(
      'Implement done, CI failed, Staged not started, Released not started',
    );
    expect(pipelineText(pipeline(job({ state: 'staged', stage: 'release' }), false))).toBe(
      'Implement done, CI done, Staged done, Released waiting',
    );
    expect(pipelineText(pipeline(job({ state: 'checking', stage: 'merge', detail: 'needs a person to merge' }), false))).toBe(
      'Implement done, CI done, Staged needs you, Released not started',
    );
  });
});

describe('stepStatus', () => {
  it.each([
    ['queued', 'implement', '', 'Not started', false],
    ['running', 'implement', '', 'Implement', false],
    ['checking', 'ci', '', 'CI', false],
    ['checking', 'qa', '', 'QA', false],
    ['checking', 'merge', 'merging', 'Staged', false],
    ['checking', 'merge', 'needs a person to merge: conflict', 'Needs you to merge', true],
    ['failed', 'ci', '', 'CI failed', true],
    ['failed', 'qa', '', 'QA failed', true],
    ['staged', 'release', '', 'Waiting for release', false],
    ['released', 'done', '', 'Released', false],
    ['cancelled', 'ci', '', 'Stopped at CI', false],
    ['cancelled', 'merge', '', 'Stopped at Staged', false],
  ] as const)('%s at %s (%s)', (state, stage, detail, text, warning) => {
    expect(stepStatus(job({ state, stage, detail }))).toEqual({ text, warning });
  });
});

describe('issue details', () => {
  it("orders an issue's jobs: In progress, Queued and Blocked, then Staged, then Released and Cancelled", () => {
    const jobs = [
      job({ id: 1, state: 'released', updated_at: '2026-12-09T00:00:00Z' }),
      job({ id: 2, state: 'staged', updated_at: '2026-12-08T00:00:00Z' }),
      job({ id: 3, state: 'queued', updated_at: '2026-12-01T00:00:00Z' }),
      job({ id: 4, state: 'cancelled', updated_at: '2026-12-02T00:00:00Z' }),
      job({ id: 5, state: 'failed', updated_at: '2026-12-03T00:00:00Z' }),
      job({ id: 6, state: 'running', updated_at: '2026-12-02T00:00:00Z' }),
    ];
    expect(issueJobRows(jobs).map((r) => [r.job.id, r.label])).toEqual([
      [5, 'Blocked'],
      [6, 'In progress'],
      [3, 'Queued'],
      [2, 'Staged'],
      [1, 'Released'],
      [4, 'Cancelled'],
    ]);
  });

  it('lists child issues open first', () => {
    const children = [
      issue({ id: 1, state: 'closed', updated_at: '2026-12-09T00:00:00Z' }),
      issue({ id: 2, updated_at: '2026-12-01T00:00:00Z' }),
      issue({ id: 3, updated_at: '2026-12-02T00:00:00Z' }),
    ];
    expect(childIssues(children).map((i) => i.id)).toEqual([3, 2, 1]);
  });
});

describe('project details', () => {
  it('keeps the newest released or cancelled jobs', () => {
    const jobs = [
      job({ id: 1, state: 'released', updated_at: '2026-12-01T00:00:00Z' }),
      job({ id: 2, state: 'cancelled', updated_at: '2026-12-03T00:00:00Z' }),
      job({ id: 3, state: 'released', updated_at: '2026-12-02T00:00:00Z' }),
    ];
    expect(latestFinished(jobs, 2).map((r) => r.job.id)).toEqual([2, 3]);
  });
});

describe('job details', () => {
  const run = (fields: Partial<Run>): Run => ({
    id: 1, kind: 'implement', started_at: '2026-12-01T00:00:00Z', pr: null, session_url: null, input_tokens: null,
    output_tokens: null, cache_write_tokens: null, cache_read_tokens: null, cost_usd: null, ...fields,
  });

  it('takes the work PR from the latest implement run', () => {
    const detail = (runs: Run[]) => ({ ...job({}), runs }) as JobDetail;
    expect(workPr(detail([run({ pr: 4 }), run({ kind: 'qa', pr: 9 }), run({ pr: 5 })]))).toBe(5);
    expect(workPr(detail([run({ pr: 4 }), run({ pr: null })]))).toBeNull();
    expect(workPr(detail([]))).toBeNull();
  });

  it('adds up all tokens of a run, or null before they are known', () => {
    expect(runTokens(run({ input_tokens: 10, output_tokens: 5, cache_write_tokens: 100, cache_read_tokens: 1000 }))).toBe(1115);
    expect(runTokens(run({}))).toBeNull();
  });

  it('writes the run kinds Implement and QA, and any other kind as given', () => {
    expect(['implement', 'qa', 'review'].map(runKind)).toEqual(['Implement', 'QA', 'review']);
  });

  it('adds up the known costs of all runs, or null when none is known', () => {
    expect(totalCost([run({ cost_usd: 1.5 }), run({}), run({ cost_usd: 0.25 })])).toBe(1.75);
    expect(totalCost([run({})])).toBeNull();
    expect(totalCost([])).toBeNull();
  });

  it('colours events: failures and errors red, staged and released green, the newest of a running or checking job yellow', () => {
    const event = (action: string): JobEvent => ({
      id: 1, item_type: 'job', item_id: '1', action, detail: '', actor: 'system', at: '2026-12-01T00:00:00Z',
    });
    const running = job({ state: 'running' });
    expect(eventTone(event('ci_failed'), true, running)).toBe('failed');
    expect(eventTone(event('Error'), false, running)).toBe('failed');
    expect(eventTone(event('staged'), false, running)).toBe('ok');
    expect(eventTone(event('released'), true, job({ state: 'released' }))).toBe('ok');
    expect(eventTone(event('started'), true, running)).toBe('progress');
    expect(eventTone(event('started'), true, job({ state: 'checking' }))).toBe('progress');
    expect(eventTone(event('started'), false, running)).toBe('neutral');
    expect(eventTone(event('queued'), true, job({ state: 'queued' }))).toBe('neutral');
    expect(eventTone(event('created'), true)).toBe('neutral');
    expect(eventTone(event('failed'), true)).toBe('failed');
  });
});

describe('issue events', () => {
  const event = (fields: Partial<JobEvent>): JobEvent => ({
    id: 1, item_type: 'issue', item_id: '28', action: 'created', detail: '', actor: 'system', at: '2026-12-01T00:00:00Z', ...fields,
  });

  it('writes actions in words', () => {
    expect(['created', 'parent_changed', 'projects_changed'].map(actionText)).toEqual(['created', 'parent changed', 'projects changed']);
  });

  it('writes an issue\'s own events by their action and a job\'s as "job #n <action>"', () => {
    expect(issueEventText(event({ action: 'projects_changed' }))).toBe('projects changed');
    expect(issueEventText(event({ item_type: 'job', item_id: '57', action: 'staged' }))).toBe('job #57 staged');
    expect(issueEventText(event({ item_type: 'job', item_id: '57', action: 'checking' }))).toBe('job #57 checking');
  });

  it('reads the revision of an issue\'s "edited" event and of no other', () => {
    expect(revisionOf(event({ action: 'edited', detail: 'revision 12' }))).toBe(12);
    expect(revisionOf(event({ action: 'edited', detail: 'revision x' }))).toBeNull();
    expect(revisionOf(event({ action: 'created', detail: 'revision 12' }))).toBeNull();
    expect(revisionOf(event({ item_type: 'job', action: 'edited', detail: 'revision 12' }))).toBeNull();
  });

  describe('issueEventDetail', () => {
    const revisions = [{ id: 3 }, { id: 12 }, { id: 31 }];
    const edited = (revision: number) => event({ action: 'edited', detail: `revision ${revision}` });

    it('shows an edited event as "버전 k", its place among the revisions', () => {
      expect(issueEventDetail(edited(31), revisions)).toBe('버전 3');
      expect(issueEventDetail(edited(12), revisions)).toBe('버전 2');
    });

    it('shows the first revision as "버전 1"', () => {
      expect(issueEventDetail(edited(3), revisions)).toBe('버전 1');
    });

    it('falls back to the detail as sent for a revision not in the list or without the list', () => {
      expect(issueEventDetail(edited(40), revisions)).toBe('revision 40');
      expect(issueEventDetail(edited(31), null)).toBe('revision 31');
    });

    it('leaves other events\' details as they are', () => {
      expect(issueEventDetail(event({ action: 'projects_changed', detail: 'studio → mao' }), revisions)).toBe('studio → mao');
    });
  });
});

describe('issue progress', () => {
  it('counts linked jobs by label and leaves cancelled jobs out of the total', () => {
    const progress = progressOf([
      job({ state: 'released' }),
      job({ state: 'released' }),
      job({ state: 'staged' }),
      job({ state: 'running' }),
      job({ state: 'checking', detail: 'needs a person: review' }),
      job({ state: 'queued' }),
      job({ state: 'cancelled' }),
    ]);
    expect(progress).toEqual({ released: 2, staged: 1, inProgress: 1, queued: 1, blocked: 1, total: 6 });
    expect(progressText(progress)).toBe('2 released, 1 staged, 1 in progress, 1 queued, 1 blocked');
  });

  it('is all zero without jobs', () => {
    expect(progressOf([])).toEqual({ released: 0, staged: 0, inProgress: 0, queued: 0, blocked: 0, total: 0 });
  });
});

describe('projectCards', () => {
  const project = (id: string, name: string): Project => ({ id, name, repo: `devjhwan/${id}`, description: '', qa: false });

  it('counts staged, blocked and in progress jobs and open issues of each project', () => {
    const [card] = projectCards(
      [project('studio', 'Studio')],
      [
        job({ state: 'staged' }),
        job({ state: 'staged' }),
        job({ state: 'failed' }),
        job({ state: 'checking', detail: 'needs a person to merge' }),
        job({ state: 'running' }),
        job({ state: 'checking' }),
        job({ state: 'queued' }),
        job({ state: 'running', project_id: 'mao' }),
      ],
      [issue({ id: 1, project_ids: ['studio', 'mao'] }), issue({ id: 2, project_ids: ['mao'] }), issue({ id: 3, state: 'closed' })],
    );
    expect(card).toMatchObject({ staged: 2, blocked: 2, inProgress: 2, openIssues: 1 });
  });

  it('orders by more blocked, then more staged, then more in progress, then name', () => {
    const projects = ['b', 'a', 'staged', 'blocked', 'running', 'busy'].map((id) => project(id, id));
    const jobs = [
      job({ project_id: 'blocked', state: 'failed' }),
      job({ project_id: 'staged', state: 'staged' }),
      job({ project_id: 'busy', state: 'staged' }),
      job({ project_id: 'busy', state: 'running' }),
      job({ project_id: 'running', state: 'running' }),
    ];
    expect(projectCards(projects, jobs, []).map((card) => card.project.id)).toEqual(['blocked', 'busy', 'staged', 'running', 'a', 'b']);
  });
});
