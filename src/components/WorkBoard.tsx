import { buildColumns } from '../lib/work/board';
import { createLoader, type WorkData } from '../lib/work/load';
import type { WorkState } from '../lib/work/refresh';
import { WorkPanelHost } from './WorkPanel';
import { Banner, Empty, IssueList, JobList, ReleaseJobs, useRefresh } from './WorkParts';

/** The /work screen for one state of the lists. */
export function WorkView({ state }: { state: WorkState<WorkData> }) {
  const banner = state.failed && <Banner lastSuccess={state.lastSuccess} />;
  if (!state.data) return banner || <Empty>Loading…</Empty>;

  const { releases, issues, active } = buildColumns(state.data.jobs, state.data.issues, state.data.projects);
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
                  <ReleaseJobs row={row} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="work-issues">
          <h2 id="work-issues">Open issues</h2>
          <IssueList rows={issues} empty="No open issues" />
        </section>

        <section aria-labelledby="work-active">
          <h2 id="work-active">Active jobs</h2>
          <JobList rows={active} empty="No active jobs" />
        </section>
      </div>
    </>
  );
}

/** /work's lists, loaded in the browser and refreshed every minute while the tab is visible. */
export default function WorkBoard() {
  const state = useRefresh('board', () => createLoader(fetch.bind(globalThis)));
  return (
    <WorkPanelHost>
      <WorkView state={state} />
    </WorkPanelHost>
  );
}
