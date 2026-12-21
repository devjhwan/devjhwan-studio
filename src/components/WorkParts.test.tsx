// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Issue, Job, Step } from '../lib/work/board';
import { IssueList, JobCard, JobList, Pill, Pipeline, ReleaseJobs, StepTimeline } from './WorkParts';

const AT = '2026-12-17T09:00:00Z';
const TIME = '<time dateTime="2026-12-17T09:00:00Z">';

function job(fields: Partial<Job>): Job {
  return {
    id: 45, project_id: 'studio', title: 'Panels', state: 'failed', detail: 'tests failed', release_pr: null, issue_id: 26, stage: 'implement',
    updated_at: AT, ...fields,
  };
}

function issue(fields: Partial<Issue>): Issue {
  return { id: 26, title: 'Menu design', project_ids: ['studio', 'mao'], parent_id: 15, state: 'open', updated_at: AT, ...fields };
}

const blocked = { job: job({}), label: 'Blocked' as const, reason: 'tests failed' };
/** Line 1 of a job row: the title as the link, named "job #45 Panels", and the Blocked pill. */
const JOB_HEAD =
  '<div class="work-row-head"><a class="work-row-link" href="/work/jobs/45"><span class="visually-hidden">job #45 </span>Panels</a>' +
  '<span class="work-pill work-pill--blocked">Blocked</span></div>';
/** Line 2 of a job row: number, project tag and issue, then the time. */
const JOB_META =
  '<p class="work-row-meta"><span class="work-row-number">#45</span><span class="work-tag">studio</span><span>Issue #26</span>' + TIME;

describe('JobList', () => {
  it('shows the title and state pill, then "#n", project tag, issue and time, then the reason', () => {
    const html = renderToStaticMarkup(<JobList rows={[blocked]} empty="No jobs" />);
    expect(html).toContain(JOB_HEAD + JOB_META);
    expect(html).toMatch(/<\/time><\/p><p class="work-meta">tests failed<\/p><\/li><\/ul>$/);
  });

  it('leaves out the issue without showIssue', () => {
    const html = renderToStaticMarkup(<JobList rows={[blocked]} empty="No jobs" showIssue={false} />);
    expect(html).toContain('<span class="work-tag">studio</span><time');
    expect(html).not.toContain('Issue #');
  });
});

describe('JobCard', () => {
  it('shows the same two lines, the reason and the small pipeline', () => {
    const html = renderToStaticMarkup(<JobCard row={blocked} qa={false} />);
    expect(html).toContain(JOB_HEAD + JOB_META);
    expect(html.indexOf('<p class="work-meta">tests failed</p>')).toBeLessThan(html.indexOf('work-row-pipeline'));
  });
});

describe('IssueList', () => {
  const rows = [{ issue: issue({}), summary: '1 in progress, 1 queued' }];

  it('shows the title, then "#n", each project as a tag, the parent and the summary', () => {
    expect(renderToStaticMarkup(<IssueList rows={rows} empty="No issues" />)).toBe(
      '<ul class="work-list"><li class="work-row"><div class="work-row-head">' +
        '<a class="work-row-link" href="/work/issues/26"><span class="visually-hidden">issue #26 </span>Menu design</a></div>' +
        '<p class="work-row-meta"><span class="work-row-number">#26</span><span class="work-tag">studio</span><span class="work-tag">mao</span>' +
        '<span>Parent #15</span><span>1 in progress, 1 queued</span></p></li></ul>',
    );
  });

  it('shows Open and Closed as coloured pills with showState, and no parent or summary when there is none', () => {
    const html = renderToStaticMarkup(
      <IssueList rows={[{ issue: issue({ parent_id: null }), summary: '' }, { issue: issue({ id: 3, state: 'closed' }), summary: '' }]} empty="" showState />,
    );
    expect(html).toContain('Menu design</a><span class="work-pill work-pill--open">Open</span>');
    expect(html).toContain('Menu design</a><span class="work-pill work-pill--neutral">Closed</span>');
    expect(html).toContain('<span class="work-tag">mao</span></p>');
  });
});

describe('ReleaseJobs', () => {
  it('shows "#n" before the title in one link named "job #n <title>", without a pill', () => {
    const html = renderToStaticMarkup(<ReleaseJobs row={{ project: 'studio', pr: null, jobs: [job({ state: 'staged' })] }} />);
    expect(html).toBe(
      '<ul class="work-sublist"><li class="work-row"><a class="work-row-link" href="/work/jobs/45">' +
        '<span class="visually-hidden">job </span><span class="work-row-number">#45</span> Panels</a></li></ul>',
    );
  });
});

describe('Pill', () => {
  it('starts In progress with a hidden spinner and leaves other pills as text', () => {
    expect(renderToStaticMarkup(<Pill label="In progress" />)).toBe(
      '<span class="work-pill work-pill--progress"><span class="work-spinner work-pill-spinner" aria-hidden="true"></span>In progress</span>',
    );
    expect(renderToStaticMarkup(<Pill label="Blocked" />)).toBe('<span class="work-pill work-pill--blocked">Blocked</span>');
  });
});

describe('step marks', () => {
  const steps: Step[] = [
    { name: 'Implement', mark: 'done' },
    { name: 'CI', mark: 'failed' },
    { name: 'QA', mark: 'in progress' },
    { name: 'Staged', mark: 'not started' },
    { name: 'Merge', mark: 'needs you' },
    { name: 'Released', mark: 'waiting' },
  ];
  /** Each dot as [its class, the icon it holds]. */
  const dots = (html: string) => {
    const body = new DOMParser().parseFromString(html, 'text/html').body;
    return [...body.querySelectorAll('.work-dot')].map((dot) => {
      expect(dot.getAttribute('aria-hidden')).toBe('true');
      return [dot.className, dot.querySelector('svg.work-dot-icon')?.getAttribute('data-icon') ?? null];
    });
  };
  const MARKS = [
    ['work-dot', 'check'],
    ['work-dot', 'close'],
    ['work-spinner work-dot', null],
    ['work-dot', null],
    ['work-dot', 'exclamation'],
    ['work-dot', null],
  ];

  it.each([
    ['the list row dots', <Pipeline steps={steps} />],
    ['the large pipeline', <Pipeline steps={steps} variant="large" />],
    ['the phone card pipeline', <Pipeline steps={steps} variant="card" />],
    ['the phone timeline', <StepTimeline steps={steps} detail="" />],
  ])('draw a check when done, an X when failed, a spinner in progress, a ! when it needs you and a plain ring otherwise in %s', (_, element) => {
    expect(dots(renderToStaticMarkup(element))).toEqual(MARKS);
  });

  it('keep the accessible step text', () => {
    const body = new DOMParser().parseFromString(renderToStaticMarkup(<Pipeline steps={steps} />), 'text/html').body;
    expect(body.firstElementChild?.getAttribute('aria-label')).toBe('Implement done, CI failed, QA in progress, Staged not started, Merge needs you, Released waiting');
    expect(body.textContent).toBe('');
  });
});
