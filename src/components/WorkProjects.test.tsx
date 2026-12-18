import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Job, Project } from '../lib/work/board';
import type { WorkData } from '../lib/work/load';
import { ProjectsView } from './WorkProjects';

const AT = '2026-12-17T09:00:00Z';
const text = (html: string) => html.replace(/<[^>]+>/g, '').replaceAll('&#x27;', "'");

function job(fields: Partial<Job>): Job {
  return {
    id: 1, project_id: 'studio', title: 'A job', state: 'queued', detail: '', release_pr: null, issue_id: null, stage: 'implement', updated_at: AT,
    ...fields,
  };
}

const project = (id: string, fields: Partial<Project> = {}): Project => ({
  id, name: id, repo: `devjhwan/${id}`, description: '', qa: false, ...fields,
});

const render = (data: WorkData | null, failed = false) =>
  renderToStaticMarkup(<ProjectsView state={{ data, lastSuccess: data && new Date(AT), failed }} />);

describe('ProjectsView', () => {
  const data: WorkData = {
    projects: [project('quiet', { name: 'Quiet one' }), project('studio', { name: 'Studio site', description: 'The site\nand /work' })],
    jobs: [
      job({ id: 1, state: 'staged' }),
      job({ id: 2, state: 'failed' }),
      job({ id: 3, state: 'running' }),
      job({ id: 4, state: 'running' }),
    ],
    issues: [{ id: 5, title: 'An issue', project_ids: ['studio'], parent_id: null, state: 'open', updated_at: AT }],
  };
  const html = render(data);
  const cardsOf = (page: string) => page.split('<li ').slice(1).map((card) => `<li ${card}`);
  const cards = cardsOf(html);

  it('shows one card per project, busiest first', () => {
    expect(cards).toHaveLength(2);
    expect(text(cards[0])).toMatch(/^Studio site/);
    expect(text(cards[1])).toMatch(/^Quiet one/);
  });

  it("links the name to the project page and the repository to GitHub, outside the card's link", () => {
    expect(cards[0]).toMatch(
      /^<li class="work-card work-row work-project"><div class="work-row-head"><a class="work-row-link" href="\/work\/projects\/studio">Studio site<\/a><a class="work-project-repo" href="https:\/\/github.com\/devjhwan\/studio">devjhwan\/studio<\/a><\/div>/,
    );
  });

  it('shows the description to be clamped, and nothing when it is empty', () => {
    expect(cards[0]).toContain('<p class="work-meta work-project-description">The site\nand /work</p>');
    expect(cards[1]).not.toContain('work-project-description');
  });

  it('shows only non-zero count tags in their colours, or All clear', () => {
    expect(cards[0]).toContain(
      '<p class="work-row-meta"><span class="work-pill work-pill--ok" title="Ready to merge">1 staged</span><span class="work-pill work-pill--blocked">1 blocked</span><span class="work-pill work-pill--progress">2 in progress</span><span class="work-pill work-pill--neutral">1 open issues</span></p>',
    );
    expect(cards[1]).toContain('<p class="work-row-meta"><span>All clear</span></p>');
    const some = render({ ...data, jobs: [job({ state: 'failed' })], issues: [] });
    expect(text(cardsOf(some)[0])).toBe('Studio sitedevjhwan/studioThe site\nand /work1 blocked');
  });

  it('says "No projects" without projects, "Loading…" before the first load and keeps the cards with the refresh banner', () => {
    expect(text(render({ projects: [], jobs: [], issues: [] }))).toBe('No projects');
    expect(text(render(null))).toBe('Loading…');
    const failed = render(data, true);
    expect(failed).toContain('<p class="work-banner" role="alert">');
    expect(failed).toContain('Studio site');
  });
});
