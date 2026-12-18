/**
 * The /api/work relay: forwards read-only requests (three lists, one job, one
 * issue and its body revisions, the stats) to MAO with the Worker's read token. Nothing else of the visitor's
 * request reaches MAO.
 */

export const MAO_URL = 'https://mao-server.onrender.com';

/**
 * /api/work/jobs, /issues, /projects, /stats, /jobs/{id}, /issues/{id}, /issues/{id}/revisions and
 * /issues/{id}/revisions/{rev}, every id digits only.
 */
const PATH = /^\/api\/work\/(?:jobs|issues|projects|stats|jobs\/\d+|issues\/\d+(?:\/revisions(?:\/\d+)?)?)$/;
const DIGITS = /^\d+$/;
type Params = Record<string, (value: string) => boolean>;
/** The query parameters passed on to the lists, each with the form its values must have; other values are dropped. */
const PARAMS: Params = {
  state: () => true,
  page: () => true,
  size: () => true,
  project_id: () => true,
  q: (value) => value.length <= 200,
  parent_id: (value) => DIGITS.test(value),
  issue_id: (value) => DIGITS.test(value),
  top_level: (value) => value === 'true' || value === 'false',
};
/** The only query parameters passed on to /stats. */
const STATS_PARAMS: Params = {
  unit: (value) => value === 'day' || value === 'week' || value === 'month',
  project_id: PARAMS.project_id,
};
/** One answer for every MAO failure, so visitors cannot tell the causes apart. */
const UNAVAILABLE = 'The work server is unavailable.';
const NOT_FOUND = { message: 'Not found' };

export interface RelayOptions {
  /** The read-scope MAO token (the MAO_READ_TOKEN secret). */
  token: string | undefined;
  fetch: typeof fetch;
  /** Where the cause of a 502 goes; never given the token. */
  log: (message: string) => void;
}

function json(status: number, body: object, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });
}

export async function relay(request: Request, { token, fetch, log }: RelayOptions): Promise<Response> {
  const url = new URL(request.url);
  if (!PATH.test(url.pathname)) return json(404, NOT_FOUND);
  if (request.method !== 'GET') return json(405, { message: 'Method not allowed' }, { allow: 'GET' });

  const target = new URL(url.pathname.slice('/api/work'.length), MAO_URL);
  const params = url.pathname === '/api/work/stats' ? STATS_PARAMS : PARAMS;
  for (const [name, valid] of Object.entries(params)) {
    for (const value of url.searchParams.getAll(name)) if (valid(value)) target.searchParams.append(name, value);
  }
  if (!token) {
    log('work relay: MAO_READ_TOKEN is not set');
    return json(502, { message: UNAVAILABLE });
  }

  // A fresh header set: the visitor's Authorization, cookies and Access headers are never forwarded.
  const headers = new Headers({ accept: 'application/json', authorization: `Bearer ${token}` });
  const ifNoneMatch = request.headers.get('if-none-match');
  if (ifNoneMatch) headers.set('if-none-match', ifNoneMatch);

  let answer: Response;
  try {
    answer = await fetch(target, { headers });
  } catch (error) {
    log(`work relay: MAO did not respond to GET ${target.pathname}: ${error instanceof Error ? error.message : 'unknown error'}`);
    return json(502, { message: UNAVAILABLE });
  }
  if (answer.status === 404) return json(404, NOT_FOUND);
  if (answer.status !== 200 && answer.status !== 304) {
    log(`work relay: MAO answered ${answer.status} to GET ${target.pathname}`);
    return json(502, { message: UNAVAILABLE });
  }
  const etag = answer.headers.get('etag');
  return new Response(answer.status === 304 ? null : answer.body, {
    status: answer.status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      ...(etag ? { etag } : {}),
    },
  });
}
