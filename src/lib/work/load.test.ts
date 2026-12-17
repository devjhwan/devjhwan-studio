import { describe, expect, it, vi } from 'vitest';
import { createLoader } from './load';

/** A fake /api/work: pages of `lists[url without page]`, ETag per page, 304 when If-None-Match matches. */
function fakeApi(lists: Record<string, unknown[]>) {
  const etags = new Map<string, number>();
  const fetch = vi.fn(async (input: string, init: RequestInit) => {
    const url = new URL(input, 'https://studio.example');
    const page = Number(url.searchParams.get('page') ?? 1);
    url.searchParams.delete('page');
    url.searchParams.delete('size');
    const key = `${url.pathname.replace('/api/work/', '')}${url.search}`;
    const items = lists[key] ?? [];
    const body = key === 'projects' ? items : {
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
