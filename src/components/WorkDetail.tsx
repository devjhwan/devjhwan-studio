/** The job, issue and project details: the content of the detail pages and of the panels. */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ACTIVE_ORDER,
  childIssues,
  eventTone,
  issueEventDetail,
  issueEventText,
  issueJobRows,
  issueRows,
  jobRows,
  latestFinished,
  pipeline,
  progressOf,
  progressText,
  pullUrl,
  releaseRows,
  revisionOf,
  runKind,
  runTokens,
  stateLabel,
  totalCost,
  workPr,
  type EventTone,
  type Job,
  type JobDetail,
  type JobEvent,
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
import { JOBS_CHART } from '../lib/work/stats';
import { ChartCard } from './StatsChart';
import {
  Banner,
  DetailLink,
  Empty,
  hrefOf,
  IssueItem,
  IssueList,
  JobCard,
  JobList,
  nameOf,
  Pill,
  Pipeline,
  ReleaseJobs,
  revisionHref,
  StepTimeline,
  Tile,
  Time,
  TONES,
  useRefresh,
  useSource,
  type PageTarget,
} from './WorkParts';
import { Button } from './Button';
import { CardFold } from './CardFold';
import { Markdown } from './Markdown';

/** How many events show before "Show all". */
export const EVENT_COUNT = 10;

type DetailData = JobData | IssueData | ProjectData;
export type DetailState = WorkState<Found<DetailData>>;

const LOADERS = { job: jobLoader, issue: issueLoader, project: projectLoader };

/** Loads a job, issue or project now and again while the tab is visible. */
export function useDetail(target: PageTarget): DetailState {
  return useRefresh<Found<DetailData>>(`${target.kind}/${target.id}`, (fetch) => LOADERS[target.kind](fetch, target.id));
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

function PullLink({ repo, number }: { repo: string | undefined; number: number }) {
  return repo ? <a href={pullUrl(repo, number)}>PR #{number}</a> : <>PR #{number}</>;
}

/** Label and value cells in a grid, as many columns as fit. */
function Properties({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="work-props">
      {items.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A section heading with a note on its right, such as a count. */
function SectionHead({ title, note }: { title: string; note: ReactNode }) {
  return (
    <div className="work-section-head">
      <h3>{title}</h3>
      <span className="work-meta">{note}</span>
    </div>
  );
}

const money = (usd: number) => `$${usd.toFixed(2)}`;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const NONE = <span className="work-meta">None</span>;

function Runs({ runs, repo }: { runs: JobDetail['runs']; repo: string | undefined }) {
  const cost = totalCost(runs);
  return (
    <section className="work-section">
      <SectionHead title="Runs" note={`${plural(runs.length, 'run')}${cost === null ? '' : ` · ${money(cost)}`}`} />
      {runs.length === 0 ? (
        <Empty>No runs</Empty>
      ) : (
        <ul className="work-runs">
          {runs.map((run) => {
            const tokens = runTokens(run);
            return (
              <li key={run.id} className="work-run">
                <div className="work-run-main">
                  <span className="work-badge">{runKind(run.kind)}</span> <Time at={run.started_at} />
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
                </div>
                <div className="work-run-cost">
                  {run.cost_usd !== null && <span>{money(run.cost_usd)}</span>}
                  {tokens !== null && <span className="work-meta">{tokens.toLocaleString('en-US')} tokens</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * Events as a timeline, newest first: the latest EVENT_COUNT, then "Show all".
 * Each line has its time, a dot in its tone, its heading and actor, and its detail.
 */
function Activity({ events, tone, head, detail = (event) => event.detail }: {
  events: JobEvent[];
  tone: (event: JobEvent, newest: boolean) => EventTone;
  head: (event: JobEvent) => ReactNode;
  detail?: (event: JobEvent) => string;
}) {
  const [all, setAll] = useState(false);
  const newestFirst = [...events].reverse();
  return (
    <section className="work-section">
      <h3>Activity</h3>
      {newestFirst.length === 0 ? (
        <Empty>No events</Empty>
      ) : (
        <>
          <ol className="work-timeline">
            {(all ? newestFirst : newestFirst.slice(0, EVENT_COUNT)).map((event, i) => (
              <li key={event.id} className={`work-event work-event--${tone(event, i === 0)}`}>
                <span className="work-event-time">
                  <Time at={event.at} />
                </span>
                <span className="work-event-dot" />
                <div>
                  <strong>{head(event)}</strong> <span className="work-event-actor">{event.actor}</span>
                  {detail(event) && <p className="work-text work-meta">{detail(event)}</p>}
                </div>
              </li>
            ))}
          </ol>
          {!all && newestFirst.length > EVENT_COUNT && (
            <Button variant="ghost" className="work-more" onClick={() => setAll(true)}>
              Show all
            </Button>
          )}
        </>
      )}
    </section>
  );
}

/** An issue's event heading: a job's links to the job, an "edited" one to its revision. */
function IssueEventHead({ event, issueId }: { event: JobEvent; issueId: number }) {
  const { base } = useSource();
  const text = issueEventText(event);
  if (event.item_type === 'job') {
    const target = { kind: 'job', id: event.item_id } as const;
    return (
      <>
        <DetailLink target={target} />
        {text.slice(nameOf(target).length)}
      </>
    );
  }
  const revision = revisionOf(event);
  return revision === null ? <>{text}</> : <a href={revisionHref(base, issueId, revision)}>{text}</a>;
}

export function JobView({ data }: { data: JobData }) {
  const { job } = data;
  const project = data.projects.find((p) => p.id === job.project_id);
  const repo = project?.repo;
  const label = stateLabel(job);
  const pr = workPr(job);
  const steps = pipeline(job, project?.qa ?? false);
  return (
    <article className="work-detail">
      <div className="work-row-head">
        <h2>{job.title}</h2>
        <Pill label={label} />
      </div>
      {job.summary && (
        <p className="work-text" lang="ko">
          {job.summary}
        </p>
      )}

      <div className="work-card work-progress">
        <Pipeline steps={steps} large />
        <StepTimeline steps={steps} detail={job.detail} />
        <p className={`work-status work-status--${TONES[label]}`}>
          <strong>{label}</strong>
          {job.detail && <span className="work-text">{job.detail}</span>}
        </p>
      </div>

      <Properties
        items={[
          ['Project', <DetailLink target={{ kind: 'project', id: job.project_id }}>{job.project_id}</DetailLink>],
          ['Issue', job.issue_id === null ? NONE : <DetailLink target={{ kind: 'issue', id: String(job.issue_id) }} />],
          ['Pull request', pr === null ? NONE : <PullLink repo={repo} number={pr} />],
          ['Release PR', job.release_pr === null ? NONE : <PullLink repo={repo} number={job.release_pr} />],
          ['Created', <Time at={job.created_at} />],
          ['Updated', <Time at={job.updated_at} />],
        ]}
      />

      <Section title="Criteria">
        <ol className="work-criteria">
          {job.criteria.map((criterion, i) => (
            <li key={i}>{criterion}</li>
          ))}
        </ol>
      </Section>

      <details className="work-section">
        <summary>Request</summary>
        <div className="work-markdown work-request">
          <Markdown>{job.request}</Markdown>
        </div>
      </details>

      <Runs runs={job.runs} repo={repo} />
      <Activity events={job.events} tone={(event, newest) => eventTone(event, newest, job)} head={(event) => event.action} />
    </article>
  );
}

/** How tall a description shows before "Show more"; the same as --height-fold in global.css. */
export const FOLD_PX = 180;

/** Markdown cut at FOLD_PX with a fade and "Show more" when it is taller. */
function Description({ body }: { body: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => setTall((ref.current?.scrollHeight ?? 0) > FOLD_PX), [body]);
  return (
    <Section title="Description">
      <div className={tall && !open ? 'work-fold is-folded' : 'work-fold'}>
        <div ref={ref} className="work-markdown">
          <Markdown>{body}</Markdown>
        </div>
      </div>
      {tall && (
        <Button variant="ghost" className="work-more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Show less' : 'Show more'}
        </Button>
      )}
    </Section>
  );
}

const SEGMENTS = [
  ['released', 'released'],
  ['staged', 'staged'],
  ['inProgress', 'progress'],
  ['queued', 'queued'],
  ['blocked', 'blocked'],
] as const;

function JobsProgress({ jobs }: { jobs: Job[] }) {
  const progress = progressOf(jobs);
  return (
    <div className="work-card work-progress">
      <SectionHead title="Jobs" note={`${progress.released} of ${progress.total} released`} />
      {jobs.length === 0 ? (
        <Empty>No linked jobs</Empty>
      ) : (
        <>
          <div className="work-bar" role="img" aria-label={progressText(progress)}>
            {SEGMENTS.filter(([key]) => progress[key] > 0).map(([key, tone]) => (
              <span key={key} className={`work-bar-part work-bar-part--${tone}`} style={{ flexGrow: progress[key] }} />
            ))}
          </div>
          <p className="work-meta">{progressText(progress).replaceAll(', ', ' · ')}</p>
        </>
      )}
    </div>
  );
}

export function IssueView({ data }: { data: IssueData }) {
  const { base } = useSource();
  const { issue } = data;
  const withQa = new Set(data.projects.filter((project) => project.qa).map((project) => project.id));
  return (
    <article className="work-detail">
      <div className="work-row-head">
        <h2>{issue.title}</h2>
        <Pill label={issue.state === 'open' ? 'Open' : 'Closed'} />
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

      <JobsProgress jobs={data.jobs} />

      <Properties
        items={[
          [
            'Projects',
            <span className="work-chips">
              {issue.project_ids.map((id) => (
                <a key={id} className="work-chip" href={hrefOf(base, { kind: 'project', id })}>
                  {id}
                </a>
              ))}
            </span>,
          ],
          ['Parent', issue.parent_id === null ? NONE : <DetailLink target={{ kind: 'issue', id: String(issue.parent_id) }} />],
          ['Created', <Time at={issue.created_at} />],
          ['Updated', <Time at={issue.updated_at} />],
        ]}
      />

      {issue.body && <Description body={issue.body} />}

      <section className="work-section">
        <SectionHead title="Child issues" note={data.children.length} />
        {data.children.length === 0 ? (
          <Empty>No child issues</Empty>
        ) : (
          <ul className="work-list work-card">
            {childIssues(data.children).map((child) => (
              <IssueItem key={child.id} issue={child} summary="" showState />
            ))}
          </ul>
        )}
      </section>

      <section className="work-section">
        <SectionHead title="Jobs" note={data.jobs.length} />
        {data.jobs.length === 0 ? (
          <Empty>No linked jobs</Empty>
        ) : (
          <ul className="work-list work-card">
            {issueJobRows(data.jobs).map((row) => (
              <JobCard key={row.job.id} row={row} qa={withQa.has(row.job.project_id)} showIssue={false} />
            ))}
          </ul>
        )}
      </section>

      <Activity
        events={issue.events}
        tone={eventTone}
        head={(event) => <IssueEventHead event={event} issueId={issue.id} />}
        detail={(event) => issueEventDetail(event, data.revisions)}
      />
    </article>
  );
}

/**
 * A project page: its name as the page heading, repository and description,
 * the summary tiles counted for the project, and its sections in cards.
 */
export function ProjectView({ data }: { data: ProjectData }) {
  const { project } = data;
  const release = releaseRows(data.staged, [project])[0];
  const active = jobRows(
    data.active.filter((job) => job.project_id === project.id),
    ACTIVE_ORDER,
  );
  const count = (label: string) => active.filter((row) => row.label === label).length;
  return (
    <article className="work-project-page">
      <h1>{project.name}</h1>
      <p className="work-meta">
        <a href={`https://github.com/${project.repo}`}>{project.repo}</a>
      </p>
      {project.description && <Text>{project.description}</Text>}

      <div className="work-tiles">
        <Tile
          label="Ready to merge"
          value={data.staged.length}
          note={
            release?.pr ? (
              <a href={release.pr.url}>release PR #{release.pr.number}</a>
            ) : release ? (
              'No release PR yet'
            ) : (
              'Nothing to release'
            )
          }
        />
        <Tile href="#project-active" label="Blocked" value={count('Blocked')} note="needs you" warning />
        <Tile href="#project-active" label="In progress" value={count('In progress')} note={`${count('Queued')} queued`} />
      </div>

      <div className="work-project-sections">
        <section className="work-card work-project-release" aria-labelledby="project-release">
          <h2 id="project-release">Release waiting</h2>
          <CardFold>
            {release ? (
              <>
                {release.pr && <a href={release.pr.url}>Release PR #{release.pr.number}</a>}
                <ReleaseJobs row={release} />
              </>
            ) : (
              <Empty>Nothing to release</Empty>
            )}
          </CardFold>
        </section>

        <section className="work-card work-project-active" aria-labelledby="project-active">
          <h2 id="project-active">Active jobs</h2>
          <CardFold>
            {active.length === 0 ? (
              <Empty>No active jobs</Empty>
            ) : (
              <ul className="work-list">
                {active.map((row) => (
                  <JobCard key={row.job.id} row={row} qa={project.qa} />
                ))}
              </ul>
            )}
          </CardFold>
        </section>

        <section className="work-card work-project-issues" aria-labelledby="project-issues">
          <h2 id="project-issues">Open issues</h2>
          <CardFold>
            <IssueList rows={issueRows(data.issues, data.active)} empty="No open issues" />
          </CardFold>
        </section>

        <section className="work-card work-project-finished" aria-labelledby="project-finished">
          <h2 id="project-finished">Recently finished</h2>
          <CardFold>
            <JobList rows={latestFinished(data.finished, FINISHED_COUNT)} empty="No finished jobs" />
          </CardFold>
        </section>
      </div>

      {data.stats ? (
        <ChartCard spec={JOBS_CHART} stats={data.stats} className="work-project-stats" />
      ) : (
        <section className="work-card work-project-stats" aria-labelledby="project-stats">
          <h2 id="project-stats">Jobs</h2>
          <Empty>Couldn't load the stats</Empty>
        </section>
      )}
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
