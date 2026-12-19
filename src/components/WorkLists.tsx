/**
 * /work/jobs and /work/issues: every job or issue, a page at a time, with
 * filters and a search. The filters, search and page live only in React state:
 * never in the address or in storage.
 */

import { useRef, useState, type ReactNode } from 'react';
import { stateLabel, type Issue, type Job, type Project } from '../lib/work/board';
import {
  issueListQuery,
  jobListQuery,
  listLoader,
  SEARCH_MAX,
  type IssueFilters,
  type JobFilters,
  type ListData,
} from '../lib/work/load';
import type { WorkState } from '../lib/work/refresh';
import { Button } from './Button';
import { WorkPanelHost } from './WorkPanel';
import { Banner, Empty, IssueList, JobList, useRefresh } from './WorkParts';

/** The MAO job states the state filter offers, in MAO's own words. */
const JOB_STATES = ['queued', 'running', 'checking', 'staged', 'released', 'failed', 'cancelled'];

/** Loads one page with `query` and refreshes it; the project options outlive a reload for new filters. */
function useList<T>(path: 'jobs' | 'issues', query: Record<string, string>) {
  const key = `${path}?${new URLSearchParams(query)}`;
  const state = useRefresh(key, () => listLoader<T>(fetch.bind(globalThis), path, query));
  const projects = useRef<Project[]>([]);
  if (state.data) projects.current = state.data.projects;
  return { state, projects: projects.current };
}

/** The project select of the lists and the Stats screen; `all` names the option for every project. */
export function ProjectFilter({ value, projects, onChange, all = 'All' }: {
  value: string;
  projects: Project[];
  onChange: (id: string) => void;
  all?: string;
}) {
  return (
    <label className="work-filter">
      <span>Project</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{all}</option>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.id}
          </option>
        ))}
      </select>
    </label>
  );
}

/** A search box that applies its text when submitted. */
function Search({ onSearch }: { onSearch: (q: string) => void }) {
  const [text, setText] = useState('');
  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(text);
      }}
    >
      <span className="work-search">
        <svg className="work-search-icon" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="7" cy="7" r="5" />
          <path d="m11 11 3.5 3.5" />
        </svg>
        <input type="search" aria-label="Search" maxLength={SEARCH_MAX} value={text} onChange={(event) => setText(event.target.value)} />
      </span>
      <Button type="submit" variant="primary">
        Search
      </Button>
    </form>
  );
}

function Pager({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (page: number) => void }) {
  return (
    <nav className="work-pager" aria-label="Pages">
      <Button variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </Button>
      <span>
        {page} / {Math.max(totalPages, 1)}
      </span>
      <Button variant="secondary" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
        Next
      </Button>
    </nav>
  );
}

function ListView<T>({ state, page, onPage, children }: {
  state: WorkState<ListData<T>>;
  page: number;
  onPage: (page: number) => void;
  children: (items: T[]) => ReactNode;
}) {
  const banner = state.failed && <Banner lastSuccess={state.lastSuccess} />;
  if (!state.data) return banner || <Empty>Loading…</Empty>;
  return (
    <>
      {banner}
      {children(state.data.items)}
      <Pager page={page} totalPages={state.data.totalPages} onPage={onPage} />
    </>
  );
}

/** Applies a change to the filters; any change but the page itself goes back to page 1. */
function useFilters<F extends { page: number }>(initial: F) {
  const [filters, setFilters] = useState(initial);
  const change = (update: Partial<F>) => setFilters((current) => ({ ...current, page: 1, ...update }));
  return [filters, change] as const;
}

function WorkJobsView() {
  const [filters, change] = useFilters<JobFilters>({ project: '', state: '', q: '', page: 1 });
  const { state, projects } = useList<Job>('jobs', jobListQuery(filters));
  return (
    <>
      <div className="work-filters">
        <ProjectFilter value={filters.project} projects={projects} onChange={(project) => change({ project })} />
        <label className="work-filter">
          <span>State</span>
          <select value={filters.state} onChange={(event) => change({ state: event.target.value })}>
            <option value="">All</option>
            {JOB_STATES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <Search onSearch={(q) => change({ q })} />
      </div>
      <ListView state={state} page={filters.page} onPage={(page) => change({ page })}>
        {(jobs) => (
          <JobList rows={jobs.map((job) => ({ job, label: stateLabel(job), reason: null }))} empty="No jobs" showIssue={false} />
        )}
      </ListView>
    </>
  );
}

function WorkIssuesView() {
  const [filters, change] = useFilters<IssueFilters>({ project: '', state: 'open', topLevel: false, q: '', page: 1 });
  const { state, projects } = useList<Issue>('issues', issueListQuery(filters));
  return (
    <>
      <div className="work-filters">
        <label className="work-filter">
          <span>State</span>
          <select
            value={filters.state}
            onChange={(event) => change({ state: event.target.value as IssueFilters['state'] })}
          >
            <option value="open">Open</option>
            <option value="closed">Closed</option>
            <option value="">All</option>
          </select>
        </label>
        <ProjectFilter value={filters.project} projects={projects} onChange={(project) => change({ project })} />
        <label className="work-filter-check">
          <input type="checkbox" checked={filters.topLevel} onChange={(event) => change({ topLevel: event.target.checked })} />{' '}
          Top-level only
        </label>
        <Search onSearch={(q) => change({ q })} />
      </div>
      <ListView state={state} page={filters.page} onPage={(page) => change({ page })}>
        {(issues) => <IssueList rows={issues.map((issue) => ({ issue, summary: '' }))} empty="No issues" showState />}
      </ListView>
    </>
  );
}

/** /work/jobs. Rows open the job panel; the list keeps its filters and page meanwhile. */
export function WorkJobs() {
  return (
    <WorkPanelHost>
      <WorkJobsView />
    </WorkPanelHost>
  );
}

/** /work/issues. Rows open the issue panel; the list keeps its filters and page meanwhile. */
export function WorkIssues() {
  return (
    <WorkPanelHost>
      <WorkIssuesView />
    </WorkPanelHost>
  );
}
