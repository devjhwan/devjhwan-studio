import { describe, expect, it } from 'vitest';
import {
  bucketDate,
  bucketLabel,
  bucketTitle,
  chartMax,
  chartRows,
  COST_CHART,
  formatCost,
  formatMinutes,
  JOBS_CHART,
  niceTicks,
  shownLabels,
  statsTiles,
  statsUrl,
  TIME_CHART,
  type Bucket,
  type Stats,
  type Unit,
} from './stats';

const usage = (cost_usd: number) => ({ input_tokens: 0, output_tokens: 0, cache_write_tokens: 0, cache_read_tokens: 0, cost_usd });

function bucket(start: string, fields: { registered?: number; released?: number; minutes?: number[]; cost?: number[] } = {}): Bucket {
  const [waiting, working, attacking] = fields.minutes ?? [0, 0, 0];
  const [implement, qa] = fields.cost ?? [0, 0];
  return {
    start,
    jobs: { registered: fields.registered ?? 0, released: fields.released ?? 0 },
    minutes: { waiting, working, attacking, total: waiting + working + attacking },
    usage: { implement: usage(implement), qa: usage(qa) },
  };
}

const stats = (unit: Unit, buckets: Bucket[]): Stats => ({ unit, project_id: null, buckets });

describe('statsUrl', () => {
  it('asks for a unit, with project_id only for one project', () => {
    expect(statsUrl('week', '')).toBe('/api/work/stats?unit=week');
    expect(statsUrl('day', 'studio')).toBe('/api/work/stats?unit=day&project_id=studio');
  });
});

describe('formatting', () => {
  it('writes dollars with 2 decimals', () => {
    expect(formatCost(0)).toBe('$0.00');
    expect(formatCost(1.2)).toBe('$1.20');
    expect(formatCost(12.345)).toBe('$12.35');
  });

  it('writes minutes below 60, hours with one decimal from 60', () => {
    expect(formatMinutes(0)).toBe('0 min');
    expect(formatMinutes(42.4)).toBe('42 min');
    expect(formatMinutes(59.4)).toBe('59 min');
    expect(formatMinutes(60)).toBe('1.0 h');
    expect(formatMinutes(135)).toBe('2.3 h');
  });

  it('labels buckets on the axis and names them in full', () => {
    expect(bucketLabel('2026-12-14', 'week')).toBe('Dec 14');
    expect(bucketLabel('2026-01-05', 'day')).toBe('Jan 5');
    expect(bucketLabel('2026-03-01', 'month')).toBe('Mar');
    expect(bucketDate('2026-12-14', 'week')).toBe('Dec 14, 2026');
    expect(bucketDate('2026-03-01', 'month')).toBe('Mar 2026');
    expect(bucketTitle('2026-12-18', 'day')).toBe('Dec 18, 2026');
    expect(bucketTitle('2026-12-14', 'week')).toBe('Week of Dec 14, 2026');
    expect(bucketTitle('2026-03-01', 'month')).toBe('Mar 2026');
  });
});

describe('statsTiles', () => {
  it('shows the implement + QA cost, released and average time of the last bucket of the unit', () => {
    const week = stats('week', [
      bucket('2026-12-07', { registered: 9, cost: [5, 5] }),
      bucket('2026-12-14', { registered: 4, released: 3, minutes: [20, 70, 30], cost: [1.5, 0.25] }),
    ]);
    expect(statsTiles(week)).toEqual([
      { label: 'Cost this week', value: '$1.75', note: 'Implement + QA sessions' },
      { label: 'Released this week', value: '3', note: '4 registered' },
      { label: 'Avg time per job', value: '30 min', note: 'Jobs registered this week' },
    ]);
  });

  it('names the period of the unit and writes the average in hours from 60 minutes', () => {
    const month = stats('month', [
      bucket('2026-11-01', { cost: [9, 9] }),
      bucket('2026-12-01', { registered: 2, released: 1, minutes: [100, 50, 0], cost: [12, 3.456] }),
    ]);
    expect(statsTiles(month).map((tile) => [tile.label, tile.value])).toEqual([
      ['Cost this month', '$15.46'],
      ['Released this month', '1'],
      ['Avg time per job', '1.3 h'],
    ]);
    const day = stats('day', [bucket('2026-12-17', { cost: [5, 5] }), bucket('2026-12-18', { registered: 1, minutes: [1, 2, 3], cost: [0.5, 0.25] })]);
    expect(statsTiles(day).slice(0, 2).map((tile) => [tile.label, tile.value])).toEqual([
      ['Cost today', '$0.75'],
      ['Released today', '0'],
    ]);
  });

  it('shows "—" as the average when nothing was registered, and zeros without buckets', () => {
    const none = stats('week', [bucket('2026-12-14', { minutes: [30, 0, 0] })]);
    expect(statsTiles(none)[2].value).toBe('—');
    expect(statsTiles(stats('week', [])).map((tile) => [tile.label, tile.value])).toEqual([
      ['Cost this week', '$0.00'],
      ['Released this week', '0'],
      ['Avg time per job', '—'],
    ]);
  });
});

describe('chart data', () => {
  const week = stats('week', [
    bucket('2026-12-07', { registered: 5, released: 2, cost: [1, 0.5], minutes: [10, 20, 5] }),
    bucket('2026-12-14', { registered: 1, released: 3, cost: [0.25, 2], minutes: [0, 90, 0] }),
  ]);

  it('maps the jobs to grouped Registered and Released bars, the largest single value setting the top', () => {
    expect(JOBS_CHART.kind).toBe('grouped');
    expect(JOBS_CHART.series.map((s) => [s.label, s.colour])).toEqual([['Registered', 1], ['Released', 2]]);
    const rows = chartRows(week, JOBS_CHART);
    expect(rows).toEqual([
      { start: '2026-12-07', values: [5, 2], total: 7 },
      { start: '2026-12-14', values: [1, 3], total: 4 },
    ]);
    expect(chartMax(rows, 'grouped')).toBe(5);
  });

  it('maps cost to stacked Implement and QA dollars and time to stacked Waiting, Working and QA minutes, the largest total setting the top', () => {
    expect(COST_CHART.series.map((s) => s.label)).toEqual(['Implement', 'QA']);
    const cost = chartRows(week, COST_CHART);
    expect(cost.map((row) => row.values)).toEqual([[1, 0.5], [0.25, 2]]);
    expect(chartMax(cost, 'stacked')).toBe(2.25);
    expect(COST_CHART.format(2.25)).toBe('$2.25');

    expect(TIME_CHART.series.map((s) => [s.label, s.colour])).toEqual([['Waiting', 1], ['Working', 2], ['QA', 3]]);
    const time = chartRows(week, TIME_CHART);
    expect(time).toEqual([
      { start: '2026-12-07', values: [10, 20, 5], total: 35 },
      { start: '2026-12-14', values: [0, 90, 0], total: 90 },
    ]);
    expect(chartMax(time, 'stacked')).toBe(90);
    expect(TIME_CHART.format(90)).toBe('1.5 h');
  });

  it('is 0 at the top of an empty chart', () => {
    expect(chartMax(chartRows(stats('week', [bucket('2026-12-14')]), TIME_CHART), 'stacked')).toBe(0);
  });
});

describe('niceTicks', () => {
  it.each([
    [0, 1, [0, 1, 2, 3, 4]],
    [3, 1, [0, 1, 2, 3, 4]],
    [5, 1, [0, 1, 2, 3, 4, 5]],
    [7, 1, [0, 2, 4, 6, 8]],
    [23, 1, [0, 5, 10, 15, 20, 25]],
    [180, 1, [0, 50, 100, 150, 200]],
    [0.37, 0.01, [0, 0.1, 0.2, 0.3, 0.4]],
    [2.25, 0.01, [0, 0.5, 1, 1.5, 2, 2.5]],
    [0.03, 0.01, [0, 0.01, 0.02, 0.03, 0.04]],
    [1.5, 0.5, [0, 0.5, 1, 1.5, 2]],
  ])('reaches %s in 4 or 5 round steps of a multiple of %s', (max, unit, ticks) => {
    expect(niceTicks(max, unit)).toEqual(ticks);
  });

  it('never takes a step of 2.5 for counts', () => {
    expect(niceTicks(12, 1)).toEqual([0, 5, 10, 15, 20]);
  });

  it.each([1, 4, 9, 13, 37, 99, 101, 640, 4321])('covers %s in 4 or 5 steps', (max) => {
    const ticks = niceTicks(max, 1);
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(max);
    expect([5, 6]).toContain(ticks.length);
  });
});

describe('time axis', () => {
  it('counts minutes below 60 and whole or half hours from 60', () => {
    const minutes = TIME_CHART.axis(35);
    expect(minutes.ticks.map(minutes.label)).toEqual(['0 min', '10 min', '20 min', '30 min', '40 min']);
    const hours = TIME_CHART.axis(90);
    expect(hours.ticks).toEqual([0, 30, 60, 90, 120]);
    expect(hours.ticks.map(hours.label)).toEqual(['0 h', '0.5 h', '1 h', '1.5 h', '2 h']);
  });
});

describe('shownLabels', () => {
  it('shows every label when they fit', () => {
    expect(shownLabels(12, 600, 48)).toEqual(Array(12).fill(true));
  });

  it('shows every k-th label counted back from the newest so none overlap', () => {
    const shown = shownLabels(30, 300, 48);
    // 10px per bucket, 48px a label: every 5th.
    expect(shown.flatMap((on, i) => (on ? [i] : []))).toEqual([4, 9, 14, 19, 24, 29]);
  });

  it('shows no label without room', () => {
    expect(shownLabels(3, 0, 48)).toEqual([false, false, true]);
  });
});
