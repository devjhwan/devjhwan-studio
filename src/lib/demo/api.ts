/**
 * The /demo stand-in for /api/work: a fetch that answers the loaders' requests
 * from the simulated world, in MAO's shapes, with ETags and 304s. It never
 * reaches the network.
 */

import type { Usage, Bucket, Stats, Unit } from '../work/stats';
import { hash, issueOf, jobOf, random, realOf, type DemoState, type World } from './sim';

const DAY = 86_400_000;

const madrid = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' });

/** The Madrid date of a real time, YYYY-MM-DD. */
export const dayKey = (ms: number) => madrid.format(ms);

const shift = (key: string, days: number) => new Date(Date.parse(`${key}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** The first day of the bucket a day falls in: the day, its Monday or the first of its month. */
export function bucketStart(unit: Unit, key: string): string {
  if (unit === 'day') return key;
  if (unit === 'month') return `${key.slice(0, 7)}-01`;
  return shift(key, -((new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7));
}

/** The starts of the last 30 days, 12 weeks or 12 months up to the one holding `today`, oldest first. */
export function bucketStarts(unit: Unit, today: string): string[] {
  const last = bucketStart(unit, today);
  if (unit === 'day') return Array.from({ length: 30 }, (_, i) => shift(last, i - 29));
  if (unit === 'week') return Array.from({ length: 12 }, (_, i) => shift(last, (i - 11) * 7));
  const [year, month] = last.split('-').map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const m = year * 12 + month - 1 + i - 11;
    return `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}-01`;
  });
}

const usage = (): Usage => ({ input_tokens: 0, output_tokens: 0, cache_write_tokens: 0, cache_read_tokens: 0, cost_usd: 0 });

function addUsage(to: Usage, cost: number, tokens: number[]) {
  to.cost_usd = Math.round((to.cost_usd + cost) * 10_000) / 10_000;
  to.input_tokens += tokens[0];
  to.output_tokens += tokens[1];
  to.cache_write_tokens += tokens[2];
  to.cache_read_tokens += tokens[3];
}

const tokensOf = (cost: number) => {
  const total = Math.round(cost * 10_000);
  return [Math.round(total * 0.1), Math.round(total * 0.25), Math.round(total * 0.65), total * 18];
};

/**
 * GET /stats: made-up history for the days before the demo started, with the
 * world's own jobs on top, so today's numbers move as jobs run.
 */
export function statsOf(state: DemoState, world: World, unit: Unit, project: string): Stats {
  const today = dayKey(state.start);
  const starts = bucketStarts(unit, dayKey(realOf(state, world.now)));
  const buckets = new Map<string, Bucket>(
    starts.map((start) => [
      start,
      { start, jobs: { registered: 0, released: 0 }, minutes: { waiting: 0, working: 0, attacking: 0, total: 0 }, usage: { implement: usage(), qa: usage() } },
    ]),
  );
  const projects = world.projects.filter((p) => !project || p.id === project).map((p) => p.id);

  // History: each project's days before the start, from the seed.
  const first = starts[0];
  for (let day = first; day < today; day = shift(day, 1)) {
    const bucket = buckets.get(bucketStart(unit, day));
    if (!bucket) continue;
    for (const id of projects) {
      const rnd = random(hash(state.seed, `${id}/${day}`));
      const weekend = new Date(`${day}T00:00:00Z`).getUTCDay() % 6 === 0;
      const registered = Math.floor(rnd() * (weekend ? 1.4 : 3.2));
      const released = Math.max(0, registered - (rnd() < 0.2 ? 1 : 0));
      bucket.jobs.registered += registered;
      bucket.jobs.released += released;
      for (let i = 0; i < registered; i++) {
        const implement = 0.6 + rnd() * 1.6;
        const qa = 0.3 + rnd() * 0.6;
        addUsage(bucket.usage.implement, implement, tokensOf(implement));
        addUsage(bucket.usage.qa, qa, tokensOf(qa));
        bucket.minutes.waiting += Math.round(3 + rnd() * 17);
        bucket.minutes.working += Math.round(15 + rnd() * 30);
        bucket.minutes.attacking += Math.round(5 + rnd() * 10);
      }
    }
  }

  // The world's jobs: registered, released and session costs where they happened.
  const at = (ms: number) => buckets.get(bucketStart(unit, dayKey(ms)));
  for (const item of world.history) {
    if (!projects.includes(item.job.project_id)) continue;
    const registered = at(item.registered);
    if (registered) {
      registered.jobs.registered += 1;
      registered.minutes.waiting += item.minutes.waiting;
      registered.minutes.working += item.minutes.working;
      registered.minutes.attacking += item.minutes.attacking;
    }
    const released = item.released === null ? undefined : at(item.released);
    if (released) released.jobs.released += 1;
    for (const session of item.sessions) {
      const bucket = at(session.at);
      if (bucket) addUsage(session.kind === 'qa' ? bucket.usage.qa : bucket.usage.implement, session.cost, session.tokens);
    }
  }

  const round = (n: number) => Math.round(n * 10) / 10;
  return {
    unit,
    project_id: project || null,
    buckets: [...buckets.values()].map((b) => {
      const minutes = { waiting: round(b.minutes.waiting), working: round(b.minutes.working), attacking: round(b.minutes.attacking), total: 0 };
      minutes.total = round(minutes.waiting + minutes.working + minutes.attacking);
      return { ...b, minutes };
    }),
  };
}

/** An ETag for a body: a hash of its text. */
const etagOf = (body: string) => `"${hash(0, body).toString(16)}-${body.length.toString(16)}"`;

function json(body: unknown, ifNoneMatch: string | null): Response {
  const text = JSON.stringify(body);
  const etag = etagOf(text);
  if (ifNoneMatch === etag) return new Response(null, { status: 304, headers: { etag } });
  return new Response(text, { status: 200, headers: { etag, 'content-type': 'application/json' } });
}

const notFound = () =>
  new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'not found' } }), {
    status: 404,
    headers: { 'content-type': 'application/json' },
  });

/** One page of a list, newest (highest id) first, as MAO pages it. */
function page<T extends { id: number }>(items: T[], query: URLSearchParams) {
  const number = Math.max(1, Number(query.get('page')) || 1);
  const size = Math.min(100, Math.max(1, Number(query.get('size')) || 20));
  const sorted = [...items].sort((a, b) => b.id - a.id);
  const contents = sorted.slice((number - 1) * size, number * size);
  return {
    contents, page: number, size, content_length: contents.length, total_length: sorted.length,
    total_pages: Math.ceil(sorted.length / size),
  };
}

const matches = (q: string, ...texts: string[]) =>
  !q || texts.some((text) => text.toLowerCase().includes(q.toLowerCase()));

/** The answer to one GET of /api/work/...: MAO's body, a 304 when `ifNoneMatch` still holds, or a 404. */
export function answer(state: DemoState, world: World, url: URL, ifNoneMatch: string | null): Response {
  const path = url.pathname.replace(/^\/api\/work\//, '');
  const query = url.searchParams;
  const param = (name: string) => query.get(name) ?? '';
  const reply = (body: unknown) => json(body, ifNoneMatch);
  const issue = (id: string) => world.issues.find((item) => String(item.id) === id);
  let m: RegExpExecArray | null;

  if (path === 'projects') return reply(world.projects);
  if (path === 'jobs') {
    const jobs = world.jobs.filter(
      (job) =>
        (!param('state') || job.state === param('state')) &&
        (!param('project_id') || job.project_id === param('project_id')) &&
        (!param('issue_id') || String(job.issue_id) === param('issue_id')) &&
        matches(param('q'), job.title, job.request),
    );
    return reply(page(jobs.map(jobOf), query));
  }
  if (path === 'issues') {
    const issues = world.issues.filter(
      (item) =>
        (!param('state') || item.state === param('state')) &&
        (!param('project_id') || item.project_ids.includes(param('project_id'))) &&
        (!param('parent_id') || String(item.parent_id) === param('parent_id')) &&
        (param('top_level') !== 'true' || item.parent_id === null) &&
        matches(param('q'), item.title, item.body),
    );
    return reply(page(issues.map(issueOf), query));
  }
  if (path === 'stats') {
    const unit = param('unit');
    return reply(statsOf(state, world, unit === 'day' || unit === 'month' ? unit : 'week', param('project_id')));
  }
  if ((m = /^jobs\/(\d+)$/.exec(path))) {
    const job = world.jobs.find((j) => String(j.id) === m![1]);
    return job ? reply(job) : notFound();
  }
  if ((m = /^issues\/(\d+)$/.exec(path))) {
    const found = issue(m[1]);
    return found ? reply(found) : notFound();
  }
  if ((m = /^issues\/(\d+)\/revisions(?:\/(\d+))?$/.exec(path))) {
    const versions = world.revisions.get(Number(m[1]));
    if (!versions) return notFound();
    if (m[2] === undefined) return reply(versions.map(({ body: _, ...summary }) => summary));
    const revision = versions.find((r) => String(r.id) === m![2]);
    return revision ? reply(revision) : notFound();
  }
  return notFound();
}
