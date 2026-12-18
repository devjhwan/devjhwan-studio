import { buildColumns, totals } from '../lib/work/board';
import { createLoader, type WorkData } from '../lib/work/load';
import type { WorkState } from '../lib/work/refresh';
import { WorkPanelHost } from './WorkPanel';
import { Banner, Empty, IssueList, JobCard, ReleaseJobs, useRefresh } from './WorkParts';

function Tile({ href, label, value, note, warning = false }: {
  href: string; label: string; value: number; note: string; warning?: boolean;
}) {
  return (
    <a className="work-tile" href={href}>
      <span className="work-tile-label">{label}</span>
      <span className={warning ? 'work-tile-value work-tile-value--warning' : 'work-tile-value'}>{value}</span>
      <span className="work-tile-note">{note}</span>
    </a>
  );
}

/** The /work screen for one state of the lists. */
export function WorkView({ state }: { state: WorkState<WorkData> }) {
  const banner = state.failed && <Banner lastSuccess={state.lastSuccess} />;
  if (!state.data) return banner || <Empty>Loading…</Empty>;

  const { jobs, issues: openIssues, projects } = state.data;
  const columns = buildColumns(jobs, openIssues, projects);
  const { releases, issues, active } = columns;
  const counts = totals(columns);
  const withQa = new Set(projects.filter((project) => project.qa).map((project) => project.id));
  return (
    <>
      {banner}
      <div className="work-tiles">
        <Tile href="#work-releases" label="Ready to merge" value={counts.readyToMerge} note="release PRs" />
        <Tile href="#work-active" label="Blocked" value={counts.blocked} note="needs you" warning />
        <Tile href="#work-active" label="In progress" value={counts.inProgress} note={`${counts.queued} queued`} />
      </div>

      <section className="work-card" aria-labelledby="work-active">
        <h2 id="work-active">Active jobs</h2>
        {active.length === 0 ? (
          <Empty>No active jobs</Empty>
        ) : (
          <ul className="work-list">
            {active.map((row) => (
              <JobCard key={row.job.id} row={row} qa={withQa.has(row.job.project_id)} />
            ))}
          </ul>
        )}
      </section>

      <div className="work-columns">
        <section className="work-card" aria-labelledby="work-releases">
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

        <section className="work-card" aria-labelledby="work-issues">
          <h2 id="work-issues">Open issues</h2>
          <IssueList rows={issues} empty="No open issues" />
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
