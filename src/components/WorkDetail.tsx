/** The job, issue and project details: the content of the detail pages and of the panels. */

import { useState, type ReactNode } from 'react';
import {
  ACTIVE_ORDER,
  childIssues,
  issueJobRows,
  issueRows,
  jobRows,
  latestFinished,
  pullUrl,
  releaseRows,
  runTokens,
  stateLabel,
  workPr,
  type JobDetail,
} from '../lib/work/board';
import {
  FINISHED_COUNT,
  issueLoader,
  jobLoader,
  MISSING,
  projectLoader,
  type Found,
  type IssueData,
  type JobData,
  type ProjectData,
} from '../lib/work/load';
import type { WorkState } from '../lib/work/refresh';
import {
  Banner,
  DetailLink,
  Empty,
  IssueList,
  JobList,
  Label,
  nameOf,
  ReleaseJobs,
  RowLink,
  Time,
  useRefresh,
  type PageTarget,
} from './WorkParts';

/** How many events show before "Show all". */
export const EVENT_COUNT = 10;

type DetailData = JobData | IssueData | ProjectData;
export type DetailState = WorkState<Found<DetailData>>;

const LOADERS = { job: jobLoader, issue: issueLoader, project: projectLoader };

/** Loads a job, issue or project now and every minute while the tab is visible. */
export function useDetail(target: PageTarget): DetailState {
  return useRefresh<Found<DetailData>>(`${target.kind}/${target.id}`, () =>
    LOADERS[target.kind](fetch.bind(globalThis), target.id),
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="work-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

/** Plain text with its line breaks; never read as Markdown or HTML. */
function Text({ children }: { children: string }) {
  return <p className="work-text">{children}</p>;
}

/** Links separated by commas. */
function joined(items: ReactNode[]): ReactNode[] {
  return items.flatMap((item, i) => (i === 0 ? [item] : [', ', item]));
}

const jobLinks = (ids: number[]) => joined(ids.map((id) => <DetailLink key={id} target={{ kind: 'job', id: String(id) }} />));

function PullLink({ repo, number }: { repo: string | undefined; number: number }) {
  return repo ? <a href={pullUrl(repo, number)}>PR #{number}</a> : <>PR #{number}</>;
}

function Links({ job, repo }: { job: JobDetail; repo: string | undefined }) {
  const pr = workPr(job);
  const links: [string, ReactNode][] = [];
  if (pr !== null) links.push(['Work PR', <PullLink repo={repo} number={pr} />]);
  if (job.release_pr !== null) links.push(['Release PR', <PullLink repo={repo} number={job.release_pr} />]);
  if (job.depends.length) links.push(['Depends on', jobLinks(job.depends)]);
  if (job.revises !== null) links.push(['Revises', jobLinks([job.revises])]);
  if (job.revised_by.length) links.push(['Revised by', jobLinks(job.revised_by)]);
  if (links.length === 0) return <Empty>No links</Empty>;
  return (
    <dl className="work-fields">
      {links.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const money = (usd: number) => `$${usd.toFixed(2)}`;

export function JobView({ data }: { data: JobData }) {
  const { job } = data;
  const repo = data.projects.find((p) => p.id === job.project_id)?.repo;
  const [allEvents, setAllEvents] = useState(false);
  const events = [...job.events].reverse();
  return (
    <article className="work-detail">
      <div className="work-row-head">
        <h2>{job.title}</h2>
        <Label label={stateLabel(job)} />
      </div>
      <p className="work-meta">
        <DetailLink target={{ kind: 'project', id: job.project_id }}>{job.project_id}</DetailLink>
        {job.issue_id !== null && (
          <>
            {' · '}
            <DetailLink target={{ kind: 'issue', id: String(job.issue_id) }} />
          </>
        )}
      </p>
      <p className="work-meta">
        Created <Time at={job.created_at} /> · Updated <Time at={job.updated_at} />
      </p>
      {job.detail && <Text>{job.detail}</Text>}

      <Section title="Links">
        <Links job={job} repo={repo} />
      </Section>

      <details className="work-section">
        <summary>Request</summary>
        <Text>{job.request}</Text>
      </details>

      <Section title="Criteria">
        <ul>
          {job.criteria.map((criterion, i) => (
            <li key={i}>{criterion}</li>
          ))}
        </ul>
      </Section>

      <Section title="Runs">
        {job.runs.length === 0 ? (
          <Empty>No runs</Empty>
        ) : (
          <ul className="work-list">
            {job.runs.map((run) => {
              const tokens = runTokens(run);
              return (
                <li key={run.id}>
                  {run.kind} · <Time at={run.started_at} />
                  {run.pr !== null && (
                    <>
                      {' · '}
                      <PullLink repo={repo} number={run.pr} />
                    </>
                  )}
                  {run.session_url && (
                    <>
                      {' · '}
                      <a href={run.session_url}>Session</a>
                    </>
                  )}
                  {tokens !== null && ` · ${tokens.toLocaleString('en-US')} tokens`}
                  {run.cost_usd !== null && ` · ${money(run.cost_usd)}`}
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section title="Events">
        {events.length === 0 ? (
          <Empty>No events</Empty>
        ) : (
          <>
            <ul className="work-list">
              {(allEvents ? events : events.slice(0, EVENT_COUNT)).map((event) => (
                <li key={event.id}>
                  <Time at={event.at} /> · {event.type}
                  {event.actor && ` · ${event.actor}`}
                  {event.detail && <Text>{event.detail}</Text>}
                </li>
              ))}
            </ul>
            {!allEvents && events.length > EVENT_COUNT && (
              <button type="button" className="work-button" onClick={() => setAllEvents(true)}>
                Show all
              </button>
            )}
          </>
        )}
      </Section>
    </article>
  );
}

export function IssueView({ data }: { data: IssueData }) {
  const { issue } = data;
  return (
    <article className="work-detail">
      <div className="work-row-head">
        <h2>{issue.title}</h2>
        <Label label={issue.state === 'open' ? 'Open' : 'Closed'} />
      </div>
      {issue.state === 'closed' && (
        <p className="work-meta">
          Closed{issue.close_reason && ` (${issue.close_reason})`}
          {issue.closed_at && (
            <>
              {' · '}
              <Time at={issue.closed_at} />
            </>
          )}
        </p>
      )}
      <p className="work-meta">
        {joined(issue.project_ids.map((id) => <DetailLink key={id} target={{ kind: 'project', id }}>{id}</DetailLink>))}
        {issue.parent_id !== null && (
          <>
            {' · ↳ '}
            <DetailLink target={{ kind: 'issue', id: String(issue.parent_id) }} />
          </>
        )}
      </p>
      <p className="work-meta">
        Created <Time at={issue.created_at} /> · Updated <Time at={issue.updated_at} />
      </p>
      {issue.body && <Text>{issue.body}</Text>}

      <Section title="Child issues">
        {data.children.length === 0 ? (
          <Empty>No child issues</Empty>
        ) : (
          <ul className="work-list">
            {childIssues(data.children).map((child) => (
              <li key={child.id} className="work-row">
                <div className="work-row-head">
                  <RowLink target={{ kind: 'issue', id: String(child.id) }}>
                    issue #{child.id} {child.title}
                  </RowLink>
                  <Label label={child.state === 'open' ? 'Open' : 'Closed'} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Jobs">
        <JobList rows={issueJobRows(data.jobs)} empty="No linked jobs" showIssue={false} />
      </Section>
    </article>
  );
}

export function ProjectView({ data }: { data: ProjectData }) {
  const { project } = data;
  const release = releaseRows(data.staged, [project])[0];
  const active = jobRows(
    data.active.filter((job) => job.project_id === project.id),
    ACTIVE_ORDER,
  );
  return (
    <article className="work-detail">
      <h2>{project.name}</h2>
      <p className="work-meta">
        <a href={`https://github.com/${project.repo}`}>{project.repo}</a>
      </p>
      {project.description && <Text>{project.description}</Text>}

      <Section title="Release waiting">
        {release ? (
          <>
            {release.pr && <a href={release.pr.url}>Release PR #{release.pr.number}</a>}
            <ReleaseJobs row={release} />
          </>
        ) : (
          <Empty>Nothing to release</Empty>
        )}
      </Section>

      <Section title="Active jobs">
        <JobList rows={active} empty="No active jobs" />
      </Section>

      <Section title="Open issues">
        <IssueList rows={issueRows(data.issues, data.active)} empty="No open issues" />
      </Section>

      <Section title="Released or cancelled">
        <JobList rows={latestFinished(data.finished, FINISHED_COUNT)} empty="No released or cancelled jobs" />
      </Section>
    </article>
  );
}

/** The detail of a job, issue or project for one state of its data, with the refresh banner. */
export function DetailView({ target, state }: { target: PageTarget; state: DetailState }) {
  const banner = state.failed && <Banner lastSuccess={state.lastSuccess} />;
  const { data } = state;
  if (!data) return banner || <Empty>Loading…</Empty>;
  return (
    <>
      {banner}
      {data === MISSING ? (
        <Empty>{nameOf(target)} not found</Empty>
      ) : target.kind === 'job' ? (
        <JobView data={data as JobData} />
      ) : target.kind === 'issue' ? (
        <IssueView data={data as IssueData} />
      ) : (
        <ProjectView data={data as ProjectData} />
      )}
    </>
  );
}
