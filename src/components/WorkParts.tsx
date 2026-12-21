/** Pieces every /work and /demo view shares: the data source, times, the refresh banner, rows and the links that open panels. */

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { pipeline, pipelineText, stepStatus, type IssueRow, type Job, type JobRow, type Mark, type ReleaseRow, type StateLabel, type Step } from '../lib/work/board';
import { REFRESH_MS, startRefresh, type WorkState } from '../lib/work/refresh';
import { Icon } from './Icon';

/** Where the views load their data and where their links go. */
export interface WorkSource {
  /** Answers the /api/work requests of the loaders. */
  fetch: typeof globalThis.fetch;
  /** The path every link starts with: /work, or /demo. */
  base: string;
  /** How often a view loads again while the tab is visible, in ms. */
  refreshMs: number;
}

/** /work: the real /api/work, its links and the minute refresh. */
export const WORK_SOURCE: WorkSource = {
  fetch: (input, init) => globalThis.fetch(input, init),
  base: '/work',
  refreshMs: REFRESH_MS,
};

export const SourceContext = createContext<WorkSource>(WORK_SOURCE);

export const useSource = () => useContext(SourceContext);

const WIDE = '(min-width: 768px)';

/** Whether the window is at least 768px wide, the site's one breakpoint; true when rendered on the server. */
export function useWide(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Local time as HH:MM. */
export function formatTime(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Local date and time as YYYY-MM-DD HH:MM. */
export function formatDateTime(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${formatTime(date)}`;
}

export function Time({ at }: { at: string }) {
  return <time dateTime={at}>{formatDateTime(new Date(at))}</time>;
}

export function Banner({ lastSuccess }: { lastSuccess: Date | null }) {
  return (
    <p className="work-banner" role="alert">
      Couldn't refresh
      {lastSuccess && (
        <>
          {' · '}
          <time dateTime={lastSuccess.toISOString()}>{formatTime(lastSuccess)}</time>
        </>
      )}
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="work-empty">{children}</p>;
}

export type Tone = 'blocked' | 'progress' | 'ok' | 'open' | 'neutral';

/** The colour of each label's pill: Blocked red, In progress yellow, Staged and Released green, Open blue, others grey. */
export const TONES: Record<StateLabel | 'Open' | 'Closed', Tone> = {
  Blocked: 'blocked',
  'In progress': 'progress',
  Queued: 'neutral',
  Staged: 'ok',
  Released: 'ok',
  Cancelled: 'neutral',
  Open: 'open',
  Closed: 'neutral',
};

/** A ring with a gap that turns, standing for work in progress; still under a reduced-motion preference. */
const Spinner = ({ className }: { className: string }) => <span className={`work-spinner ${className}`} aria-hidden="true" />;

/** A state label in its tone; In progress starts with a small spinner. */
export function Pill({ label }: { label: StateLabel | 'Open' | 'Closed' }) {
  return (
    <span className={`work-pill work-pill--${TONES[label]}`}>
      {label === 'In progress' && <Spinner className="work-pill-spinner" />}
      {label}
    </span>
  );
}

/** The class that colours a step's dot and mark text, e.g. work-step--in-progress. */
const markClass = (mark: Mark) => `work-step--${mark.replace(' ', '-')}`;

/**
 * A step's dot: a muted ring, a turning ring in progress, a dashed ring while
 * waiting, a check when done, an X when failed and a ! when it needs you.
 */
function Dot({ mark }: { mark: Mark }) {
  if (mark === 'in progress') return <Spinner className="work-dot" />;
  return (
    <span className="work-dot" aria-hidden="true">
      {mark === 'done' && <Icon name="check" className="work-dot-icon" />}
      {mark === 'failed' && <Icon name="close" className="work-dot-icon" />}
      {mark === 'needs you' && <Icon name="exclamation" className="work-dot-icon" />}
    </span>
  );
}

/** Where the long step names may break, with a hyphen, in the narrow columns of a phone card. */
const CARD_NAMES: Record<string, string> = { Implement: 'Imple\u00adment', Released: 'Re\u00adleased' };

/**
 * A job's steps as dots; its accessible text names each step's mark. Without
 * a variant the dots sit on one line without names. `large` (job details) and
 * `card` (a phone's Active jobs card) put each name under its dot in equal
 * columns; in a card a long name may break with a hyphen.
 */
export function Pipeline({ steps, variant }: { steps: Step[]; variant?: 'large' | 'card' }) {
  return (
    <div className={variant ? `work-pipeline work-pipeline--${variant}` : 'work-pipeline'} role="img" aria-label={pipelineText(steps)}>
      {steps.map(({ name, mark }) => (
        <span key={name} className={`work-step ${markClass(mark)}`}>
          <Dot mark={mark} />
          {variant === 'card' ? (CARD_NAMES[name] ?? name) : variant && name}
        </span>
      ))}
    </div>
  );
}

/** The marks of the step a job is at. */
const CURRENT_MARKS: Mark[] = ['in progress', 'waiting', 'needs you', 'failed'];

/**
 * The large pipeline as a vertical timeline, shown below 768px instead of the
 * large pipeline and the status box: one row per step with its dot, name and
 * mark. The current step (in progress, waiting, needs you or failed) is highlighted and holds the
 * job's detail; without a current step the detail goes under the timeline.
 */
export function StepTimeline({ steps, detail }: { steps: Step[]; detail: string }) {
  const current = steps.find(({ mark }) => CURRENT_MARKS.includes(mark));
  const detailText = detail && <p className="work-text work-meta">{detail}</p>;
  return (
    <div className="work-steps">
      <ol>
        {steps.map((step) => (
          <li key={step.name} className={step === current ? `${markClass(step.mark)} is-current` : markClass(step.mark)}>
            <Dot mark={step.mark} />
            <span className="work-steps-name">{step.name}</span>
            <span className="work-steps-mark">{step.mark[0].toUpperCase() + step.mark.slice(1)}</span>
            {step === current && detailText}
          </li>
        ))}
      </ol>
      {!current && detailText}
    </div>
  );
}

/** A list row's pipeline: the dots on one line and, at its end, the current step as text. */
function RowPipeline({ job, qa }: { job: Job; qa: boolean }) {
  const { text, warning } = stepStatus(job);
  return (
    <div className="work-row-pipeline">
      <Pipeline steps={pipeline(job, qa)} />
      <span className={warning ? 'work-step-status work-step-status--warning' : 'work-step-status'} aria-hidden="true">
        {text}
      </span>
    </div>
  );
}

/**
 * Line 1 of a job or issue row: the title as the row link, and the state's
 * pill at its right end when the row shows one. The link's accessible name
 * starts with "job #n" or "issue #n".
 */
function RowHead({ target, title, label }: { target: Target; title: string; label?: StateLabel | 'Open' | 'Closed' }) {
  return (
    <div className="work-row-head">
      <RowLink target={target}>
        <span className="visually-hidden">{nameOf(target)} </span>
        {title}
      </RowLink>
      {label && <Pill label={label} />}
    </div>
  );
}

/**
 * Line 2 of a job or issue row, each item apart: the number, each project as
 * a tag, then the linked item, time and summary when given.
 */
function RowMeta({ id, projects, link, at, summary }: { id: number; projects: string[]; link?: string; at?: string; summary?: string }) {
  return (
    <p className="work-row-meta">
      <span className="work-row-number">#{id}</span>
      {projects.map((project) => (
        <span key={project} className="work-tag">
          {project}
        </span>
      ))}
      {link && <span>{link}</span>}
      {at && <Time at={at} />}
      {summary && <span>{summary}</span>}
    </p>
  );
}

/** "Issue #n" for a job linked to an issue, when the row shows it. */
const issueOf = (job: Job, showIssue: boolean) => (showIssue && job.issue_id !== null ? `Issue #${job.issue_id}` : undefined);

/** A job row with its title and pill, its meta line, a Blocked job's reason and its small pipeline. */
export function JobCard({ row, qa, showIssue = true }: { row: JobRow; qa: boolean; showIssue?: boolean }) {
  const { job, label, reason } = row;
  return (
    <li className="work-row">
      <RowHead target={{ kind: 'job', id: String(job.id) }} title={job.title} label={label} />
      <RowMeta id={job.id} projects={[job.project_id]} link={issueOf(job, showIssue)} at={job.updated_at} />
      {reason && <p className="work-meta">{reason}</p>}
      <RowPipeline job={job} qa={qa} />
    </li>
  );
}

/** A job or issue a panel can show; a detail page can also show a project. */
export interface Target {
  kind: 'job' | 'issue';
  id: string;
}

export interface PageTarget {
  kind: Target['kind'] | 'project';
  id: string;
}

/** How /work writes a job, issue or project: "job #35", "issue #12", "project studio". */
export const nameOf = ({ kind, id }: PageTarget) => (kind === 'project' ? `project ${id}` : `${kind} #${id}`);

/** The detail page of a job, issue or project under `base` (/work or /demo). */
export const hrefOf = (base: string, { kind, id }: PageTarget) => `${base}/${kind}s/${encodeURIComponent(id)}`;

/** The address of one revision of an issue's title and body under `base`. */
export const revisionHref = (base: string, issueId: number | string, revision: number) =>
  `${base}/issues/${encodeURIComponent(issueId)}/revisions/${revision}`;

/** Links to a detail page. */
export function DetailLink({ target, children }: { target: PageTarget; children?: ReactNode }) {
  return <a href={hrefOf(useSource().base, target)}>{children ?? nameOf(target)}</a>;
}

/**
 * Opens the panel of a job or issue. Null inside a panel, where rows go to the
 * detail page instead, so panels never stack.
 */
export const PanelContext = createContext<((target: Target) => void) | null>(null);

/**
 * The link of a job or issue row. The whole row is its click area; a plain
 * click opens the panel when there is one, any other click follows the link.
 */
export function RowLink({ target, children }: { target: Target; children: ReactNode }) {
  const open = useContext(PanelContext);
  const { base } = useSource();
  function onClick(event: MouseEvent) {
    if (!open || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    open(target);
  }
  return (
    <a className="work-row-link" href={hrefOf(base, target)} onClick={onClick}>
      {children}
    </a>
  );
}

export function JobItem({ row, showIssue = true }: { row: JobRow; showIssue?: boolean }) {
  const { job, label, reason } = row;
  return (
    <li className="work-row">
      <RowHead target={{ kind: 'job', id: String(job.id) }} title={job.title} label={label} />
      <RowMeta id={job.id} projects={[job.project_id]} link={issueOf(job, showIssue)} at={job.updated_at} />
      {reason && <p className="work-meta">{reason}</p>}
    </li>
  );
}

export function JobList({ rows, empty, showIssue }: { rows: JobRow[]; empty: string; showIssue?: boolean }) {
  if (rows.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul className="work-list">
      {rows.map((row) => (
        <JobItem key={row.job.id} row={row} showIssue={showIssue} />
      ))}
    </ul>
  );
}

/** An issue row: its title (and state pill with `showState`), number, projects, parent and the summary of its jobs. */
export function IssueItem({ issue, summary, showState = false }: IssueRow & { showState?: boolean }) {
  return (
    <li className="work-row">
      <RowHead
        target={{ kind: 'issue', id: String(issue.id) }}
        title={issue.title}
        label={showState ? (issue.state === 'open' ? 'Open' : 'Closed') : undefined}
      />
      <RowMeta
        id={issue.id}
        projects={issue.project_ids}
        link={issue.parent_id === null ? undefined : `Parent #${issue.parent_id}`}
        summary={summary}
      />
    </li>
  );
}

export function IssueList({ rows, empty, showState = false }: { rows: IssueRow[]; empty: string; showState?: boolean }) {
  if (rows.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul className="work-list">
      {rows.map((row) => (
        <IssueItem key={row.issue.id} {...row} showState={showState} />
      ))}
    </ul>
  );
}

/** A release PR link with its staged jobs, each as "#n" and its title. */
export function ReleaseJobs({ row }: { row: ReleaseRow }) {
  return (
    <ul className="work-sublist">
      {row.jobs.map((job) => (
        <li key={job.id} className="work-row">
          <RowLink target={{ kind: 'job', id: String(job.id) }}>
            <span className="visually-hidden">job </span>
            <span className="work-row-number">#{job.id}</span> {job.title}
          </RowLink>
        </li>
      ))}
    </ul>
  );
}

/**
 * A summary tile: label, number and a small note. With `href` the whole tile
 * is a link; without, the note may hold links of its own.
 */
export function Tile({ href, label, value, note, warning = false }: {
  href?: string; label: string; value: number | string; note: ReactNode; warning?: boolean;
}) {
  const content = (
    <>
      <span className="work-tile-label">{label}</span>
      <span className={warning ? 'work-tile-value work-tile-value--warning' : 'work-tile-value'}>{value}</span>
      <span className="work-tile-note">{note}</span>
    </>
  );
  return href ? (
    <a className="work-tile" href={href}>
      {content}
    </a>
  ) : (
    <div className="work-tile">{content}</div>
  );
}

/**
 * Loads with `createLoad`, given the source's fetch, now and again every
 * source.refreshMs while the tab is visible; starts over when `key` changes.
 */
export function useRefresh<T>(key: string, createLoad: (fetch: WorkSource['fetch']) => () => Promise<T | null>): WorkState<T> {
  const source = useSource();
  const [state, setState] = useState<WorkState<T>>({ data: null, lastSuccess: null, failed: false });
  useEffect(() => {
    setState({ data: null, lastSuccess: null, failed: false });
    return startRefresh(createLoad(source.fetch), setState, document, source.refreshMs);
  }, [key, source]);
  return state;
}
