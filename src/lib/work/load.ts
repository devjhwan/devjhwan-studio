/** Fetches the lists /work needs from /api/work, every page, with If-None-Match. */

import type { Issue, Job, Project } from './board';

export interface WorkData {
  jobs: Job[];
  issues: Issue[];
  projects: Project[];
}

interface Page<T> {
  contents: T[];
  total_pages: number;
}

/** Job states the columns use; staged for Release PRs, the rest for labels. */
const JOB_STATES = ['running', 'checking', 'queued', 'failed', 'staged'];
const SIZE = 100;

/**
 * Returns a function that loads every list. It resolves to the new data, or to
 * null when every list answered 304 (nothing changed); it rejects if any
 * request fails.
 */
export function createLoader(fetch: typeof globalThis.fetch): () => Promise<WorkData | null> {
  let cache = new Map<string, { etag: string; body: unknown }>();

  return async function load() {
    const next = new Map<string, { etag: string; body: unknown }>();
    let changed = false;

    async function get<T>(url: string): Promise<T> {
      const cached = cache.get(url);
      const response = await fetch(url, {
        headers: cached ? { 'if-none-match': cached.etag } : {},
        cache: 'no-store',
      });
      let body: unknown;
      if (response.status === 304 && cached) {
        body = cached.body;
      } else if (response.status === 200) {
        body = await response.json();
        changed = true;
      } else {
        throw new Error(`GET ${url} answered ${response.status}`);
      }
      const etag = response.headers.get('etag') ?? cached?.etag;
      if (etag) next.set(url, { etag, body });
      return body as T;
    }

    async function all<T>(path: string, query: Record<string, string>): Promise<T[]> {
      const url = (page: number) =>
        `/api/work/${path}?${new URLSearchParams({ ...query, page: String(page), size: String(SIZE) })}`;
      const first = await get<Page<T>>(url(1));
      const rest = await Promise.all(
        Array.from({ length: Math.max(0, first.total_pages - 1) }, (_, i) => get<Page<T>>(url(i + 2))),
      );
      return [first, ...rest].flatMap((page) => page.contents);
    }

    const [jobLists, issues, projects] = await Promise.all([
      Promise.all(JOB_STATES.map((state) => all<Job>('jobs', { state }))),
      all<Issue>('issues', { state: 'open' }),
      get<Project[]>('/api/work/projects'),
    ]);
    const hadData = cache.size > 0;
    cache = next;
    return changed || !hadData ? { jobs: jobLists.flat(), issues, projects } : null;
  };
}
