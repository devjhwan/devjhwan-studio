// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Job, Project } from '../lib/work/board';
import type { ProjectData, WorkData } from '../lib/work/load';
import { WorkView } from './WorkBoard';
import { ProjectView } from './WorkDetail';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const AT = '2026-12-17T09:00:00Z';
const STUDIO: Project = { id: 'studio', name: 'Studio', repo: 'devjhwan/devjhwan-studio', description: '', qa: false };

function job(fields: Partial<Job>): Job {
  return { id: 1, project_id: 'studio', title: 'A job', state: 'queued', detail: '', release_pr: null, issue_id: null, stage: 'implement', updated_at: AT, ...fields };
}
const jobs = (count: number, fields: Partial<Job> = {}) => Array.from({ length: count }, (_, i) => job({ id: 100 + i, ...fields }));

/**
 * jsdom lays nothing out: every list item is `rowPx` tall and sits below the
 * one before it, from the top of its fold at 0.
 */
let rowPx: number;
const top = (el: Element) => {
  const fold = el.closest('.work-card-fold');
  const row = el.closest('li');
  return fold && row ? [...fold.querySelectorAll('li')].indexOf(row) * rowPx : 0;
};
let cardTop: number;

let root: Root;
let container: HTMLElement;

beforeEach(() => {
  rowPx = 60;
  cardTop = 100;
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.querySelectorAll('li').length * rowPx;
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const y = this.classList.contains('work-card') ? cardTop : top(this);
    return { top: y, bottom: y + rowPx } as DOMRect;
  });
  Element.prototype.scrollIntoView = vi.fn();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

const board = (active: Job[]) => <WorkView state={{ data: { jobs: active, issues: [], projects: [STUDIO] } satisfies WorkData, lastSuccess: new Date(AT), failed: false }} />;
const render = (element: React.ReactElement) => act(() => root.render(element));

/** The fold and its button in the card headed `heading`. */
function card(heading: string) {
  const section = [...container.querySelectorAll('section')].find((s) => s.querySelector('h2')!.textContent === heading)!;
  const fold = section.querySelector<HTMLElement>('.work-card-fold')!;
  const button = section.querySelector<HTMLButtonElement>(':scope > button');
  return { section, fold, button };
}

describe('CardFold on the Overview', () => {
  it('shows content up to 525px whole, without a fade or button', () => {
    rowPx = 75;
    render(board(jobs(7)));
    const { fold, button } = card('Active jobs');
    expect(fold.className).toBe('work-card-fold');
    expect(fold.getAttribute('style')).toBeNull();
    expect(button).toBeNull();
  });

  it('cuts content above 525px at the fold with the fade and "Show more", and toggles with aria-expanded', () => {
    render(board(jobs(9)));
    const { fold, button } = card('Active jobs');
    expect(fold.className).toBe('work-card-fold is-tall is-folded');
    expect(button!.textContent).toBe('Show more');
    expect(button!.getAttribute('aria-expanded')).toBe('false');
    expect(button!.getAttribute('aria-controls')).toBe(fold.id);
    act(() => button!.click());
    expect(fold.className).toBe('work-card-fold is-tall');
    expect(fold.style.maxHeight).toBe('540px');
    expect(button!.textContent).toBe('Show less');
    expect(button!.getAttribute('aria-expanded')).toBe('true');
    act(() => button!.click());
    expect(fold.className).toBe('work-card-fold is-tall is-folded');
    expect(button!.textContent).toBe('Show more');
  });

  it('folds a release PR with many jobs and keeps every row in the document', () => {
    render(board(jobs(12, { state: 'staged', release_pr: 9 })));
    const { fold } = card('Release PRs');
    expect(fold.className).toBe('work-card-fold is-tall is-folded');
    expect(fold.querySelectorAll('.work-row-link')).toHaveLength(12);
    expect(fold.querySelector('[aria-hidden], [inert]')).toBeNull();
  });

  it('keeps an open card open after a refresh and measures the new content', () => {
    render(board(jobs(9)));
    act(() => card('Active jobs').button!.click());
    render(board(jobs(10)));
    const { fold, button } = card('Active jobs');
    expect(button!.textContent).toBe('Show less');
    expect(fold.style.maxHeight).toBe('600px');
  });

  it('measures again on resize', () => {
    render(board(jobs(8)));
    expect(card('Active jobs').button).toBeNull();
    rowPx = 80;
    act(() => window.dispatchEvent(new Event('resize')));
    expect(card('Active jobs').fold.className).toBe('work-card-fold is-tall is-folded');
  });

  it('opens the card when keyboard focus reaches a row below the cut, not one above it', () => {
    render(board(jobs(9)));
    const { fold, button } = card('Active jobs');
    const links = fold.querySelectorAll<HTMLAnchorElement>('.work-row-link');
    act(() => links[0].focus());
    expect(fold.className).toBe('work-card-fold is-tall is-folded');
    act(() => links[8].focus());
    expect(fold.className).toBe('work-card-fold is-tall');
    expect(button!.getAttribute('aria-expanded')).toBe('true');
  });

  it('brings the heading back into view on "Show less" only when it went above the screen', () => {
    render(board(jobs(9)));
    const { section, button } = card('Active jobs');
    act(() => button!.click());
    act(() => button!.click());
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    act(() => button!.click());
    cardTop = -300;
    act(() => button!.click());
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts[0]).toBe(section);
  });
});

describe('CardFold on the project page', () => {
  const data = (count: number): ProjectData => ({
    project: STUDIO,
    staged: jobs(count, { state: 'staged', release_pr: 40 }),
    active: jobs(count),
    issues: Array.from({ length: count }, (_, i) => ({ id: i + 1, title: 'An issue', project_ids: ['studio'], parent_id: null, state: 'open', updated_at: AT })),
    finished: jobs(count, { state: 'released' }),
    stats: null,
  });
  const CARDS = ['Release waiting', 'Active jobs', 'Open issues', 'Recently finished'];

  it('folds every card the same way and keeps open cards open after a refresh', () => {
    render(<ProjectView data={data(8)} />);
    for (const heading of CARDS) expect(card(heading).button, heading).toBeNull();
    render(<ProjectView data={data(10)} />);
    for (const heading of CARDS) {
      expect(card(heading).fold.className, heading).toBe('work-card-fold is-tall is-folded');
      act(() => card(heading).button!.click());
    }
    render(<ProjectView data={data(10)} />);
    for (const heading of CARDS) expect(card(heading).button!.textContent, heading).toBe('Show less');
  });
});
