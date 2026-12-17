/**
 * The /api/work relay: forwards three read-only list requests to MAO with the
 * Worker's read token. Nothing else of the visitor's request reaches MAO.
 */

export const MAO_URL = 'https://mao-server.onrender.com';

const PATHS = new Set(['jobs', 'issues', 'projects']);
const PARAMS = ['state', 'page', 'size', 'project_id'];
/** One answer for every MAO failure, so visitors cannot tell the causes apart. */
const UNAVAILABLE = 'The work server is unavailable.';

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
  const match = /^\/api\/work\/([a-z]+)$/.exec(url.pathname);
  if (!match || !PATHS.has(match[1])) return json(404, { message: 'Not found' });
  if (request.method !== 'GET') return json(405, { message: 'Method not allowed' }, { allow: 'GET' });

  const target = new URL(`/${match[1]}`, MAO_URL);
  for (const name of PARAMS) {
    for (const value of url.searchParams.getAll(name)) target.searchParams.append(name, value);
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
