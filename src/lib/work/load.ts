/** Fetches what each /work view needs from /api/work, with If-None-Match. */

import {
  ACTIVE_STATES,
  type Issue,
  type IssueDetail,
  type Job,
  type JobDetail,
  type Project,
  type Revision,
  type RevisionSummary,
} from './board';
import { positionOf, type Position } from './diff';
import { statsUrl, type Stats, type Unit } from './stats';

export interface WorkData {
  jobs: Job[];
  issues: Issue[];
  projects: Project[];
}

export interface JobData {
  job: JobDetail;
  /** For the repositories of the pull request links. */
  projects: Project[];
}

export interface IssueData {
  issue: IssueDetail;
  children: Issue[];
  jobs: Job[];
  /** For whether each linked job's pipeline has a QA step. */
  projects: Project[];
  /** The issue's revisions, oldest first, for "버전 k" on edited lines; null when they could not be read. */
  revisions: RevisionSummary[] | null;
}

export interface ProjectData {
  project: Project;
  /** The project's staged jobs, for Release waiting. */
  staged: Job[];
  /** Every In progress, Queued or Blocked job of any project, for the issue rows' summaries. */
  active: Job[];
  /** The project's open issues. */
  issues: Issue[];
  /** The project's newest released and cancelled jobs. */
  finished: Job[];
  /** The project's last 12 weeks, for its Jobs chart; null when they could not be read. */
  stats: Stats | null;
}

export interface RevisionData {
  revision: Revision;
  position: Position;
  /** The revision before it, to compare with; null for the first. */
  previous: Revision | null;
}

/** What a detail loader resolves to when MAO has no such job, issue or project. */
export const MISSING = 'missing';
export type Found<T> = T | typeof MISSING;

class NotFound extends Error {}

interface Page<T> {
  contents: T[];
  total_pages: number;
}

interface Api {
  /** One response body; throws NotFound on 404 and an Error on any other failure. */
  get<T>(url: string): Promise<T>;
  /** Every page of a list. */
  all<T>(path: string, query: Record<string, string>): Promise<T[]>;
}

const SIZE = 100;
/** How many released and cancelled jobs a project page shows. */
export const FINISHED_COUNT = 10;

/**
 * Returns a function that runs `build` against /api/work. It resolves to the
 * new data, or to null when every request answered 304 (nothing changed); it
 * rejects if any request fails.
 */
function cachedLoader<T>(fetch: typeof globalThis.fetch, build: (api: Api) => Promise<T>): () => Promise<T | null> {
  let cache = new Map<string, { etag: string; body: unknown }>();

  return async function load() {
    const next = new Map<string, { etag: string; body: unknown }>();
    let changed = false;

    async function get<T>(url: string): Promise<T> {
      const cached = cache.get(url);
      const response = await fetch(url, {
        headers: cached ? { 'if-none-match': cached.etag } : {},
        cache: 'no-store',
      });
      let body: unknown;
      if (response.status === 304 && cached) {
        body = cached.body;
      } else if (response.status === 200) {
        body = await response.json();
        changed = true;
      } else if (response.status === 404) {
        throw new NotFound(url);
      } else {
        throw new Error(`GET ${url} answered ${response.status}`);
      }
      const etag = response.headers.get('etag') ?? cached?.etag;
      if (etag) next.set(url, { etag, body });
      return body as T;
    }

    async function all<T>(path: string, query: Record<string, string>): Promise<T[]> {
      const url = (page: number) =>
        `/api/work/${path}?${new URLSearchParams({ ...query, page: String(page), size: String(SIZE) })}`;
      const first = await get<Page<T>>(url(1));
      const rest = await Promise.all(
        Array.from({ length: Math.max(0, first.total_pages - 1) }, (_, i) => get<Page<T>>(url(i + 2))),
      );
      return [first, ...rest].flatMap((page) => page.contents);
    }

    const data = await build({ get, all });
    const hadData = cache.size > 0;
    cache = next;
    return changed || !hadData ? data : null;
  };
}

/** Like cachedLoader, but a 404 resolves to MISSING. */
function detailLoader<T>(fetch: typeof globalThis.fetch, build: (api: Api) => Promise<T>): () => Promise<Found<T> | null> {
  const load = cachedLoader(fetch, build);
  return async () => {
    try {
      return await load();
    } catch (error) {
      if (error instanceof NotFound) return MISSING;
      throw error;
    }
  };
}

/** The first screen: jobs in the states it shows (staged for Release PRs), the open issues and the projects. */
export function createLoader(fetch: typeof globalThis.fetch): () => Promise<WorkData | null> {
  return cachedLoader(fetch, async ({ get, all }) => {
    const [jobLists, issues, projects] = await Promise.all([
      Promise.all([...ACTIVE_STATES, 'staged'].map((state) => all<Job>('jobs', { state }))),
      all<Issue>('issues', { state: 'open' }),
      get<Project[]>('/api/work/projects'),
    ]);
    return { jobs: jobLists.flat(), issues, projects };
  });
}

export function jobLoader(fetch: typeof globalThis.fetch, id: string): () => Promise<Found<JobData> | null> {
  return detailLoader(fetch, async ({ get }) => {
    const [job, projects] = await Promise.all([
      get<JobDetail>(`/api/work/jobs/${encodeURIComponent(id)}`),
      get<Project[]>('/api/work/projects'),
    ]);
    return { job, projects };
  });
}

export function issueLoader(fetch: typeof globalThis.fetch, id: string): () => Promise<Found<IssueData> | null> {
  return detailLoader(fetch, async ({ get, all }) => {
    const [issue, children, jobs, projects, revisions] = await Promise.all([
      get<IssueDetail>(`/api/work/issues/${encodeURIComponent(id)}`),
      all<Issue>('issues', { parent_id: id }),
      all<Job>('jobs', { issue_id: id }),
      get<Project[]>('/api/work/projects'),
      get<RevisionSummary[]>(`/api/work/issues/${encodeURIComponent(id)}/revisions`).catch(() => null),
    ]);
    return { issue, children, jobs, projects, revisions };
  });
}

/** One revision of an issue's title and body, with the one before it; MISSING when the issue or the revision is not found. */
export function revisionLoader(fetch: typeof globalThis.fetch, id: string, rev: string): () => Promise<Found<RevisionData> | null> {
  return detailLoader(fetch, async ({ get }) => {
    const base = `/api/work/issues/${encodeURIComponent(id)}/revisions`;
    const list = await get<RevisionSummary[]>(base);
    const position = positionOf(list, Number(rev));
    if (!position) throw new NotFound(rev);
    const [revision, previous] = await Promise.all([
      get<Revision>(`${base}/${rev}`),
      position.previous === null ? null : get<Revision>(`${base}/${position.previous}`),
    ]);
    return { revision, position, previous };
  });
}

export function projectLoader(fetch: typeof globalThis.fetch, id: string): () => Promise<Found<ProjectData> | null> {
  return detailLoader(fetch, async ({ get, all }) => {
    const latest = (state: string) =>
      get<Page<Job>>(
        `/api/work/jobs?${new URLSearchParams({ state, project_id: id, page: '1', size: String(FINISHED_COUNT) })}`,
      );
    const [projects, activeLists, staged, issues, released, cancelled, stats] = await Promise.all([
      get<Project[]>('/api/work/projects'),
      Promise.all(ACTIVE_STATES.map((state) => all<Job>('jobs', { state }))),
      all<Job>('jobs', { state: 'staged', project_id: id }),
      all<Issue>('issues', { state: 'open', project_id: id }),
      latest('released'),
      latest('cancelled'),
      get<Stats>(statsUrl('week', id)).catch(() => null),
    ]);
    const project = projects.find((p) => p.id === id);
    if (!project) throw new NotFound(id);
    return {
      project, staged, active: activeLists.flat(), issues, finished: [...released.contents, ...cancelled.contents], stats,
    };
  });
}

/** How many rows a /work/jobs or /work/issues page shows. */
export const PAGE_SIZE = 20;
/** The longest search MAO is sent. */
export const SEARCH_MAX = 200;

/** The filters, search and page of /work/jobs. An empty string means all. */
export interface JobFilters {
  project: string;
  state: string;
  q: string;
  page: number;
}

/** The filters, search and page of /work/issues. An empty state means all. */
export interface IssueFilters {
  project: string;
  state: '' | 'open' | 'closed';
  topLevel: boolean;
  q: string;
  page: number;
}

/** One page of a list, with the projects for the project filter. */
export interface ListData<T> {
  items: T[];
  totalPages: number;
  projects: Project[];
}

function listQuery(project: string, q: string, page: number, extra: Record<string, string>): Record<string, string> {
  const query: Record<string, string> = { ...extra };
  if (project) query.project_id = project;
  const search = q.trim().slice(0, SEARCH_MAX);
  if (search) query.q = search;
  return { ...query, page: String(page), size: String(PAGE_SIZE) };
}

/** The /api/work/jobs query of /work/jobs. */
export const jobListQuery = (f: JobFilters) => listQuery(f.project, f.q, f.page, f.state ? { state: f.state } : {});

/** The /api/work/issues query of /work/issues. */
export const issueListQuery = (f: IssueFilters) =>
  listQuery(f.project, f.q, f.page, { ...(f.state && { state: f.state }), ...(f.topLevel && { top_level: 'true' }) });

/** One page of jobs or issues as MAO orders it, and the projects. */
export function listLoader<T>(
  fetch: typeof globalThis.fetch,
  path: 'jobs' | 'issues',
  query: Record<string, string>,
): () => Promise<ListData<T> | null> {
  return cachedLoader(fetch, async ({ get }) => {
    const [list, projects] = await Promise.all([
      get<Page<T>>(`/api/work/${path}?${new URLSearchParams(query)}`),
      get<Project[]>('/api/work/projects'),
    ]);
    return { items: list.contents, totalPages: list.total_pages, projects };
  });
}

/** The Stats screen: the stats of a unit and a project ('' for all), today's for the cost tile, and the projects. */
export interface StatsData {
  stats: Stats;
  today: Stats;
  projects: Project[];
}

export function statsLoader(fetch: typeof globalThis.fetch, unit: Unit, project: string): () => Promise<StatsData | null> {
  return cachedLoader(fetch, async ({ get }) => {
    const [stats, today, projects] = await Promise.all([
      get<Stats>(statsUrl(unit, project)),
      unit === 'day' ? null : get<Stats>(statsUrl('day', project)),
      get<Project[]>('/api/work/projects'),
    ]);
    return { stats, today: today ?? stats, projects };
  });
}
