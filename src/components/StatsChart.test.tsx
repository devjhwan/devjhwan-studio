// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COST_CHART, JOBS_CHART, TIME_CHART, type Bucket, type ChartSpec, type Stats } from '../lib/work/stats';
import { ChartCard } from './StatsChart';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const usage = (cost_usd: number) => ({ input_tokens: 0, output_tokens: 0, cache_write_tokens: 0, cache_read_tokens: 0, cost_usd });

function bucket(start: string, registered: number, released: number, cost: [number, number], minutes: [number, number, number]): Bucket {
  return {
    start,
    jobs: { registered, released },
    minutes: { waiting: minutes[0], working: minutes[1], attacking: minutes[2], total: minutes[0] + minutes[1] + minutes[2] },
    usage: { implement: usage(cost[0]), qa: usage(cost[1]) },
  };
}

const STATS: Stats = {
  unit: 'week',
  project_id: null,
  buckets: [
    bucket('2026-11-30', 2, 0, [0.5, 0], [10, 20, 0]),
    bucket('2026-12-07', 4, 3, [1.25, 0.5], [30, 60, 15]),
    bucket('2026-12-14', 1, 2, [0, 0], [0, 0, 0]),
  ],
};

let width = 600;
let resize: () => void = () => {};
let root: Root;
let container: HTMLElement;

beforeEach(() => {
  width = 600;
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) {
      resize = callback;
    }
    observe() {}
    disconnect() {}
  });
  container = document.createElement('div');
  document.body.append(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function show(spec: ChartSpec, stats: Stats = STATS) {
  root = createRoot(container);
  act(() => root.render(<ChartCard spec={spec} stats={stats} />));
}

const $ = (selector: string) => container.querySelector(selector);
const all = (selector: string) => [...container.querySelectorAll(selector)];
const button = (text: string) => all('button').find((b) => b.textContent === text) as HTMLButtonElement;
const hit = (i: number) => $(`.work-chart-hit[data-column="${i}"]`)!;
const bars = (column: number) => all('svg > g').filter((g) => g.querySelector(`[data-column="${column}"]`))[0].querySelectorAll('path');
const tooltip = () => $('.work-chart-tooltip');
/** A pointer event of a kind; jsdom has no PointerEvent. */
const pointer = (type: string, pointerType: string) => Object.assign(new MouseEvent(type, { bubbles: true }), { pointerType });

describe('ChartCard', () => {
  it('has a title, the period in Madrid time, a legend and a Table button', () => {
    show(JOBS_CHART);
    expect($('h2')!.textContent).toBe('Jobs');
    expect($('.work-chart-head .work-meta')!.textContent).toBe('Last 12 weeks · Madrid time');
    expect(all('.work-chart-legend li').map((li) => [li.textContent, li.querySelector('span')!.className])).toEqual([
      ['Registered', 'work-chart-swatch work-chart-series-1'],
      ['Released', 'work-chart-swatch work-chart-series-2'],
    ]);
    expect(button('Table')).toBeDefined();
  });

  it('draws at the real width of the card and again when it resizes', () => {
    show(JOBS_CHART);
    expect($('svg')!.getAttribute('width')).toBe('600');
    expect($('svg')!.getAttribute('viewBox')).toBeNull();
    width = 320;
    act(() => resize());
    expect($('svg')!.getAttribute('width')).toBe('320');
  });

  it('draws grouped bars side by side in the series colours, none for a zero, on round ticks', () => {
    show(JOBS_CHART);
    expect([...bars(0)].map((p) => p.getAttribute('class'))).toEqual(['work-chart-series-1']);
    expect([...bars(1)].map((p) => p.getAttribute('class'))).toEqual(['work-chart-series-1', 'work-chart-series-2']);
    const ticks = all('svg > g > text').filter((t) => t.getAttribute('text-anchor') === 'end').map((t) => t.textContent);
    expect(ticks).toEqual(['0', '1', '2', '3', '4']);
    expect(all('.work-chart-grid')).toHaveLength(5);
    expect(all('svg text').filter((t) => t.getAttribute('text-anchor') === 'middle').map((t) => t.textContent)).toEqual([
      'Nov 30', 'Dec 7', 'Dec 14',
    ]);
  });

  it('stacks segments bottom up with a 2px gap and rounds only the top one', () => {
    show(TIME_CHART);
    const paths = [...bars(1)];
    expect(paths.map((p) => p.getAttribute('class'))).toEqual(['work-chart-series-1', 'work-chart-series-2', 'work-chart-series-3']);
    // M x,bottom V top…: each segment starts 2px above the top of the one below it.
    const ends = paths.map((p) => p.getAttribute('d')!.match(/^M[\d.]+,([\d.]+)V([\d.]+)/)!.slice(1).map(Number));
    expect(ends[1][0]).toBeCloseTo(ends[0][1] - 2, 5);
    expect(ends[2][0]).toBeCloseTo(ends[1][1] - 2, 5);
    expect(paths.map((p) => p.getAttribute('d')!.includes('Q'))).toEqual([false, false, true]);
  });

  it('thins the x labels on a narrow card so they never overlap', () => {
    width = 320;
    const days: Stats = {
      ...STATS,
      unit: 'day',
      buckets: Array.from({ length: 30 }, (_, i) => bucket(`2026-11-${String(i + 1).padStart(2, '0')}`, 0, 0, [0, 0], [0, 0, 0])),
    };
    show(JOBS_CHART, days);
    const labels = all('svg text').filter((t) => t.getAttribute('text-anchor') === 'middle');
    expect(labels.length).toBeLessThan(30);
    expect(labels.at(-1)!.textContent).toBe('Nov 30');
    const xs = labels.map((t) => Number(t.getAttribute('x')));
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(6 * 7 + 8);
  });

  it('draws an empty chart with zero bars on a 0 to 4 axis', () => {
    show(COST_CHART, { ...STATS, buckets: STATS.buckets.map((b) => ({ ...b, usage: { implement: usage(0), qa: usage(0) } })) });
    expect(all('svg path')).toHaveLength(0);
    expect(all('svg > g > text').filter((t) => t.getAttribute('text-anchor') === 'end').map((t) => t.textContent)).toEqual([
      '$0.00', '$0.01', '$0.02', '$0.03', '$0.04',
    ]);
  });

  it('shows the bucket, each series and the total of a hovered or tapped column, and hides it on a tap elsewhere', () => {
    show(COST_CHART);
    expect(tooltip()).toBeNull();
    act(() => hit(1).dispatchEvent(pointer('pointerover', 'mouse')));
    expect($('.work-chart-tooltip-title')!.textContent).toBe('Week of Dec 7, 2026');
    expect(all('.work-chart-tooltip dl > div').map((row) => row.textContent)).toEqual(['Implement$1.25', 'QA$0.50', 'Total$1.75']);
    act(() => hit(1).dispatchEvent(pointer('pointerout', 'mouse')));
    expect(tooltip()).toBeNull();

    // A tap: a touch pointer leaves when lifted, and the column stays shown.
    act(() => hit(0).dispatchEvent(new MouseEvent('click', { bubbles: true })));
    act(() => hit(0).dispatchEvent(pointer('pointerout', 'touch')));
    expect($('.work-chart-tooltip-title')!.textContent).toBe('Week of Nov 30, 2026');
    act(() => hit(2).dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(tooltip()).not.toBeNull();
    act(() => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(tooltip()).toBeNull();
  });

  it('shows no total in the tooltip of grouped bars', () => {
    show(JOBS_CHART);
    act(() => hit(2).dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(all('.work-chart-tooltip dl > div').map((row) => row.textContent)).toEqual(['Registered1', 'Released2']);
  });

  it('swaps the chart for a table of the same numbers, newest first, and back', () => {
    show(TIME_CHART);
    act(() => button('Table').click());
    expect($('svg')).toBeNull();
    expect(all('thead th').map((th) => th.textContent)).toEqual(['Week', 'Waiting', 'Working', 'QA', 'Total']);
    expect(all('tbody tr').map((tr) => [...tr.children].map((cell) => cell.textContent))).toEqual([
      ['Dec 14, 2026', '0 min', '0 min', '0 min', '0 min'],
      ['Dec 7, 2026', '30 min', '1.0 h', '15 min', '1.8 h'],
      ['Nov 30, 2026', '10 min', '20 min', '0 min', '30 min'],
    ]);
    act(() => button('Chart').click());
    expect($('table')).toBeNull();
    expect($('svg')).not.toBeNull();
  });
});
