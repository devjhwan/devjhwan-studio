// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Job, Project } from '../lib/work/board';
import type { ProjectData, WorkData } from '../lib/work/load';
import { WorkView } from './WorkBoard';
import { ProjectView } from './WorkDetail';
import { PanelContext } from './WorkParts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const AT = '2026-12-17T09:00:00Z';
const STUDIO: Project = { id: 'studio', name: 'Studio', repo: 'devjhwan/devjhwan-studio', description: '', qa: false };
const job = (id: number): Job => ({
  id, project_id: 'studio', title: `Job ${id}`, state: 'queued', detail: '', release_pr: null, issue_id: null, stage: 'implement', updated_at: AT,
});
const jobs = (count: number) => Array.from({ length: count }, (_, i) => job(100 + i));

const board = (active: Job[]) => (
  <WorkView state={{ data: { jobs: active, issues: [], projects: [STUDIO] } satisfies WorkData, lastSuccess: new Date(AT), failed: false }} />
);
const project = (active: Job[]) => (
  <ProjectView data={{ project: STUDIO, staged: [], active, issues: [], finished: [], stats: null } satisfies ProjectData} />
);
const PLACES = [
  ['the Overview', board],
  ['the project page', project],
] as const;

let wide: boolean;
let reducedMotion: boolean;
let root: Root;
let container: HTMLElement;

beforeEach(() => {
  wide = false;
  reducedMotion = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 768px)' ? wide : query === '(prefers-reduced-motion: reduce)' && reducedMotion,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  // jsdom lays nothing out: every card is 300px wide, 12px apart, and every list is tall enough to fold.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(2000);
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({ columnGap: '12px', getPropertyValue: () => '420px' } as unknown as CSSStyleDeclaration);
  HTMLElement.prototype.scrollBy = vi.fn();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const render = (element: React.ReactElement) => act(() => root.render(element));

function activeCard() {
  const section = container.querySelector<HTMLElement>('section[aria-labelledby$="-active"]')!;
  const nav = (label: string) => section.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  return { section, list: section.querySelector<HTMLUListElement>('ul')!, previous: nav('Previous jobs'), next: nav('Next jobs') };
}

describe.each(PLACES)('Active jobs on %s', (_, view) => {
  it('below 768px are cards in a focusable scroller named by the heading, with Previous and Next after the heading and no fold', () => {
    render(view(jobs(12)));
    const { section, list, previous, next } = activeCard();
    expect(list.className).toBe('work-list work-swipe');
    expect(list.tabIndex).toBe(0);
    expect(list.getAttribute('aria-labelledby')).toBe(section.querySelector('h2')!.id);
    expect(list.querySelectorAll(':scope > li.work-row')).toHaveLength(12);
    expect([...section.querySelector('.work-swipe-head')!.children].map((el) => el.tagName)).toEqual(['H2', 'BUTTON', 'BUTTON']);
    expect(previous!.className).toBe('icon-button');
    expect(next!.className).toBe('icon-button');
    expect(section.querySelector('.work-card-fold')).toBeNull();
    expect(section.textContent).not.toContain('Show more');
  });

  it('at 768px and wider keep the folded list and no Previous or Next', () => {
    wide = true;
    render(view(jobs(12)));
    const { section, list, previous, next } = activeCard();
    expect(previous).toBeNull();
    expect(next).toBeNull();
    expect(section.querySelector(':scope > h2 + .work-card-fold > div > ul')).toBe(list);
    expect(list.className).toBe('work-list');
    expect(list.hasAttribute('tabindex')).toBe(false);
    expect(section.querySelector('.work-card-fold')!.className).toBe('work-card-fold is-tall is-folded');
    expect(section.textContent).toContain('Show more');
  });

  it.each([false, true])('without jobs show the same empty card at either size (wide: %s)', (isWide) => {
    wide = isWide;
    render(view([]));
    const { section, previous } = activeCard();
    expect(previous).toBeNull();
    expect(section.querySelector(':scope > h2 + .work-card-fold .work-empty')!.textContent).toBe('No active jobs');
  });
});

describe('Active jobs scrolling below 768px', () => {
  it('moves one card (its width and the gap) back or forward with Previous and Next, smoothly', () => {
    render(board(jobs(3)));
    const { list, previous, next } = activeCard();
    act(() => next!.click());
    act(() => previous!.click());
    expect(vi.mocked(list.scrollBy).mock.calls).toEqual([[{ left: 312, behavior: 'smooth' }], [{ left: -312, behavior: 'smooth' }]]);
  });

  it('moves one card with the left and right arrow keys on the scroller and leaves other keys alone', () => {
    render(project(jobs(3)));
    const { list } = activeCard();
    const press = (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      act(() => list.dispatchEvent(event));
      return event.defaultPrevented;
    };
    expect(press('ArrowRight')).toBe(true);
    expect(press('ArrowLeft')).toBe(true);
    expect(press('ArrowDown')).toBe(false);
    expect(vi.mocked(list.scrollBy).mock.calls).toEqual([[{ left: 312, behavior: 'smooth' }], [{ left: -312, behavior: 'smooth' }]]);
  });

  it('jumps without smooth scrolling under a reduced-motion preference', () => {
    reducedMotion = true;
    render(board(jobs(3)));
    const { list, next } = activeCard();
    act(() => next!.click());
    expect(list.scrollBy).toHaveBeenCalledWith({ left: 312, behavior: 'auto' });
  });

  it('opens the job panel when a card is clicked', () => {
    const open = vi.fn();
    render(<PanelContext.Provider value={open}>{board(jobs(2))}</PanelContext.Provider>);
    act(() => activeCard().list.querySelectorAll<HTMLAnchorElement>('.work-row-link')[1].click());
    expect(open).toHaveBeenCalledWith({ kind: 'job', id: '101' });
  });
});
