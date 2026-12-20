/**
 * The /demo simulation of MAO: projects, issues and jobs that move through
 * queued → implement → CI → QA → staged → released on their own.
 *
 * Nothing is kept but a start time, a seed and the visitor's actions (speed,
 * autopilot, templates). The world at any moment is replayed from those, so
 * leaving a page and coming back neither freezes nor jumps.
 */

import type { Issue, IssueDetail, Job, JobDetail, JobEvent, Project, Revision, Run, Stage } from '../work/board';

export type Speed = 1 | 4;
export type Scenario = 'clean' | 'ci-fail' | 'qa-fail' | 'qa-fail-twice';
export type TemplateId = 'bugfix' | 'feature' | 'security' | 'retry';

export type Action = { at: number } & (
  | { kind: 'speed'; speed: Speed }
  | { kind: 'autopilot'; on: boolean }
  | { kind: 'template'; template: TemplateId }
);

/** What is stored: the real time (ms) the demo started, its random seed and the visitor's actions, oldest first. */
export interface DemoState {
  seed: number;
  start: number;
  actions: Action[];
}

export interface Template {
  id: TemplateId;
  name: string;
  description: string;
  scenario: Scenario;
}

export const TEMPLATES: readonly Template[] = [
  { id: 'bugfix', name: 'Bug fix', description: 'A clean run from implement to release.', scenario: 'clean' },
  { id: 'feature', name: 'New feature', description: 'QA fails once, then a fix session passes it.', scenario: 'qa-fail' },
  { id: 'security', name: 'Security patch', description: 'gitleaks finds a test key in CI, then a fix.', scenario: 'ci-fail' },
  { id: 'retry', name: 'Fail then retry', description: 'QA fails twice before the job is staged.', scenario: 'qa-fail-twice' },
];

/** Autopilot keeps this many jobs in progress or queued. */
export const AUTOPILOT_TARGET = 2;
/** How long autopilot waits, in simulated ms, before it opens an issue for a missing job. */
export const AUTOPILOT_DELAY = 3_000;

// ---------------------------------------------------------------- randomness

/** A small seeded random source (mulberry32): the same seed gives the same numbers. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number from a seed and some text, for a random source of its own per job or per day. */
export function hash(seed: number, text: string): number {
  let h = (seed ^ 0x811c9dc5) >>> 0;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

const pick = <T>(rnd: () => number, list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
const between = (rnd: () => number, low: number, high: number) => low + rnd() * (high - low);

// ---------------------------------------------------------------- time

/** The controls in effect at a real time: the last speed and autopilot actions before it. */
export function controlsAt(state: DemoState, real: number): { speed: Speed; autopilot: boolean } {
  let speed: Speed = 1;
  let autopilot = true;
  for (const action of state.actions) {
    if (action.at > real) break;
    if (action.kind === 'speed') speed = action.speed;
    if (action.kind === 'autopilot') autopilot = action.on;
  }
  return { speed, autopilot };
}

/** The simulated time (ms since the start) at a real time: real time runs `speed` times as fast after each speed action. */
export function virtualOf(state: DemoState, real: number): number {
  let v = 0;
  let from = state.start;
  let speed = 1;
  for (const action of state.actions) {
    if (action.kind !== 'speed' || action.at > real) continue;
    v += (Math.max(action.at, from) - from) * speed;
    from = Math.max(action.at, from);
    speed = action.speed;
  }
  return v + (Math.max(real, from) - from) * speed;
}

/** The real time of a simulated time: the inverse of virtualOf. Before the start both run alike. */
export function realOf(state: DemoState, virtual: number): number {
  if (virtual <= 0) return state.start + virtual;
  let v = 0;
  let from = state.start;
  let speed = 1;
  for (const action of state.actions) {
    if (action.kind !== 'speed') continue;
    const next = v + (Math.max(action.at, from) - from) * speed;
    if (next >= virtual) break;
    v = next;
    from = Math.max(action.at, from);
    speed = action.speed;
  }
  return from + (virtual - v) / speed;
}

// ---------------------------------------------------------------- job scripts

/** One move of a job, `at` simulated ms after it was registered. */
interface Move {
  at: number;
  state: Job['state'];
  stage: Stage;
  detail: string;
  /** An event recorded with the move besides the state's own, before it. */
  before?: { action: string; detail: string };
}

/** A session of a job, from `start` to `end` ms after it was registered. */
interface Session {
  kind: 'implement' | 'qa';
  start: number;
  end: number;
  inputTokens: number;
  outputTokens: number;
  cacheWrite: number;
  cacheRead: number;
  cost: number;
}

interface Script {
  moves: Move[];
  sessions: Session[];
}

const CI_PENDING = 'test: pending, gitleaks: pending';
const QA_CHECKING = 'a QA session is checking it';

/** How long each step takes at 1x, in ms; a job runs about a minute without failures. */
const STEP = { queued: 3_000, implement: 22_000, ci: 8_000, qa: 12_000, resume: 4_000, fix: 12_000, release: 12_000 };

function session(rnd: () => number, kind: Session['kind'], start: number, end: number): Session {
  const cost = kind === 'implement' ? between(rnd, 0.6, 2.2) : between(rnd, 0.3, 0.9);
  const tokens = Math.round(cost * between(rnd, 9_000, 12_000));
  return {
    kind, start, end, cost: Math.round(cost * 10_000) / 10_000,
    inputTokens: Math.round(tokens * 0.1), outputTokens: Math.round(tokens * 0.25),
    cacheWrite: Math.round(tokens * 0.65), cacheRead: Math.round(tokens * 18),
  };
}

/** What a scenario fails, in order. */
const FAILURES: Record<Scenario, ('ci' | 'qa')[]> = {
  clean: [],
  'ci-fail': ['ci'],
  'qa-fail': ['qa'],
  'qa-fail-twice': ['qa', 'qa'],
};

const CI_FAILURE = 'gitleaks: failure (a test key in tests/fixtures/payment.ts)';
const QA_FAILURES = [
  'the QA tests failed: 2 of 14 checks failed (empty cart total)',
  'the QA tests failed: 1 of 9 checks failed (expired session accepted)',
  'the QA tests failed: 3 of 12 checks failed (long titles overflow)',
];

/**
 * The moves of a job of a scenario, each step's length stretched by
 * `scale` and jittered by up to a fifth. With `stop` the job ends there:
 * cancelled, or failed for a person to look at.
 */
function scriptOf(
  scenario: Scenario,
  rnd: () => number,
  scale = 1,
  stop?: { after: Stage; state: 'cancelled' | 'failed'; detail: string },
): Script {
  const length = (step: keyof typeof STEP) => Math.round(STEP[step] * scale * between(rnd, 0.9, 1.1));
  const moves: Move[] = [{ at: 0, state: 'queued', stage: 'implement', detail: '' }];
  const sessions: Session[] = [];
  let t = 0;
  const move = (step: keyof typeof STEP, m: Omit<Move, 'at'>) => {
    t += length(step);
    moves.push({ at: t, ...m });
  };
  const halt = (stage: Stage) => {
    if (stop?.after !== stage) return false;
    t += length('resume');
    moves.push({ at: t, state: stop.state, stage, detail: stop.detail });
    return true;
  };

  move('queued', { state: 'running', stage: 'implement', detail: '' });
  let started = t;
  move('implement', { state: 'checking', stage: 'ci', detail: CI_PENDING });
  sessions.push(session(rnd, 'implement', started, t));
  if (halt('implement')) return { moves, sessions };

  const failures = [...FAILURES[scenario]];
  const fix = () => {
    t += length('resume');
    moves.push({ at: t, state: 'running', stage: 'implement', detail: '', before: { action: 'resumed', detail: 'fix session' } });
    started = t;
    move('fix', { state: 'checking', stage: 'ci', detail: CI_PENDING });
    sessions.push(session(rnd, 'implement', started, t));
  };
  for (;;) {
    if (failures[0] === 'ci') {
      failures.shift();
      move('ci', { state: 'failed', stage: 'ci', detail: CI_FAILURE });
      fix();
      continue;
    }
    move('ci', { state: 'checking', stage: 'qa', detail: QA_CHECKING });
    if (halt('ci')) return { moves, sessions };
    started = t;
    if (failures[0] === 'qa') {
      failures.shift();
      move('qa', { state: 'failed', stage: 'qa', detail: pick(rnd, QA_FAILURES) });
      sessions.push(session(rnd, 'qa', started, t));
      fix();
      continue;
    }
    move('qa', { state: 'staged', stage: 'release', detail: '' });
    sessions.push(session(rnd, 'qa', started, t));
    break;
  }
  if (halt('qa')) return { moves, sessions };
  move('release', { state: 'released', stage: 'done', detail: '' });
  return { moves, sessions };
}

// ---------------------------------------------------------------- seed data

export const PROJECTS: readonly Project[] = [
  { id: 'shop-api', name: 'Shop API', repo: 'example/shop-api', description: 'Orders, carts and payments for a small web shop.', qa: true },
  { id: 'notes-web', name: 'Notes Web', repo: 'example/notes-web', description: 'A note-taking web app with Markdown, tags and search.', qa: true },
  { id: 'auth-service', name: 'Auth Service', repo: 'example/auth-service', description: 'Sign-in, sessions and tokens for the other services.', qa: true },
];

/** A job the world holds: its script, and when (simulated ms) it was registered. */
interface SimJob {
  id: number;
  project: string;
  issue: number | null;
  title: string;
  request: string;
  criteria: string[];
  created: number;
  actor: string;
  script: Script;
  /** Its staging → main pull request once staged. */
  releasePr: number;
  /** Its own pull request's number. */
  pr: number;
}

interface SimIssue {
  id: number;
  title: string;
  body: string;
  projects: string[];
  parent: number | null;
  created: number;
  actor: string;
  /** Later versions of the title and body: when and what. */
  edits: { at: number; title: string; body: string }[];
  /** Closed with the release of this job, if any. */
  closedBy: number | null;
}

const DAY = 86_400_000;
const MINUTE = 60_000;

/** Seeded jobs ran on real timescales: a minute of the demo is about half an hour there. */
const PAST_SCALE = 30;

interface SeedJob {
  project: string;
  issue: number | null;
  title: string;
  scenario: Scenario;
  ago: number;
  stop?: Parameters<typeof scriptOf>[3];
}

const SEED_ISSUES: Omit<SimIssue, 'created' | 'closedBy' | 'edits'>[] = [
  { id: 1, title: 'Checkout flow v2', projects: ['shop-api'], parent: null, actor: 'owner',
    body: 'Rework checkout so that carts, totals and exports agree.\n\n- Correct totals with discounts\n- Order export for accounting' },
  { id: 2, title: 'Cart total rounds wrong with discounts', projects: ['shop-api'], parent: 1, actor: 'owner',
    body: 'A 15% discount on 3 × 9.99 gives 25.47 instead of 25.48.\n\nRound once, at the end.' },
  { id: 3, title: 'Order export as CSV', projects: ['shop-api'], parent: 1, actor: 'owner',
    body: 'Accounting wants a CSV of the orders of a month: date, id, customer, total.' },
  { id: 4, title: 'Search notes by tag', projects: ['notes-web'], parent: null, actor: 'owner',
    body: 'Typing `#tag` in the search box shows only the notes with that tag.' },
  { id: 5, title: 'Dark mode for the editor', projects: ['notes-web'], parent: null, actor: 'owner',
    body: 'The editor follows the device colour scheme.\n\nCode blocks keep enough contrast in both.' },
  { id: 6, title: 'Rotate session tokens on password change', projects: ['auth-service'], parent: null, actor: 'owner',
    body: 'Changing the password ends every other session.' },
  { id: 7, title: 'Rate-limit sign-in attempts', projects: ['auth-service', 'shop-api'], parent: null, actor: 'owner',
    body: 'At most 5 failed sign-ins per account in 15 minutes; then wait.' },
  { id: 8, title: 'Offline drafts', projects: ['notes-web'], parent: null, actor: 'owner',
    body: 'Keep a note being written when the connection drops.' },
];

const SEED_JOBS: SeedJob[] = [
  { project: 'shop-api', issue: null, title: 'Add a health check endpoint', scenario: 'clean', ago: 20 * DAY },
  { project: 'notes-web', issue: null, title: 'Fix note title overflow on phones', scenario: 'clean', ago: 18 * DAY },
  { project: 'shop-api', issue: 2, title: 'Fix cart total rounding with discounts', scenario: 'qa-fail', ago: 16 * DAY },
  { project: 'auth-service', issue: 6, title: 'Rotate session tokens on password change', scenario: 'ci-fail', ago: 14 * DAY },
  { project: 'notes-web', issue: 4, title: 'Add a tag filter to note search', scenario: 'clean', ago: 12 * DAY },
  { project: 'shop-api', issue: 3, title: 'Export all orders as one CSV', scenario: 'clean', ago: 10 * DAY,
    stop: { after: 'implement', state: 'cancelled', detail: 'split into smaller jobs' } },
  { project: 'notes-web', issue: 4, title: 'Index tags for faster search', scenario: 'clean', ago: 9 * DAY },
  { project: 'auth-service', issue: null, title: 'Upgrade password hashing parameters', scenario: 'clean', ago: 7 * DAY },
  { project: 'shop-api', issue: null, title: 'Return 404 for unknown product ids', scenario: 'clean', ago: 5 * DAY },
  { project: 'auth-service', issue: 7, title: 'Rate-limit sign-in attempts per IP', scenario: 'clean', ago: 4 * DAY,
    stop: { after: 'ci', state: 'cancelled', detail: 'replaced by job #12' } },
  { project: 'shop-api', issue: null, title: 'Log failed payment webhooks', scenario: 'clean', ago: 3 * DAY },
  { project: 'auth-service', issue: 7, title: 'Rate-limit sign-in attempts per account', scenario: 'clean', ago: 1 * DAY,
    stop: { after: 'implement', state: 'failed', detail: 'not ready in time: test: failure' } },
  { project: 'notes-web', issue: null, title: 'Speed up the editor first load', scenario: 'qa-fail', ago: 2 * DAY },
  // In progress at the start.
  { project: 'shop-api', issue: 3, title: 'Add order export as CSV', scenario: 'clean', ago: 20_000 },
  { project: 'notes-web', issue: 5, title: 'Add dark mode to the editor', scenario: 'qa-fail', ago: 45_000 },
];

/** The issues and jobs autopilot and the templates open, per project: issue title, job title. */
const IDEAS: Record<string, [string, string][]> = {
  'shop-api': [
    ['Coupons expire at midnight UTC', 'Expire coupons at midnight shop time'],
    ['Refunds for partial orders', 'Add partial refunds'],
    ['Product search ignores accents', 'Match product names without accents'],
    ['Webhook retries pile up', 'Back off webhook retries'],
  ],
  'notes-web': [
    ['Pinned notes', 'Pin notes to the top of the list'],
    ['Export a note as Markdown', 'Add Markdown export'],
    ['Slow list with 5000 notes', 'Virtualise the note list'],
    ['Undo after deleting a note', 'Add undo for deleted notes'],
  ],
  'auth-service': [
    ['Sign in with a one-time link', 'Add email sign-in links'],
    ['Audit log of sign-ins', 'Record sign-ins in an audit log'],
    ['Lock accounts after many resets', 'Limit password resets per day'],
    ['Shorter access tokens', 'Cut access token lifetime to 15 minutes'],
  ],
};

const requestOf = (title: string, issueTitle: string | null) =>
  `## Request\n${title}${issueTitle ? ` for "${issueTitle}"` : ''}.\n\n## Done when\n1. The change works as described\n2. Tests cover it`;

const CRITERIA = ['The change works as described', 'Tests cover it'];

// ---------------------------------------------------------------- the world

export interface World {
  /** The simulated time it shows. */
  now: number;
  projects: readonly Project[];
  jobs: JobDetail[];
  issues: IssueDetail[];
  revisions: Map<number, Revision[]>;
  /** Every job's moves so far, for stats: job, real time of each move. */
  history: { job: JobDetail; registered: number; released: number | null; sessions: { kind: string; at: number; cost: number; tokens: number[] }[]; minutes: { waiting: number; working: number; attacking: number } }[];
}

/** The scenario autopilot picks: QA failure about 30%, CI failure about 10%, else clean. */
export function autopilotScenario(r: number): Scenario {
  return r < 0.3 ? 'qa-fail' : r < 0.4 ? 'ci-fail' : 'clean';
}

/** When a job stops counting as in progress or queued: when it is staged, cancelled or left failed. */
function activeEnd(job: SimJob): number {
  const { moves } = job.script;
  const end = moves.find((m, i) => m.state === 'staged' || m.state === 'cancelled' || (m.state === 'failed' && i === moves.length - 1));
  return job.created + (end?.at ?? Infinity);
}

/** The world's issues and jobs from the seed and the actions, up to simulated time `now`. */
function events(state: DemoState, now: number): { jobs: SimJob[]; issues: SimIssue[] } {
  const rnd = random(state.seed);
  const jobs: SimJob[] = [];
  const issues: SimIssue[] = SEED_ISSUES.map((issue, i) => ({
    ...issue,
    created: -(24 - i) * DAY,
    edits: issue.id === 8 ? [{ at: -2 * DAY, title: 'Offline drafts', body: 'Keep a note being written when the connection drops, and save it once back online.\n\nShow "Saved offline" meanwhile.' }] : [],
    closedBy: null,
  }));
  let pr = 40;
  SEED_JOBS.forEach((seed, i) => {
    const scale = seed.ago > DAY / 2 ? PAST_SCALE : 1;
    const job: SimJob = {
      id: i + 1, project: seed.project, issue: seed.issue, title: seed.title, actor: 'owner',
      request: requestOf(seed.title, null), criteria: CRITERIA, created: -seed.ago,
      script: scriptOf(seed.scenario, random(hash(state.seed, `job${i + 1}`)), scale, seed.stop),
      pr: (pr += 3), releasePr: pr + 1,
    };
    jobs.push(job);
  });
  for (const issue of issues) {
    const done = jobs.filter((job) => job.issue === issue.id && job.script.moves.at(-1)?.state === 'released');
    if (issue.id === 2 || issue.id === 4 || issue.id === 6) issue.closedBy = done.at(-1)?.id ?? null;
  }

  const templates = state.actions.flatMap((a) =>
    a.kind === 'template' ? [{ at: virtualOf(state, a.at), template: TEMPLATES.find((t) => t.id === a.template)! }] : [],
  );
  const toggles = state.actions.flatMap((a) => (a.kind === 'autopilot' ? [{ at: virtualOf(state, a.at), on: a.on }] : []));
  const autopilotAt = (v: number) => toggles.findLast((t) => t.at <= v)?.on ?? true;
  let live = jobs.filter((job) => activeEnd(job) > 0);

  function open(at: number, scenario: Scenario, actor: string) {
    const id = jobs.length + 1;
    const own = random(hash(state.seed, `job${id}`));
    const project = pick(own, PROJECTS).id;
    const [issueTitle, title] = pick(own, IDEAS[project]);
    const issueId = issues.length + 1;
    issues.push({
      id: issueId, title: issueTitle, body: `${issueTitle}.\n\nOpened by the demo ${actor}.`, projects: [project], parent: null,
      created: at, actor, edits: [], closedBy: id,
    });
    const job: SimJob = {
      id, project, issue: issueId, title, actor, request: requestOf(title, issueTitle), criteria: CRITERIA, created: at,
      script: scriptOf(scenario, own), pr: (pr += 3), releasePr: pr + 1,
    };
    jobs.push(job);
    live.push(job);
  }

  /** The next time from `from` that autopilot opens a job, if nothing else happens first. */
  function nextSpawn(from: number): number {
    let s = from;
    for (;;) {
      live = live.filter((job) => activeEnd(job) > s);
      const candidates = [s, ...live.map(activeEnd), ...toggles.map((t) => t.at).filter((at) => at > s)].sort((a, b) => a - b);
      const u = candidates.find(
        (c) => autopilotAt(c) && live.filter((job) => job.created <= c && activeEnd(job) > c).length < AUTOPILOT_TARGET,
      );
      if (u === undefined || !Number.isFinite(u)) return Infinity;
      const at = u + AUTOPILOT_DELAY;
      const off = toggles.find((t) => t.at > u && t.at <= at && !t.on);
      if (!off) return at;
      s = off.at;
    }
  }

  let t = 0;
  let next = 0;
  for (;;) {
    const spawn = nextSpawn(t);
    const template = templates[next];
    const when = Math.min(spawn, template?.at ?? Infinity);
    if (when > now) break;
    if (template && template.at <= spawn) {
      open(template.at, template.template.scenario, 'visitor');
      next++;
    } else {
      open(spawn, autopilotScenario(rnd()), 'autopilot');
    }
    t = when;
  }
  return { jobs, issues };
}

const iso = (state: DemoState, v: number) => new Date(Math.round(realOf(state, v))).toISOString();

/** The world as MAO would answer at simulated time `now`. */
export function worldAt(state: DemoState, now: number): World {
  const sim = events(state, now);
  const jobs: JobDetail[] = [];
  const history: World['history'] = [];
  const jobEvents = new Map<number, JobEvent[]>();

  for (const job of sim.jobs) {
    const moves = job.script.moves.filter((m) => job.created + m.at <= now);
    if (moves.length === 0) continue;
    const current = moves[moves.length - 1];
    const list: JobEvent[] = [];
    const add = (action: string, detail: string, at: number, actor = 'system') =>
      list.push({ id: job.id * 1000 + list.length, item_type: 'job', item_id: String(job.id), action, detail, actor, at: iso(state, at) });
    for (const [i, m] of moves.entries()) {
      if (m.before) add(m.before.action, m.before.detail, job.created + m.at);
      add(m.state, m.detail, job.created + m.at, i === 0 ? job.actor : 'system');
    }
    jobEvents.set(job.id, list);
    const staged = moves.some((m) => m.state === 'staged');
    const runs: Run[] = job.script.sessions
      .filter((s) => job.created + s.start <= now)
      .map((s, i) => {
        const done = job.created + s.end <= now;
        return {
          id: job.id * 10 + i, kind: s.kind, started_at: iso(state, job.created + s.start),
          pr: s.kind === 'qa' || done ? job.pr : null, session_url: null,
          input_tokens: done ? s.inputTokens : null, output_tokens: done ? s.outputTokens : null,
          cache_write_tokens: done ? s.cacheWrite : null, cache_read_tokens: done ? s.cacheRead : null,
          cost_usd: done ? s.cost : null,
        };
      });
    const detail: JobDetail = {
      id: job.id, project_id: job.project, title: job.title, summary: '', state: current.state, detail: current.detail,
      release_pr: staged ? job.releasePr : null, issue_id: job.issue, stage: current.stage,
      updated_at: iso(state, job.created + current.at), request: job.request, criteria: job.criteria, depends: [],
      revises: null, revised_by: [], created_at: iso(state, job.created), runs, events: list,
    };
    jobs.push(detail);

    // Minutes for stats: queued is waiting, implement sessions working, QA sessions attacking.
    const minutes = { waiting: 0, working: 0, attacking: 0 };
    const until = (v: number) => Math.min(v, now);
    const firstRun = job.script.moves[1];
    minutes.waiting = (until(job.created + (firstRun?.at ?? 0)) - job.created) / MINUTE;
    for (const s of job.script.sessions) {
      const length = Math.max(0, until(job.created + s.end) - (job.created + s.start)) / MINUTE;
      if (s.kind === 'implement') minutes.working += length;
      else minutes.attacking += length;
    }
    const releasedMove = moves.find((m) => m.state === 'released');
    history.push({
      job: detail,
      registered: realOf(state, job.created),
      released: releasedMove ? realOf(state, job.created + releasedMove.at) : null,
      sessions: job.script.sessions
        .filter((s) => job.created + s.end <= now)
        .map((s) => ({ kind: s.kind, at: realOf(state, job.created + s.end), cost: s.cost, tokens: [s.inputTokens, s.outputTokens, s.cacheWrite, s.cacheRead] })),
      minutes,
    });
  }

  const byId = new Map(jobs.map((job) => [job.id, job]));
  const revisions = new Map<number, Revision[]>();
  const issues: IssueDetail[] = [];
  for (const issue of sim.issues) {
    if (issue.created > now) continue;
    const own: JobEvent[] = [];
    const add = (action: string, detail: string, at: number, actor: string) =>
      own.push({ id: 500_000 + issue.id * 100 + own.length, item_type: 'issue', item_id: String(issue.id), action, detail, actor, at: iso(state, at) });
    const versions: Revision[] = [{ id: issue.id * 10, title: issue.title, body: issue.body, actor: issue.actor, at: iso(state, issue.created) }];
    add('created', '', issue.created, issue.actor);
    for (const edit of issue.edits.filter((e) => e.at <= now)) {
      const id = issue.id * 10 + versions.length;
      versions.push({ id, title: edit.title, body: edit.body, actor: issue.actor, at: iso(state, edit.at) });
      add('edited', `revision ${id}`, edit.at, issue.actor);
    }
    revisions.set(issue.id, versions);
    const closer = issue.closedBy === null ? undefined : byId.get(issue.closedBy);
    const released = closer?.events.find((e) => e.action === 'released');
    const milestones = jobs
      .filter((job) => job.issue_id === issue.id)
      .flatMap((job) => job.events.filter((e) => ['queued', 'staged', 'released', 'failed', 'cancelled'].includes(e.action)));
    const latest = versions[versions.length - 1];
    const updated = released?.at ?? own[own.length - 1].at;
    issues.push({
      id: issue.id, title: latest.title, body: latest.body, project_ids: issue.projects, parent_id: issue.parent,
      state: released ? 'closed' : 'open', updated_at: updated, close_reason: released ? 'done' : null,
      closed_at: released?.at ?? null, created_at: iso(state, issue.created),
      // Oldest first; at the same moment the issue's own events come first. It closes as its job is released.
      events: [
        ...[...own, ...milestones].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)),
        ...(released ? [{ ...own[0], id: 500_000 + issue.id * 100 + own.length, action: 'closed', detail: 'done', actor: 'system', at: released.at }] : []),
      ],
    });
  }

  return { now, projects: PROJECTS, jobs, issues, revisions, history };
}

/** A job as the lists give it, without its detail fields. */
export const jobOf = ({ id, project_id, title, summary, state, detail, release_pr, issue_id, stage, updated_at }: JobDetail): Job => ({
  id, project_id, title, summary, state, detail, release_pr, issue_id, stage, updated_at,
});

export const issueOf = ({ id, title, project_ids, parent_id, state, updated_at }: IssueDetail): Issue => ({
  id, title, project_ids, parent_id, state, updated_at,
});
