// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Issue, IssueDetail, Job, JobDetail, Project } from '../lib/work/board';
import { REFRESH_MS } from '../lib/work/refresh';
import WorkBoard from './WorkBoard';
import WorkDetailPage from './WorkDetailPage';
import { SLIDE_MS } from './WorkPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const AT = '2026-12-17T09:00:00Z';
const projects: Project[] = [{ id: 'studio', name: 'Studio', repo: 'devjhwan/devjhwan-studio', description: '', qa: false }];

function job(fields: Partial<Job>): Job {
  return { id: 1, project_id: 'studio', title: 'A job', state: 'queued', detail: '', release_pr: null, issue_id: null, stage: 'implement', updated_at: AT, ...fields };
}
function jobDetail(fields: Partial<JobDetail>): JobDetail {
  return { ...job({}), request: 'r', criteria: ['c'], depends: [], revises: null, revised_by: [], created_at: AT, runs: [], events: [], ...fields };
}
function issue(fields: Partial<Issue>): Issue {
  return { id: 1, title: 'An issue', project_ids: ['studio'], parent_id: null, state: 'open', updated_at: AT, ...fields };
}
function issueDetail(fields: Partial<IssueDetail>): IssueDetail {
  return { ...issue({}), body: '', close_reason: null, closed_at: null, created_at: AT, events: [], ...fields };
}
const page = (contents: unknown[]) => ({ contents, total_pages: contents.length ? 1 : 0 });

/** The MAO data behind the fake /api/work. */
const JOBS = {
  35: jobDetail({ id: 35, title: 'Panels', state: 'running', issue_id: 15 }),
  36: jobDetail({ id: 36, title: 'Unlinked', state: 'queued' }),
  37: jobDetail({ id: 37, title: 'Staged', state: 'staged', release_pr: 9 }),
};
const ISSUES = {
  12: issueDetail({ id: 12, title: 'Parent' }),
  15: issueDetail({ id: 15, title: 'Work screen', parent_id: 12 }),
};

/** A fake /api/work answering from JOBS and ISSUES, with ETags and 304s; `fail` makes every request answer 502. */
function fakeApi() {
  const api = { fail: false, gone: new Set<string>(), fetch: vi.fn() };
  api.fetch.mockImplementation(async (input: string, init: RequestInit) => {
    if (api.fail) return new Response('', { status: 502 });
    const url = new URL(input, 'https://studio.example');
    const q = url.searchParams;
    const path = url.pathname.replace('/api/work/', '');
    let body: unknown;
    const id = /^(jobs|issues)\/(\d+)$/.exec(path);
    if (id) {
      if (api.gone.has(path)) return new Response('', { status: 404 });
      body = (id[1] === 'jobs' ? JOBS : ISSUES)[Number(id[2]) as never];
      if (!body) return new Response('', { status: 404 });
    } else if (path === 'projects') {
      body = projects;
    } else if (path === 'stats') {
      body = { unit: q.get('unit'), project_id: q.get('project_id'), buckets: [] };
    } else if (path === 'jobs') {
      body = page(Object.values(JOBS).filter((j) =>
        (!q.has('state') || j.state === q.get('state')) && (!q.has('issue_id') || String(j.issue_id) === q.get('issue_id'))));
    } else {
      body = page(Object.values(ISSUES).filter((i) =>
        (!q.has('state') || i.state === q.get('state')) && (!q.has('parent_id') || String(i.parent_id) === q.get('parent_id'))));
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
let wide: boolean;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: new Date('2026-12-17T10:00:00Z') });
  api = fakeApi();
  vi.stubGlobal('fetch', api.fetch);
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
  wide = true;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 768px)' && wide,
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
const panel = () => $('.work-panel');
/** The first row link to a job or issue named like "job #35". */
const rowLink = (name: string) => {
  const [kind, id] = name.split(' #');
  return [...container.querySelectorAll<HTMLAnchorElement>('.work-row-link')].find(
    (a) => a.getAttribute('href') === `/work/${kind}s/${id}`,
  )!;
};

/** Clicks like a person: returns whether the browser would have followed the link (jsdom cannot navigate). */
async function click(element: Element, init: MouseEventInit = {}) {
  let followed = false;
  const record = (event: Event) => {
    followed = !event.defaultPrevented;
    event.preventDefault();
  };
  document.addEventListener('click', record);
  await act(async () => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init }));
  });
  document.removeEventListener('click', record);
  await settle();
  return followed;
}

/** The path's chips, joined by " > " where the chevrons are. */
const pathText = () => [...panel()!.querySelectorAll('.work-panel-path a')].map((a) => a.textContent).join(' > ');
const pathLinks = () => [...panel()!.querySelectorAll<HTMLAnchorElement>('.work-panel-path a')].map((a) => a.getAttribute('href'));

/** The links in a panel's top bar: only the path, no "Open page". */
const topLinks = (top: Element) => [...top.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]);

describe('panels on the first screen', () => {
  it.each([
    ['job #35', 'Issue #15 > Job #35', ['/work/issues/15', '/work/jobs/35'], 'Panels'],
    ['job #36', 'Job #36', ['/work/jobs/36'], 'Unlinked'],
    ['job #37', 'Job #37', ['/work/jobs/37'], 'Staged'],
    ['issue #15', 'Issue #12 > Issue #15', ['/work/issues/12', '/work/issues/15'], 'Work screen'],
    ['issue #12', 'Issue #12', ['/work/issues/12'], 'Parent'],
  ])('opens %s in a panel without leaving the screen, with the path %s', async (row, path, links, title) => {
    await show(<WorkBoard />);
    expect(await click(rowLink(row))).toBe(false);
    expect(panel()).not.toBeNull();
    expect(pathText()).toBe(path);
    expect(pathLinks()).toEqual(links);
    expect(panel()!.querySelector('h2')?.textContent).toBe(title);
    expect(panel()!.querySelector('.work-detail')!.textContent).not.toContain(row); // only the path names it
    expect(container.textContent).toContain('Active jobs'); // the screen stays
  });

  it('shows the path as chips joined by hidden chevrons, the last one the current page', async () => {
    await show(<WorkBoard />);
    await click(rowLink('job #35'));
    expect(panel()!.getAttribute('aria-label')).toBe('issue #15 > job #35');
    const nav = panel()!.querySelector('nav.work-panel-path')!;
    expect(nav.getAttribute('aria-label')).toBe('Path');
    expect([...nav.children].map((child) => [child.tagName.toLowerCase(), child.getAttribute('class')])).toEqual([
      ['a', 'work-panel-path-chip'],
      ['svg', 'icon work-panel-path-sep'],
      ['a', 'work-panel-path-chip'],
    ]);
    const [issue, sep, job] = [...nav.children];
    expect(sep.getAttribute('data-icon')).toBe('chevron-right');
    expect(sep.getAttribute('aria-hidden')).toBe('true');
    expect(issue.hasAttribute('aria-current')).toBe(false);
    expect(job.getAttribute('aria-current')).toBe('page');
    expect(job.innerHTML).toBe('Job <span class="work-panel-path-number">#35</span>');
    expect(nav.textContent).not.toContain('>');
  });

  it('lets a click with a modifier key follow the link', async () => {
    await show(<WorkBoard />);
    expect(await click(rowLink('job #35'), { ctrlKey: true })).toBe(true);
    expect(panel()).toBeNull();
  });

  it('slides in from the right at 768px and wider, with ">" at its top left that slides it out', async () => {
    await show(<WorkBoard />);
    await click(rowLink('job #35'));
    expect(panel()!.className).toBe('work-panel work-panel--side');
    expect($('.work-panel-backdrop')).toBeNull();
    const top = panel()!.querySelector('.work-panel-top')!;
    expect(top.firstElementChild?.className).toBe('icon-button icon-button--outlined');
    expect(top.firstElementChild?.querySelector('svg')?.dataset.icon).toBe('chevron-right');
    expect(top.firstElementChild?.getAttribute('aria-label')).toBe('Close');
    expect(topLinks(top)).toEqual([['Issue #15', '/work/issues/15'], ['Job #35', '/work/jobs/35']]);
    expect(top.textContent).not.toContain('Open page');
    await click(top.firstElementChild!);
    expect(panel()!.className).toContain('is-closing');
    await act(() => vi.advanceTimersByTimeAsync(SLIDE_MS));
    expect(panel()).toBeNull();
  });

  it('is a popup below 768px, with an X at its top right that closes it', async () => {
    wide = false;
    await show(<WorkBoard />);
    await click(rowLink('job #35'));
    expect(panel()!.className).toBe('work-panel work-panel--popup');
    expect($('.work-panel-backdrop')).not.toBeNull();
    const top = panel()!.querySelector('.work-panel-top')!;
    expect(top.lastElementChild?.className).toBe('icon-button icon-button--outlined');
    expect(top.lastElementChild?.querySelector('svg')?.dataset.icon).toBe('close');
    expect(top.lastElementChild?.getAttribute('aria-label')).toBe('Close');
    expect(topLinks(top)).toEqual([['Issue #15', '/work/issues/15'], ['Job #35', '/work/jobs/35']]);
    expect(top.textContent).not.toContain('Open page');
    await click(top.lastElementChild!);
    expect(panel()).toBeNull();
  });

  it('closes on Escape', async () => {
    wide = false;
    await show(<WorkBoard />);
    await click(rowLink('issue #15'));
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(panel()).toBeNull();
  });

  it('replaces the panel when another row is clicked', async () => {
    await show(<WorkBoard />);
    await click(rowLink('job #35'));
    await click(rowLink('issue #12'));
    expect(container.querySelectorAll('.work-panel')).toHaveLength(1);
    expect(pathText()).toBe('Issue #12');
  });

  it('never stacks panels: rows and links inside a panel go to the detail page', async () => {
    await show(<WorkBoard />);
    await click(rowLink('issue #15'));
    const inner = [...panel()!.querySelectorAll<HTMLAnchorElement>('.work-row-link')];
    expect(inner.map((a) => a.getAttribute('href'))).toEqual(['/work/jobs/35']);
    expect(await click(inner[0])).toBe(true);
    expect(pathText()).toBe('Issue #12 > Issue #15');
    const links = [...panel()!.querySelectorAll<HTMLAnchorElement>('a')].map((a) => a.getAttribute('href'));
    expect(links.every((href) => href?.startsWith('/work/'))).toBe(true);
  });

  it('shows "job #n not found" when MAO no longer has the job', async () => {
    await show(<WorkBoard />);
    api.gone.add('jobs/36');
    await click(rowLink('job #36'));
    expect(panel()!.textContent).toBe('Job #36job #36 not found');
  });
});

describe('panels on detail pages', () => {
  it.each([
    ['job', '35', 'job #35'],
    ['issue', '15', 'issue #15'],
  ] as const)('shows no "%s #n" line under the title on its page', async (kind, id, name) => {
    await show(<WorkDetailPage kind={kind} id={id} />);
    expect($('.work-detail h2')).not.toBeNull();
    expect($('.work-detail')!.textContent).not.toContain(name);
  });

  it("opens an issue page's child issue rows in a panel", async () => {
    await show(<WorkDetailPage kind="issue" id="12" />);
    expect(await click(rowLink('issue #15'))).toBe(false);
    expect(pathText()).toBe('Issue #12 > Issue #15');
  });

  it("opens an issue page's linked job rows in a panel; its summary links go straight to other pages", async () => {
    await show(<WorkDetailPage kind="issue" id="15" />);
    expect(await click(rowLink('job #35'))).toBe(false);
    expect(pathText()).toBe('Issue #15 > Job #35');
    const parent = [...container.querySelectorAll<HTMLAnchorElement>('a')].find((a) => a.getAttribute('href') === '/work/issues/12')!;
    expect(await click(parent)).toBe(true);
  });

  it("opens a project page's job and issue rows in a panel", async () => {
    await show(<WorkDetailPage kind="project" id="studio" />);
    await click(rowLink('job #37'));
    expect(pathText()).toBe('Job #37');
    await click(rowLink('issue #15'));
    expect(pathText()).toBe('Issue #12 > Issue #15');
  });

  it('shows "Show all" for the full event list on a job page', async () => {
    JOBS[35].events = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, item_type: 'job' as const, item_id: '35', action: `e${i + 1}`, detail: '', actor: 'system', at: AT }));
    try {
      await show(<WorkDetailPage kind="job" id="35" />);
      const events = () => container.querySelectorAll('.work-section:last-child li').length;
      expect(events()).toBe(10);
      await click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Show all')!);
      expect(events()).toBe(12);
      expect(container.textContent).not.toContain('Show all');
    } finally {
      JOBS[35].events = [];
    }
  });
});

describe('issue descriptions', () => {
  /** jsdom lays nothing out: a description is as tall as 20px a line. */
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return (this.textContent ?? '').split('\n').length * 20;
    });
  });
  afterEach(() => vi.restoreAllMocks());

  const fold = () => $('.work-fold');
  const button = () => [...container.querySelectorAll('button')].find((b) => /^Show (more|less)$/.test(b.textContent!));

  it('cuts a description taller than 180px with "Show more", and "Show less" folds it again', async () => {
    ISSUES[12].body = Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n');
    try {
      await show(<WorkDetailPage kind="issue" id="12" />);
      expect(fold()!.className).toBe('work-fold is-folded');
      expect(button()!.textContent).toBe('Show more');
      expect(button()!.getAttribute('aria-expanded')).toBe('false');
      await click(button()!);
      expect(fold()!.className).toBe('work-fold');
      expect(button()!.textContent).toBe('Show less');
      expect(button()!.getAttribute('aria-expanded')).toBe('true');
      await click(button()!);
      expect(fold()!.className).toBe('work-fold is-folded');
      expect(button()!.textContent).toBe('Show more');
    } finally {
      ISSUES[12].body = '';
    }
  });

  it('shows a short description whole, without a button', async () => {
    ISSUES[12].body = 'one line\ntwo lines';
    try {
      await show(<WorkDetailPage kind="issue" id="12" />);
      expect(fold()!.className).toBe('work-fold');
      expect(button()).toBeUndefined();
    } finally {
      ISSUES[12].body = '';
    }
  });
});

describe('refresh of detail pages and panels', () => {
  it('refreshes a panel every minute with If-None-Match and shows "Couldn\'t refresh" when it fails', async () => {
    await show(<WorkBoard />);
    await click(rowLink('job #35'));
    const detailCalls = () => api.fetch.mock.calls.filter(([url]) => url === '/api/work/jobs/35');
    expect(detailCalls()).toHaveLength(1);
    await act(() => vi.advanceTimersByTimeAsync(REFRESH_MS));
    expect(detailCalls()).toHaveLength(2);
    expect(new Headers(detailCalls()[1][1].headers).get('if-none-match')).toMatch(/^"/);
    api.fail = true;
    await act(() => vi.advanceTimersByTimeAsync(REFRESH_MS));
    expect(panel()!.querySelector('.work-banner')?.textContent).toBe("Couldn't refresh · 10:01");
    expect(panel()!.querySelector('h2')?.textContent).toBe('Panels');
  });

  it('stops while the tab is hidden', async () => {
    let state: DocumentVisibilityState = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => state);
    await show(<WorkDetailPage kind="issue" id="15" />);
    const calls = () => api.fetch.mock.calls.filter(([url]) => url === '/api/work/issues/15').length;
    expect(calls()).toBe(1);
    state = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    await act(() => vi.advanceTimersByTimeAsync(REFRESH_MS * 3));
    expect(calls()).toBe(1);
    state = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(calls()).toBe(2);
  });

  it('shows "issue #n not found" on a page for an unknown id', async () => {
    await show(<WorkDetailPage kind="issue" id="404" />);
    expect(container.textContent).toBe('issue #404 not found');
  });
});
