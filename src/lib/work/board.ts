/** MAO records as /work reads them, and the lists built from them. */

import { positionOf } from './diff';

export interface Job {
  id: number;
  project_id: string;
  title: string;
  /** A short plain-text summary in Korean for people; "" or missing when there is none. */
  summary?: string;
  state: 'queued' | 'running' | 'checking' | 'staged' | 'released' | 'failed' | 'cancelled';
  detail: string;
  release_pr: number | null;
  issue_id: number | null;
  /** The step the job is at, or where it stopped if failed or cancelled. */
  stage: Stage;
  updated_at: string;
  /** Jobs that must be staged or released before this one starts; missing counts as none. */
  depends?: number[];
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

const ACTIVE_RANK: Partial<Record<StateLabel, number>> = { Blocked: 0, 'In progress': 1, Queued: 2 };

/**
 * Active job rows: Blocked, then In progress, then Queued, by id within each,
 * so a refresh does not reorder them. Queued jobs come in the order MAO starts
 * them: first those whose `depends` are all staged or released among `known`,
 * then those still waiting for one; a dependency not in `known` is not met.
 */
export function activeRows(jobs: Job[], known: Job[] = jobs): JobRow[] {
  const met = new Set(known.filter((job) => job.state === 'staged' || job.state === 'released').map((job) => job.id));
  const waiting = ({ job, label }: JobRow) => label === 'Queued' && !(job.depends ?? []).every((id) => met.has(id));
  const rank = (row: JobRow) => ACTIVE_RANK[row.label]! + (waiting(row) ? 1 : 0);
  return jobs
    .map(jobRow)
    .filter((row) => row.label in ACTIVE_RANK)
    .sort((a, b) => rank(a) - rank(b) || a.job.id - b.job.id);
}

/** The three columns from the jobs (any states), the open issues and the projects. */
export function buildColumns(jobs: Job[], issues: Issue[], projects: Project[]): Columns {
  return { releases: releaseRows(jobs, projects), issues: issueRows(issues, jobs), active: activeRows(jobs) };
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

export type Mark = 'done' | 'in progress' | 'waiting' | 'needs you' | 'failed' | 'not started';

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

/**
 * The mark of a job's current step: waiting where it only waits (a queued
 * job's start, a staged job's release), needs you where a person has to
 * merge, failed where it failed or needs a person otherwise.
 */
function currentMark(job: Job): Mark {
  switch (job.state) {
    case 'failed':
      return 'failed';
    case 'cancelled':
      return 'not started';
    case 'queued':
    case 'staged':
      return 'waiting';
    case 'checking':
      if (job.detail.startsWith(`${NEEDS_PERSON} to merge`)) return 'needs you';
      if (job.detail.startsWith(NEEDS_PERSON)) return 'failed';
      return 'in progress';
    default:
      return 'in progress';
  }
}

/** A job's steps and how far it got; without the QA step when its project has no QA check. A queued job waits at Implement. */
export function pipeline(job: Job, qa: boolean): Step[] {
  const at =
    job.state === 'queued' ? 0 : job.stage === 'done' ? STEPS.length : STEPS.findIndex(([stage]) => stage === job.stage);
  const atMark = currentMark(job);
  return STEPS.flatMap(([stage, name], i) =>
    qa || stage !== 'qa' ? [{ name, mark: i > at ? 'not started' : i < at ? 'done' : atMark }] : [],
  );
}

/** The steps as text, e.g. "Implement done, CI in progress, Staged not started, Released not started" or "... Released waiting". */
export const pipelineText = (steps: Step[]) => steps.map(({ name, mark }) => `${name} ${mark}`).join(', ');

/** The short text at the end of a list row's pipeline; `warning` for failures and jobs that need a person. */
export interface StepStatus {
  text: string;
  warning: boolean;
}

/** A job's current step as a list row writes it, e.g. "CI", "QA failed", "Waiting for release". */
export function stepStatus(job: Job): StepStatus {
  const step = STEPS.find(([stage]) => stage === job.stage)?.[1] ?? 'Released';
  switch (job.state) {
    case 'queued':
      return { text: 'Not started', warning: false };
    case 'failed':
      return { text: `${step} failed`, warning: true };
    case 'staged':
      return { text: 'Waiting for release', warning: false };
    case 'released':
      return { text: 'Released', warning: false };
    case 'cancelled':
      return { text: `Stopped at ${step}`, warning: false };
    default:
      return job.detail.startsWith(`${NEEDS_PERSON} to merge`)
        ? { text: 'Needs you to merge', warning: true }
        : { text: step, warning: job.state === 'checking' && job.detail.startsWith(NEEDS_PERSON) };
  }
}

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

/** One line of a job's or issue's history. */
export interface JobEvent {
  id: number;
  item_type: 'project' | 'job' | 'issue';
  /** The job, issue or project id as text. */
  item_id: string;
  action: string;
  detail: string;
  /** The token that made the change; "system" for the server's own changes. */
  actor: string;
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
  /** The issue's own events and its jobs' milestones, oldest first. */
  events: JobEvent[];
}

/** GET /issues/{id}/revisions: one version of an issue's title and body, without the body. */
export interface RevisionSummary {
  id: number;
  title: string;
  actor: string;
  at: string;
}

/** GET /issues/{id}/revisions/{rev}. */
export interface Revision extends RevisionSummary {
  body: string;
}

/** The pull request of the job's latest implement run, if it has one. */
export const workPr = (job: JobDetail) => job.runs.findLast((run) => run.kind === 'implement')?.pr ?? null;

/** All tokens a run used, or null before they are known. */
export function runTokens(run: Run): number | null {
  const counts = [run.input_tokens, run.output_tokens, run.cache_write_tokens, run.cache_read_tokens];
  return counts.every((n) => n === null) ? null : counts.reduce<number>((sum, n) => sum + (n ?? 0), 0);
}

/** How a run's kind is written: Implement, QA, or the kind as MAO gives it. */
export const runKind = (kind: string) => ({ implement: 'Implement', qa: 'QA' })[kind] ?? kind;

/** The cost of all runs whose cost is known, or null when none is. */
export function totalCost(runs: Run[]): number | null {
  const costs = runs.flatMap((run) => (run.cost_usd === null ? [] : [run.cost_usd]));
  return costs.length ? costs.reduce((sum, cost) => sum + cost, 0) : null;
}

export type EventTone = 'failed' | 'ok' | 'progress' | 'neutral';

/**
 * The colour of an event's dot: failures and errors red, staged and released
 * green, the newest event of a running or checking job yellow, others grey.
 * Without `job` (an issue's events) none is yellow.
 */
export function eventTone(event: JobEvent, newest: boolean, job?: Job): EventTone {
  const action = event.action.toLowerCase();
  if (action.includes('fail') || action.includes('error')) return 'failed';
  if (action.includes('staged') || action.includes('released')) return 'ok';
  if (newest && (job?.state === 'running' || job?.state === 'checking')) return 'progress';
  return 'neutral';
}

/** An action in words: "parent_changed" is "parent changed". */
export const actionText = (action: string) => action.replaceAll('_', ' ');

/** How an issue's Activity writes an event: "edited" for its own, "job #57 staged" for a job's. */
export const issueEventText = (event: JobEvent) =>
  event.item_type === 'job' ? `job #${event.item_id} ${actionText(event.action)}` : actionText(event.action);

/** The revision an issue's "edited" event points to ("revision 12"), or null for any other event. */
export function revisionOf(event: JobEvent): number | null {
  const match = event.item_type === 'issue' && event.action === 'edited' ? /^revision (\d+)$/.exec(event.detail) : null;
  return match ? Number(match[1]) : null;
}

/**
 * The detail an issue's Activity shows: "버전 k" for an "edited" event whose
 * revision is k-th in `revisions` (oldest first), as on its revision page;
 * otherwise, or without `revisions`, the detail as MAO sends it.
 */
export function issueEventDetail(event: JobEvent, revisions: { id: number }[] | null): string {
  const revision = revisionOf(event);
  const position = revision === null || !revisions ? null : positionOf(revisions, revision);
  return position ? `버전 ${position.k}` : event.detail;
}

/** An issue's linked jobs counted for its progress bar; `total` leaves out cancelled jobs. */
export interface Progress {
  released: number;
  staged: number;
  inProgress: number;
  queued: number;
  blocked: number;
  total: number;
}

export function progressOf(jobs: Job[]): Progress {
  const count = (label: StateLabel) => jobs.filter((job) => stateLabel(job) === label).length;
  return {
    released: count('Released'),
    staged: count('Staged'),
    inProgress: count('In progress'),
    queued: count('Queued'),
    blocked: count('Blocked'),
    total: jobs.filter((job) => job.state !== 'cancelled').length,
  };
}

/** The counts as text, e.g. "2 released, 1 staged, 1 in progress, 0 queued, 0 blocked". */
export const progressText = (p: Progress) =>
  `${p.released} released, ${p.staged} staged, ${p.inProgress} in progress, ${p.queued} queued, ${p.blocked} blocked`;

/** A project on /work/projects with its jobs and open issues counted. */
export interface ProjectCard {
  project: Project;
  staged: number;
  blocked: number;
  inProgress: number;
  openIssues: number;
}

/**
 * One card per project, counted from `jobs` (any states) and the open
 * `issues`: more blocked first, then more staged, then more in progress, then
 * by name.
 */
export function projectCards(projects: Project[], jobs: Job[], issues: Issue[]): ProjectCard[] {
  return projects
    .map((project) => {
      const mine = jobs.filter((job) => job.project_id === project.id);
      const count = (label: StateLabel) => mine.filter((job) => stateLabel(job) === label).length;
      return {
        project,
        staged: count('Staged'),
        blocked: count('Blocked'),
        inProgress: count('In progress'),
        openIssues: issues.filter((issue) => issue.state === 'open' && issue.project_ids.includes(project.id)).length,
      };
    })
    .sort(
      (a, b) =>
        b.blocked - a.blocked ||
        b.staged - a.staged ||
        b.inProgress - a.inProgress ||
        a.project.name.localeCompare(b.project.name),
    );
}
