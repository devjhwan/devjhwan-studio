import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Issue, IssueDetail, Job, JobDetail, JobEvent, Project } from '../lib/work/board';
import { MISSING, type IssueData, type JobData, type ProjectData } from '../lib/work/load';
import { DetailView, type DetailState } from './WorkDetail';
import { formatTime, type PageTarget } from './WorkParts';

const text = (html: string) =>
  html.replace(/<[^>]+>/g, '').replaceAll('&#x27;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
const BARE_NUMBER = /(?<!(job|issue|PR) )#\d/;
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
  return { ...issue({}), body: '', close_reason: null, closed_at: null, created_at: AT, ...fields };
}

const loaded = <T,>(data: T): DetailState => ({ data: data as DetailState['data'], lastSuccess: new Date(AT), failed: false });
const render = (target: PageTarget, state: DetailState) => renderToStaticMarkup(<DetailView target={target} state={state} />);
const headings = (html: string) => [...html.matchAll(/<h3[^>]*>([^<]+)<\/h3>/g)].map((m) => m[1]);

describe('job detail', () => {
  const event = (id: number): JobEvent => ({ id, type: `event-${id}`, detail: '', actor: null, at: AT });
  const data: JobData = {
    projects: [STUDIO],
    job: jobDetail({
      id: 35, title: 'Panels', state: 'staged', issue_id: 15, detail: 'merged\nwaiting for release', release_pr: 40,
      request: 'Build **panels**\n<script>x</script>', criteria: ['Panels open', 'Paths show'],
      depends: [33, 34], revises: 30, revised_by: [36],
      runs: [
        {
          id: 1, kind: 'implement', started_at: AT, pr: 8, session_url: 'https://claude.ai/code/session_1', input_tokens: 1000,
          output_tokens: 200, cache_write_tokens: 30, cache_read_tokens: 4, cost_usd: 1.5,
        },
        {
          id: 2, kind: 'qa', started_at: AT, pr: null, session_url: null, input_tokens: null, output_tokens: null,
          cache_write_tokens: null, cache_read_tokens: null, cost_usd: null,
        },
        {
          id: 3, kind: 'implement', started_at: AT, pr: 9, session_url: null, input_tokens: null, output_tokens: null,
          cache_write_tokens: null, cache_read_tokens: null, cost_usd: null,
        },
      ],
      events: Array.from({ length: 12 }, (_, i) => event(i + 1)),
    }),
  };
  const html = render({ kind: 'job', id: '35' }, loaded(data));

  it('shows the summary: title, state label, project and issue links, times and the full detail', () => {
    expect(html).toContain('<h2>Panels</h2>');
    expect(html).toContain('<span class="work-label">Staged</span>');
    expect(html).toContain('<a href="/work/projects/studio">studio</a>');
    expect(html).toContain('<a href="/work/issues/15">issue #15</a>');
    expect(text(html)).toMatch(/Created [\d-]+ [\d:]+ · Updated [\d-]+ [\d:]+/);
    expect(html).toContain('<p class="work-text">merged\nwaiting for release</p>');
  });

  it('hides an empty detail', () => {
    const empty = render({ kind: 'job', id: '35' }, loaded({ ...data, job: { ...data.job, detail: '' } }));
    expect(empty.match(/work-text/g)).toHaveLength(1); // the request only
  });

  it('links the work PR of the latest implement run, the release PR and the related jobs', () => {
    const links = /<dl class="work-fields">(.*?)<\/dl>/.exec(html)?.[1] ?? '';
    expect(text(links)).toBe('Work PRPR #9Release PRPR #40Depends onjob #33, job #34Revisesjob #30Revised byjob #36');
    expect(links).toContain('href="https://github.com/devjhwan/devjhwan-studio/pull/9"');
    expect(links).toContain('href="https://github.com/devjhwan/devjhwan-studio/pull/40"');
    expect(links).toContain('href="/work/jobs/33"');
    expect(links).toContain('href="/work/jobs/36"');
  });

  it('keeps the request collapsed, as plain text, and lists the criteria', () => {
    expect(html).toMatch(/<details class="work-section"><summary>Request<\/summary>/);
    expect(html).not.toContain('<details class="work-section" open');
    expect(html).toContain('Build **panels**\n&lt;script&gt;x&lt;/script&gt;');
    expect(html).not.toContain('<strong>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('<li>Panels open</li><li>Paths show</li>');
  });

  it('lists the runs oldest first with their PR, session, tokens and cost', () => {
    const runs = text(/<h3>Runs<\/h3>(.*?)<\/section>/.exec(html)?.[1] ?? '');
    expect(runs).toMatch(/^implement · [\d-]+ [\d:]+ · PR #8 · Session · 1,234 tokens · \$1\.50qa · [\d-]+ [\d:]+implement · [\d-]+ [\d:]+ · PR #9$/);
    expect(html).toContain('href="https://claude.ai/code/session_1"');
  });

  it('shows the latest 10 events, newest first, then "Show all"', () => {
    const events = /<h3>Events<\/h3>(.*?)<\/section>/.exec(html)?.[1] ?? '';
    const types = [...events.matchAll(/event-(\d+)/g)].map((m) => Number(m[1]));
    expect(types).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
    expect(events).toContain('>Show all</button>');
  });

  it('has no "Show all" with 10 events or fewer', () => {
    const few = render({ kind: 'job', id: '35' }, loaded({ ...data, job: { ...data.job, events: data.job.events.slice(0, 10) } }));
    expect(few).not.toContain('Show all');
  });

  it('writes every number as job #n or issue #n', () => {
    expect(text(html)).not.toMatch(BARE_NUMBER);
  });
});

describe('issue detail', () => {
  const data: IssueData = {
    issue: issueDetail({
      id: 15, title: 'Work screen', project_ids: ['studio', 'mao'], parent_id: 12,
      body: '# Heading\n\n*not emphasis* <b>not bold</b>\n[link](https://example.com)',
    }),
    children: [
      issue({ id: 20, title: 'Closed child', state: 'closed' }),
      issue({ id: 21, title: 'Open child' }),
    ],
    jobs: [
      job({ id: 1, state: 'released', title: 'Old' }),
      job({ id: 2, state: 'staged', title: 'Waiting' }),
      job({ id: 3, state: 'running', title: 'Now' }),
    ],
  };
  const html = render({ kind: 'issue', id: '15' }, loaded(data));

  it('shows the summary: title, Open, project links, parent and times', () => {
    expect(html).toContain('<h2>Work screen</h2>');
    expect(html).toContain('<span class="work-label">Open</span>');
    expect(html).toContain('<a href="/work/projects/studio">studio</a>, <a href="/work/projects/mao">mao</a>');
    expect(text(html)).toContain('↳ issue #12');
    expect(html).toContain('<a href="/work/issues/12">issue #12</a>');
    expect(text(html)).toMatch(/Created [\d-]+ [\d:]+ · Updated/);
  });

  it('shows Closed with the reason and the closed time', () => {
    const closed = render(
      { kind: 'issue', id: '15' },
      loaded({ ...data, issue: { ...data.issue, state: 'closed', close_reason: 'done', closed_at: '2026-12-18T10:00:00Z' } }),
    );
    expect(closed).toContain('<span class="work-label">Closed</span>');
    expect(text(closed)).toMatch(/Closed \(done\) · [\d-]+ [\d:]+/);
  });

  it('shows the body as plain text with its line breaks, never Markdown or HTML', () => {
    expect(html).toContain(
      '<p class="work-text"># Heading\n\n*not emphasis* &lt;b&gt;not bold&lt;/b&gt;\n[link](https://example.com)</p>',
    );
    expect(html).not.toMatch(/<(h1|em|b|strong)>/);
    expect(html).not.toContain('href="https://example.com"');
  });

  it('lists child issues open first, and every linked job by state group', () => {
    expect(headings(html)).toEqual(['Child issues', 'Jobs']);
    const t = text(html);
    expect(t.indexOf('issue #21 Open child')).toBeLessThan(t.indexOf('issue #20 Closed child'));
    expect(t.indexOf('job #3 Now')).toBeLessThan(t.indexOf('job #2 Waiting'));
    expect(t.indexOf('job #2 Waiting')).toBeLessThan(t.indexOf('job #1 Old'));
    expect(html).toContain('href="/work/issues/21"');
    expect(t).not.toMatch(BARE_NUMBER);
  });

  it('says when there are no child issues or jobs', () => {
    const none = text(render({ kind: 'issue', id: '15' }, loaded({ ...data, children: [], jobs: [] })));
    expect(none).toContain('No child issues');
    expect(none).toContain('No linked jobs');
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
  };
  const html = render({ kind: 'project', id: 'studio' }, loaded(data));

  it('shows the name, repository link and description, and nothing else of the project', () => {
    expect(html).toContain('<h2>Studio site</h2>');
    expect(html).toContain('<a href="https://github.com/devjhwan/devjhwan-studio">devjhwan/devjhwan-studio</a>');
    expect(html).toContain('<p class="work-text">The site\nand /work</p>');
    expect(headings(html)).toEqual(['Release waiting', 'Active jobs', 'Open issues', 'Released or cancelled']);
  });

  it('hides an empty description', () => {
    const empty = render({ kind: 'project', id: 'studio' }, loaded({ ...data, project: STUDIO }));
    expect(empty).not.toContain('work-text');
  });

  it("shows the release PR and its staged jobs, the project's active jobs and open issues, and the newest 10 finished jobs", () => {
    const t = text(html);
    expect(html).toContain('href="https://github.com/devjhwan/devjhwan-studio/pull/40"');
    expect(t).toContain('job #30 Staged one');
    expect(t.indexOf('job #32 Stuck')).toBeLessThan(t.indexOf('job #31 Mine'));
    expect(t).not.toContain('Elsewhere');
    expect(t).toContain('issue #5 Shared issue');
    expect(t).toContain('studio, mao · 1 in progress, 1 queued');
    const finished = /<h3>Released or cancelled<\/h3>(.*?)<\/section>/.exec(html)?.[1] ?? '';
    expect(finished.match(/<li/g)).toHaveLength(10);
    expect(text(finished).startsWith('job #200 Newest')).toBe(true);
    expect(t).not.toMatch(BARE_NUMBER);
  });

  it('says "Nothing to release" without staged jobs', () => {
    expect(text(render({ kind: 'project', id: 'studio' }, loaded({ ...data, staged: [] })))).toContain('Nothing to release');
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
      { data: { issue: issueDetail({ id: 15 }), children: [], jobs: [] }, lastSuccess, failed: true },
    );
    expect(text(html)).toContain(`Couldn't refresh · ${formatTime(lastSuccess)}`);
    expect(html).toContain('<h2>An issue</h2>');
  });

  it('shows only the banner when the first load failed', () => {
    expect(text(render({ kind: 'job', id: '1' }, { data: null, lastSuccess: null, failed: true }))).toBe("Couldn't refresh");
  });
});
