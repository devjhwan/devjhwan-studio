/**
 * /work/stats: jobs, cost and time per day, week or month, of all projects or
 * one. The unit and project live only in React state, never in the address.
 */

import { useRef, useState } from 'react';
import type { Project } from '../lib/work/board';
import { statsLoader, type StatsData } from '../lib/work/load';
import type { WorkState } from '../lib/work/refresh';
import { COST_CHART, JOBS_CHART, statsTiles, TIME_CHART, type Unit } from '../lib/work/stats';
import { SegmentedControl } from './Button';
import { ChartCard } from './StatsChart';
import { ProjectFilter } from './WorkLists';
import { Banner, Empty, Tile, useRefresh } from './WorkParts';

const UNITS: { id: Unit; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
];

/** The tiles and the three charts for one state of the stats. */
export function StatsView({ state }: { state: WorkState<StatsData> }) {
  const banner = state.failed && <Banner lastSuccess={state.lastSuccess} />;
  if (!state.data) return banner || <Empty>Loading…</Empty>;
  const { stats, today } = state.data;
  return (
    <>
      {banner}
      <div className="work-tiles">
        {statsTiles(stats, today).map((tile) => (
          <Tile key={tile.label} {...tile} />
        ))}
      </div>
      <div className="work-stats-charts">
        <ChartCard spec={JOBS_CHART} stats={stats} />
        <ChartCard spec={COST_CHART} stats={stats} />
        <ChartCard spec={TIME_CHART} stats={stats} className="work-chart--wide" />
      </div>
    </>
  );
}

/** /work/stats, loaded in the browser and refreshed every minute while the tab is visible. */
export default function WorkStats() {
  const [unit, setUnit] = useState<Unit>('week');
  const [project, setProject] = useState('');
  const state = useRefresh(`stats?${unit}&${project}`, () => statsLoader(fetch.bind(globalThis), unit, project));
  // The project options outlive a reload for new filters.
  const projects = useRef<Project[]>([]);
  if (state.data) projects.current = state.data.projects;
  return (
    <>
      <div className="work-filters work-stats-filters">
        <SegmentedControl segments={UNITS} selected={unit} onSelect={(id) => setUnit(id as Unit)} idPrefix="work-stats" label="Unit" />
        <ProjectFilter value={project} projects={projects.current} onChange={setProject} all="All projects" />
      </div>
      <div id={`work-stats-${unit}`} role="tabpanel" aria-labelledby={`work-stats-tab-${unit}`}>
        <StatsView state={state} />
      </div>
    </>
  );
}
