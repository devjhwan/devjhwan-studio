import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Job } from '../lib/work/board';
import type { WorkData } from '../lib/work/load';
import { WorkView } from './WorkBoard';
import { formatTime } from './WorkParts';

const EMPTY: WorkData = { jobs: [], issues: [], projects: [] };
const text = (html: string) => html.replace(/<[^>]+>/g, '').replaceAll('&#x27;', "'").replaceAll('&gt;', '>');
/** A number written as "#n" without "job", "issue" or "PR" before it. */
/** A number without its kind; a row's "#n" on line 2 and its "Parent #n" or "Issue #n" have theirs on the row. */
const BARE_NUMBER = /(?<!(job|issue|PR|Parent|Issue) )#\d/;
const ROW_NUMBER = /<span class="work-row-number">#\d+<\/span>/g;

function job(fields: Partial<Job>): Job {
  return {
    id: 1, project_id: 'studio', title: 'A job', state: 'queued', detail: '', release_pr: null, issue_id: null, stage: 'implement',
    updated_at: '2026-12-17T09:00:00Z', ...fields,
  };
}

describe('WorkView', () => {
  it('shows the tiles, then Active jobs, then Release PRs and Open issues side by side, with their empty texts', () => {
    const html = renderToStaticMarkup(<WorkView state={{ data: EMPTY, lastSuccess: new Date(), failed: false }} />);
    const headings = [...html.matchAll(/<h2[^>]*>([^<]+)<\/h2>/g)].map((m) => m[1]);
    expect(headings).toEqual(['Active jobs', 'Release PRs', 'Open issues']);
    expect(html.indexOf('work-tiles')).toBeLessThan(html.indexOf('Active jobs'));
    expect(html).toMatch(/<div class="work-columns"><section[^>]*><h2 id="work-releases">.*<h2 id="work-issues">/);
    expect(html).toContain('Nothing to release');
    expect(html).toContain('No open issues');
    expect(html).toContain('No active jobs');
    expect(html).not.toContain('work-banner');
  });

  it('shows the rows of each column', () => {
    const data: WorkData = {
      jobs: [
        job({ id: 5, state: 'staged', release_pr: 9, title: 'Header' }),
        job({ id: 6, state: 'failed', detail: 'tests failed\nlog follows', title: 'Broken' }),
        job({ id: 7, state: 'running', issue_id: 3, title: 'Linked' }),
      ],
      issues: [
        { id: 3, title: 'Work screen', project_ids: ['studio', 'mao'], parent_id: 2, state: 'open', updated_at: '2026-12-17T09:00:00Z' },
      ],
      projects: [{ id: 'studio', name: 'Studio', repo: 'devjhwan/devjhwan-studio', description: '', qa: false }],
    };
    const html = renderToStaticMarkup(<WorkView state={{ data, lastSuccess: new Date(), failed: false }} />);
    expect(html).toContain('href="https://github.com/devjhwan/devjhwan-studio/pull/9"');
    expect(text(html)).toContain('job #5 Header');
    expect(text(html)).toContain('issue #3 Work screen');
    expect(html).toContain(
      '<p class="work-row-meta"><span class="work-row-number">#3</span><span class="work-tag">studio</span><span class="work-tag">mao</span><span>Parent #2</span><span>1 in progress</span></p>',
    );
    expect(html).toMatch(/Broken<\/a><span class="work-pill work-pill--blocked">Blocked<\/span><\/div><p class="work-row-meta"><span class="work-row-number">#6<\/span><span class="work-tag">studio<\/span><time /);
    expect(html).toMatch(/Linked<\/a>.*?<span class="work-row-number">#7<\/span><span class="work-tag">studio<\/span><span>Issue #3<\/span><time /);
    expect(html).toContain('<span class="visually-hidden">job </span><span class="work-row-number">#5</span> Header');
    expect(html).toContain('href="/work/jobs/5"');
    expect(html).toContain('href="/work/issues/3"');
    expect(text(html.replace(ROW_NUMBER, ''))).not.toMatch(BARE_NUMBER);
    expect(html).toContain('<span class="work-pill work-pill--blocked">Blocked</span>');
    expect(html).toContain('<span class="work-pill work-pill--progress"><span class="work-spinner work-pill-spinner" aria-hidden="true"></span>In progress</span>');
    expect(text(html)).toContain('tests failed');
    expect(text(html)).not.toContain('log follows');
  });

  it('counts the tiles and links them to their sections', () => {
    const data: WorkData = {
      jobs: [
        job({ id: 1, state: 'staged', release_pr: 9 }),
        job({ id: 2, state: 'failed' }),
        job({ id: 3, state: 'running' }),
        job({ id: 4, state: 'checking' }),
        job({ id: 5, state: 'queued' }),
      ],
      issues: [],
      projects: [{ id: 'studio', name: 'Studio', repo: 'devjhwan/devjhwan-studio', description: '', qa: false }],
    };
    const html = renderToStaticMarkup(<WorkView state={{ data, lastSuccess: new Date(), failed: false }} />);
    const tiles = [...html.matchAll(/<a class="work-tile" href="([^"]+)">(.*?)<\/a>/g)].map((m) => [m[1], text(m[2])]);
    expect(tiles).toEqual([
      ['#work-releases', 'Ready to merge1release PRs'],
      ['#work-active', 'Blocked1needs you'],
      ['#work-active', 'In progress21 queued'],
    ]);
    expect(html).toContain('<span class="work-tile-value work-tile-value--warning">1</span>');
    expect(html).toContain('id="work-releases"');
    expect(html).toContain('id="work-active"');
    expect(text(html)).not.toMatch(/cost/i);
  });

  it("draws each active job's pipeline as dots without names, its current step and accessible text, without QA for projects that have none", () => {
    const data: WorkData = {
      jobs: [
        job({ id: 1, project_id: 'studio', state: 'checking', stage: 'qa' }),
        job({ id: 2, project_id: 'mao', state: 'failed', stage: 'ci' }),
      ],
      issues: [],
      projects: [
        { id: 'studio', name: 'Studio', repo: 'devjhwan/devjhwan-studio', description: '', qa: true },
        { id: 'mao', name: 'MAO', repo: 'devjhwan/mao-server', description: '', qa: false },
      ],
    };
    const html = renderToStaticMarkup(<WorkView state={{ data, lastSuccess: new Date(), failed: false }} />);
    const pipelines = [...html.matchAll(/<div class="work-pipeline" role="img" aria-label="([^"]+)">(.*?)<\/div>/g)];
    expect(pipelines.map((m) => m[1])).toEqual([
      'Implement done, CI failed, Staged not started, Released not started',
      'Implement done, CI done, QA in progress, Staged not started, Released not started',
    ]);
    expect(pipelines.map((m) => text(m[2]))).toEqual(['', '']);
    expect([...html.matchAll(/<span class="(work-step-status[^"]*)" aria-hidden="true">([^<]+)<\/span>/g)].map((m) => [m[1], m[2]])).toEqual([
      ['work-step-status work-step-status--warning', 'CI failed'],
      ['work-step-status', 'QA'],
    ]);
    expect([...pipelines[0][2].matchAll(/work-step--([a-z-]+)/g)].map((m) => m[1])).toEqual([
      'done', 'failed', 'not-started', 'not-started',
    ]);
    expect(pipelines[1][2]).toContain('work-step--in-progress');
  });

  it('keeps the lists after a failed refresh and shows only "Couldn\'t refresh" and the last success time', () => {
    const lastSuccess = new Date('2026-12-17T09:30:00Z');
    const html = renderToStaticMarkup(<WorkView state={{ data: EMPTY, lastSuccess, failed: true }} />);
    const banner = /<p class="work-banner"[^>]*>(.*?)<\/p>/.exec(html)?.[1] ?? '';
    expect(text(banner)).toBe(`Couldn't refresh · ${formatTime(lastSuccess)}`);
    expect(html).toContain('Release PRs');
  });

  it('shows only the banner, with no time, when the first load failed', () => {
    const html = renderToStaticMarkup(<WorkView state={{ data: null, lastSuccess: null, failed: true }} />);
    expect(text(html)).toBe("Couldn't refresh");
    expect(html).not.toContain('<h2');
  });
});
