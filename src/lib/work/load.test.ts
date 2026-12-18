import { describe, expect, it, vi } from 'vitest';
import {
  createLoader, issueListQuery, issueLoader, jobListQuery, jobLoader, listLoader, MISSING, projectLoader, revisionLoader, statsLoader,
} from './load';

/**
 * A fake /api/work: pages of `lists[url without page]`, `records[path]` as it
 * is (404 for a record path it lacks), ETag per page, 304 when If-None-Match matches.
 */
function fakeApi(lists: Record<string, unknown[]>, records: Record<string, unknown> = {}) {
  const etags = new Map<string, number>();
  const fetch = vi.fn(async (input: string, init: RequestInit) => {
    const url = new URL(input, 'https://studio.example');
    const page = Number(url.searchParams.get('page') ?? 1);
    url.searchParams.delete('page');
    url.searchParams.delete('size');
    const key = `${url.pathname.replace('/api/work/', '')}${url.search}`;
    if (key.includes('/') && !(key in records)) return Response.json({ message: 'Not found' }, { status: 404 });
    const items = lists[key] ?? [];
    const body = key in records ? records[key] : key === 'projects' ? items : {
      contents: items.slice((page - 1) * 100, page * 100),
      total_pages: Math.ceil(items.length / 100),
    };
    const etag = `"${JSON.stringify(body).length}-${etags.get(key) ?? 0}"`;
    if (new Headers(init.headers).get('if-none-match') === `W/${etag}`) return new Response(null, { status: 304 });
    return Response.json(body, { headers: { etag: `W/${etag}` } });
  });
  return { fetch, bump: (key: string) => etags.set(key, (etags.get(key) ?? 0) + 1) };
}

describe('createLoader', () => {
  it('fetches every page of each job state, the open issues and the projects', async () => {
    const queued = Array.from({ length: 150 }, (_, i) => ({ id: i, state: 'queued' }));
    const { fetch } = fakeApi({
      'jobs?state=queued': queued,
      'jobs?state=failed': [{ id: 500, state: 'failed' }],
      'issues?state=open': [{ id: 1 }],
      projects: [{ id: 'studio' }],
    });
    const data = await createLoader(fetch as never)();
    expect(data?.jobs).toHaveLength(151);
    expect(data?.issues).toEqual([{ id: 1 }]);
    expect(data?.projects).toEqual([{ id: 'studio' }]);
    const urls = fetch.mock.calls.map(([url]) => url);
    expect(urls).toContain('/api/work/jobs?state=queued&page=2&size=100');
    for (const state of ['running', 'checking', 'queued', 'failed', 'staged']) {
      expect(urls).toContain(`/api/work/jobs?state=${state}&page=1&size=100`);
    }
    expect(urls.every((url) => !url.includes('state=released') && !url.includes('state=cancelled'))).toBe(true);
  });

  it('sends the weak ETags back and resolves to null when every list answers 304', async () => {
    const { fetch } = fakeApi({ 'issues?state=open': [{ id: 1 }] });
    const load = createLoader(fetch as never);
    await load();
    fetch.mockClear();
    expect(await load()).toBeNull();
    expect(fetch.mock.calls.every(([, init]) => new Headers(init.headers).get('if-none-match')?.startsWith('W/"'))).toBe(true);
  });

  it('resolves to all lists, cached ones included, when one list changed', async () => {
    const { fetch, bump } = fakeApi({ 'issues?state=open': [{ id: 1 }], 'jobs?state=running': [{ id: 2 }] });
    const load = createLoader(fetch as never);
    await load();
    bump('issues?state=open');
    const data = await load();
    expect(data?.issues).toEqual([{ id: 1 }]);
    expect(data?.jobs).toEqual([{ id: 2 }]);
  });

  it('rejects when a request fails', async () => {
    const load = createLoader((async () => new Response('', { status: 502 })) as never);
    await expect(load()).rejects.toThrow();
  });
});

describe('detail loaders', () => {
  const projects = [{ id: 'studio', name: 'Studio', repo: 'devjhwan/devjhwan-studio', description: '', qa: false }];

  it('loads a job and the projects', async () => {
    const { fetch } = fakeApi({ projects }, { 'jobs/35': { id: 35 } });
    expect(await jobLoader(fetch as never, '35')()).toEqual({ job: { id: 35 }, projects });
    expect(fetch.mock.calls.map(([url]) => url)).toContain('/api/work/jobs/35');
  });

  it('loads an issue, its child issues by parent_id, its jobs by issue_id, the projects and its revisions', async () => {
    const { fetch } = fakeApi(
      { projects, 'issues?parent_id=12': [{ id: 15 }], 'jobs?issue_id=12': [{ id: 35 }] },
      { 'issues/12': { id: 12 }, 'issues/12/revisions': [{ id: 31 }] },
    );
    expect(await issueLoader(fetch as never, '12')()).toEqual({
      issue: { id: 12 }, children: [{ id: 15 }], jobs: [{ id: 35 }], projects, revisions: [{ id: 31 }],
    });
  });

  it('loads an issue with null revisions when its revisions cannot be read', async () => {
    const { fetch } = fakeApi({ projects }, { 'issues/12': { id: 12 } });
    expect(await issueLoader(fetch as never, '12')()).toMatchObject({ issue: { id: 12 }, revisions: null });
  });

  it("loads a project's staged jobs, open issues and newest 10 released and cancelled jobs, and every active job", async () => {
    const { fetch } = fakeApi({
      projects,
      'jobs?state=staged&project_id=studio': [{ id: 1 }],
      'issues?state=open&project_id=studio': [{ id: 2 }],
      'jobs?state=released&project_id=studio': [{ id: 3 }],
      'jobs?state=cancelled&project_id=studio': [{ id: 4 }],
      'jobs?state=running': [{ id: 5 }],
      'jobs?state=failed': [{ id: 6 }],
    }, { 'stats?unit=week&project_id=studio': { unit: 'week', buckets: [] } });
    expect(await projectLoader(fetch as never, 'studio')()).toEqual({
      project: projects[0], staged: [{ id: 1 }], issues: [{ id: 2 }], finished: [{ id: 3 }, { id: 4 }], active: [{ id: 5 }, { id: 6 }],
      stats: { unit: 'week', buckets: [] },
    });
    const urls = fetch.mock.calls.map(([url]) => url);
    expect(urls).toContain('/api/work/jobs?state=released&project_id=studio&page=1&size=10');
    expect(urls).toContain('/api/work/jobs?state=cancelled&project_id=studio&page=1&size=10');
  });

  it("loads a project without its stats when they can't be read", async () => {
    const { fetch } = fakeApi({ projects });
    const failing = (url: string, init: RequestInit) => (url.startsWith('/api/work/stats') ? new Response('', { status: 502 }) : fetch(url, init));
    expect(await projectLoader(failing as never, 'studio')()).toMatchObject({ project: projects[0], stats: null });
  });

  const revisions = [{ id: 3, title: 'a' }, { id: 7, title: 'b' }];
  const records = {
    'issues/12/revisions': revisions,
    'issues/12/revisions/3': { id: 3, body: 'one' },
    'issues/12/revisions/7': { id: 7, body: 'two' },
  };

  it('loads a revision, its place among the revisions and the revision before it', async () => {
    const { fetch } = fakeApi({}, records);
    expect(await revisionLoader(fetch as never, '12', '7')()).toEqual({
      revision: { id: 7, body: 'two' }, position: { k: 2, total: 2, previous: 3 }, previous: { id: 3, body: 'one' },
    });
  });

  it('loads no earlier revision for the first', async () => {
    const { fetch } = fakeApi({}, records);
    expect(await revisionLoader(fetch as never, '12', '3')()).toEqual({
      revision: { id: 3, body: 'one' }, position: { k: 1, total: 2, previous: null }, previous: null,
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("resolves to MISSING for an unknown issue or a revision not in the issue's list", async () => {
    const { fetch } = fakeApi({}, records);
    expect(await revisionLoader(fetch as never, '99', '3')()).toBe(MISSING);
    expect(await revisionLoader(fetch as never, '12', '5')()).toBe(MISSING);
  });

  it('resolves to MISSING for an unknown job, issue or project', async () => {
    const { fetch } = fakeApi({ projects });
    expect(await jobLoader(fetch as never, '999')()).toBe(MISSING);
    expect(await issueLoader(fetch as never, '999')()).toBe(MISSING);
    expect(await projectLoader(fetch as never, 'nope')()).toBe(MISSING);
  });

  it('resolves to null when nothing changed and rejects on any other failure', async () => {
    const { fetch } = fakeApi({ projects }, { 'jobs/35': { id: 35 } });
    const load = jobLoader(fetch as never, '35');
    await load();
    expect(await load()).toBeNull();
    await expect(jobLoader((async () => new Response('', { status: 502 })) as never, '35')()).rejects.toThrow();
  });
});

describe('list pages', () => {
  it('builds the /work/jobs query from the filters, search and page', () => {
    expect(jobListQuery({ project: '', state: '', q: '', page: 1 })).toEqual({ page: '1', size: '20' });
    expect(jobListQuery({ project: 'studio', state: 'failed', q: '  panel ', page: 3 })).toEqual({
      state: 'failed', project_id: 'studio', q: 'panel', page: '3', size: '20',
    });
    expect(jobListQuery({ project: '', state: '', q: 'x'.repeat(250), page: 1 }).q).toHaveLength(200);
  });

  it('builds the /work/issues query from the filters, search and page', () => {
    expect(issueListQuery({ project: '', state: 'open', topLevel: false, q: '', page: 1 })).toEqual({ state: 'open', page: '1', size: '20' });
    expect(issueListQuery({ project: 'mao', state: '', topLevel: true, q: 'relay', page: 2 })).toEqual({
      top_level: 'true', project_id: 'mao', q: 'relay', page: '2', size: '20',
    });
  });

  it('loads one page as MAO orders it, its page count and the projects, then answers null on 304', async () => {
    const projects = [{ id: 'studio' }];
    const { fetch } = fakeApi({ 'jobs?state=queued': [{ id: 9 }, { id: 3 }, { id: 5 }], projects });
    const load = listLoader(fetch as never, 'jobs', { state: 'queued', page: '1', size: '20' });
    expect(await load()).toEqual({ items: [{ id: 9 }, { id: 3 }, { id: 5 }], totalPages: 1, projects });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/work/jobs?state=queued&page=1&size=20', '/api/work/projects']);
    expect(await load()).toBeNull();
  });
});

describe('statsLoader', () => {
  const week = { unit: 'week', buckets: [] };
  const day = { unit: 'day', buckets: [] };
  const projects = [{ id: 'studio' }];

  it("loads the unit's stats, today's for the cost tile and the projects, for one project or all", async () => {
    const { fetch } = fakeApi({ projects }, { 'stats?unit=week&project_id=studio': week, 'stats?unit=day&project_id=studio': day });
    expect(await statsLoader(fetch as never, 'week', 'studio')()).toEqual({ stats: week, today: day, projects });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      '/api/work/stats?unit=week&project_id=studio', '/api/work/stats?unit=day&project_id=studio', '/api/work/projects',
    ]);

    const all = fakeApi({ projects }, { 'stats?unit=month': week, 'stats?unit=day': day });
    await statsLoader(all.fetch as never, 'month', '')();
    expect(all.fetch.mock.calls.map(([url]) => url)).toEqual(['/api/work/stats?unit=month', '/api/work/stats?unit=day', '/api/work/projects']);
  });

  it('asks for the day stats once when the unit is day', async () => {
    const { fetch } = fakeApi({ projects }, { 'stats?unit=day': day });
    expect(await statsLoader(fetch as never, 'day', '')()).toEqual({ stats: day, today: day, projects });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/work/stats?unit=day', '/api/work/projects']);
  });
});
