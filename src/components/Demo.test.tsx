// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDemo, STORAGE_KEY, type Demo } from '../lib/demo/demo';
import { REFRESH_MS } from '../lib/work/refresh';
import { DEMO_REFRESH_MS, DEMO_SOURCE, DemoBar, DemoView, type DemoScreen } from './Demo';
import WorkBoard from './WorkBoard';
import type { WorkSource } from './WorkParts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const START = Date.parse('2026-12-17T10:00:00Z');

let root: Root;
let container: HTMLElement;
let network: ReturnType<typeof vi.fn>;
let demo: Demo;
let source: WorkSource;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: new Date(START) });
  // A /api/work with one running job.
  network = vi.fn(async (url: string) => {
    if (url === '/api/work/projects') return Response.json([]);
    const running = url.includes('state=running');
    return Response.json({
      contents: running ? [{ id: 5, project_id: 'p', title: 'Real', state: 'running', detail: '', release_pr: null, issue_id: 2, stage: 'implement', updated_at: '2026-12-17T09:00:00Z' }] : [],
      total_pages: running ? 1 : 0,
    });
  });
  vi.stubGlobal('fetch', network);
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
  demo = createDemo({ storage: null, now: () => Date.now(), seed: () => 7 });
  source = { ...DEMO_SOURCE, fetch: vi.fn(demo.fetch) };
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const settle = () => act(() => vi.advanceTimersByTimeAsync(0));

async function show(element: React.ReactElement) {
  act(() => root.render(element));
  await settle();
}

const hrefs = () => [...container.querySelectorAll('a')].map((a) => a.getAttribute('href')!).filter((h) => h.startsWith('/'));

describe('/demo screens', () => {
  it('give the source /demo links and a refresh every second', () => {
    expect(DEMO_SOURCE.base).toBe('/demo');
    expect(DEMO_REFRESH_MS).toBe(1_000);
    expect(DEMO_SOURCE.refreshMs).toBe(DEMO_REFRESH_MS);
  });

  it.each<[string, object]>([
    ['board', {}],
    ['jobs', {}],
    ['issues', {}],
    ['projects', {}],
    ['detail', { kind: 'issue', id: '3' }],
    ['detail', { kind: 'job', id: '14' }],
    ['detail', { kind: 'project', id: 'shop-api' }],
  ])('%s %o shows the simulated data with links under /demo only, never calling the real fetch', async (view, extra) => {
    await show(<DemoView {...({ view, ...extra } as DemoScreen)} source={source} />);
    expect(source.fetch).toHaveBeenCalled();
    expect(container.textContent).not.toContain('Loading');
    const links = hrefs();
    expect(links.length).toBeGreaterThan(0);
    expect(links.every((href) => href.startsWith('/demo/'))).toBe(true);
    expect(network).not.toHaveBeenCalled();
  });

  it('loads again every second', async () => {
    await show(<DemoView view="board" source={source} />);
    const calls = vi.mocked(source.fetch).mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(DEMO_REFRESH_MS));
    expect(vi.mocked(source.fetch).mock.calls.length).toBeGreaterThan(calls);
    expect(network).not.toHaveBeenCalled();
  });

  it('by default runs the page demo, kept in sessionStorage, without the real fetch', async () => {
    await show(<DemoView view="board" />);
    expect(container.querySelector('.work-row-link')?.getAttribute('href')).toMatch(/^\/demo\/(jobs|issues)\/\d+$/);
    expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY)!)).toMatchObject({ actions: [] });
    expect(network).not.toHaveBeenCalled();
  });
});

describe('/work screens', () => {
  it('still load with the real fetch from /api/work every minute and link under /work', async () => {
    await show(<WorkBoard />);
    expect(network).toHaveBeenCalled();
    expect(network.mock.calls.every(([url]) => String(url).startsWith('/api/work/'))).toBe(true);
    expect(hrefs()).toEqual(['/work/jobs/5']);
    const calls = network.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(DEMO_REFRESH_MS));
    expect(network.mock.calls.length).toBe(calls);
    await act(() => vi.advanceTimersByTimeAsync(REFRESH_MS));
    expect(network.mock.calls.length).toBeGreaterThan(calls);
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});

describe('DemoBar', () => {
  const button = (name: string) =>
    [...container.querySelectorAll('button')].find((b) => b.textContent!.replace(/\s+/g, ' ').trim().startsWith(name))!;

  it('says what the demo is and has Autopilot, 1x, 4x and Reset, without scenarios by default', async () => {
    await show(<DemoBar demo={() => demo} />);
    expect(container.textContent).toContain(
      'Simulated demo — runs in your browser, no real server. Projects, issues and jobs are sample data.',
    );
    expect(button('Autopilot').getAttribute('aria-pressed')).toBe('true');
    expect(button('1x').getAttribute('aria-pressed')).toBe('true');
    expect(button('4x').getAttribute('aria-pressed')).toBe('false');
    expect(button('Reset')).toBeTruthy();
    expect(container.textContent).not.toContain('Start a scenario');
  });

  it('turns autopilot off and on, sets the speed and resets', async () => {
    await show(<DemoBar demo={() => demo} />);
    await act(async () => button('Autopilot').click());
    expect(demo.controls().autopilot).toBe(false);
    expect(button('Autopilot').getAttribute('aria-pressed')).toBe('false');
    await act(async () => button('4x').click());
    expect(demo.controls().speed).toBe(4);
    expect(button('4x').getAttribute('aria-pressed')).toBe('true');
    expect(button('1x').getAttribute('aria-pressed')).toBe('false');
    await act(async () => button('Reset').click());
    expect(demo.controls()).toEqual({ autopilot: true, speed: 1 });
    expect(button('Autopilot').getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain('The demo started over.');
  });

  it('with scenarios has a button per template that registers an issue and a job', async () => {
    await show(<DemoBar scenarios demo={() => demo} />);
    expect(container.querySelector('h2')?.textContent).toBe('Start a scenario');
    expect([...container.querySelectorAll('.demo-scenario-name')].map((n) => n.textContent)).toEqual([
      'Bug fix', 'New feature', 'Security patch', 'Fail then retry',
    ]);
    const jobs = demo.world().jobs.length;
    const issues = demo.world().issues.length;
    await act(async () => button('Security patch').click());
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(demo.world().jobs).toHaveLength(jobs + 1);
    expect(demo.world().issues).toHaveLength(issues + 1);
  });
});
