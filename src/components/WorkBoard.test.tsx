import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Job } from '../lib/work/board';
import type { WorkData } from '../lib/work/load';
import { formatTime, WorkView } from './WorkBoard';

const EMPTY: WorkData = { jobs: [], issues: [], projects: [] };
const text = (html: string) => html.replace(/<[^>]+>/g, '').replaceAll('&#x27;', "'");

function job(fields: Partial<Job>): Job {
  return {
    id: 1, project_id: 'studio', title: 'A job', state: 'queued', detail: '', release_pr: null, issue_id: null,
    updated_at: '2026-12-17T09:00:00Z', ...fields,
  };
}

describe('WorkView', () => {
  it('shows the three columns in order with their empty texts', () => {
    const html = renderToStaticMarkup(<WorkView state={{ data: EMPTY, lastSuccess: new Date(), failed: false }} />);
    const headings = [...html.matchAll(/<h2[^>]*>([^<]+)<\/h2>/g)].map((m) => m[1]);
    expect(headings).toEqual(['Release PRs', 'Open issues', 'Unlinked jobs']);
    expect(html).toContain('Nothing to release');
    expect(html).toContain('No unlinked jobs');
    expect(html).not.toContain('work-banner');
  });

  it('shows the rows of each column', () => {
    const data: WorkData = {
      jobs: [
        job({ id: 5, state: 'staged', release_pr: 9, title: 'Header' }),
        job({ id: 6, state: 'failed', detail: 'tests failed\nlog follows', title: 'Broken' }),
        job({ id: 7, state: 'running', issue_id: 3 }),
      ],
      issues: [{ id: 3, title: 'Work screen', project_ids: ['studio', 'mao'], parent_id: 2, updated_at: '2026-12-17T09:00:00Z' }],
      projects: [{ id: 'studio', repo: 'devjhwan/devjhwan-studio' }],
    };
    const html = renderToStaticMarkup(<WorkView state={{ data, lastSuccess: new Date(), failed: false }} />);
    expect(html).toContain('href="https://github.com/devjhwan/devjhwan-studio/pull/9"');
    expect(text(html)).toContain('#5 Header');
    expect(text(html)).toContain('#3 Work screen');
    expect(text(html)).toContain('studio, mao · 1 in progress · ↳ #2');
    expect(text(html)).toContain('#6 Broken');
    expect(html).toContain('<span class="work-label work-label--blocked">Blocked</span>');
    expect(text(html)).toContain('tests failed');
    expect(text(html)).not.toContain('log follows');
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
