/** MAO lists as /work reads them, and the three columns built from them. */

export interface Job {
  id: number;
  project_id: string;
  title: string;
  state: 'queued' | 'running' | 'checking' | 'staged' | 'released' | 'failed' | 'cancelled';
  detail: string;
  release_pr: number | null;
  issue_id: number | null;
  updated_at: string;
}

export interface Issue {
  id: number;
  title: string;
  project_ids: string[];
  parent_id: number | null;
  updated_at: string;
}

export interface Project {
  id: string;
  repo: string;
}

export type Label = 'In progress' | 'Queued' | 'Blocked';

const NEEDS_PERSON = 'needs a person';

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

export interface UnlinkedRow {
  job: Job;
  label: Label;
  /** First line of a Blocked job's detail; null otherwise. */
  reason: string | null;
}

export interface Columns {
  releases: ReleaseRow[];
  issues: IssueRow[];
  unlinked: UnlinkedRow[];
}

const newestFirst = (a: { updated_at: string }, b: { updated_at: string }) =>
  Date.parse(b.updated_at) - Date.parse(a.updated_at);

function releaseRows(jobs: Job[], projects: Project[]): ReleaseRow[] {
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
      return { project, pr: pr && repo ? { number: pr, url: `https://github.com/${repo}/pull/${pr}` } : null, jobs: sorted };
    });
}

const SUMMARY_ORDER: Label[] = ['In progress', 'Queued', 'Blocked'];

function issueRows(issues: Issue[], jobs: Job[]): IssueRow[] {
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

const UNLINKED_ORDER: Label[] = ['Blocked', 'In progress', 'Queued'];

function unlinkedRows(jobs: Job[]): UnlinkedRow[] {
  return jobs
    .flatMap((job) => {
      const label = labelOf(job);
      if (job.issue_id !== null || !label) return [];
      return [{ job, label, reason: label === 'Blocked' ? job.detail.split('\n')[0] : null }];
    })
    .sort((a, b) => UNLINKED_ORDER.indexOf(a.label) - UNLINKED_ORDER.indexOf(b.label) || newestFirst(a.job, b.job));
}

/** The three columns from the jobs (any states), the open issues and the projects. */
export function buildColumns(jobs: Job[], issues: Issue[], projects: Project[]): Columns {
  return { releases: releaseRows(jobs, projects), issues: issueRows(issues, jobs), unlinked: unlinkedRows(jobs) };
}
