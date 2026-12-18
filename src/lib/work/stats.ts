/** MAO's GET /stats and what the /work Stats screen makes of it: tiles, chart rows, axis ticks and labels. */

export type Unit = 'day' | 'week' | 'month';

export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_write_tokens: number;
  cache_read_tokens: number;
  cost_usd: number;
}

/** One day, week (from Monday) or month in Europe/Madrid time; `start` is its first day, YYYY-MM-DD. */
export interface Bucket {
  start: string;
  jobs: { registered: number; released: number };
  minutes: { waiting: number; working: number; attacking: number; total: number };
  usage: { implement: Usage; qa: Usage };
}

/** The buckets of the last 30 days, 12 weeks or 12 months, oldest first; the last is the current one. */
export interface Stats {
  unit: Unit;
  project_id: string | null;
  buckets: Bucket[];
}

/** The /api/work/stats address for a unit and a project ('' for all). */
export const statsUrl = (unit: Unit, project: string) =>
  `/api/work/stats?${new URLSearchParams({ unit, ...(project && { project_id: project }) })}`;

/** The chart subtitle's period, e.g. "Last 12 weeks". */
export const PERIODS: Record<Unit, string> = { day: 'Last 30 days', week: 'Last 12 weeks', month: 'Last 12 months' };

const cost = (bucket: Bucket) => bucket.usage.implement.cost_usd + bucket.usage.qa.cost_usd;
const last = (stats: Stats): Bucket | undefined => stats.buckets[stats.buckets.length - 1];

/** Dollars with 2 decimals, e.g. "$1.20". */
export const formatCost = (usd: number) => `$${usd.toFixed(2)}`;

/** Minutes as "<n> min", or as "<n.n> h" from 60 minutes. */
export function formatMinutes(minutes: number): string {
  return minutes < 60 ? `${Math.round(minutes)} min` : `${(minutes / 60).toFixed(1)} h`;
}

export interface StatsTile {
  label: string;
  value: string;
  note: string;
}

const NOW: Record<Unit, string> = { day: 'today', week: 'this week', month: 'this month' };

/** The three tiles: today's cost (from the unit=day stats), then released jobs and the average time of the current bucket. */
export function statsTiles(stats: Stats, today: Stats): StatsTile[] {
  const current = last(stats);
  const registered = current?.jobs.registered ?? 0;
  const todayBucket = last(today);
  return [
    { label: 'Cost today', value: formatCost(todayBucket ? cost(todayBucket) : 0), note: 'Implement + QA sessions' },
    { label: `Released ${NOW[stats.unit]}`, value: String(current?.jobs.released ?? 0), note: `${registered} registered` },
    {
      label: 'Avg time per job',
      value: current && registered > 0 ? formatMinutes(current.minutes.total / registered) : '—',
      note: `Jobs registered ${NOW[stats.unit]}`,
    },
  ];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A bucket's x-axis label: "Dec 14" for a day or week, "Dec" for a month. */
export function bucketLabel(start: string, unit: Unit): string {
  const [, month, day] = start.split('-').map(Number);
  return unit === 'month' ? MONTHS[month - 1] : `${MONTHS[month - 1]} ${day}`;
}

/** A bucket's start in full for table rows: "Dec 14, 2026" for a day or week, "Dec 2026" for a month. */
export function bucketDate(start: string, unit: Unit): string {
  const [year, month, day] = start.split('-').map(Number);
  return unit === 'month' ? `${MONTHS[month - 1]} ${year}` : `${MONTHS[month - 1]} ${day}, ${year}`;
}

/** A bucket's name for tooltips: its date, a week as "Week of Dec 14, 2026". */
export const bucketTitle = (start: string, unit: Unit) => `${unit === 'week' ? 'Week of ' : ''}${bucketDate(start, unit)}`;

export interface Series {
  label: string;
  /** Which --color-series-n fills it. */
  colour: 1 | 2 | 3;
}

export interface Axis {
  /** Tick values from 0 to the top of the axis, in the chart's own unit. */
  ticks: number[];
  label: (value: number) => string;
}

/** What one chart shows: grouped bars side by side or segments stacked in one bar. */
export interface ChartSpec {
  title: string;
  kind: 'grouped' | 'stacked';
  series: Series[];
  values: (bucket: Bucket) => number[];
  format: (value: number) => string;
  /** The y axis for the largest value a column reaches. */
  axis: (max: number) => Axis;
}

export interface ChartRow {
  start: string;
  values: number[];
  /** The sum of the values: a stacked column's height. */
  total: number;
}

/** The rows of a chart, oldest first like the buckets. */
export function chartRows(stats: Stats, spec: ChartSpec): ChartRow[] {
  return stats.buckets.map((bucket) => {
    const values = spec.values(bucket);
    return { start: bucket.start, values, total: values.reduce((sum, value) => sum + value, 0) };
  });
}

/** The tallest point of a chart: the largest single value of grouped bars, the largest total of stacked ones. */
export function chartMax(rows: ChartRow[], kind: ChartSpec['kind']): number {
  return Math.max(0, ...rows.map((row) => (kind === 'stacked' ? row.total : Math.max(...row.values))));
}

const round = (value: number) => Number(value.toPrecision(12));

/**
 * Round ticks from 0 that reach at least `max` in 4 or 5 steps of 1, 2, 2.5 or
 * 5 × 10^k, each step a whole multiple of `unit` (1 for counts, 0.01 for dollars).
 * With nothing to show the axis is 0 to 4 units.
 */
export function niceTicks(max: number, unit: number): number[] {
  let step = unit;
  if (max > 0) {
    search: for (let k = Math.floor(Math.log10(Math.max(max / 5, unit))); ; k++) {
      for (const m of [1, 2, 2.5, 5]) {
        const candidate = round(m * 10 ** k);
        const multiple = candidate / unit;
        if (candidate < unit || Math.abs(multiple - Math.round(multiple)) > 1e-9) continue;
        if (Math.ceil(round(max / candidate)) <= 5) {
          step = candidate;
          break search;
        }
      }
    }
  }
  const steps = Math.max(4, Math.ceil(round(max / step)));
  return Array.from({ length: steps + 1 }, (_, i) => round(i * step));
}

/**
 * Which of `count` x labels to show so that none overlap: every k-th, counted
 * back from the newest, where k makes each shown label at most one per `labelWidth` px.
 */
export function shownLabels(count: number, plotWidth: number, labelWidth: number): boolean[] {
  const band = count > 0 ? plotWidth / count : 0;
  const every = band > 0 ? Math.max(1, Math.ceil(labelWidth / band)) : count;
  return Array.from({ length: count }, (_, i) => (count - 1 - i) % every === 0);
}

const countAxis = (max: number): Axis => ({ ticks: niceTicks(max, 1), label: String });

export const JOBS_CHART: ChartSpec = {
  title: 'Jobs',
  kind: 'grouped',
  series: [
    { label: 'Registered', colour: 1 },
    { label: 'Released', colour: 2 },
  ],
  values: (bucket) => [bucket.jobs.registered, bucket.jobs.released],
  format: String,
  axis: countAxis,
};

export const COST_CHART: ChartSpec = {
  title: 'Cost',
  kind: 'stacked',
  series: [
    { label: 'Implement', colour: 1 },
    { label: 'QA', colour: 2 },
  ],
  values: (bucket) => [bucket.usage.implement.cost_usd, bucket.usage.qa.cost_usd],
  format: formatCost,
  axis: (max) => ({ ticks: niceTicks(max, 0.01), label: formatCost }),
};

export const TIME_CHART: ChartSpec = {
  title: 'Time',
  kind: 'stacked',
  series: [
    { label: 'Waiting', colour: 1 },
    { label: 'Working', colour: 2 },
    { label: 'QA', colour: 3 },
  ],
  values: (bucket) => [bucket.minutes.waiting, bucket.minutes.working, bucket.minutes.attacking],
  format: formatMinutes,
  // Minutes, or from 60 minutes whole or half hours.
  axis: (max) =>
    max < 60
      ? { ticks: niceTicks(max, 1), label: (minutes) => `${minutes} min` }
      : { ticks: niceTicks(max / 60, 0.5).map((hours) => hours * 60), label: (minutes) => `${minutes / 60} h` },
};
