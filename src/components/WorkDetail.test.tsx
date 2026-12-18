import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Issue, IssueDetail, Job, JobDetail, JobEvent, Project } from '../lib/work/board';
import { MISSING, type IssueData, type JobData, type ProjectData } from '../lib/work/load';
import type { Stats } from '../lib/work/stats';
import { DetailView, type DetailState } from './WorkDetail';
import { formatTime, type PageTarget } from './WorkParts';

const text = (html: string) =>
  html.replace(/<[^>]+>/g, '').replaceAll('&#x27;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
/** A number without its kind; a row's "#n" on line 2 and its "Parent #n" or "Issue #n" have theirs on the row. */
const BARE_NUMBER = /(?<!(job|issue|PR|Parent|Issue) )#\d/;
const ROW_NUMBER = /<span class="work-row-number">#\d+<\/span>/g;
const AT = '2026-12-17T09:00:00Z';
const STUDIO: Project = { id: 'studio', name: 'Studio site', repo: 'devjhwan/devjhwan-studio', description: '', qa: false };

function job(fields: Partial<Job>): Job {
  return {
    id: 1, project_id: 'studio', title: 'A job', state: 'queued', detail: '', release_pr: null, issue_id: null, stage: 'implement', updated_at: AT,
    ...fields,
  };
}

function jobDetail(fields: Partial<JobDetail>): JobDetail {
  return {
    ...job({}), request: 'Do it', criteria: ['It is done'], depends: [], revises: null, revised_by: [], created_at: AT,
    runs: [], events: [], ...fields,
  };
}

function issue(fields: Partial<Issue>): Issue {
  return { id: 1, title: 'An issue', project_ids: ['studio'], parent_id: null, state: 'open', updated_at: AT, ...fields };
}

function issueDetail(fields: Partial<IssueDetail>): IssueDetail {
  return { ...issue({}), body: '', close_reason: null, closed_at: null, created_at: AT, events: [], ...fields };
}

const loaded = <T,>(data: T): DetailState => ({ data: data as DetailState['data'], lastSuccess: new Date(AT), failed: false });
const render = (target: PageTarget, state: DetailState) => renderToStaticMarkup(<DetailView target={target} state={state} />);
const headings = (html: string) => [...html.matchAll(/<h3[^>]*>([^<]+)<\/h3>/g)].map((m) => m[1]);

/** The text between two markers of the HTML. */
const between = (html: string, from: string, to?: string) => html.slice(html.indexOf(from), to ? html.indexOf(to) : undefined);
/** Each section's place in the HTML, which must rise in the order given. */
const inOrder = (html: string, markers: string[]) => markers.map((m) => html.indexOf(m));
const rising = (positions: number[]) => positions.every((p, i) => p >= 0 && (i === 0 || p > positions[i - 1]));

describe('job detail', () => {
  const event = (id: number, action = `event-${id}`, detail = '', actor = 'system'): JobEvent => ({
    id, item_type: 'job', item_id: '35', action, detail, actor, at: AT,
  });
  const run = (fields: Partial<JobDetail['runs'][number]>): JobDetail['runs'][number] => ({
    id: 1, kind: 'implement', started_at: AT, pr: null, session_url: null, input_tokens: null, output_tokens: null,
    cache_write_tokens: null, cache_read_tokens: null, cost_usd: null, ...fields,
  });
  const data: JobData = {
    projects: [STUDIO],
    job: jobDetail({
      id: 35, title: 'Panels', state: 'staged', stage: 'release', issue_id: 15, detail: 'merged\nwaiting for release', release_pr: 40,
      request: 'Build **panels**\n<script>x</script>', criteria: ['Panels open', 'Paths show'],
      runs: [
        run({ id: 1, pr: 8, session_url: 'https://claude.ai/code/session_1', input_tokens: 1000, output_tokens: 200, cache_write_tokens: 30, cache_read_tokens: 4, cost_usd: 1.5 }),
        run({ id: 2, kind: 'qa', cost_usd: 0.25 }),
        run({ id: 3, pr: 9 }),
        run({ id: 4, kind: 'review' }),
      ],
      events: Array.from({ length: 12 }, (_, i) => event(i + 1)),
    }),
  };
  const render35 = (job: Partial<JobDetail>, projects = [STUDIO]) =>
    render({ kind: 'job', id: '35' }, loaded({ projects, job: { ...data.job, ...job } }));
  const html = render35({});

  it('shows title and pill, progress, properties, Criteria, Request, Runs and Activity in that order', () => {
    expect(rising(inOrder(html, [
      '<h2>Panels</h2>', '<span class="work-pill work-pill--ok">Staged</span>', 'work-pipeline--large',
      'work-status', '<dl class="work-props">', '<h3>Criteria</h3>', '<summary>Request</summary>', '<h3>Runs</h3>', '<h3>Activity</h3>',
    ]))).toBe(true);
  });

  it('has no "job #n · project" line under the title; the Project property still shows the project', () => {
    expect(html).not.toContain('job #35 · studio');
    expect(html).toMatch(/<\/span><\/div><div class="work-card work-progress">/);
    expect(between(html, '<dl class="work-props">', '</dl>')).toContain('<dt>Project</dt><dd><a href="/work/projects/studio">studio</a></dd>');
  });

  describe('summary', () => {
    const SUMMARY = '패널을 추가한다.\n목록에서 바로 연다.';
    const withSummary = render35({ summary: SUMMARY });
    const tag = `<p class="work-text" lang="ko">${SUMMARY}</p>`;

    it('shows a summary as Korean plain text with its line breaks, under the title block and above the progress card', () => {
      expect(withSummary).toContain(tag);
      expect(rising(inOrder(withSummary, ['<h2>Panels</h2>', tag, 'work-progress']))).toBe(true);
    });

    it('changes nothing else in the job view', () => {
      expect(withSummary.replace(tag, '')).toBe(html);
    });

    it.each([['empty', ''], ['missing', undefined]])('shows nothing for a %s summary', (_, summary) => {
      expect(render35({ summary })).toBe(html);
      expect(html).not.toContain('lang="ko"');
    });
  });

  it('draws the pipeline large with four steps without QA, five with it, and each name under its dot', () => {
    expect(html).toContain(
      'aria-label="Implement done, CI done, Staged done, Released waiting"',
    );
    expect(html).toMatch(/<span class="work-step work-step--done"><span class="work-dot" aria-hidden="true"><svg class="icon work-dot-icon" data-icon="check"[^]*?<\/svg><\/span>Implement<\/span>/);
    const withQa = render35({}, [{ ...STUDIO, qa: true }]);
    expect(withQa).toContain('aria-label="Implement done, CI done, QA done, Staged done, Released waiting"');
  });

  it('shows the state label and detail in a status box tinted by state', () => {
    expect(html).toContain('<p class="work-status work-status--ok"><strong>Staged</strong><span class="work-text">merged\nwaiting for release</span></p>');
  });

  it.each([
    [{ state: 'running' }, 'progress', 'In progress'],
    [{ state: 'checking', detail: 'needs a person: review' }, 'blocked', 'Blocked'],
    [{ state: 'failed' }, 'blocked', 'Blocked'],
    [{ state: 'released', stage: 'done' }, 'ok', 'Released'],
    [{ state: 'queued' }, 'neutral', 'Queued'],
    [{ state: 'cancelled' }, 'neutral', 'Cancelled'],
  ] as const)('tints the status box of %o %s', (fields, tone, label) => {
    const other = render35({ detail: '', ...fields });
    expect(other).toContain(`<p class="work-status work-status--${tone}"><strong>${label}</strong>`);
    const spinner = label === 'In progress' ? '<span class="work-spinner work-pill-spinner" aria-hidden="true"></span>' : '';
    expect(other).toContain(`work-pill--${tone}">${spinner}${label}</span>`);
  });

  describe('phone timeline', () => {
    const steps = (html: string) => between(html, '<div class="work-steps">', '<p class="work-status');
    const rows = (html: string) =>
      [...steps(html).matchAll(/<li class="([^"]+)"><span class="(?:work-spinner )?work-dot" aria-hidden="true">(?:<svg[^]*?<\/svg>)?<\/span><span class="work-steps-name">([^<]+)<\/span><span class="work-steps-mark">([^<]+)<\/span>(.*?)<\/li>/gs)]
        .map(([, cls, name, mark, rest]) => [cls, name, mark, rest]);

    it('lists each step in order with its dot, name and capitalised mark, after the unchanged large pipeline', () => {
      const running = render35({ state: 'running', stage: 'ci', detail: '' }, [{ ...STUDIO, qa: true }]);
      expect(rows(running)).toEqual([
        ['work-step--done', 'Implement', 'Done', ''],
        ['work-step--in-progress is-current', 'CI', 'In progress', ''],
        ['work-step--not-started', 'QA', 'Not started', ''],
        ['work-step--not-started', 'Staged', 'Not started', ''],
        ['work-step--not-started', 'Released', 'Not started', ''],
      ]);
      expect(steps(running)).toMatch(/^<div class="work-steps"><ol><li/);
      expect(rising(inOrder(running, ['work-pipeline--large', '<div class="work-steps">', 'work-status']))).toBe(true);
    });

    it("marks a failed current step and puts the job's detail in its row", () => {
      const failed = render35({ state: 'failed', stage: 'ci', detail: 'tests failed\nsee CI' });
      expect(rows(failed)[1]).toEqual([
        'work-step--failed is-current', 'CI', 'Failed', '<p class="work-text work-meta">tests failed\nsee CI</p>',
      ]);
      expect(steps(failed).match(/tests failed/g)).toHaveLength(1);
    });

    it.each([
      [{ state: 'queued', stage: 'implement', detail: 'waits for job 3' }, 0, 'work-step--waiting is-current', 'Implement', 'Waiting'],
      [{ state: 'staged', stage: 'release', detail: 'release PR #7' }, 3, 'work-step--waiting is-current', 'Released', 'Waiting'],
      [
        { state: 'checking', stage: 'merge', detail: 'needs a person to merge: conflict' },
        2,
        'work-step--needs-you is-current',
        'Staged',
        'Needs you',
      ],
    ] as const)("highlights a step that only waits or needs you as the current one for %o, holding the job's detail", (fields, at, cls, name, mark) => {
      const html = render35(fields);
      expect(rows(html)[at]).toEqual([cls, name, mark, `<p class="work-text work-meta">${fields.detail}</p>`]);
      expect(steps(html).match(/is-current/g)).toHaveLength(1);
    });

    it.each([
      [{ state: 'released', stage: 'done' }, 'Done'],
      [{ state: 'cancelled', stage: 'ci' }, 'Not started'],
    ] as const)('without a current step for %o puts the detail under the list', (fields, last) => {
      const other = render35({ ...fields, detail: 'note' });
      expect(steps(other)).not.toContain('is-current');
      expect(rows(other).at(-1)?.[2]).toBe(last);
      expect(steps(other)).toMatch(/<\/ol><p class="work-text work-meta">note<\/p><\/div>$/);
    });

    it('shows no detail paragraph when the job has none', () => {
      expect(steps(render35({ detail: '' }))).not.toContain('work-text');
    });
  });

  it('lists the properties: project, issue, pull request of the latest implement run, release PR and times', () => {
    const props = between(html, '<dl class="work-props">', '</dl>');
    expect(text(props)).toMatch(
      /^ProjectstudioIssueissue #15Pull requestPR #9Release PRPR #40Created[\d-]+ [\d:]+Updated[\d-]+ [\d:]+$/,
    );
    expect(props).toContain('<a href="/work/projects/studio">studio</a>');
    expect(props).toContain('<a href="/work/issues/15">issue #15</a>');
    expect(props).toContain('href="https://github.com/devjhwan/devjhwan-studio/pull/9"');
    expect(props).toContain('href="https://github.com/devjhwan/devjhwan-studio/pull/40"');
  });

  it('writes None for a missing issue, pull request or release PR', () => {
    const props = between(render35({ issue_id: null, release_pr: null, runs: [] }), '<dl class="work-props">', '</dl>');
    expect(text(props)).toMatch(/^ProjectstudioIssueNonePull requestNoneRelease PRNoneCreated/);
  });

  it('numbers the criteria as plain text and keeps the request collapsed, as Markdown without raw HTML', () => {
    expect(html).toContain('<ol class="work-criteria"><li>Panels open</li><li>Paths show</li></ol>');
    expect(html).not.toContain('<details class="work-section" open');
    expect(html).toContain(
      '<details class="work-section"><summary>Request</summary><div class="work-markdown work-request">' +
        '<p>Build <strong>panels</strong></p>\n&lt;script&gt;x&lt;/script&gt;</div></details>',
    );
    expect(html).not.toContain('<script>');
  });

  it('keeps only http(s) links in the request, opens them in a new tab and loads no images', () => {
    const request = between(
      render35({ request: '[site](https://example.com) [bad](javascript:alert(1)) ![pic](https://example.com/a.png)' }),
      '<summary>Request</summary>',
      '</details>',
    );
    expect(request).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">site</a>');
    expect(request).toContain('<span>bad</span>');
    expect(request).not.toContain('javascript:');
    expect(request).not.toContain('<img');
    expect(text(request)).toContain('pic');
  });

  it('keeps the summary, criteria, detail and events plain text', () => {
    const plain = render35({
      summary: '**요약**', criteria: ['**done**'], detail: '**detail**', events: [event(1, 'ci_failed', '**failed**')],
    });
    expect(plain).toContain('<p class="work-text" lang="ko">**요약**</p>');
    expect(plain).toContain('<li>**done**</li>');
    expect(plain).toContain('<span class="work-text">**detail**</span>');
    expect(plain).toContain('<p class="work-text work-meta">**failed**</p>');
  });

  it('heads the runs with their number and total cost, and shows each as a card', () => {
    const runs = between(html, '<h3>Runs</h3>', '<h3>Activity</h3>');
    expect(text(runs)).toMatch(/^Runs4 runs · \$1\.75/);
    const cards = [...runs.matchAll(/<li class="work-run">(.*?)<\/li>/gs)].map((m) => text(m[1]));
    expect(cards).toHaveLength(4);
    expect(cards[0]).toMatch(/^Implement [\d-]+ [\d:]+ · PR #8 · Session\$1\.501,234 tokens$/);
    expect(cards[1]).toMatch(/^QA [\d-]+ [\d:]+\$0\.25$/);
    expect(cards[2]).toMatch(/^Implement [\d-]+ [\d:]+ · PR #9$/);
    expect(cards[3]).toMatch(/^review [\d-]+ [\d:]+$/);
    expect(runs).toContain('<span class="work-badge">QA</span>');
    expect(runs).toContain('href="https://claude.ai/code/session_1"');
  });

  it('leaves the total cost out when no run has one, and says "No runs" without runs', () => {
    expect(text(between(render35({ runs: [run({})] }), '<h3>Runs</h3>', '<h3>Activity</h3>'))).toMatch(/^Runs1 run[^$]*$/);
    const none = text(between(render35({ runs: [] }), '<h3>Runs</h3>', '<h3>Activity</h3>'));
    expect(none).toBe('Runs0 runsNo runs');
  });

  it('shows the latest 10 events newest first as a timeline, then "Show all"', () => {
    const events = between(html, '<h3>Activity</h3>');
    const types = [...events.matchAll(/<strong>event-(\d+)<\/strong>/g)].map((m) => Number(m[1]));
    expect(types).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
    expect(events).toMatch(/<button type="button" class="button button--ghost work-more">Show all<svg class="button-chevron"/);
    expect(events).toMatch(/<li class="work-event work-event--neutral"><span class="work-event-time"><time/);
  });

  it('has no "Show all" with 10 events or fewer, and says "No events" without any', () => {
    expect(render35({ events: data.job.events.slice(0, 10) })).not.toContain('Show all');
    expect(text(between(render35({ events: [] }), '<h3>Activity</h3>'))).toBe('ActivityNo events');
  });

  it('shows the actor of every event in small muted text, system included', () => {
    const events = between(render35({ events: [event(1, 'queued'), event(2, 'note', '', 'main-session')] }), '<h3>Activity</h3>');
    expect(events).toContain('<strong>note</strong> <span class="work-event-actor">main-session</span>');
    expect(events).toContain('<strong>queued</strong> <span class="work-event-actor">system</span>');
  });

  it('colours the dots by event and puts the detail under the action', () => {
    const events = between(
      render35({
        state: 'running',
        events: [event(1, 'staged'), event(2, 'ci_failed', 'tests failed'), event(3, 'note'), event(4, 'started', 'session 2')],
      }),
      '<h3>Activity</h3>',
    );
    const tones = [...events.matchAll(/work-event--(\w+)/g)].map((m) => m[1]);
    expect(tones).toEqual(['progress', 'neutral', 'failed', 'ok']);
    expect(events).toContain(
      '<strong>ci_failed</strong> <span class="work-event-actor">system</span><p class="work-text work-meta">tests failed</p>',
    );
  });

  it('writes every number as job #n or issue #n', () => {
    expect(text(html.replace(ROW_NUMBER, ''))).not.toMatch(BARE_NUMBER);
  });
});

describe('issue detail', () => {
  const data: IssueData = {
    issue: issueDetail({
      id: 15, title: 'Work screen', project_ids: ['studio', 'mao'], parent_id: 12,
      body: '# Heading\n\n*emphasis* <b>not bold</b>\n[link](https://example.com)',
    }),
    children: [
      issue({ id: 20, title: 'Closed child', state: 'closed' }),
      issue({ id: 21, title: 'Open child' }),
    ],
    jobs: [
      job({ id: 1, state: 'released', title: 'Old', stage: 'done' }),
      job({ id: 2, state: 'staged', title: 'Waiting', stage: 'release' }),
      job({ id: 3, state: 'running', title: 'Now', project_id: 'mao', stage: 'qa' }),
      job({ id: 4, state: 'cancelled', title: 'Dropped' }),
      job({ id: 5, state: 'released', title: 'Older', stage: 'done' }),
    ],
    projects: [STUDIO, { ...STUDIO, id: 'mao', qa: true }],
    revisions: null,
  };
  const render15 = (fields: Partial<IssueData>) => render({ kind: 'issue', id: '15' }, loaded({ ...data, ...fields }));
  const html = render15({});

  it('shows title and pill, progress, properties, Description, Child issues and Jobs in that order', () => {
    expect(rising(inOrder(html, [
      '<h2>Work screen</h2>', '<span class="work-pill work-pill--open">Open</span>', 'work-bar',
      '<dl class="work-props">', '<h3>Description</h3>', '<h3>Child issues</h3>', '<h3>Jobs</h3><span class="work-meta">5</span>',
    ]))).toBe(true);
  });

  it('has no "issue #n" line under the title', () => {
    expect(html).not.toContain('issue #15');
    expect(html).toMatch(/<\/span><\/div><div class="work-card work-progress">/);
  });

  it('shows Closed in grey with the reason and the closed time, and no "issue #n" line', () => {
    const closed = render15({ issue: { ...data.issue, state: 'closed', close_reason: 'done', closed_at: '2026-12-18T10:00:00Z' } });
    expect(closed).toContain('<span class="work-pill work-pill--neutral">Closed</span>');
    expect(text(closed)).toMatch(/Closed \(done\) · [\d-]+ [\d:]+/);
    expect(closed).toMatch(/<\/time><\/p><div class="work-card work-progress">/);
    expect(closed).not.toContain('issue #15');
  });

  it('counts the jobs released out of those not cancelled, with a bar by count and its text', () => {
    const progress = between(html, '<div class="work-card work-progress">', '<dl');
    expect(text(progress)).toBe('Jobs2 of 4 released2 released · 1 staged · 1 in progress · 0 queued · 0 blocked');
    expect(progress).toContain('role="img" aria-label="2 released, 1 staged, 1 in progress, 0 queued, 0 blocked"');
    const parts = [...progress.matchAll(/work-bar-part--(\w+)" style="flex-grow:(\d+)"/g)].map((m) => `${m[1]} ${m[2]}`);
    expect(parts).toEqual(['released 2', 'staged 1', 'progress 1']);
  });

  it('draws queued and blocked parts of the bar', () => {
    const progress = between(
      render15({ jobs: [job({ id: 1, state: 'queued' }), job({ id: 2, state: 'failed' }), job({ id: 3, state: 'failed' })] }),
      '<div class="work-card work-progress">', '<dl',
    );
    expect(text(progress)).toContain('0 of 3 released');
    const parts = [...progress.matchAll(/work-bar-part--(\w+)" style="flex-grow:(\d+)"/g)].map((m) => `${m[1]} ${m[2]}`);
    expect(parts).toEqual(['queued 1', 'blocked 2']);
  });

  it('says "No linked jobs" instead of the bar without jobs', () => {
    const none = render15({ jobs: [] });
    expect(none).not.toContain('work-bar');
    expect(text(between(none, '<div class="work-card work-progress">', '<dl'))).toBe('Jobs0 of 0 releasedNo linked jobs');
    expect(text(between(none, '<h3>Jobs</h3><span class="work-meta">0</span>', '<h3>Activity</h3>'))).toBe('Jobs0No linked jobs');
  });

  it('lists the properties: project chips, parent link and times', () => {
    const props = between(html, '<dl class="work-props">', '</dl>');
    expect(text(props)).toMatch(/^ProjectsstudiomaoParentissue #12Created[\d-]+ [\d:]+Updated[\d-]+ [\d:]+$/);
    expect(props).toContain('<a class="work-chip" href="/work/projects/studio">studio</a><a class="work-chip" href="/work/projects/mao">mao</a>');
    expect(props).toContain('<a href="/work/issues/12">issue #12</a>');
  });

  it('writes None without a parent', () => {
    const props = between(render15({ issue: { ...data.issue, parent_id: null } }), '<dl class="work-props">', '</dl>');
    expect(text(props)).toContain('ParentNoneCreated');
  });

  it('renders the description as Markdown without raw HTML, and omits it when empty', () => {
    expect(html).toContain(
      '<div class="work-markdown"><h1>Heading</h1>\n<p><em>emphasis</em> &lt;b&gt;not bold&lt;/b&gt;\n' +
        '<a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a></p></div>',
    );
    expect(headings(render15({ issue: { ...data.issue, body: '' } }))).toEqual(['Jobs', 'Child issues', 'Jobs', 'Activity']);
  });

  it('lists child issues open first with a count, title, pill, "#n" and project', () => {
    const children = between(html, '<h3>Child issues</h3>', '<h3>Jobs</h3><span class="work-meta">5</span>');
    expect(text(children)).toBe('Child issues2issue #21 Open childOpen#21studioissue #20 Closed childClosed#20studio');
    expect(children).toContain(
      '<a class="work-row-link" href="/work/issues/21"><span class="visually-hidden">issue #21 </span>Open child</a><span class="work-pill work-pill--open">Open</span>',
    );
    expect(children).toContain('work-pill--neutral">Closed');
  });

  it('says "No child issues" without any', () => {
    expect(text(render15({ children: [] }))).toContain('Child issues0No child issues');
  });

  it('lists every linked job by state group with its line, pill and small pipeline', () => {
    const jobs = between(html, '<h3>Jobs</h3><span class="work-meta">5</span>');
    const t = text(jobs);
    expect(t.indexOf('Now')).toBeLessThan(t.indexOf('Waiting'));
    expect(t.indexOf('Waiting')).toBeLessThan(t.indexOf('Old'));
    expect(t).toContain('Dropped');
    expect(jobs).toMatch(/Now<\/a><span class="work-pill work-pill--progress"><span class="work-spinner work-pill-spinner" aria-hidden="true"><\/span>In progress<\/span><\/div><p class="work-row-meta"><span class="work-row-number">#3<\/span><span class="work-tag">mao<\/span><time /);
    expect(jobs).not.toContain('Issue #');
    expect(jobs.match(/class="work-pipeline"/g)).toHaveLength(5);
    expect(jobs).toContain('aria-label="Implement done, CI done, QA in progress, Staged not started, Released not started"');
    expect(jobs).toContain('aria-label="Implement done, CI done, Staged done, Released waiting"');
    expect(text(jobs.replace(ROW_NUMBER, ''))).not.toMatch(BARE_NUMBER);
  });
});

describe('issue activity', () => {
  const event = (id: number, fields: Partial<JobEvent>): JobEvent => ({
    id, item_type: 'issue', item_id: '28', action: 'created', detail: '', actor: 'main-session', at: AT, ...fields,
  });
  const render28 = (events: JobEvent[], revisions: IssueData['revisions'] = null) =>
    between(
      render({ kind: 'issue', id: '28' }, loaded({ issue: issueDetail({ id: 28, events }), children: [], jobs: [], projects: [STUDIO], revisions })),
      '<h3>Activity</h3>',
    );
  const lines = (html: string) => [...html.matchAll(/<div><strong>(.*?)<\/strong>/g)].map((m) => text(m[1]));

  it('comes after Jobs and shows the events newest first with their actor and detail', () => {
    const html = render({ kind: 'issue', id: '28' }, loaded({ issue: issueDetail({ id: 28 }), children: [], jobs: [], projects: [], revisions: null }));
    expect(rising(inOrder(html, ['<h3>Jobs</h3>', '<h3>Activity</h3>']))).toBe(true);
    expect(text(between(html, '<h3>Activity</h3>'))).toBe('ActivityNo events');
    const activity = render28([
      event(1, {}),
      event(2, { action: 'projects_changed', detail: 'studio → studio, mao' }),
      event(3, { item_type: 'job', item_id: '57', action: 'queued', actor: 'system' }),
    ]);
    expect(lines(activity)).toEqual(['job #57 queued', 'projects changed', 'created']);
    expect(activity).toContain('<span class="work-event-actor">system</span>');
    expect(activity).toContain(
      '<strong>projects changed</strong> <span class="work-event-actor">main-session</span><p class="work-text work-meta">studio → studio, mao</p>',
    );
  });

  it('links a job line to the job and an edited line to its revision', () => {
    const activity = render28([
      event(1, { item_type: 'job', item_id: '57', action: 'staged', actor: 'system' }),
      event(2, { action: 'edited', detail: 'revision 40' }),
    ]);
    expect(activity).toContain('<strong><a href="/work/jobs/57">job #57</a> staged</strong>');
    expect(activity).toContain('<strong><a href="/work/issues/28/revisions/40">edited</a></strong>');
    expect(activity).toMatch(/<li class="work-event work-event--ok">.*job #57/);
  });

  it('shows an edited line\'s detail as "버전 k" from the revisions, or as sent without them', () => {
    const edited = [event(1, { action: 'edited', detail: 'revision 31' })];
    const revisions = [{ id: 30, title: 'a', actor: 'x', at: AT }, { id: 31, title: 'b', actor: 'x', at: AT }];
    const shown = render28(edited, revisions);
    expect(shown).toContain('<a href="/work/issues/28/revisions/31">edited</a></strong> <span class="work-event-actor">main-session</span><p class="work-text work-meta">버전 2</p>');
    expect(render28(edited)).toContain('<p class="work-text work-meta">revision 31</p>');
  });

  it('shows the latest 10 events, then "Show all"', () => {
    const activity = render28(Array.from({ length: 11 }, (_, i) => event(i + 1, { item_type: 'job', item_id: String(i + 1), action: 'queued' })));
    expect(lines(activity)).toEqual(Array.from({ length: 10 }, (_, i) => `job #${11 - i} queued`));
    expect(activity).toContain('Show all');
    expect(render28([event(1, {})])).not.toContain('Show all');
  });
});

describe('project detail', () => {
  const data: ProjectData = {
    project: { ...STUDIO, description: 'The site\nand /work' },
    staged: [job({ id: 30, state: 'staged', release_pr: 40, title: 'Staged one' })],
    active: [
      job({ id: 31, state: 'queued', title: 'Mine', issue_id: 5 }),
      job({ id: 32, state: 'failed', title: 'Stuck', detail: 'tests failed' }),
      job({ id: 33, state: 'running', title: 'Elsewhere', project_id: 'mao', issue_id: 5 }),
    ],
    issues: [issue({ id: 5, title: 'Shared issue', project_ids: ['studio', 'mao'] })],
    finished: [
      ...Array.from({ length: 10 }, (_, i) => job({ id: 100 + i, state: 'released', updated_at: `2026-12-0${i % 9 + 1}T00:00:00Z` })),
      job({ id: 200, state: 'cancelled', title: 'Newest', updated_at: '2026-12-15T00:00:00Z' }),
    ],
    stats: { unit: 'week', project_id: 'studio', buckets: [] } satisfies Stats,
  };
  const html = render({ kind: 'project', id: 'studio' }, loaded(data));

  it('shows the name once as the heading, then the repository link and description, and nothing else of the project', () => {
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).toMatch(/^<article class="work-project-page"><h1>Studio site<\/h1><p class="work-meta"><a href="https:\/\/github.com\/devjhwan\/devjhwan-studio">devjhwan\/devjhwan-studio<\/a><\/p><p class="work-text">The site\nand \/work<\/p><div class="work-tiles">/);
    expect(text(html)).not.toContain('project studio');
    for (const hidden of ['branch', 'check', 'QA', 'Created', 'routine']) expect(text(html)).not.toContain(hidden);
  });

  it('hides an empty description', () => {
    const empty = render({ kind: 'project', id: 'studio' }, loaded({ ...data, project: STUDIO }));
    expect(empty).not.toContain('work-text');
  });

  it("counts the tiles for the project only: staged jobs with the release PR link, blocked, in progress with queued", () => {
    const tiles = between(html, '<div class="work-tiles">', '<div class="work-project-sections">');
    expect(text(tiles)).toBe('Ready to merge1release PR #40Blocked1needs youIn progress01 queued');
    expect(tiles).toContain('<div class="work-tile"><span class="work-tile-label">Ready to merge</span><span class="work-tile-value">1</span><span class="work-tile-note"><a href="https://github.com/devjhwan/devjhwan-studio/pull/40">release PR #40</a></span></div>');
    expect(tiles).toContain('<span class="work-tile-value work-tile-value--warning">1</span>');
    const none = render({ kind: 'project', id: 'studio' }, loaded({ ...data, staged: [] }));
    expect(text(between(none, '<div class="work-tiles">', '<div class="work-project-sections">'))).toMatch(/^Ready to merge0Nothing to release/);
  });

  it('puts the sections in cards in the order Release waiting, Active jobs, Open issues, Recently finished, with their layout classes', () => {
    const cards = [...html.matchAll(/<section class="work-card ([\w-]+)"[^>]*><h2[^>]*>([^<]+)<\/h2>/g)].map((m) => `${m[1]} ${m[2]}`);
    expect(cards).toEqual([
      'work-project-release Release waiting',
      'work-project-active Active jobs',
      'work-project-issues Open issues',
      'work-project-finished Recently finished',
    ]);
    expect(html).toContain('<div class="work-project-sections"><section class="work-card work-project-release"');
  });

  it("shows the release PR and its staged jobs, the project's active jobs with pipelines and its open issues, and the newest 10 finished jobs", () => {
    const t = text(html);
    expect(between(html, 'id="project-release"', 'id="project-active"')).toContain('<a href="https://github.com/devjhwan/devjhwan-studio/pull/40">Release PR #40</a>');
    expect(t).toContain('job #30 Staged one');
    expect(t.indexOf('job #32 Stuck')).toBeLessThan(t.indexOf('job #31 Mine'));
    expect(t).not.toContain('Elsewhere');
    expect(between(html, 'id="project-active"', 'id="project-issues"').match(/class="work-row-pipeline"/g)).toHaveLength(2);
    expect(t).toContain('issue #5 Shared issue');
    expect(html).toContain('<span class="work-tag">studio</span><span class="work-tag">mao</span><span>1 in progress, 1 queued</span>');
    const finished = between(html, 'id="project-finished"', 'work-project-stats');
    expect(finished.match(/<li/g)).toHaveLength(10);
    expect(text(finished)).toMatch(/^id="project-finished">Recently finishedjob #200 Newest/);
    expect(finished).toContain('<span class="work-pill work-pill--neutral">Cancelled</span>');
    expect(finished).toContain('<span class="work-pill work-pill--ok">Released</span>');
    expect(text(html.replace(ROW_NUMBER, ''))).not.toMatch(BARE_NUMBER);
  });

  it('ends with the Jobs chart of the last 12 weeks, or says when the stats could not be read', () => {
    const chart = html.slice(html.indexOf('</div><section class="work-card work-chart work-project-stats"'));
    expect(text(chart)).toMatch(/^.*Jobs.*Last 12 weeks · Madrid time.*TableRegisteredReleased$/s);
    const failed = render({ kind: 'project', id: 'studio' }, loaded({ ...data, stats: null }));
    expect(failed).toMatch(/<section class="work-card work-project-stats"[^>]*><h2[^>]*>Jobs<\/h2><p class="work-empty">Couldn&#x27;t load the stats<\/p><\/section><\/article>$/);
  });

  it('keeps the muted empty texts of empty sections', () => {
    const empty = render({ kind: 'project', id: 'studio' }, loaded({ ...data, staged: [], active: [], issues: [], finished: [] }));
    expect(empty.match(/<p class="work-empty">[^<]+<\/p>/g)).toEqual([
      '<p class="work-empty">Nothing to release</p>',
      '<p class="work-empty">No active jobs</p>',
      '<p class="work-empty">No open issues</p>',
      '<p class="work-empty">No finished jobs</p>',
    ]);
  });
});

describe('detail states', () => {
  it.each([
    [{ kind: 'job', id: '999' }, 'job #999 not found'],
    [{ kind: 'issue', id: '999' }, 'issue #999 not found'],
    [{ kind: 'project', id: 'nope' }, 'project nope not found'],
  ] as const)('shows %o as not found', (target, message) => {
    expect(text(render(target, loaded(MISSING)))).toBe(message);
  });

  it('keeps the detail after a failed refresh and shows "Couldn\'t refresh" with the last success time', () => {
    const lastSuccess = new Date(AT);
    const html = render(
      { kind: 'issue', id: '15' },
      { data: { issue: issueDetail({ id: 15 }), children: [], jobs: [], projects: [], revisions: null }, lastSuccess, failed: true },
    );
    expect(text(html)).toContain(`Couldn't refresh · ${formatTime(lastSuccess)}`);
    expect(html).toContain('<h2>An issue</h2>');
  });

  it('shows only the banner when the first load failed', () => {
    expect(text(render({ kind: 'job', id: '1' }, { data: null, lastSuccess: null, failed: true }))).toBe("Couldn't refresh");
  });
});
