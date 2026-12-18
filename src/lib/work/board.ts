/** MAO records as /work reads them, and the lists built from them. */

export interface Job {
  id: number;
  project_id: string;
  title: string;
  state: 'queued' | 'running' | 'checking' | 'staged' | 'released' | 'failed' | 'cancelled';
  detail: string;
  release_pr: number | null;
  issue_id: number | null;
  /** The step the job is at, or where it stopped if failed or cancelled. */
  stage: Stage;
  updated_at: string;
}

export type Stage = 'implement' | 'ci' | 'qa' | 'merge' | 'release' | 'done';

export interface Issue {
  id: number;
  title: string;
  project_ids: string[];
  parent_id: number | null;
  state: 'open' | 'closed';
  updated_at: string;
}

export interface Project {
  id: string;
  name: string;
  repo: string;
  description: string;
  /** Whether the project's jobs go through a QA check. */
  qa: boolean;
}

export type Label = 'In progress' | 'Queued' | 'Blocked';
export type StateLabel = Label | 'Staged' | 'Released' | 'Cancelled';

const NEEDS_PERSON = 'needs a person';

/** The job states whose jobs are In progress, Queued or Blocked. */
export const ACTIVE_STATES = ['running', 'checking', 'queued', 'failed'];

/** The label a job shows, or null for jobs /work does not show (staged, released, cancelled). */
export function labelOf(job: Job): Label | null {
  switch (job.state) {
    case 'running':
      return 'In progress';
    case 'checking':
      return job.detail.startsWith(NEEDS_PERSON) ? 'Blocked' : 'In progress';
    case 'queued':
      return 'Queued';
    case 'failed':
      return 'Blocked';
    default:
      return null;
  }
}

/** The label of any job: the first screen's label, or Staged, Released or Cancelled. */
export function stateLabel(job: Job): StateLabel {
  switch (job.state) {
    case 'staged':
      return 'Staged';
    case 'released':
      return 'Released';
    case 'cancelled':
      return 'Cancelled';
    default:
      return labelOf(job) as Label;
  }
}

/** The address of a pull request of a repository given as owner/name. */
export const pullUrl = (repo: string, number: number) => `https://github.com/${repo}/pull/${number}`;

export interface ReleaseRow {
  project: string;
  /** The project's staging -> main pull request and its link; null while none is open. */
  pr: { number: number; url: string } | null;
  jobs: Job[];
}

export interface IssueRow {
  issue: Issue;
  /** Linked jobs counted by label, e.g. "1 in progress, 1 blocked"; empty with none. */
  summary: string;
}

export interface JobRow {
  job: Job;
  label: StateLabel;
  /** First line of a Blocked job's detail; null otherwise. */
  reason: string | null;
}

export interface Columns {
  releases: ReleaseRow[];
  issues: IssueRow[];
  active: JobRow[];
}

export const newestFirst = (a: { updated_at: string }, b: { updated_at: string }) =>
  Date.parse(b.updated_at) - Date.parse(a.updated_at);

/** Release PR rows: one per project with staged jobs, longest-waiting first. */
export function releaseRows(jobs: Job[], projects: Project[]): ReleaseRow[] {
  const staged = new Map<string, Job[]>();
  for (const job of jobs) {
    if (job.state === 'staged') staged.set(job.project_id, [...(staged.get(job.project_id) ?? []), job]);
  }
  const waitedSince = (list: Job[]) => Math.min(...list.map((job) => Date.parse(job.updated_at)));
  return [...staged]
    .sort(([, a], [, b]) => waitedSince(a) - waitedSince(b))
    .map(([project, list]) => {
      const sorted = list.sort((a, b) => a.id - b.id);
      const pr = sorted.findLast((job) => job.release_pr !== null)?.release_pr;
      const repo = projects.find((p) => p.id === project)?.repo;
      return { project, pr: pr && repo ? { number: pr, url: pullUrl(repo, pr) } : null, jobs: sorted };
    });
}

const SUMMARY_ORDER: Label[] = ['In progress', 'Queued', 'Blocked'];

/** Issue rows, newest first, each with a summary of its linked jobs among `jobs`. */
export function issueRows(issues: Issue[], jobs: Job[]): IssueRow[] {
  return [...issues].sort(newestFirst).map((issue) => {
    const counts = new Map<Label, number>();
    for (const job of jobs) {
      const label = labelOf(job);
      if (job.issue_id === issue.id && label) counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    const summary = SUMMARY_ORDER.filter((label) => counts.has(label))
      .map((label) => `${counts.get(label)} ${label.toLowerCase()}`)
      .join(', ');
    return { issue, summary };
  });
}

const jobRow = (job: Job): JobRow => {
  const label = stateLabel(job);
  return { job, label, reason: label === 'Blocked' ? job.detail.split('\n')[0] : null };
};

/** Job rows sorted by label in `order`, newest first within a label; jobs whose label is not in `order` are left out. */
export function jobRows(jobs: Job[], order: StateLabel[][]): JobRow[] {
  const rank = (row: JobRow) => order.findIndex((labels) => labels.includes(row.label));
  return jobs
    .map(jobRow)
    .filter((row) => rank(row) >= 0)
    .sort((a, b) => rank(a) - rank(b) || newestFirst(a.job, b.job));
}

/** Blocked, In progress, then Queued. */
export const ACTIVE_ORDER: StateLabel[][] = [['Blocked'], ['In progress'], ['Queued']];

/** The three columns from the jobs (any states), the open issues and the projects. */
export function buildColumns(jobs: Job[], issues: Issue[], projects: Project[]): Columns {
  return { releases: releaseRows(jobs, projects), issues: issueRows(issues, jobs), active: jobRows(jobs, ACTIVE_ORDER) };
}

/** The numbers of the first screen's summary tiles. */
export interface Totals {
  /** Open release pull requests. */
  readyToMerge: number;
  blocked: number;
  inProgress: number;
  queued: number;
}

export function totals({ releases, active }: Columns): Totals {
  const count = (label: Label) => active.filter((row) => row.label === label).length;
  return {
    readyToMerge: releases.filter((row) => row.pr !== null).length,
    blocked: count('Blocked'),
    inProgress: count('In progress'),
    queued: count('Queued'),
  };
}

export type Mark = 'done' | 'in progress' | 'failed' | 'not started';

export interface Step {
  name: string;
  mark: Mark;
}

const STEPS: [Stage, string][] = [
  ['implement', 'Implement'],
  ['ci', 'CI'],
  ['qa', 'QA'],
  ['merge', 'Staged'],
  ['release', 'Released'],
];

/** A job's steps and how far it got; without the QA step when its project has no QA check. */
export function pipeline(job: Job, qa: boolean): Step[] {
  const at = job.stage === 'done' ? STEPS.length : STEPS.findIndex(([stage]) => stage === job.stage);
  const atMark: Mark =
    job.state === 'failed' || (job.state === 'checking' && job.detail.startsWith(NEEDS_PERSON))
      ? 'failed'
      : job.state === 'cancelled'
        ? 'not started'
        : 'in progress';
  return STEPS.flatMap(([stage, name], i) =>
    qa || stage !== 'qa'
      ? [{ name, mark: job.state === 'queued' || i > at ? 'not started' : i < at ? 'done' : atMark }]
      : [],
  );
}

/** The steps as text, e.g. "Implement done, CI in progress, Staged not started, Released not started". */
export const pipelineText = (steps: Step[]) => steps.map(({ name, mark }) => `${name} ${mark}`).join(', ');

/** An issue's linked jobs: In progress, Queued and Blocked, then Staged, then Released and Cancelled. */
export const issueJobRows = (jobs: Job[]) =>
  jobRows(jobs, [['In progress', 'Queued', 'Blocked'], ['Staged'], ['Released', 'Cancelled']]);

/** Child issues, open first, newest first within each. */
export const childIssues = (issues: Issue[]) =>
  [...issues].sort((a, b) => Number(a.state === 'closed') - Number(b.state === 'closed') || newestFirst(a, b));

/** The newest `count` released or cancelled jobs. */
export const latestFinished = (jobs: Job[], count: number) =>
  jobRows(jobs, [['Released', 'Cancelled']]).slice(0, count);

export interface Run {
  id: number;
  kind: string;
  started_at: string;
  pr: number | null;
  session_url: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  cache_write_tokens: number | null;
  cache_read_tokens: number | null;
  cost_usd: number | null;
}

export interface JobEvent {
  id: number;
  type: string;
  detail: string;
  actor: string | null;
  at: string;
}

/** GET /jobs/{id}. */
export interface JobDetail extends Job {
  request: string;
  criteria: string[];
  depends: number[];
  revises: number | null;
  revised_by: number[];
  created_at: string;
  runs: Run[];
  events: JobEvent[];
}

/** GET /issues/{id}. */
export interface IssueDetail extends Issue {
  body: string;
  close_reason: 'done' | 'dropped' | null;
  closed_at: string | null;
  created_at: string;
}

/** The pull request of the job's latest implement run, if it has one. */
export const workPr = (job: JobDetail) => job.runs.findLast((run) => run.kind === 'implement')?.pr ?? null;

/** All tokens a run used, or null before they are known. */
export function runTokens(run: Run): number | null {
  const counts = [run.input_tokens, run.output_tokens, run.cache_write_tokens, run.cache_read_tokens];
  return counts.every((n) => n === null) ? null : counts.reduce<number>((sum, n) => sum + (n ?? 0), 0);
}
