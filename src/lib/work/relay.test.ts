import { describe, expect, it, vi } from 'vitest';
import { MAO_URL, relay } from './relay';

const TOKEN = 'mao-read-secret';

function setup(answer: () => Promise<Response> = async () => Response.json([], { headers: { etag: '"abc"' } })) {
  const fetch = vi.fn((_url: URL, _init: RequestInit) => answer());
  const log = vi.fn();
  const call = (path: string, init?: RequestInit) =>
    relay(new Request(`https://studio.example${path}`, init), { token: TOKEN, fetch: fetch as unknown as typeof globalThis.fetch, log });
  const sent = () => {
    const [url, init] = fetch.mock.calls[0];
    return { url: String(url), headers: new Headers(init.headers) };
  };
  return { fetch, log, call, sent };
}

describe('relay', () => {
  it.each(['jobs', 'issues', 'projects'])('relays GET /api/work/%s to MAO', async (path) => {
    const { call, sent } = setup();
    const response = await call(`/api/work/${path}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([]);
    expect(response.headers.get('etag')).toBe('"abc"');
    expect(sent().url).toBe(`${MAO_URL}/${path}`);
  });

  it.each(['jobs/35', 'issues/12', 'issues/12/revisions', 'issues/12/revisions/40'])('relays GET /api/work/%s to MAO', async (path) => {
    const { call, sent } = setup(async () => Response.json({ id: 1 }, { headers: { etag: '"abc"' } }));
    const response = await call(`/api/work/${path}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: 1 });
    expect(sent().url).toBe(`${MAO_URL}/${path}`);
  });

  it.each([
    '/api/work', '/api/work/', '/api/work/runs', '/api/work/jobs/', '/api/work/Jobs',
    '/api/work/jobs/abc', '/api/work/jobs/-1', '/api/work/jobs/1.5', '/api/work/jobs/1%20', '/api/work/jobs/1/runs',
    '/api/work/issues/x1', '/api/work/projects/studio', '/api/work/projects/studio/results', '/api/work/stats/', '/api/work/stats/week',
    '/api/work/auth/tokens',
    '/api/work/issues/revisions', '/api/work/issues/x/revisions', '/api/work/issues/12/revisions/',
    '/api/work/issues/12/revisions/a', '/api/work/issues/12/revisions/-1', '/api/work/issues/12/revisions/1.5',
    '/api/work/issues/12/revisions/4/body', '/api/work/issues/12/revisions/4/5', '/api/work/issues/12/Revisions',
    '/api/work/issues/12/history', '/api/work/jobs/35/revisions', '/api/work/jobs/35/revisions/1',
  ])(
    'answers 404 for %s without calling MAO',
    async (path) => {
      const { call, fetch } = setup();
      expect((await call(path)).status).toBe(404);
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it.each(['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'])('answers 405 for %s', async (method) => {
    const { call, fetch } = setup();
    const response = await call('/api/work/jobs', { method });
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('forwards only state, page, size, project_id, q, parent_id, issue_id and top_level', async () => {
    const { call, sent } = setup();
    await call(
      '/api/work/issues?state=open&page=2&size=100&project_id=studio&q=work%20screen&parent_id=12&issue_id=15&top_level=true&token=x&id=3',
    );
    const url = new URL(sent().url);
    expect([...url.searchParams]).toEqual([
      ['state', 'open'],
      ['page', '2'],
      ['size', '100'],
      ['project_id', 'studio'],
      ['q', 'work screen'],
      ['parent_id', '12'],
      ['issue_id', '15'],
      ['top_level', 'true'],
    ]);
  });

  it('relays GET /api/work/stats with only unit and project_id', async () => {
    const { call, sent } = setup(async () => Response.json({ buckets: [] }));
    const response = await call('/api/work/stats?unit=week&project_id=studio&state=open&page=2&size=5&q=x&token=x');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ buckets: [] });
    expect(sent().url).toBe(`${MAO_URL}/stats?unit=week&project_id=studio`);
  });

  it('passes only day, week or month as the unit, and the unit to no list', async () => {
    const { call, sent, fetch } = setup();
    await call('/api/work/stats?unit=year&unit=Day&unit=day&unit=month');
    expect(sent().url).toBe(`${MAO_URL}/stats?unit=day&unit=month`);
    await call('/api/work/jobs?unit=week');
    expect(String(fetch.mock.calls[1][0])).toBe(`${MAO_URL}/jobs`);
  });

  it('drops q, parent_id, issue_id and top_level values not in their form', async () => {
    const { call, sent } = setup();
    const long = 'x'.repeat(201);
    await call(
      `/api/work/jobs?q=${long}&q=${'y'.repeat(200)}&parent_id=1a&parent_id=-1&issue_id=&issue_id=2.0&issue_id=7&top_level=1&top_level=TRUE&top_level=false`,
    );
    const url = new URL(sent().url);
    expect([...url.searchParams]).toEqual([
      ['q', 'y'.repeat(200)],
      ['issue_id', '7'],
      ['top_level', 'false'],
    ]);
  });

  it.each(['jobs/999', 'issues/12/revisions/999'])('passes a MAO 404 for %s back as 404', async (path) => {
    const { call, log } = setup(async () => Response.json({ error: { code: 'NOT_FOUND' } }, { status: 404 }));
    const response = await call(`/api/work/${path}`);
    expect(response.status).toBe(404);
    expect(log).not.toHaveBeenCalled();
  });

  it("replaces the visitor's Authorization with the read token and forwards no other visitor header", async () => {
    const { call, sent } = setup();
    const response = await call('/api/work/issues', {
      headers: { authorization: 'Bearer visitor', cookie: 'CF_Authorization=jwt', 'cf-access-jwt-assertion': 'jwt' },
    });
    const { headers } = sent();
    expect(headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(headers.get('cookie')).toBeNull();
    expect(headers.get('cf-access-jwt-assertion')).toBeNull();
    expect(JSON.stringify([...response.headers])).not.toContain(TOKEN);
  });

  it('forwards If-None-Match and passes a 304 back', async () => {
    const { call, sent } = setup(async () => new Response(null, { status: 304, headers: { etag: '"abc"' } }));
    const response = await call('/api/work/jobs', { headers: { 'if-none-match': 'W/"abc"' } });
    expect(sent().headers.get('if-none-match')).toBe('W/"abc"');
    expect(response.status).toBe(304);
    expect(response.headers.get('etag')).toBe('"abc"');
  });

  // MAO does not respond, MAO rejects the token (401), MAO refuses the token (403).
  const failures: (() => Promise<Response>)[] = [
    () => Promise.reject(new TypeError('fetch failed')),
    async () => Response.json({ detail: 'bad token' }, { status: 401 }),
    async () => Response.json({ detail: 'read scope' }, { status: 403 }),
  ];

  it('answers the same 502 for every MAO failure and logs the cause without the token', async () => {
    const answers = [];
    for (const answer of failures) {
      const { call, log } = setup(answer);
      const response = await call('/api/work/jobs/35');
      answers.push({ status: response.status, body: await response.text() });
      expect(log).toHaveBeenCalledOnce();
      expect(log.mock.calls[0][0]).not.toContain(TOKEN);
    }
    expect(answers[0].status).toBe(502);
    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);
    expect(answers[0].body).not.toContain(TOKEN);
  });
});
