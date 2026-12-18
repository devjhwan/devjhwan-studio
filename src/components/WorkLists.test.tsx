// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Issue, Job, Project } from '../lib/work/board';
import { REFRESH_MS } from '../lib/work/refresh';
import { WorkIssues, WorkJobs } from './WorkLists';
import { SLIDE_MS } from './WorkPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const AT = '2026-12-17T09:00:00Z';
const projects: Project[] = [
  { id: 'studio', name: 'Studio', repo: 'devjhwan/devjhwan-studio', description: '', qa: false },
  { id: 'mao', name: 'MAO', repo: 'devjhwan/mao-server', description: '', qa: false },
];
const STATES: Job['state'][] = ['queued', 'running', 'checking', 'staged', 'released', 'failed', 'cancelled'];

/** 45 jobs, newest (highest id) first as MAO answers. */
const JOBS: Job[] = Array.from({ length: 45 }, (_, i) => {
  const id = 45 - i;
  return {
    id, project_id: id % 2 ? 'studio' : 'mao', title: `Job ${id}`, state: STATES[id % 7], detail: '',
    release_pr: null, issue_id: null, stage: 'implement', updated_at: AT,
  };
});
const ISSUES: Issue[] = [
  { id: 4, title: 'Child', project_ids: ['studio'], parent_id: 2, state: 'open', updated_at: AT },
  { id: 3, title: 'Done', project_ids: ['mao'], parent_id: null, state: 'closed', updated_at: AT },
  { id: 2, title: 'Parent', project_ids: ['studio', 'mao'], parent_id: null, state: 'open', updated_at: AT },
];

/** A fake /api/work that filters and pages like MAO, with ETags and 304s; `fail` makes every request answer 502. */
function fakeApi() {
  const api = { fail: false, fetch: vi.fn() };
  api.fetch.mockImplementation(async (input: string, init: RequestInit) => {
    if (api.fail) return new Response('', { status: 502 });
    const url = new URL(input, 'https://studio.example');
    const q = url.searchParams;
    const path = url.pathname.replace('/api/work/', '');
    let body: unknown;
    if (path === 'projects') {
      body = projects;
    } else if (path === 'jobs' || path === 'issues') {
      const items = (path === 'jobs' ? JOBS : ISSUES).filter((item) => {
        const inProject = 'project_id' in item ? item.project_id === q.get('project_id') : item.project_ids.includes(q.get('project_id')!);
        return (!q.has('state') || item.state === q.get('state'))
          && (!q.has('project_id') || inProject)
          && (!q.has('q') || item.title.toLowerCase().includes(q.get('q')!.toLowerCase()))
          && (!q.has('top_level') || (item as Issue).parent_id === null);
      });
      const size = Number(q.get('size') ?? 20);
      const page = Number(q.get('page') ?? 1);
      body = { contents: items.slice((page - 1) * size, page * size), total_pages: Math.ceil(items.length / size) };
    } else {
      const [kind, id] = path.split('/');
      const record = (kind === 'jobs' ? JOBS : ISSUES).find((item) => String(item.id) === id);
      if (!record) return new Response('', { status: 404 });
      body = kind === 'jobs'
        ? { ...record, request: 'r', criteria: [], depends: [], revises: null, revised_by: [], created_at: AT, runs: [], events: [] }
        : { ...record, body: '', close_reason: null, closed_at: null, created_at: AT, events: [] };
    }
    const etag = `"${JSON.stringify(body).length}"`;
    if (new Headers(init.headers).get('if-none-match') === etag) return new Response(null, { status: 304 });
    return Response.json(body, { headers: { etag } });
  });
  return api;
}

let api: ReturnType<typeof fakeApi>;
let root: Root;
let container: HTMLElement;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: new Date('2026-12-17T10:00:00Z') });
  api = fakeApi();
  vi.stubGlobal('fetch', api.fetch);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 768px)',
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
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

async function show(element: React.ReactElement) {
  root = createRoot(container);
  act(() => root.render(element));
  await settle();
}

const $ = (selector: string) => container.querySelector<HTMLElement>(selector);
/** Each row as its parts: the link, the pill and each item of line 2, joined by " | ". */
const rows = () =>
  [...container.querySelectorAll('.work-list > li')].map((li) =>
    [...li.querySelectorAll('.work-row-link, .work-pill, .work-row-meta > *')].map((part) => part.textContent).join(' | '),
  );
const rowLink = (label: string) =>
  [...container.querySelectorAll<HTMLAnchorElement>('.work-row-link')].find((a) => a.textContent?.startsWith(label))!;
const button = (text: string) => [...container.querySelectorAll('button')].find((b) => b.textContent === text)!;
const position = () => $('.work-pager span')?.textContent;
/** The list page's requests (an open panel's use pages of 100). */
const listCalls = (path: string) =>
  api.fetch.mock.calls.map(([url]) => url as string).filter((url) => url.startsWith(`/api/work/${path}?`) && url.endsWith('size=20'));
const lastCall = (path: string) => listCalls(path).at(-1);

async function click(element: Element) {
  await act(async () => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
  });
  await settle();
}

/** Picks an option the way React notices it. */
async function choose(label: string, value: string) {
  const select = [...container.querySelectorAll('label')].find((l) => l.textContent?.startsWith(label))!.querySelector('select')!;
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settle();
}

async function search(text: string) {
  const input = container.querySelector<HTMLInputElement>('input[type="search"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await settle();
}

async function closePanel() {
  await click($('.work-panel-top .icon-button')!);
  await act(() => vi.advanceTimersByTimeAsync(SLIDE_MS));
}

describe('/work/jobs', () => {
  it('lists 20 jobs as MAO orders them, with title, state pill, "#n", project and time', async () => {
    await show(<WorkJobs />);
    expect(lastCall('jobs')).toBe('/api/work/jobs?page=1&size=20');
    expect(rows()).toHaveLength(20);
    expect(rows()[0]).toMatch(/^job #45 Job 45 \| Staged \| #45 \| studio \| 2026-12-17 \d\d:\d\d$/);
    expect(container.querySelector('.work-pill')!.className).toBe('work-pill work-pill--ok');
    expect(rows().slice(1, 7).map((row) => row.split(' | ')[1])).toEqual([
      'In progress', 'In progress', 'Queued', 'Cancelled', 'Blocked', 'Released',
    ]); // checking, running, queued, cancelled, failed, released
    expect(position()).toBe('1 / 3');
  });

  it('pages with Previous and Next', async () => {
    await show(<WorkJobs />);
    expect(button('Previous').disabled).toBe(true);
    await click(button('Next'));
    expect(lastCall('jobs')).toBe('/api/work/jobs?page=2&size=20');
    expect(position()).toBe('2 / 3');
    await click(button('Next'));
    expect(position()).toBe('3 / 3');
    expect(rows()).toHaveLength(5);
    expect(button('Next').disabled).toBe(true);
    await click(button('Previous'));
    expect(lastCall('jobs')).toBe('/api/work/jobs?page=2&size=20');
  });

  it('filters by project, raw MAO state and search, going back to page 1', async () => {
    await show(<WorkJobs />);
    await click(button('Next'));
    await choose('Project', 'mao');
    expect(lastCall('jobs')).toBe('/api/work/jobs?project_id=mao&page=1&size=20');
    await choose('State', 'failed');
    expect(lastCall('jobs')).toBe('/api/work/jobs?state=failed&project_id=mao&page=1&size=20');
    expect(rows().map((row) => row?.slice(0, 7))).toEqual(['job #40', 'job #26', 'job #12']);
    await search('job 2');
    expect(lastCall('jobs')).toBe('/api/work/jobs?state=failed&project_id=mao&q=job+2&page=1&size=20');
    expect(rows()).toHaveLength(1);
    const states = [...container.querySelectorAll('label')].find((l) => l.textContent?.startsWith('State'))!;
    expect([...states.querySelectorAll('option')].map((o) => o.value)).toEqual(['', ...STATES]);
  });

  it('labels its selects, shows a magnifier in the search box and makes Search a primary button', async () => {
    await show(<WorkJobs />);
    const selects = [...container.querySelectorAll('select')];
    expect(selects.map((select) => select.labels[0].querySelector('span')?.textContent)).toEqual(['Project', 'State']);
    const input = container.querySelector('input[type="search"]')!;
    expect(input.parentElement!.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(button('Search').className).toBe('button button--primary');
    expect(button('Search').type).toBe('submit');
    expect(button('Previous').className).toBe('button button--secondary');
  });

  it('limits the search box to 200 characters', async () => {
    await show(<WorkJobs />);
    expect(container.querySelector('input[type="search"]')!.getAttribute('maxlength')).toBe('200');
  });

  it('opens the job panel from a row and keeps the filters, search and page after it closes', async () => {
    await show(<WorkJobs />);
    await choose('Project', 'studio');
    await click(button('Next'));
    await search('job');
    await click(button('Next'));
    const before = lastCall('jobs');
    expect(before).toBe('/api/work/jobs?project_id=studio&q=job&page=2&size=20');
    await click(rowLink('job #5 '));
    expect($('.work-panel-path')?.textContent).toBe('Job #5');
    await closePanel();
    expect($('.work-panel')).toBeNull();
    expect(position()).toBe('2 / 2');
    expect(container.querySelector<HTMLInputElement>('input[type="search"]')!.value).toBe('job');
    expect(container.querySelector<HTMLSelectElement>('select')!.value).toBe('studio');
    expect(lastCall('jobs')).toBe(before);
  });

  it('refreshes the current filters and page every minute with If-None-Match, stops while hidden and shows "Couldn\'t refresh"', async () => {
    let visibility: DocumentVisibilityState = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    await show(<WorkJobs />);
    await choose('State', 'queued');
    const calls = listCalls('jobs').length;
    await act(() => vi.advanceTimersByTimeAsync(REFRESH_MS));
    expect(listCalls('jobs')).toHaveLength(calls + 1);
    const [url, init] = api.fetch.mock.calls.filter(([u]) => (u as string).startsWith('/api/work/jobs?')).at(-1)!;
    expect(url).toBe('/api/work/jobs?state=queued&page=1&size=20');
    expect(new Headers(init.headers).get('if-none-match')).toMatch(/^"/);

    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    await act(() => vi.advanceTimersByTimeAsync(REFRESH_MS * 3));
    expect(listCalls('jobs')).toHaveLength(calls + 1);

    api.fail = true;
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect($('.work-banner')?.textContent).toBe("Couldn't refresh · 10:01");
    expect(rows()).toHaveLength(6);
  });
});

describe('/work/issues', () => {
  it('lists open issues first with title, state pill, "#n", project tags and parent', async () => {
    await show(<WorkIssues />);
    expect(lastCall('issues')).toBe('/api/work/issues?state=open&page=1&size=20');
    expect(rows()).toEqual(['issue #4 Child | Open | #4 | studio | Parent #2', 'issue #2 Parent | Open | #2 | studio | mao']);
    expect(container.querySelector('.work-pill')!.className).toBe('work-pill work-pill--open');
    expect(position()).toBe('1 / 1');
    expect(button('Next').disabled).toBe(true);
  });

  it('filters by state, project, top-level only and search', async () => {
    await show(<WorkIssues />);
    await choose('State', 'closed');
    expect(lastCall('issues')).toBe('/api/work/issues?state=closed&page=1&size=20');
    expect(rows()).toEqual(['issue #3 Done | Closed | #3 | mao']);
    expect(container.querySelector('.work-pill')!.className).toBe('work-pill work-pill--neutral');
    await choose('State', '');
    expect(lastCall('issues')).toBe('/api/work/issues?page=1&size=20');
    await choose('Project', 'studio');
    expect(lastCall('issues')).toBe('/api/work/issues?project_id=studio&page=1&size=20');
    const topLevel = [...container.querySelectorAll('label')].find((l) => l.textContent?.includes('Top-level only'))!.querySelector('input')!;
    await click(topLevel);
    expect(lastCall('issues')).toBe('/api/work/issues?top_level=true&project_id=studio&page=1&size=20');
    expect(rows()).toEqual(['issue #2 Parent | Open | #2 | studio | mao']);
    await search('par');
    expect(lastCall('issues')).toBe('/api/work/issues?top_level=true&project_id=studio&q=par&page=1&size=20');
  });

  it('opens the issue panel from a row and keeps the filters after it closes, writing nothing to the address or storage', async () => {
    const address = window.location.href;
    const history = window.history.length;
    await show(<WorkIssues />);
    await choose('State', '');
    await search('i');
    await click(rowLink('issue #4'));
    expect([...container.querySelectorAll('.work-panel-path a')].map((a) => a.textContent)).toEqual(['Issue #2', 'Issue #4']);
    await closePanel();
    expect(lastCall('issues')).toBe('/api/work/issues?q=i&page=1&size=20');
    expect(rows()).toEqual(['issue #4 Child | Open | #4 | studio | Parent #2']);
    expect(window.location.href).toBe(address);
    expect(window.history.length).toBe(history);
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.length).toBe(0);
  });
});
