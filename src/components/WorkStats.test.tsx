// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bucket, Unit } from '../lib/work/stats';
import WorkStats from './WorkStats';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const usage = (cost_usd: number) => ({ input_tokens: 0, output_tokens: 0, cache_write_tokens: 0, cache_read_tokens: 0, cost_usd });
const projects = [
  { id: 'studio', name: 'Studio', repo: 'devjhwan/devjhwan-studio', description: '', qa: false },
  { id: 'mao', name: 'MAO', repo: 'devjhwan/mao-server', description: '', qa: true },
];

/** The last bucket of each unit: a different count per unit, and studio's half of everything. */
function last(unit: Unit, project: string | null): Bucket {
  const n = { day: 1, week: 4, month: 10 }[unit] * (project ? 1 : 2);
  return {
    start: '2026-12-14',
    jobs: { registered: n, released: n - 1 },
    minutes: { waiting: 10 * n, working: 20 * n, attacking: 0, total: 30 * n },
    usage: { implement: usage(n), qa: usage(n / 4) },
  };
}

function fakeApi() {
  const api = { fail: false, fetch: vi.fn() };
  api.fetch.mockImplementation(async (input: string) => {
    if (api.fail) return new Response('', { status: 502 });
    const url = new URL(input, 'https://studio.example');
    if (url.pathname === '/api/work/projects') return Response.json(projects);
    const unit = url.searchParams.get('unit') as Unit;
    const project = url.searchParams.get('project_id');
    return Response.json({ unit, project_id: project, timezone: 'Europe/Madrid', buckets: [last(unit, project)] });
  });
  return api;
}

let api: ReturnType<typeof fakeApi>;
let root: Root;
let container: HTMLElement;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: new Date('2026-12-18T10:00:00Z') });
  api = fakeApi();
  vi.stubGlobal('fetch', api.fetch);
  vi.stubGlobal('ResizeObserver', class {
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
  vi.useRealTimers();
});

const settle = () => act(() => vi.advanceTimersByTimeAsync(0));

async function show() {
  root = createRoot(container);
  act(() => root.render(<WorkStats />));
  await settle();
}

const $ = (selector: string) => container.querySelector<HTMLElement>(selector);
const tiles = () =>
  [...container.querySelectorAll('.work-tile')].map((tile) => [...tile.children].map((part) => part.textContent).join(' | '));
const statsCalls = () => api.fetch.mock.calls.map(([url]) => url as string).filter((url) => url.startsWith('/api/work/stats'));

describe('WorkStats', () => {
  it('starts on Week for all projects, with the tiles and the Jobs, Cost and Time charts', async () => {
    await show();
    expect(statsCalls()).toEqual(['/api/work/stats?unit=week']);
    expect($('[role="tab"][aria-selected="true"]')!.textContent).toBe('Week');
    expect([...container.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent)).toEqual(['Day', 'Week', 'Month']);
    const select = $('select') as HTMLSelectElement;
    expect([...select.options].map((option) => [option.value, option.textContent])).toEqual([
      ['', 'All projects'], ['studio', 'studio'], ['mao', 'mao'],
    ]);
    expect(tiles()).toEqual([
      'Cost this week | $10.00 | Implement + QA sessions',
      'Released this week | 7 | 8 registered',
      'Avg time per job | 30 min | Jobs registered this week',
    ]);
    expect([...container.querySelectorAll('.work-chart h2')].map((h) => h.textContent)).toEqual(['Jobs', 'Cost', 'Time']);
    expect($('.work-chart--wide h2')!.textContent).toBe('Time');
    expect(window.location.search).toBe('');
  });

  it('asks for the chosen unit and project, with the cost of its current bucket', async () => {
    await show();
    const month = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((tab) => tab.textContent === 'Month')!;
    await act(async () => month.click());
    await settle();
    expect(statsCalls().slice(-1)).toEqual(['/api/work/stats?unit=month']);
    expect(tiles().slice(0, 2)).toEqual(['Cost this month | $25.00 | Implement + QA sessions', 'Released this month | 19 | 20 registered']);
    expect($('.work-chart .work-meta')!.textContent).toBe('Last 12 months · Madrid time');

    const select = $('select') as HTMLSelectElement;
    await act(async () => {
      select.value = 'studio';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();
    expect(statsCalls().slice(-1)).toEqual(['/api/work/stats?unit=month&project_id=studio']);
    expect(tiles()[0]).toBe('Cost this month | $12.50 | Implement + QA sessions');

    const day = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((tab) => tab.textContent === 'Day')!;
    await act(async () => day.click());
    await settle();
    expect(statsCalls().slice(-1)).toEqual(['/api/work/stats?unit=day&project_id=studio']);
    expect(tiles().slice(0, 2)).toEqual(['Cost today | $1.25 | Implement + QA sessions', 'Released today | 0 | 1 registered']);
  });

  it('shows Loading… first and the error banner when the work server is unavailable', async () => {
    api.fail = true;
    root = createRoot(container);
    act(() => root.render(<WorkStats />));
    expect($('.work-empty')!.textContent).toBe('Loading…');
    await settle();
    expect($('.work-banner')!.textContent).toBe("Couldn't refresh");
    expect($('.work-chart')).toBeNull();
  });
});
