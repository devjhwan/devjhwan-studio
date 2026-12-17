import { useEffect, useState } from 'react';
import { buildColumns } from '../lib/work/board';
import { createLoader } from '../lib/work/load';
import { startRefresh, type WorkState } from '../lib/work/refresh';

const pad = (n: number) => String(n).padStart(2, '0');

/** Local time as HH:MM. */
export function formatTime(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Local date and time as YYYY-MM-DD HH:MM. */
export function formatDateTime(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${formatTime(date)}`;
}

function Banner({ lastSuccess }: { lastSuccess: Date | null }) {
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

function Empty({ children }: { children: string }) {
  return <p className="work-empty">{children}</p>;
}

/** The /work screen for one state of the lists. */
export function WorkView({ state }: { state: WorkState }) {
  const banner = state.failed && <Banner lastSuccess={state.lastSuccess} />;
  if (!state.data) return banner || <p className="work-empty">Loading…</p>;

  const { releases, issues, unlinked } = buildColumns(state.data.jobs, state.data.issues, state.data.projects);
  return (
    <>
      {banner}
      <div className="work-columns">
        <section aria-labelledby="work-releases">
          <h2 id="work-releases">Release PRs</h2>
          {releases.length === 0 ? (
            <Empty>Nothing to release</Empty>
          ) : (
            <ul className="work-list">
              {releases.map((row) => (
                <li key={row.project}>
                  <div className="work-row-head">
                    <span>{row.project}</span>
                    {row.pr && <a href={row.pr.url}>Release PR #{row.pr.number}</a>}
                  </div>
                  <ul className="work-sublist">
                    {row.jobs.map((job) => (
                      <li key={job.id}>
                        #{job.id} {job.title}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="work-issues">
          <h2 id="work-issues">Open issues</h2>
          {issues.length === 0 ? (
            <Empty>No open issues</Empty>
          ) : (
            <ul className="work-list">
              {issues.map(({ issue, summary }) => (
                <li key={issue.id}>
                  <div className="work-row-head">
                    <span>
                      #{issue.id} {issue.title}
                    </span>
                  </div>
                  <p className="work-meta">
                    {issue.project_ids.join(', ')}
                    {summary && ` · ${summary}`}
                    {issue.parent_id !== null && ` · ↳ #${issue.parent_id}`}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="work-unlinked">
          <h2 id="work-unlinked">Unlinked jobs</h2>
          {unlinked.length === 0 ? (
            <Empty>No unlinked jobs</Empty>
          ) : (
            <ul className="work-list">
              {unlinked.map(({ job, label, reason }) => (
                <li key={job.id}>
                  <div className="work-row-head">
                    <span>
                      #{job.id} {job.title}
                    </span>
                    <span className={label === 'Blocked' ? 'work-label work-label--blocked' : 'work-label'}>
                      {label}
                    </span>
                  </div>
                  <p className="work-meta">
                    {job.project_id} ·{' '}
                    <time dateTime={job.updated_at}>{formatDateTime(new Date(job.updated_at))}</time>
                  </p>
                  {reason && <p className="work-meta">{reason}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

/** /work's lists, loaded in the browser and refreshed every minute while the tab is visible. */
export default function WorkBoard() {
  const [state, setState] = useState<WorkState>({ data: null, lastSuccess: null, failed: false });
  useEffect(() => startRefresh(createLoader(fetch.bind(globalThis)), setState, document), []);
  return <WorkView state={state} />;
}
